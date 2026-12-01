#!/usr/bin/env python3
"""Reclassify the downloaded epreuves PDFs the way the app filters them.

Taxonomy comes from ``scripts/r2/classify.py`` (the Python mirror of
``src/lib/library-filters.ts``):

  * classes/séries: 6ème … Tle G (a lycée paper carries its série in the class)
  * subjects: canonical OFFICIAL_SUBJECTS, with synonyms merged
    (physique/chimie → PCT, biologie → SVT, communication écrite → Français …)
  * exam type: Probatoire (BAC 1), Baccalauréat, BEPC, CEPD, CAP, Concours …

Layout produced under ``downloads/epreuves-classified``::

    Exams/
      BAC 1ère (Probatoire)/<Série|Toutes séries>/<Subject>/
      BAC (Terminale)/<Série|Toutes séries>/<Subject>/
      BEPC/<Class>/<Subject>/
      CAP|CEPD|Concours|Annales/<Class|Toutes classes>/<Subject>/
    Class Tests/                 # devoirs, compositions, interros, exercices
      <Class>/<Subject>/

A paper that belongs to several classes or subjects is *hard-linked* into each
matching folder, so the tree shows every filter combination without copying
the PDF bytes. Files are moved out of the old country/section tree.
"""

from __future__ import annotations

import argparse
import importlib.util
import json
import os
import sys
from collections import Counter
from pathlib import Path

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")

HERE = Path(__file__).resolve().parent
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


def series_for_cycle(classes: list[str], cycle: str) -> list[str]:
    out: list[str] = []
    for level in classes:
        if level.startswith(cycle + " "):
            out.append(level[len(cycle) + 1:].strip())
    return sorted(set(out))


def exam_dirs(label: str, classes: list[str], subjects: list[str]) -> list[Path]:
    base = NEW_ROOT / "Exams" / label
    if label.startswith("BAC"):
        cycle = "1ère" if "1ère" in label else "Tle"
        series = series_for_cycle(classes, cycle)
        if not series:
            series = ["Toutes séries"]
        return [base / s / subj for s in series for subj in subjects]
    cls_name = classes[0] if classes and classes[0] != "All" else "Toutes classes"
    # CAP/CEPD are already the exam name; don't repeat them as a class folder.
    if cls_name == label:
        return [base / subj for subj in subjects]
    return [base / cls_name / subj for subj in subjects]


def class_test_dirs(classes: list[str], subjects: list[str]) -> list[Path]:
    levels = [c for c in classes if c != "All"] or ["Autre"]
    return [NEW_ROOT / "Class Tests" / lvl / subj for lvl in levels for subj in subjects]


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
        year = cls.detect_year(blob)
        session = cls.detect_session(blob)

        if exam in EXAM_LABELS and kind != "book":
            dests = exam_dirs(EXAM_LABELS[exam], classes, subjects)
            exam_counter[EXAM_LABELS[exam]] += 1
        else:
            dests = class_test_dirs(classes, subjects)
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
            uniq = [NEW_ROOT / "Class Tests" / "Autre" / "Général"]

        primary = uniq[0] / cur.name
        entry = {
            "file": str(primary.relative_to(NEW_ROOT)).replace("\\", "/"),
            "title": title,
            "classes": classes,
            "subjects": subjects,
            "exam_type": exam,
            "kind": kind,
            "year": year,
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
