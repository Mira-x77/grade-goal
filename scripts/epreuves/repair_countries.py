#!/usr/bin/env python3
"""Repair documents whose country was taken from the URL category but whose
slug names a different country (cross-posted papers).

Uses ``geo.country_for_doc`` (slug overrides category only when the slug names
exactly one other known country). Moves the physical file, relinks the extra
hardlinks, prunes empty old folders, and rewrites the catalog.

    python scripts/epreuves/repair_countries.py --dry-run
    python scripts/epreuves/repair_countries.py
"""

from __future__ import annotations

import argparse
import json
import os
import shutil
import sys
from collections import Counter
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import geo  # noqa: E402

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")

ROOT = HERE.parents[1]
NEW_ROOT = ROOT / "downloads" / "epreuves-classified"
CATALOG = NEW_ROOT / "catalog.json"


def swap_country(rel: str, new_country: str) -> str:
    parts = rel.replace("\\", "/").split("/")
    parts[0] = new_country
    return "/".join(parts)


def prune_empty(path: Path, stop: Path) -> None:
    """Remove empty directories from ``path`` upward until ``stop``."""
    cur = path
    while cur != stop and stop in cur.parents:
        try:
            cur.rmdir()
        except OSError:
            break
        cur = cur.parent


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--dry-run", action="store_true")
    args = ap.parse_args()

    if not CATALOG.exists():
        print(f"missing catalog: {CATALOG}", file=sys.stderr)
        return 1

    catalog = json.loads(CATALOG.read_text(encoding="utf-8"))
    docs = catalog["documents"]

    changed = skipped = collisions = 0
    moves: Counter = Counter()

    for doc in docs:
        url = (doc.get("url") or "").strip()
        if not url:
            continue
        old_country = doc.get("country") or ""
        new_country = geo.country_for_doc(url)
        if not old_country or old_country == new_country:
            continue

        old_paths = [p for p in (doc.get("paths") or [doc.get("file")]) if p]
        if not old_paths:
            continue
        if not all(p.split("/", 1)[0] == old_country for p in old_paths):
            skipped += 1
            continue

        new_paths = [swap_country(p, new_country) for p in old_paths]
        moves[(old_country, new_country)] += 1
        changed += 1
        print(f"  {old_country:15} -> {new_country:15} {Path(old_paths[0]).name}")

        if args.dry_run:
            continue

        source = next((NEW_ROOT / p for p in old_paths if (NEW_ROOT / p).exists()), None)
        if source is None:
            skipped += 1
            print("    ! missing source file, catalog only")
            doc["country"] = new_country
            doc["file"] = new_paths[0]
            doc["paths"] = new_paths
            continue

        primary = NEW_ROOT / new_paths[0]
        primary.parent.mkdir(parents=True, exist_ok=True)
        if primary.exists() and not os.path.samefile(source, primary):
            collisions += 1
            print(f"    ! target exists, skipped: {new_paths[0]}")
            continue

        os.replace(source, primary)

        # Drop the remaining old hardlinks (the moved source is already gone).
        for p in old_paths:
            old = NEW_ROOT / p
            if old.exists():
                try:
                    old.unlink()
                except OSError:
                    pass

        # Recreate the extra hardlinks under the new country.
        for rel in new_paths[1:]:
            target = NEW_ROOT / rel
            target.parent.mkdir(parents=True, exist_ok=True)
            if target.exists():
                continue
            try:
                os.link(primary, target)
            except OSError:
                shutil.copy2(primary, target)

        # Prune the now-empty old folders (subject/class/...) but keep the
        # country root itself, since other documents still live there.
        prune_empty((NEW_ROOT / old_paths[0]).parent, NEW_ROOT / old_country)

        doc["country"] = new_country
        doc["file"] = new_paths[0]
        doc["paths"] = new_paths

    print(f"\nchanged={changed} skipped={skipped} collisions={collisions}")
    for (b, f), n in moves.most_common():
        print(f"  {b:15} -> {f:15} {n}")

    if args.dry_run or changed == 0:
        return 0

    catalog["count"] = len(docs)
    CATALOG.write_text(json.dumps(catalog, ensure_ascii=False, indent=1), encoding="utf-8")
    shutil.copyfile(CATALOG, HERE / "catalog.json")
    print(f"\ncatalog rewritten: {CATALOG}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
