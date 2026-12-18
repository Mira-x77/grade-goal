#!/usr/bin/env python3
"""Migrate every paper/book still stored in Supabase to Cloudflare R2.

What this does
--------------
1. Reads the live Supabase rows (`exam_papers`, `library_books`) and the live
   R2 catalogues (`catalog/papers.json`, `catalog/books.json`).
2. Merges the two sets using ``content_hash`` as the identity:

   * rows already on R2 keep their id, PDF URL, preview URL and downloads;
   * synthetic scanner rows (``Épreuve scannée ...``), or rows whose R2 class is
     a bare ``All`` while the DB title explicitly names a class, take the richer
     DB title / classes / subject / exam type / year / session;
   * ambiguous disjoint classes are resolved from the PDF's own ``CLASSE``
     header; otherwise R2 wins (its series detection is more precise);
   * DB-only exam rows become new ``edu-p-*`` rows, have their PDF + preview
     copied to R2 and are appended to ``papers.json``;
   * DB-only non-exam circulars/administrative documents are copied to R2
     (if they are not there yet) but stay out of the catalogue;
   * the single DB-only book (``Menschen A2.1``) becomes a new ``edu-b-*`` row
     with its PDF + cover on R2. Removed non-exam books are copied only.

3. Uploads only what is missing on R2 (resumable: re-running skips objects
   already present), then publishes the merged JSON catalogues.

Usage:
  python scripts/r2/migrate_supabase.py                 # dry run (no writes)
  python scripts/r2/migrate_supabase.py --execute       # copy + publish
  python scripts/r2/migrate_supabase.py --execute --repoint-db
"""

from __future__ import annotations

import argparse
import hashlib
import html
import io
import json
import os
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from collections import Counter, defaultdict
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import pymupdf

HERE = Path(__file__).resolve().parent
REPO = HERE.parents[1]
OUT_DIR = HERE / "output"
TMP_DIR = OUT_DIR / "migrate-tmp"
LOCAL_CATALOG = OUT_DIR / "migration-catalog"
BACKUP_DIR = OUT_DIR / "backups"
REPORT = OUT_DIR / "migration-report.json"
STATE_FILE = OUT_DIR / "migrate-state.json"

sys.path.insert(0, str(HERE))
from classify import (  # noqa: E402
    OFFICIAL_CLASS_LEVELS,
    OFFICIAL_SUBJECTS,
    classify_document,
    detect_subjects,
    format_bytes,
    norm,
    storage_slug,
)
from publish import load_env as load_r2_env, make_client, make_preview  # noqa: E402

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")

BUCKET = "gostudy"
BASE_URL = "https://pub-91f336347bd944c48d724d28d0d3b647.r2.dev"
PDF_CONTENT_TYPE = "application/pdf"
JPG_CONTENT_TYPE = "image/jpeg"
CACHE_PDF = "public, max-age=31536000, immutable"
CACHE_JSON = "public, max-age=300"
SUPABASE_MARKER = "/storage/v1/object/public/exam-papers/"

VALID_CLASSES = set(OFFICIAL_CLASS_LEVELS) | {"All", "Autre"}
SUBJECT_ORDER = list(OFFICIAL_SUBJECTS) + ["Général"]
PAPER_TYPES = {
    "Practice", "Composition", "BEPC", "Baccalauréat", "CEPD", "Devoir",
    "Probatoire", "Concours", "Revision", "Annales", "CAP", "Interro",
    "Exercices",
}
NOISE_BARE_TAGS = VALID_CLASSES | PAPER_TYPES | {
    "Baccalauréat", "Baccalaureat", "Exercices", "Reference",
}

DB_SUBJECT_ALIASES = {
    "Général": [],
    "Other": [],
    "Physique": ["PCT"],
    "Physique-Chimie": ["PCT"],
    "PCT": ["PCT"],
    "Mathématiques": ["Mathématiques"],
    "Mathematics": ["Mathématiques"],
    "Français": ["Français"],
    "ECM": ["ECM"],
    "Catechese": [],
    "SVT": ["SVT"],
    "Anglais": ["Anglais"],
    "English": ["Anglais"],
    "Philosophie": ["Philosophie"],
    "Histoire": ["Histoire"],
    "Géographie": ["Géographie"],
    "Histoire-Géographie": ["Histoire", "Géographie"],
    "Langues": ["Langues"],
    "Musique": ["Musique"],
    "Informatique": ["Informatique"],
    "EPS": ["EPS"],
    "Allemand": ["Allemand"],
    "Économie": ["Économie"],
    "Economie": ["Économie"],
}

FRENCH_CLASS_WORDS = {
    "sixieme": "6ème",
    "cinquieme": "5ème",
    "quatrieme": "4ème",
    "troisieme": "3ème",
    "seconde": "2nde",
    "premiere": "1ère",
    "terminale": "Tle",
}

# A few Supabase rows imported from `Organized_Library` were labelled from the
# batch instead of the PDF itself.  The overrides below were checked against
# the first page of each PDF; every other DB-only row keeps its DB metadata.
DB_ONLY_PAPER_OVERRIDES = {
    # PDF: "DEVOIR DE MATHS 3e", 1er trimestre 2022-2023 (DB said PCT, 2e semestre).
    "46f69a9121bf8753b0546fc83ba928592e21fda31a3b864ca89ad1e94686f25f": {
        "title": "Devoir Mathématiques 3ème 2022",
        "classes": ["3ème"],
        "subjects": ["Mathématiques"],
        "session": "1er Trimestre",
    },
    # PDF: "Dev N°2 de Maths 3è 2024-2025" (DB said PCT).
    "b55c6ae0357db3e0bd146c35ad8aff61c0c86033567510bb9be8ec3528565b20": {
        "title": "Devoir Mathématiques 3ème 2025",
        "classes": ["3ème"],
        "subjects": ["Mathématiques"],
    },
    # PDF: "BEPC BLANC No1 MATHS 2021-2022" (DB said Devoir PCT 1ère 2023).
    "5a442522fabb2313788a89d60456c89cdf5e86c0ba2759769bc075338ccca2da": {
        "title": "BEPC Blanc Mathématiques 3ème 2022",
        "classes": ["3ème"],
        "subjects": ["Mathématiques"],
        "exam_type": "BEPC",
        "year": 2022,
        "session": "Annuel",
    },
    # PDF: "Epreuve des SVT", classe 3e, 2024-2025 (DB said PCT).
    "0095fdd916bef004f213136b612a63f19e881bbd91aad2f5662bfec34e6f6df2": {
        "title": "Composition Régionale SVT 3ème 2025",
        "classes": ["3ème"],
        "subjects": ["SVT"],
    },
    # PDF: "CORRIGE TYPE / COMPOSITION 1er TRIMESTRE 2024-2025 / PCT 3ème".
    "664fd600fff2a5277c31406626f4493c0988ea4051d3313a75c909d09c686477": {
        "title": "Corrigé Composition PCT 3ème 2025",
        "classes": ["3ème"],
        "subjects": ["PCT"],
    },
}

