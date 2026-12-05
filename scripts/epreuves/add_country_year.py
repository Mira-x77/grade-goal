#!/usr/bin/env python3
"""Add country and year to the already-classified epreuves tree.

Input tree (built by reclassify.py)::

    <root>/Exams/<Exam>/<Série|Class>/<Subject>/<file>.pdf
    <root>/Class Tests/<Class>/<Subject>/<file>.pdf

Output tree::

    <root>/<Country>/Exams/<Exam>/<Série|Class>/<Subject>/<Year>/<file>.pdf
    <root>/<Country>/Class Tests/<Class>/<Subject>/<Year>/<file>.pdf

Country normally comes from the source URL (``/categories/<country>/...``), but
a cross-posted paper whose slug names a different country is filed under that
country instead (see ``geo.py``). Year is read from the document title/slug:

  * ``2025-2026`` and ``2025/2026`` become ``2025-2026``
  * a single ``20xx`` becomes ``20xx``
  * no year becomes ``Année inconnue``

Every physical PDF is moved once; documents that belong to several classes or
subjects keep their hardlinks, so disk usage does not grow.
"""

from __future__ import annotations

import argparse
import importlib.util
import json
import os
import re
import shutil
import sys
from collections import Counter
from pathlib import Path

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import geo  # noqa: E402

ROOT = HERE.parents[1]
NEW_ROOT = ROOT / "downloads" / "epreuves-classified"
CATALOG = NEW_ROOT / "catalog.json"
INVENTORY = HERE / "inventory.json"

COUNTRY_LABELS = geo.COUNTRY_LABELS


def load_module(name: str, path: Path):
    spec = importlib.util.spec_from_file_location(name, path)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


dl = load_module("dl", HERE / "download_all.py")


def country_from_url(url: str) -> str:
    return geo.country_for_doc(url)


def year_label(text: str) -> tuple[str, int | None, int | None]:
    """Return (folder label, start year, end year) from a title/slug."""
    m = re.search(r"\b(20\d{2})\s*[-/]\s*(20\d{2})\b", text)
    if m:
        return f"{m.group(1)}-{m.group(2)}", int(m.group(1)), int(m.group(2))
    years = [int(y) for y in re.findall(r"\b(20\d{2})\b", text)]
    if years:
        return str(max(years)), max(years), max(years)
    return "Année inconnue", None, None


