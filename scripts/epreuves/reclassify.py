#!/usr/bin/env python3
"""Reclassify the downloaded epreuves PDFs the way the app filters them.

Taxonomy comes from ``scripts/r2/classify.py`` (the Python mirror of
``src/lib/library-filters.ts``):

  * classes/séries: 6ème … Tle G (a lycée paper carries its série in the class)
  * subjects: canonical OFFICIAL_SUBJECTS, with synonyms merged
    (physique/chimie → PCT, biologie → SVT, communication écrite → Français …)
  * exam type: Probatoire (BAC 1), Baccalauréat, BEPC, CEPD, CAP, Concours …

Layout produced under ``downloads/epreuves-classified``::

    <Country>/
      Exams/
        BAC 1ère (Probatoire)/<Série|Toutes séries>/<Subject>/<Year>/
        BAC (Terminale)/<Série|Toutes séries>/<Subject>/<Year>/
        BEPC/<Class>/<Subject>/<Year>/
        CAP|CEPD|Concours|Annales/<Class|Toutes classes>/<Subject>/<Year>/
      Class Tests/               # devoirs, compositions, interros, exercices
        <Class>/<Subject>/<Year>/

Country normally comes from the source URL (``/categories/<country>/...``), but
a cross-posted paper whose slug names a different country is filed under that
country instead (see ``geo.py``). Year is the explicit school-year range in the
title (``2025-2026``), else a single ``20xx``, else ``Année inconnue``.

A paper that belongs to several classes or subjects is *hard-linked* into each
matching folder, so the tree shows every filter combination without copying
the PDF bytes. Files are moved out of the raw download tree.
"""

from __future__ import annotations

import argparse
import importlib.util
import json
import os
import re
import sys
from collections import Counter
from pathlib import Path

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import geo  # noqa: E402

ROOT = HERE.parents[1]
INVENTORY = HERE / "inventory.json"
NEW_ROOT = ROOT / "downloads" / "epreuves-classified"
CATALOG = NEW_ROOT / "catalog.json"


def load_module(name: str, path: Path):
    spec = importlib.util.spec_from_file_location(name, path)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


cls = load_module("app_classify", ROOT / "scripts" / "r2" / "classify.py")
dl = load_module("dl", HERE / "download_all.py")

EXAM_LABELS = {
    "Probatoire": "BAC 1ère (Probatoire)",
    "Baccalauréat": "BAC (Terminale)",
    "BEPC": "BEPC",
    "CEPD": "CEPD",
    "CAP": "CAP",
    "Concours": "Concours",
    "Annales": "Annales",
}

COUNTRY_LABELS = geo.COUNTRY_LABELS


def country_from_url(url: str) -> str:
    return geo.country_for_doc(url)


def year_label(text: str) -> str:
    m = re.search(r"\b(20\d{2})\s*[-/]\s*(20\d{2})\b", text)
    if m:
        return f"{m.group(1)}-{m.group(2)}"
    years = [int(y) for y in re.findall(r"\b(20\d{2})\b", text)]
    return str(max(years)) if years else "Année inconnue"


def series_for_cycle(classes: list[str], cycle: str) -> list[str]:
    out: list[str] = []
    for level in classes:
        if level.startswith(cycle + " "):
            out.append(level[len(cycle) + 1:].strip())
    return sorted(set(out))


def exam_dirs(label: str, classes: list[str], subjects: list[str],
              country: str, year: str) -> list[Path]:
    base = NEW_ROOT / country / "Exams" / label
    if label.startswith("BAC"):
        cycle = "1ère" if "1ère" in label else "Tle"
        series = series_for_cycle(classes, cycle)
        if not series:
            series = ["Toutes séries"]
        return [base / s / subj / year for s in series for subj in subjects]
    cls_name = classes[0] if classes and classes[0] != "All" else "Toutes classes"
    # CAP/CEPD are already the exam name; don't repeat them as a class folder.
    if cls_name == label:
        return [base / subj / year for subj in subjects]
    return [base / cls_name / subj / year for subj in subjects]