# "Menschen A2.1" is a German coursebook whose DB subject is the placeholder
# "Other".  Map it to the real subject so it is found under Allemand.
BOOK_SUBJECT_OVERRIDES = {
    "2e7dced8f6459346ba114a50ba751f4de1fb824256bccf77feceab88afe838a8": ["Allemand"],
}


def read_env_files() -> dict[str, str]:
    env: dict[str, str] = {}
    for path in (REPO / "exam-library-admin" / ".env", REPO / ".env", HERE / ".env"):
        if not path.exists():
            continue
        for line in path.read_text(encoding="utf-8", errors="ignore").splitlines():
            line = line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            key, _, value = line.partition("=")
            env.setdefault(key.strip(), value.strip().strip('"').strip("'"))
    return env


def http_get(url: str, retries: int = 3) -> bytes:
    last: Exception | None = None
    for attempt in range(retries):
        try:
            req = urllib.request.Request(
                url,
                headers={"User-Agent": "Mozilla/5.0 (compatible; GoStudyMigration/1.0)"},
            )
            with urllib.request.urlopen(req, timeout=180) as resp:
                return resp.read()
        except Exception as exc:  # noqa: BLE001
            last = exc
            time.sleep(1.5 * (attempt + 1))
    raise RuntimeError(f"GET {url} failed: {last}")


def supabase_fetch_table(url: str, key: str, table: str) -> list[dict]:
    rows: list[dict] = []
    start = 0
    page = 500
    while True:
        req = urllib.request.Request(
            f"{url}/rest/v1/{table}?select=*&order=id.asc",
            headers={
                "apikey": key,
                "Authorization": f"Bearer {key}",
                "Accept": "application/json",
                "Range": f"{start}-{start + page - 1}",
            },
        )
        with urllib.request.urlopen(req, timeout=120) as resp:
            batch = json.loads(resp.read().decode("utf-8"))
        if not isinstance(batch, list):
            raise RuntimeError(f"unexpected REST response for {table}: {str(batch)[:200]}")
        rows.extend(batch)
        if len(batch) < page:
            break
        start += page
    return rows


def r2_get_json(client, key: str) -> dict:
    return json.loads(client.get_object(Bucket=BUCKET, Key=key)["Body"].read().decode("utf-8"))


def list_r2_objects(client) -> dict[str, int]:
    objs: dict[str, int] = {}
    for page in client.get_paginator("list_objects_v2").paginate(Bucket=BUCKET):
        for obj in page.get("Contents", []):
            objs[obj["Key"]] = int(obj.get("Size") or 0)
    return objs


def storage_key_from_url(url: str | None) -> str | None:
    if not url:
        return None
    if SUPABASE_MARKER not in url:
        return None
    raw = url.split(SUPABASE_MARKER, 1)[1].split("?", 1)[0]
    return urllib.parse.unquote(raw)


def clean_text(value: str | None) -> str:
    text = html.unescape(value or "")
    return re.sub(r"\s+", " ", text).strip()


def is_synthetic_title(title: str) -> bool:
    t = (title or "").strip().lower()
    return (
        t.startswith("épreuve scannée")
        or t.startswith("epreuve scannee")
        or "— épreuve scannée" in t
        or "- épreuve scannée" in t
        or "– épreuve scannée" in t
    )


def valid_classes_from_row(row: dict) -> list[str]:
    out: list[str] = []
    for arr_key in ("class_levels",):
        for value in row.get(arr_key) or []:
            if value in VALID_CLASSES and value not in out:
                out.append(value)
    scalar = row.get("class_level")
    if isinstance(scalar, str):
        for part in re.split(r"\s*(?:,|/|;|\||&)\s*", scalar):
            part = part.strip()
            if part in VALID_CLASSES and part not in out:
                out.append(part)
    for tag in row.get("tags") or []:
        if isinstance(tag, str) and tag.startswith("cls:"):
            value = tag[4:]
            if value in VALID_CLASSES and value not in out:
                out.append(value)
    return clean_classes(out)


def clean_classes(classes: list[str]) -> list[str]:
    out: list[str] = []
    for c in classes:
        if c and c in VALID_CLASSES and c not in out:
            out.append(c)
    if len(out) > 1 and "All" in out:
        out = [c for c in out if c != "All"]
    return out


def db_classes(db_row: dict) -> list[str]:
    return valid_classes_from_row(db_row)


def canonical_subjects(db_subject: str | None, title: str) -> list[str]:
    found: set[str] = set()
    raw = clean_text(db_subject)
    for part in re.split(r"\s*(?:,|;|\||/|&)\s*", raw):
        part = part.strip()
        if not part:
            continue
        mapped = DB_SUBJECT_ALIASES.get(part)
        if mapped is not None:
            found.update(mapped)
        elif part in SUBJECT_ORDER:
            if part != "Général":
                found.add(part)
        else:
            for subject in detect_subjects(part):
                if subject != "Général":
                    found.add(subject)
    for subject in detect_subjects(title or ""):
        if subject != "Général":
            found.add(subject)
    if not found:
        found.add("Général")
    return [s for s in SUBJECT_ORDER if s in found]


def normalize_session(session: str | None) -> str | None:
    if not session:
        return None
    n = norm(session)
    if "ann" in n:
        return "Annuel"
    if any(x in n for x in ("1st", "1er", "1ere", "term1", "semestre 1", "trimestre 1")):
        return "1er Trimestre"
    if any(x in n for x in ("2nd", "2eme", "2e ", "term2", "semestre 2", "trimestre 2")):
        return "2ème Trimestre"
    if any(x in n for x in ("3eme", "3e ", "term3", "semestre 3", "trimestre 3")):
        return "3ème Trimestre"
    return session.strip() or None


def merged_tags(existing: list[str] | None, exam_type: str, classes: list[str], subjects: list[str], kind: str) -> list[str]:
    base = [
        t for t in (existing or [])
        if isinstance(t, str) and not t.startswith(("cls:", "subj:")) and t not in NOISE_BARE_TAGS
    ]
    primary_class = classes[0] if classes else "All"
    tags = ["edusocial", exam_type, primary_class]
    for t in base:
        if t and t not in tags:
            tags.append(t)
    for level in classes:
        if level != "All" and f"cls:{level}" not in tags:
            tags.append(f"cls:{level}")
    for subject in subjects:
        if f"subj:{subject}" not in tags:
            tags.append(f"subj:{subject}")
    return tags


def scalar(values: list[str], fallback: str = "All") -> str:
    return ", ".join(values) if values else fallback


def safe_int(value) -> int | None:
    try:
        return int(value)
    except (TypeError, ValueError):
        return None