def with_year(rel: str, year: str) -> str:
    parts = rel.replace("\\", "/").split("/")
    return "/".join(parts[:-1] + [year, parts[-1]])


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--dry-run", action="store_true")
    args = ap.parse_args()

    if not CATALOG.exists():
        print(f"missing catalog: {CATALOG}", file=sys.stderr)
        return 1

    inventory = json.loads(INVENTORY.read_text(encoding="utf-8"))
    by_slug: dict[str, dict] = {}
    by_id: dict[str, dict] = {}
    for row in inventory:
        url = (row.get("url") or "").strip()
        if not url.startswith(dl.BASE):
            continue
        by_slug[dl.safe_slug(url)] = row
        m = re.match(r"^(\d+)-", url.rstrip("/").rsplit("/", 1)[-1])
        if m:
            by_id[m.group(1)] = row

    catalog = json.loads(CATALOG.read_text(encoding="utf-8"))
    docs = catalog["documents"]

    moved = linked = missing = unmatched = 0
    country_counter: Counter = Counter()
    year_counter: Counter = Counter()
    new_docs: list[dict] = []

    for i, doc in enumerate(docs, 1):
        old_paths = doc.get("paths") or [doc.get("file")]
        old_paths = [p for p in old_paths if p]
        if not old_paths:
            continue

        # Already migrated: country prefix + year folder present.
        country = doc.get("country")
        ylabel = doc.get("year_label")
        if country and ylabel and all(
            p.startswith(country + "/") and p.split("/")[-2] == ylabel
            for p in old_paths
        ):
            new_docs.append(doc)
            country_counter[country] += 1
            year_counter[ylabel] += 1
            continue

        # Identify the source document from its filename.
        stem = Path(old_paths[0]).stem
        row = by_slug.get(stem)
        if row is None:
            m = re.match(r"^(\d+)-", stem)
            if m:
                row = by_id.get(m.group(1))
        if row is None:
            unmatched += 1
            country = "Inconnu"
            url = ""
        else:
            country = country_from_url(row.get("url", ""))
            url = row.get("url", "")

        ylabel, ystart, yend = year_label(f"{doc.get('title', '')} {stem}")

        old_primary = NEW_ROOT / old_paths[0]
        existing_old = next((NEW_ROOT / p for p in old_paths if (NEW_ROOT / p).exists()), None)
        source = old_primary if old_primary.exists() else existing_old

        new_paths = [f"{country}/{with_year(p, ylabel)}" for p in old_paths]
        # de-duplicate, preserve order
        seen: set[str] = set()
        new_paths = [p for p in new_paths if not (p.lower() in seen or seen.add(p.lower()))]

        entry = {
            **doc,
            "country": country,
            "url": url,
            "year": yend,
            "year_start": ystart,
            "year_end": yend,
            "year_label": ylabel,
            "file": new_paths[0],
            "paths": new_paths,
        }
        new_docs.append(entry)
        country_counter[country] += 1
        year_counter[ylabel] += 1

        if args.dry_run:
            continue
        if source is None:
            missing += 1
            continue

        primary = NEW_ROOT / new_paths[0]
        primary.parent.mkdir(parents=True, exist_ok=True)
        if primary.exists():
            # Same document already there (e.g. a resumed run): keep it.
            if source != primary:
                try:
                    source.unlink()
                except OSError:
                    pass
        else:
            os.replace(source, primary)
            moved += 1

        for rel in new_paths[1:]:
            target = NEW_ROOT / rel
            target.parent.mkdir(parents=True, exist_ok=True)
            if target.exists():
                continue
            try:
                os.link(primary, target)
                linked += 1
            except OSError:
                shutil.copy2(primary, target)
                linked += 1

        if i % 500 == 0:
            print(f"  [{i}/{len(docs)}] moved={moved} links={linked} missing={missing}", flush=True)

    if args.dry_run:
        print(f"\n(dry run) docs={len(new_docs)} missing_source={missing} unmatched={unmatched}")
        print("\nCOUNTRIES")
        for k, v in country_counter.most_common():
            print(f"  {k:18} {v}")
        print("\nYEARS")
        for k, v in year_counter.most_common():
            print(f"  {k:18} {v}")
        return 0

    # Remove the old top-level buckets once they are empty.
    for old_top in ("Exams", "Class Tests"):
        top = NEW_ROOT / old_top
        if not top.exists():
            continue
        for p in sorted(top.rglob("*"), key=lambda x: len(x.parts), reverse=True):
            if p.is_dir():
                try:
                    p.rmdir()
                except OSError:
                    pass
        try:
            top.rmdir()
        except OSError:
            pass

    catalog.update({
        "layout": "<Country>/{Exams|Class Tests}/.../<Subject>/<Year>/<file>.pdf",
        "country": "URL category, overridden when the slug names another country (geo.py)",
        "year": "explicit school year range, else single 20xx, else 'Année inconnue'",
        "count": len(new_docs),
        "documents": new_docs,
    })
    CATALOG.write_text(json.dumps(catalog, ensure_ascii=False, indent=1), encoding="utf-8")
    shutil.copyfile(CATALOG, HERE / "catalog.json")

    print(f"\ndocs={len(new_docs)} moved={moved} links={linked} missing_source={missing} unmatched={unmatched}")
    print("\nCOUNTRIES")
    for k, v in country_counter.most_common():
        print(f"  {k:18} {v}")
    print("\nYEARS")
    for k, v in year_counter.most_common():
        print(f"  {k:18} {v}")
    print(f"\ncatalog: {CATALOG}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