def class_test_dirs(classes: list[str], subjects: list[str],
                    country: str, year: str) -> list[Path]:
    levels = [c for c in classes if c != "All"] or ["Autre"]
    return [NEW_ROOT / country / "Class Tests" / lvl / subj / year
            for lvl in levels for subj in subjects]


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--limit", type=int, default=0)
    args = ap.parse_args()

    rows = json.loads(INVENTORY.read_text(encoding="utf-8"))
    folder_map = dl.build_folder_map()

    catalog: list[dict] = []
    exam_counter: Counter = Counter()
    class_counter: Counter = Counter()
    subject_counter: Counter = Counter()
    moved = linked = missing = 0

    for i, row in enumerate(rows, 1):
        url = (row.get("url") or "").strip()
        if not url.startswith(dl.BASE):
            continue
        folder = folder_map.get(url) or dl.fallback_folder(url)
        cur = dl.DEST / folder / (dl.safe_slug(url) + ".pdf")
        if not cur.exists():
            missing += 1
            continue

        title = row.get("title") or ""
        slug = url.rstrip("/").rsplit("/", 1)[-1].replace("-", " ")
        blob = f"{title} {slug}"
        classes = cls.detect_classes(blob)
        subjects = cls.detect_subjects(blob) or ["Général"]
        exam = cls.detect_exam_type(blob)
        # A recruitment "concours ... niveau BEPC" is a concours, not the BEPC
        # school exam; detect_exam_type checks BEPC first, so override here.
        if "concours" in cls.norm(blob):
            exam = "Concours"
        kind = cls.detect_kind(title, slug)[0]
        ylabel = year_label(blob)
        ystart = yend = None
        m = re.search(r"\b(20\d{2})\s*[-/]\s*(20\d{2})\b", blob)
        if m:
            ystart, yend = int(m.group(1)), int(m.group(2))
        else:
            years = [int(y) for y in re.findall(r"\b(20\d{2})\b", blob)]
            if years:
                ystart = yend = max(years)
        country = country_from_url(url)
        session = cls.detect_session(blob)

        if exam in EXAM_LABELS and kind != "book":
            dests = exam_dirs(EXAM_LABELS[exam], classes, subjects, country, ylabel)
            exam_counter[EXAM_LABELS[exam]] += 1
        else:
            dests = class_test_dirs(classes, subjects, country, ylabel)
            exam_counter["Class Tests"] += 1

        for level in classes:
            class_counter[level] += 1
        for subj in subjects:
            subject_counter[subj] += 1

        # de-duplicate this document's destinations, keep deterministic order
        uniq: list[Path] = []
        local_seen: set[str] = set()
        for d in dests:
            key = str(d).lower()
            if key not in local_seen:
                local_seen.add(key)
                uniq.append(d)
        if not uniq:
            uniq = [NEW_ROOT / country / "Class Tests" / "Autre" / "Général" / ylabel]

        primary = uniq[0] / cur.name
        entry = {
            "file": str(primary.relative_to(NEW_ROOT)).replace("\\", "/"),
            "title": title,
            "country": country,
            "url": url,
            "classes": classes,
            "subjects": subjects,
            "exam_type": exam,
            "kind": kind,
            "year": yend,
            "year_start": ystart,
            "year_end": yend,
            "year_label": ylabel,
            "session": session,
            "bytes": cur.stat().st_size,
            "paths": [str((d / cur.name).relative_to(NEW_ROOT)).replace("\\", "/") for d in uniq],
        }
        catalog.append(entry)

        if args.dry_run:
            if i % 2000 == 0:
                print(f"  scanned {i}/{len(rows)}")
            continue

        primary.parent.mkdir(parents=True, exist_ok=True)
        if primary.exists():
            if cur.exists():
                try:
                    cur.unlink()
                except OSError:
                    pass
        else:
            os.replace(cur, primary)
            moved += 1
        for d in uniq[1:]:
            target = d / cur.name
            target.parent.mkdir(parents=True, exist_ok=True)
            if not target.exists():
                try:
                    os.link(primary, target)
                    linked += 1
                except OSError:
                    # fall back to a copy if hardlinks are unavailable
                    target.write_bytes(primary.read_bytes())
                    linked += 1

        if i % 1000 == 0:
            print(f"  [{i}/{len(rows)}] moved={moved} linked={linked} missing={missing}", flush=True)

    print(f"\ndocs classified={len(catalog)} moved={moved} hardlinks={linked} missing_source={missing}")
    print("\nEXAM GROUPS")
    for k, v in exam_counter.most_common():
        print(f"  {k:28} {v}")
    print("\nSUBJECTS")
    for k, v in subject_counter.most_common():
        print(f"  {k:16} {v}")

    if args.dry_run:
        print("\n(dry run — nothing moved)")
        return 0

    CATALOG.write_text(json.dumps({
        "source": "https://epreuvesetcorriges.com",
        "generated_at": "2026-12-01",
        "taxonomy": "scripts/r2/classify.py (mirror of src/lib/library-filters.ts)",
        "layout": "<Country>/{Exams|Class Tests}/.../<Subject>/<Year>/<file>.pdf",
        "country": "URL category, overridden when the slug names another country (geo.py)",
        "year": "explicit school year range, else single 20xx, else 'Année inconnue'",
        "count": len(catalog),
        "documents": catalog,
    }, ensure_ascii=False, indent=1), encoding="utf-8")

    # prune now-empty directories from the old tree
    old_root = dl.DEST
    if old_root.exists():
        for p in sorted(old_root.rglob("*"), key=lambda x: len(x.parts), reverse=True):
            if p.is_dir():
                try:
                    p.rmdir()
                except OSError:
                    pass
        try:
            old_root.rmdir()
        except OSError:
            pass

    print(f"\ncatalog: {CATALOG}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