def normalized_title(title: str) -> str:
    return re.sub(r"[^a-z0-9]+", " ", norm(title)).strip()


def pdf_text_from_bytes(data: bytes) -> str:
    try:
        doc = pymupdf.open(stream=data, filetype="pdf")
        try:
            parts = []
            for index in range(min(2, doc.page_count)):
                try:
                    parts.append(doc.load_page(index).get_text("text") or "")
                except Exception:  # noqa: BLE001
                    pass
            return " ".join(" ".join(parts).split())
        finally:
            doc.close()
    except Exception:  # noqa: BLE001
        return ""


def classes_from_pdf_text(text: str) -> list[str]:
    t = norm(text)
    if not t:
        return []
    # Prefer the text right after "CLASSE" (the school header).
    phrases: list[str] = []
    for match in re.finditer(r"\bclasse\s*(?:(?:de|du)\s+|:\s*|-\s*)?([a-z0-9][a-z0-9 ]{0,45})", t):
        phrases.append(match.group(1))
    blob = " | ".join(phrases) if phrases else t[:600]
    patterns: list[tuple[str, str]] = [
        (r"\btc4?\b|\btle\s*c\b|\bterminale\s*c\b", "Tle C"),
        (r"\btd\b|\btle\s*d\b|\bterminale\s*d\b", "Tle D"),
        (r"\bta4\b|\btlea4\b|\btle\s*a4\b|\bterminale\s*a4\b", "Tle A4"),
        (r"\bte\b|\btle\s*e\b|\bterminale\s*e\b", "Tle E"),
        (r"\btf\b|\btle\s*f\b", "Tle F"),
        (r"\btg\b|\btle\s*g\b", "Tle G"),
        (r"\b1ere\s*a4\b|\bpremiere\s*a4\b|\b1ere\s*a\b", "1ère A4"),
        (r"\b1ere\s*c4?\b|\bpremiere\s*c\b|\bpremiere\s*c4\b", "1ère C"),
        (r"\b1ere\s*d\b|\bpremiere\s*d\b", "1ère D"),
        (r"\b1ere\s*e\b|\bpremiere\s*e\b", "1ère E"),
        (r"\b1ere\s*f\b|\bpremiere\s*f\b", "1ère F"),
        (r"\b1ere\s*g\b|\bpremiere\s*g\b", "1ère G"),
        (r"\b2nde\s*a4\b|\bseconde\s*a4\b", "2nde A4"),
        (r"\b2nde\s*cd\b|\bseconde\s*cd\b", "2nde CD"),
        (r"\b2nde\b|\bseconde\b", "2nde"),
        (r"\btroisieme\b|\b3eme\b|\b3e\b", "3ème"),
        (r"\bquatrieme\b|\b4eme\b|\b4e\b", "4ème"),
        (r"\bcinquieme\b|\b5eme\b|\b5e\b", "5ème"),
        (r"\bsixieme\b|\b6eme\b|\b6e\b", "6ème"),
    ]
    found: list[str] = []
    for pattern, level in patterns:
        if re.search(pattern, blob) and level not in found:
            found.append(level)
    return found


def french_classes_in_title(title: str) -> set[str]:
    t = norm(title)
    found: set[str] = set()
    for word, level in FRENCH_CLASS_WORDS.items():
        if re.search(rf"\b{word}\b", t):
            found.add(level)
    return found


def load_live(client) -> tuple[dict, dict]:
    papers = r2_get_json(client, "catalog/papers.json")
    books = r2_get_json(client, "catalog/books.json")
    return papers, books


def fetch_pdf_cached(db_row: dict, cache: dict[str, bytes]) -> bytes:
    digest = db_row.get("content_hash") or ""
    if digest and digest in cache:
        return cache[digest]
    url = db_row.get("file_url") or ""
    if url.startswith("/http"):
        url = url[1:]
    data = http_get(url)
    cache[digest or url] = data
    return data


def decide_matched_paper(
    r2_row: dict,
    db_row: dict,
    d_classes: list[str],
    pdf_cache: dict[str, bytes],
) -> str:
    """Return 'db' when the DB metadata wins for a hash-matched paper."""
    if not d_classes:
        return "r2"
    r2_classes = valid_classes_from_row(r2_row)
    r2_title = clean_text(r2_row.get("title"))
    db_title = clean_text(db_row.get("title"))
    if is_synthetic_title(r2_title):
        return "db"
    if not r2_classes or r2_classes == ["All"] or "All" in r2_classes:
        meta = classify_document(db_title, "")
        tcls = [c for c in meta["classes"] if c != "All"]
        if tcls and set(tcls) & set(d_classes):
            return "db"
        return "r2"
    r2_specific = {c for c in r2_classes if c != "All"}
    db_specific = {c for c in d_classes if c != "All"}
    if r2_specific and db_specific and not (r2_specific & db_specific):
        if normalized_title(r2_title) == normalized_title(db_title):
            return "r2"
        try:
            data = fetch_pdf_cached(db_row, pdf_cache)
            text = pdf_text_from_bytes(data)
            detected = classes_from_pdf_text(text)
        except Exception as exc:  # noqa: BLE001
            print(f"    ! PDF class check failed for {db_title[:60]}: {exc}")
            detected = []
        if detected:
            r2_hit = bool(set(detected) & r2_specific)
            db_hit = bool(set(detected) & db_specific)
            if db_hit and not r2_hit:
                return "db"
            if r2_hit and not db_hit:
                return "r2"
        return "r2"
    return "r2"


def apply_db_metadata(row: dict, db_row: dict, d_classes: list[str]) -> dict:
    classes = d_classes or valid_classes_from_row(row) or ["All"]
    title = clean_text(db_row.get("title")) or clean_text(row.get("title"))
    subjects = canonical_subjects(db_row.get("subject"), title)
    exam_type = (db_row.get("exam_type") or row.get("exam_type") or "Practice").strip()
    year = safe_int(db_row.get("year")) or row.get("year")
    session = normalize_session(db_row.get("session")) or row.get("session") or "Annuel"
    row["title"] = title[:200]
    row["class_level"] = scalar(classes)
    row["class_levels"] = classes
    row["subject"] = scalar(subjects, "Général")
    row["subjects"] = subjects
    row["exam_type"] = exam_type
    row["year"] = year
    row["session"] = session
    row["file_name"] = f"{storage_slug(title)[:80]}.pdf"
    row["tags"] = merged_tags(row.get("tags"), exam_type, classes, subjects, "paper")
    return row


def ensure_catalogue_shape(doc: dict, field: str) -> dict:
    if field not in doc or not isinstance(doc[field], list):
        doc[field] = []
    return doc


def build_new_paper_row(
    *, number: int, db_row: dict, digest: str, size: int, title: str,
    classes: list[str], subjects: list[str], exam_type: str, year: int,
    session: str, preview_url: str, now: str,
) -> dict:
    primary_class = classes[0] if classes else "All"
    primary_subject = subjects[0] if subjects else "Général"
    key = "/".join([
        "edusocial", "papers",
        storage_slug(primary_class),
        storage_slug(primary_subject),
        f"{number:04d}-{storage_slug(title)[:80]}.pdf",
    ])
    description = clean_text(db_row.get("description")) or "Source: Supabase (migrated)"
    created_at = db_row.get("created_at") or now
    downloads = safe_int(db_row.get("downloads")) or 0
    tags = merged_tags(db_row.get("tags"), exam_type, classes, subjects, "paper")
    return {
        "id": f"edu-p-{number}",
        "title": title[:200],
        "subject": scalar(subjects, "Général"),
        "subjects": subjects,
        "class_level": scalar(classes),
        "class_levels": classes,
        "system": "apc",
        "file_url": f"{BASE_URL}/{key}",
        "file_name": f"{storage_slug(title)[:80]}.pdf",
        "file_size": size,
        "file_size_formatted": format_bytes(size),
        "content_hash": digest,
        "tags": tags,
        "description": description,
        "downloads": downloads,
        "created_at": created_at,
        "year": year,
        "exam_type": exam_type,
        "session": session,
        "preview_url": preview_url,
    }


def build_new_book_row(
    *, number: int, db_row: dict, digest: str, size: int, title: str,
    classes: list[str], subjects: list[str], category: str, preview_url: str, now: str,
) -> dict:
    primary_class = classes[0] if classes else "All"
    primary_subject = subjects[0] if subjects else "Général"
    key = "/".join([
        "edusocial", "books",
        storage_slug(category or "Reference"),
        storage_slug(primary_subject),
        f"{number:04d}-{storage_slug(title)[:80]}.pdf",
    ])
    description = db_row.get("description") or "Source: Supabase (migrated)"
    author = db_row.get("author") or "EduSocialNews"
    tags = merged_tags(db_row.get("tags"), category or "Reference", classes, subjects, "book")
    return {
        "id": f"edu-b-{number}",
        "title": title[:200],
        "author": author,
        "subject": scalar(subjects, "Général"),
        "subjects": subjects,
        "category": category or "Reference",
        "system": "apc",
        "class_level": None if classes == ["All"] else scalar(classes),
        "class_levels": classes,
        "description": description,
        "cover_url": preview_url,
        "file_url": f"{BASE_URL}/{key}",
        "file_name": db_row.get("file_name") or f"{storage_slug(title)[:80]}.pdf",
        "file_size": size,
        "file_size_formatted": format_bytes(size),
        "content_hash": digest,
        "tags": tags,
        "downloads": safe_int(db_row.get("downloads")) or 0,
        "published_year": safe_int(db_row.get("published_year")),
        "created_at": db_row.get("created_at") or now,
    }


def next_id_number(rows: list[dict], prefix: str) -> int:
    numbers = []
    for row in rows:
        match = re.search(r"-(\d+)$", row.get("id") or "")
        if match and (row.get("id") or "").startswith(prefix):
            numbers.append(int(match.group(1)))
    return max(numbers) if numbers else 0


def render_preview_bytes(pdf_bytes: bytes) -> bytes | None:
    TMP_DIR.mkdir(parents=True, exist_ok=True)
    pdf_path = TMP_DIR / "preview-source.pdf"
    jpg_path = TMP_DIR / "preview-source.jpg"
    try:
        pdf_path.write_bytes(pdf_bytes)
        if jpg_path.exists():
            jpg_path.unlink()
        if not make_preview(pdf_path, jpg_path):
            return None
        return jpg_path.read_bytes()
    finally:
        for p in (pdf_path, jpg_path):
            try:
                if p.exists():
                    p.unlink()
            except OSError:
                pass


def ensure_upload(
    client, key: str, *, content_type: str, data_loader, cache_control: str,
    label: str, objects: dict[str, int], state: dict,
) -> tuple[bool, str | None]:
    """Upload ``key`` when it is not on R2 yet. Returns (uploaded, error)."""
    if objects.get(key, 0) > 0:
        return False, None
    try:
        data = data_loader()
    except Exception as exc:  # noqa: BLE001
        return False, f"{label}: download failed: {exc}"
    try:
        client.put_object(
            Bucket=BUCKET, Key=key, Body=data,
            ContentType=content_type, CacheControl=cache_control,
        )
    except Exception as exc:  # noqa: BLE001
        return False, f"{label}: upload failed: {exc}"
    objects[key] = len(data)
    state.setdefault("uploaded", {})[key] = {
        "size": len(data),
        "at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
    }
    return True, None


def main() -> int:
    parser = argparse.ArgumentParser(description="Move Supabase papers/books and metadata to R2")
    parser.add_argument("--execute", action="store_true", help="upload missing files + publish catalogues")
    parser.add_argument("--repoint-db", action="store_true", help="also PATCH Supabase rows to R2 URLs (requires --execute)")
    parser.add_argument("--skip-uploads", action="store_true", help="with --execute: only publish catalogues (assets assumed uploaded)")
    parser.add_argument("--verify-http", action="store_true", help="HEAD-check every catalogue PDF/preview URL after publishing")
    args = parser.parse_args()

    env = read_env_files()
    supa_url = (env.get("VITE_SUPABASE_URL") or "").rstrip("/")
    supa_key = env.get("VITE_SUPABASE_SERVICE_ROLE_KEY") or env.get("SUPABASE_SERVICE_ROLE_KEY") or ""
    if not supa_url or not supa_key:
        sys.exit("need VITE_SUPABASE_URL and VITE_SUPABASE_SERVICE_ROLE_KEY in exam-library-admin/.env")

    load_r2_env()
    r2_bucket = os.environ.get("R2_BUCKET") or BUCKET
    base_url = (os.environ.get("R2_PUBLIC_URL") or BASE_URL).rstrip("/")
    client = make_client()

    print("reading Supabase rows ...", flush=True)
    db_papers = supabase_fetch_table(supa_url, supa_key, "exam_papers")
    db_books = supabase_fetch_table(supa_url, supa_key, "library_books")
    print(f"  exam_papers: {len(db_papers)} rows | library_books: {len(db_books)} rows")

    print("reading R2 catalogues + object list ...", flush=True)
    papers_doc, books_doc = load_live(client)
    ensure_catalogue_shape(papers_doc, "papers")
    ensure_catalogue_shape(books_doc, "books")
    r2_papers_in = [dict(r) for r in papers_doc["papers"]]
    r2_books_in = [dict(r) for r in books_doc["books"]]
    objects = list_r2_objects(client)
    print(f"  R2: {len(r2_papers_in)} papers, {len(r2_books_in)} books, {len(objects)} objects")

    state: dict = {"started_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()), "uploaded": {}}
    if STATE_FILE.exists():
        try:
            state["uploaded"] = json.loads(STATE_FILE.read_text(encoding="utf-8")).get("uploaded", {})
        except Exception:  # noqa: BLE001
            pass

    now = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
    pdf_cache: dict[str, bytes] = {}
    report: dict = {
        "generated_at": now,
        "db_counts": {"papers": len(db_papers), "books": len(db_books)},
        "r2_counts_before": {"papers": len(r2_papers_in), "books": len(r2_books_in)},
        "papers_updated": [],
        "papers_added": [],
        "paper_db_duplicates_skipped": [],
        "books_updated": [],
        "books_added": [],
        "nonexam_copies": [],
        "upload_jobs": [],
        "upload_errors": [],
    }

    r2_papers = [dict(r) for r in r2_papers_in]
    r2_books = [dict(r) for r in r2_books_in]

    by_hash_papers: dict[str, list[dict]] = defaultdict(list)
    for row in r2_papers:
        h = row.get("content_hash")
        if h:
            by_hash_papers[h].append(row)
    by_hash_books: dict[str, list[dict]] = defaultdict(list)
    for row in r2_books:
        h = row.get("content_hash")
        if h:
            by_hash_books[h].append(row)

    processed_paper_hashes: set[str] = set()
    db_only_exam_rows: list[dict] = []
    nonexam_rows: list[tuple[str, dict]] = []
    db_only_book_rows: list[dict] = []
    db_book_nonexam_rows: list[dict] = []

    # ---- merge matched papers / classify DB-only papers ---------------------
    for db_row in db_papers:
        digest = db_row.get("content_hash") or ""
        title = clean_text(db_row.get("title"))
        d_classes = db_classes(db_row)
        if digest in by_hash_papers:
            if digest in processed_paper_hashes:
                continue
            processed_paper_hashes.add(digest)
            candidates = by_hash_papers[digest]
            target = next((r for r in candidates if is_synthetic_title(clean_text(r.get("title")))), None)
            if target is None:
                target = next((r for r in candidates if "All" in valid_classes_from_row(r)), None)
            if target is None:
                target = candidates[0]
            decision = decide_matched_paper(target, db_row, d_classes, pdf_cache)
            if decision == "db":
                before = {
                    "class_levels": valid_classes_from_row(target),
                    "title": target.get("title"),
                    "subject": target.get("subject"),
                    "exam_type": target.get("exam_type"),
                    "session": target.get("session"),
                    "year": target.get("year"),
                    "file_name": target.get("file_name"),
                }
                apply_db_metadata(target, db_row, d_classes)
                report["papers_updated"].append({
                    "id": target.get("id"),
                    "hash": digest[:12],
                    "before": before,
                    "after": {
                        "class_levels": target.get("class_levels"),
                        "title": target.get("title"),
                        "subject": target.get("subject"),
                        "exam_type": target.get("exam_type"),
                        "session": target.get("session"),
                        "year": target.get("year"),
                        "file_name": target.get("file_name"),
                    },
                })
        else:
            meta = classify_document(title, db_row.get("file_name") or "", hint=db_row.get("class_level"))
            if meta.get("non_exam"):
                nonexam_rows.append(("paper", db_row))
            else:
                db_only_exam_rows.append(db_row)

    # ---- merge matched books / classify DB-only books ----------------------
    processed_book_hashes: set[str] = set()
    for db_row in db_books:
        digest = db_row.get("content_hash") or ""
        title = clean_text(db_row.get("title"))
        if digest in by_hash_books:
            if digest in processed_book_hashes:
                continue
            processed_book_hashes.add(digest)
            candidates = by_hash_books[digest]
            d_classes = db_classes(db_row)
            for target in candidates:
                r2_classes = valid_classes_from_row(target)
                if d_classes and set(r2_classes) == {"All"}:
                    supported = french_classes_in_title(clean_text(target.get("title")) or title)
                    if supported and set(d_classes) <= supported:
                        before = {
                            "class_levels": r2_classes,
                            "class_level": target.get("class_level"),
                            "tags": target.get("tags"),
                        }
                        target["class_level"] = None if d_classes == ["All"] else scalar(d_classes)
                        target["class_levels"] = d_classes
                        target["tags"] = merged_tags(
                            target.get("tags"), target.get("category") or "Reference",
                            d_classes, canonical_subjects(target.get("subject"), target.get("title") or ""),
                            "book",
                        )
                        report["books_updated"].append({
                            "id": target.get("id"),
                            "hash": digest[:12],
                            "before": before,
                            "after": {
                                "class_levels": target.get("class_levels"),
                                "class_level": target.get("class_level"),
                                "tags": target.get("tags"),
                            },
                        })
        else:
            meta = classify_document(title, db_row.get("file_name") or "")
            if meta.get("non_exam"):
                db_book_nonexam_rows.append(db_row)
            else:
                db_only_book_rows.append(db_row)

    # ---- new exam rows ------------------------------------------------------
    # Deduplicate DB-only exam rows by content_hash (keep the richest/latest).
    db_only_exam_rows.sort(key=lambda r: (
        -(safe_int(r.get("year")) or 0),
        -(len(clean_text(r.get("title")))),
        r.get("created_at") or "",
    ))
    seen_new_hashes: set[str] = set()
    next_paper_num = next_id_number(r2_papers, "edu-p-")
    new_paper_rows: list[dict] = []
    for db_row in db_only_exam_rows:
        digest = db_row.get("content_hash") or ""
        if not digest:
            report["paper_db_duplicates_skipped"].append({"id": db_row.get("id"), "reason": "no hash"})
            continue
        if digest in seen_new_hashes:
            report["paper_db_duplicates_skipped"].append({
                "id": db_row.get("id"),
                "title": clean_text(db_row.get("title")),
                "reason": "duplicate content_hash among new DB rows",
            })
            continue
        seen_new_hashes.add(digest)
        title = clean_text(db_row.get("title")) or clean_text(db_row.get("file_name")) or "Document"
        meta = classify_document(title, db_row.get("file_name") or "", hint=db_row.get("class_level"))
        classes = db_classes(db_row) or clean_classes([c for c in meta["classes"] if c in VALID_CLASSES]) or ["All"]
        subjects = canonical_subjects(db_row.get("subject"), title)
        exam_type = (db_row.get("exam_type") or meta.get("exam_type") or "Practice").strip()
        year = safe_int(db_row.get("year")) or safe_int(meta.get("year")) or time.localtime().tm_year
        session = normalize_session(db_row.get("session")) or meta.get("session") or "Annuel"
        override = DB_ONLY_PAPER_OVERRIDES.get(digest)
        if override:
            title = override.get("title", title)
            classes = override.get("classes", classes)
            subjects = override.get("subjects", subjects)
            exam_type = override.get("exam_type", exam_type)
            year = override.get("year", year)
            session = override.get("session", session)
        next_paper_num += 1
        digest_short = digest[:24]
        preview_url = f"{base_url}/previews/edusocial_{digest_short}.jpg"
        src_key = storage_key_from_url(db_row.get("file_url"))
        print(f"  + paper edu-p-{next_paper_num}: [{scalar(classes)}] {title[:70]}")
        new_row = build_new_paper_row(
            number=next_paper_num, db_row=db_row, digest=digest,
            size=safe_int(db_row.get("file_size")) or 0,
            title=title, classes=classes, subjects=subjects, exam_type=exam_type,
            year=year, session=session, preview_url=preview_url, now=now,
        )
        new_row["_db_id"] = db_row.get("id")
        new_row["_src_url"] = db_row.get("file_url")
        new_row["_src_preview"] = db_row.get("preview_url")
        new_row["_src_key"] = src_key
        report["papers_added"].append({
            "db_id": db_row.get("id"),
            "id": new_row["id"],
            "hash": digest[:12],
            "title": title,
            "class_levels": classes,
            "subjects": subjects,
            "exam_type": exam_type,
            "year": year,
            "file_url": new_row["file_url"],
        })
        new_paper_rows.append(new_row)

    # ---- new books ----------------------------------------------------------
    next_book_num = next_id_number(r2_books, "edu-b-")
    new_book_rows: list[dict] = []
    for db_row in db_only_book_rows:
        digest = db_row.get("content_hash") or ""
        title = clean_text(db_row.get("title")) or clean_text(db_row.get("file_name")) or "Document"
        meta = classify_document(title, db_row.get("file_name") or "")
        classes = db_classes(db_row) or clean_classes([c for c in meta["classes"] if c in VALID_CLASSES]) or ["All"]
        subjects = BOOK_SUBJECT_OVERRIDES.get(digest) or canonical_subjects(db_row.get("subject"), title)
        category = db_row.get("category") or meta.get("category") or "Reference"
        next_book_num += 1
        preview_url = f"{base_url}/book-covers/edusocial_{digest[:24]}.jpg"
        print(f"  + book edu-b-{next_book_num}: [{scalar(classes)}] {title[:70]}")
        new_row = build_new_book_row(
            number=next_book_num, db_row=db_row, digest=digest,
            size=safe_int(db_row.get("file_size")) or 0, title=title,
            classes=classes, subjects=subjects, category=category,
            preview_url=preview_url, now=now,
        )
        new_row["_db_id"] = db_row.get("id")
        new_row["_src_url"] = db_row.get("file_url")
        new_row["_src_preview"] = db_row.get("cover_url")
        new_row["_src_key"] = storage_key_from_url(db_row.get("file_url"))
        report["books_added"].append({
            "db_id": db_row.get("id"),
            "id": new_row["id"],
            "hash": digest[:12],
            "title": title,
            "class_levels": classes,
            "subjects": subjects,
            "category": category,
            "file_url": new_row["file_url"],
        })
        new_book_rows.append(new_row)

    # ---- asset upload jobs --------------------------------------------------
    upload_jobs: list[dict] = []
    for row in new_paper_rows:
        upload_jobs.append({
            "kind": "paper",
            "label": row["title"],
            "db_id": row["_db_id"],
            "hash": row["content_hash"],
            "pdf_key": row["file_url"].split(base_url + "/", 1)[1],
            "pdf_url": row["_src_url"],
            "preview_key": f"previews/edusocial_{row['content_hash'][:24]}.jpg",
            "preview_url": row["_src_preview"],
            "preview_type": JPG_CONTENT_TYPE,
        })
        row.pop("_db_id", None)
        row.pop("_src_url", None)
        row.pop("_src_preview", None)
        row.pop("_src_key", None)
    for row in new_book_rows:
        upload_jobs.append({
            "kind": "book",
            "label": row["title"],
            "db_id": row["_db_id"],
            "hash": row["content_hash"],
            "pdf_key": row["file_url"].split(base_url + "/", 1)[1],
            "pdf_url": row["_src_url"],
            "preview_key": f"book-covers/edusocial_{row['content_hash'][:24]}.jpg",
            "preview_url": row["_src_preview"],
            "preview_type": JPG_CONTENT_TYPE,
        })
        row.pop("_db_id", None)
        row.pop("_src_url", None)
        row.pop("_src_preview", None)
        row.pop("_src_key", None)

    # Non-exam DB papers/books: ensure the exact storage key exists on R2.
    nonexam_existing = 0
    nonexam_upload_rows: list[dict] = []
    for table, rows in (("paper", nonexam_rows), ("book", db_book_nonexam_rows)):
        for item in rows:
            db_row = item[1] if isinstance(item, tuple) else item
            key = storage_key_from_url(db_row.get("file_url"))
            if not key:
                report["nonexam_copies"].append({
                    "db_id": db_row.get("id"), "title": clean_text(db_row.get("title")),
                    "status": "unrecognised-storage-url", "file_url": db_row.get("file_url"),
                })
                continue
            entry = {
                "kind": "nonexam-" + table,
                "label": clean_text(db_row.get("title")),
                "db_id": db_row.get("id"),
                "pdf_key": key,
                "pdf_url": db_row.get("file_url"),
                "preview_key": None,
                "preview_url": None,
                "preview_type": None,
            }
            if objects.get(key, 0) > 0:
                nonexam_existing += 1
            else:
                nonexam_upload_rows.append(entry)
                upload_jobs.append(entry)
            report["nonexam_copies"].append({
                "db_id": db_row.get("id"),
                "title": clean_text(db_row.get("title")),
                "key": key,
                "already_on_r2": objects.get(key, 0) > 0,
            })
    report["nonexam_existing_on_r2"] = nonexam_existing

    papers_merged = r2_papers + new_paper_rows
    books_merged = r2_books + new_book_rows
    papers_doc["papers"] = papers_merged
    papers_doc["count"] = len(papers_merged)
    papers_doc["generated_at"] = now
    books_doc["books"] = books_merged
    books_doc["count"] = len(books_merged)
    books_doc["generated_at"] = now

    report["r2_counts_after"] = {"papers": len(papers_merged), "books": len(books_merged)}
    report["upload_jobs"] = [
        {
            "kind": j["kind"], "label": j.get("label"),
            "pdf_key": j.get("pdf_key"), "preview_key": j.get("preview_key"),
            "pdf_on_r2": objects.get(j.get("pdf_key"), 0) > 0 if j.get("pdf_key") else None,
            "preview_on_r2": objects.get(j.get("preview_key"), 0) > 0 if j.get("preview_key") else None,
            "pdf_url": j.get("pdf_url"), "preview_url": j.get("preview_url"),
        }
        for j in upload_jobs
    ]

    print("\n=== SUMMARY ===")
    print(f"matched papers updated from DB: {len(report['papers_updated'])}")
    print(f"new papers from DB: {len(new_paper_rows)} (DB-only rows scanned: {len(db_only_exam_rows)}, duplicates skipped: {len(report['paper_db_duplicates_skipped'])})")
    print(f"matched books updated from DB: {len(report['books_updated'])}")
    print(f"new books from DB: {len(new_book_rows)}")
    print(f"non-exam docs already on R2: {nonexam_existing} | needing upload: {len(nonexam_upload_rows)}")
    print(f"merged catalogue: {len(papers_merged)} papers, {len(books_merged)} books")
    missing_pdf = sum(1 for j in upload_jobs if j.get("pdf_key") and objects.get(j["pdf_key"], 0) <= 0)
    missing_prev = sum(1 for j in upload_jobs if j.get("preview_key") and objects.get(j["preview_key"], 0) <= 0)
    print(f"objects to upload: {missing_pdf} PDFs, {missing_prev} previews/covers")

    LOCAL_CATALOG.mkdir(parents=True, exist_ok=True)
    (LOCAL_CATALOG / "papers.json").write_text(
        json.dumps(papers_doc, ensure_ascii=False, indent=1), encoding="utf-8")
    (LOCAL_CATALOG / "books.json").write_text(
        json.dumps(books_doc, ensure_ascii=False, indent=1), encoding="utf-8")
    (LOCAL_CATALOG / "report.json").write_text(
        json.dumps(report, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"local merged preview: {LOCAL_CATALOG}")

    if not args.execute:
        print("\ndry run: pass --execute to upload missing files and publish the merged catalogues")
        return 0

    # ---- upload missing files (resumable) -----------------------------------
    if not args.skip_uploads:
        print("\nuploading missing files to R2 ...", flush=True)
        uploaded_count = 0
        error_count = 0
        total_jobs = len(upload_jobs)

        def upload_job(job: dict) -> tuple[int, int]:
            nonlocal state, objects
            up = 0
            err = 0
            pdf_key = job.get("pdf_key")
            pdf_bytes_holder: dict[str, bytes] = {}

            def load_pdf() -> bytes:
                data = http_get(job["pdf_url"])
                expected = job.get("hash")
                if expected:
                    actual = hashlib.sha256(data).hexdigest()
                    if actual != expected:
                        print(f"    ! hash mismatch for {job.get('label')[:50]}: db={expected[:12]} actual={actual[:12]}")
                pdf_bytes_holder["data"] = data
                return data

            if pdf_key and objects.get(pdf_key, 0) <= 0:
                ok, err_msg = ensure_upload(
                    client, pdf_key, content_type=PDF_CONTENT_TYPE,
                    data_loader=load_pdf, cache_control=CACHE_PDF,
                    label=job.get("label") or pdf_key, objects=objects, state=state,
                )
                if err_msg:
                    err += 1
                    report["upload_errors"].append(err_msg)
                    print("    !", err_msg)
                elif ok:
                    up += 1
                    print(f"  > PDF   {pdf_key} ({format_bytes(objects[pdf_key])})")

            preview_key = job.get("preview_key")
            if preview_key and objects.get(preview_key, 0) <= 0:
                def load_preview() -> bytes:
                    # Prefer the existing Supabase preview; fall back to rendering page 1.
                    try:
                        if job.get("preview_url"):
                            return http_get(job["preview_url"])
                    except Exception:  # noqa: BLE001
                        pass
                    data = pdf_bytes_holder.get("data")
                    if data is None and job.get("pdf_url"):
                        data = fetch_pdf_cached({"file_url": job["pdf_url"], "content_hash": job.get("hash") or ""}, pdf_cache)
                    if data is None:
                        raise RuntimeError("no preview and no PDF available")
                    rendered = render_preview_bytes(data)
                    if not rendered:
                        raise RuntimeError("could not render preview")
                    return rendered

                ok, err_msg = ensure_upload(
                    client, preview_key, content_type=job.get("preview_type") or JPG_CONTENT_TYPE,
                    data_loader=load_preview, cache_control=CACHE_PDF,
                    label=job.get("label") or preview_key, objects=objects, state=state,
                )
                if err_msg:
                    err += 1
                    report["upload_errors"].append(err_msg)
                    print("    !", err_msg)
                elif ok:
                    up += 1
                    print(f"  > IMG   {preview_key} ({format_bytes(objects[preview_key])})")
            return up, err

        with ThreadPoolExecutor(max_workers=4) as pool:
            for idx, (up, err) in enumerate(pool.map(upload_job, upload_jobs), 1):
                uploaded_count += up
                error_count += err
                if idx % 10 == 0 or idx == total_jobs:
                    print(f"  ... job {idx}/{total_jobs} (uploaded {uploaded_count}, errors {error_count})", flush=True)
                    STATE_FILE.write_text(json.dumps(state, ensure_ascii=False, indent=1), encoding="utf-8")

        if error_count:
            print(f"\n! {error_count} upload error(s); catalogue not published. Fix and re-run (resumable).")
            report["state"] = "upload-errors"
            REPORT.write_text(json.dumps(report, ensure_ascii=False, indent=1), encoding="utf-8")
            return 1

        # Refresh object list to make sure everything is really there.
        objects = list_r2_objects(client)
        still_missing = []
        for job in upload_jobs:
            for field in ("pdf_key", "preview_key"):
                key = job.get(field)
                if key and objects.get(key, 0) <= 0:
                    still_missing.append(key)
        if still_missing:
            print(f"! {len(still_missing)} expected objects still missing after upload:")
            for key in still_missing[:20]:
                print("   ", key)
            report["state"] = "missing-after-upload"
            report["still_missing"] = still_missing[:100]
            REPORT.write_text(json.dumps(report, ensure_ascii=False, indent=1), encoding="utf-8")
            return 1
        print(f"upload complete: {uploaded_count} new object(s)")
    else:
        print("--skip-uploads: not verifying asset uploads")

    # ---- backup + publish catalogues ---------------------------------------
    stamp = time.strftime("%Y%m%dT%H%M%SZ", time.gmtime())
    backup_dir = BACKUP_DIR / f"migration-{stamp}"
    backup_dir.mkdir(parents=True, exist_ok=True)
    live_papers = r2_get_json(client, "catalog/papers.json")
    live_books = r2_get_json(client, "catalog/books.json")
    (backup_dir / "papers.json").write_text(json.dumps(live_papers, ensure_ascii=False, indent=1), encoding="utf-8")
    (backup_dir / "books.json").write_text(json.dumps(live_books, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"backup of live catalogues saved to {backup_dir}")

    for name, doc in (("papers.json", papers_doc), ("books.json", books_doc)):
        payload = json.dumps(doc, ensure_ascii=False, indent=1).encode("utf-8")
        client.put_object(
            Bucket=BUCKET, Key=f"catalog/{name}", Body=payload,
            ContentType="application/json", CacheControl=CACHE_JSON,
        )
        print(f"published catalog/{name} ({doc['count']} rows, {format_bytes(len(payload))})")

    # ---- optionally repoint the Supabase rows at the R2 URLs ----------------
    if args.repoint_db:
        print("\nrepointing Supabase rows to R2 URLs ...", flush=True)
        paper_url_by_hash: dict[str, tuple[str, str | None]] = {}
        for row in papers_merged:
            h = row.get("content_hash")
            if h and h not in paper_url_by_hash:
                paper_url_by_hash[h] = (row.get("file_url") or "", row.get("preview_url"))
        book_url_by_hash: dict[str, tuple[str, str | None]] = {}
        for row in books_merged:
            h = row.get("content_hash")
            if h and h not in book_url_by_hash:
                book_url_by_hash[h] = (row.get("file_url") or "", row.get("cover_url"))
        new_paper_url_by_db_id: dict[str, tuple[str, str | None]] = {}
        for item in report["papers_added"]:
            pass
        # Build DB-id -> R2 URL from new rows (report has db_id + urls; preview url pattern).
        for item in report["papers_added"]:
            new_paper_url_by_db_id[item["db_id"]] = (
                item["file_url"],
                f"{base_url}/previews/edusocial_{item['hash']}",
            )
        # report hash is truncated to 12 chars; rebuild accurately from catalogue by id.
        paper_by_id = {r.get("id"): r for r in papers_merged}
        for item in report["papers_added"]:
            row = paper_by_id.get(item["id"])
            if row:
                new_paper_url_by_db_id[item["db_id"]] = (row["file_url"], row.get("preview_url"))
        new_book_url_by_db_id: dict[str, tuple[str, str | None]] = {}
        book_by_id = {r.get("id"): r for r in books_merged}
        for item in report["books_added"]:
            row = book_by_id.get(item["id"])
            if row:
                new_book_url_by_db_id[item["db_id"]] = (row["file_url"], row.get("cover_url"))
        nonexam_url_by_db_id: dict[str, str] = {}
        for item in report["nonexam_copies"]:
            if item.get("key"):
                nonexam_url_by_db_id[item["db_id"]] = f"{base_url}/{item['key']}"

        patches: list[tuple[str, str, dict]] = []
        for db_row in db_papers:
            rid = db_row.get("id")
            if rid in new_paper_url_by_db_id:
                url, prev = new_paper_url_by_db_id[rid]
                patches.append(("exam_papers", rid, {"file_url": url, "preview_url": prev}))
            elif rid in nonexam_url_by_db_id:
                patches.append(("exam_papers", rid, {"file_url": nonexam_url_by_db_id[rid]}))
            else:
                h = db_row.get("content_hash") or ""
                if h in paper_url_by_hash:
                    url, prev = paper_url_by_hash[h]
                    patches.append(("exam_papers", rid, {"file_url": url, "preview_url": prev}))
        for db_row in db_books:
            rid = db_row.get("id")
            if rid in new_book_url_by_db_id:
                url, cov = new_book_url_by_db_id[rid]
                patches.append(("library_books", rid, {"file_url": url, "cover_url": cov}))
            elif rid in nonexam_url_by_db_id:
                patches.append(("library_books", rid, {"file_url": nonexam_url_by_db_id[rid]}))
            else:
                h = db_row.get("content_hash") or ""
                if h in book_url_by_hash:
                    url, cov = book_url_by_hash[h]
                    patches.append(("library_books", rid, {"file_url": url, "cover_url": cov}))

        def patch_row(job: tuple[str, str, dict]) -> tuple[bool, str]:
            table, rid, payload = job
            req = urllib.request.Request(
                f"{supa_url}/rest/v1/{table}?id=eq.{urllib.parse.quote(rid)}",
                data=json.dumps(payload).encode("utf-8"),
                method="PATCH",
                headers={
                    "apikey": supa_key,
                    "Authorization": f"Bearer {supa_key}",
                    "Content-Type": "application/json",
                    "Prefer": "return=minimal",
                },
            )
            try:
                with urllib.request.urlopen(req, timeout=60) as resp:
                    if 200 <= resp.status < 300:
                        return True, ""
                    return False, f"{table} {rid}: HTTP {resp.status}"
            except Exception as exc:  # noqa: BLE001
                return False, f"{table} {rid}: {exc}"

        ok_count = 0
        errors: list[str] = []
        with ThreadPoolExecutor(max_workers=8) as pool:
            for ok, err in pool.map(patch_row, patches):
                if ok:
                    ok_count += 1
                elif err:
                    errors.append(err)
        print(f"  patched {ok_count}/{len(patches)} Supabase rows; errors: {len(errors)}")
        for err in errors[:10]:
            print("   !", err)
        report["repoint_db"] = {"patched": ok_count, "total": len(patches), "errors": errors[:50]}

    # ---- optional HTTP verification ----------------------------------------
    if args.verify_http:
        print("\nverifying catalogue URLs over HTTP ...", flush=True)
        urls: list[str] = []
        for row in papers_merged:
            if row.get("file_url"):
                urls.append(row["file_url"])
            if row.get("preview_url"):
                urls.append(row["preview_url"])
        for row in books_merged:
            if row.get("file_url"):
                urls.append(row["file_url"])
            if row.get("cover_url"):
                urls.append(row["cover_url"])
        urls = list(dict.fromkeys(urls))
        bad: list[tuple[str, str]] = []

        def check(url: str) -> tuple[str, bool, str]:
            try:
                req = urllib.request.Request(url, method="HEAD", headers={"User-Agent": "Mozilla/5.0"})
                with urllib.request.urlopen(req, timeout=45) as resp:
                    code = resp.status
                    if code == 200:
                        return url, True, ""
                    return url, False, f"HTTP {code}"
            except Exception as exc:  # noqa: BLE001
                return url, False, str(exc)

        with ThreadPoolExecutor(max_workers=16) as pool:
            for i, (url, ok, err) in enumerate(pool.map(check, urls), 1):
                if not ok:
                    bad.append((url, err))
                if i % 100 == 0 or i == len(urls):
                    print(f"  ... {i}/{len(urls)} checked ({len(bad)} bad)", flush=True)
        report["verify_http"] = {"checked": len(urls), "bad": bad[:100], "bad_count": len(bad)}
        print(f"HTTP verification: {len(urls) - len(bad)}/{len(urls)} OK, {len(bad)} bad")
        for url, err in bad[:10]:
            print("   !", url, "->", err)

    report["state"] = "published"
    report["catalog_urls"] = {
        "papers": f"{base_url}/catalog/papers.json",
        "books": f"{base_url}/catalog/books.json",
    }
    REPORT.write_text(json.dumps(report, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"report: {REPORT}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
