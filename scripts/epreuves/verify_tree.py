#!/usr/bin/env python3
"""Sanity-check the classified epreuves tree (country → exam/class → subject → year)."""

from __future__ import annotations

import sys
from collections import Counter
from pathlib import Path

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")

ROOT = Path("downloads/epreuves-classified")


def main() -> int:
    if not ROOT.exists():
        print(f"missing tree: {ROOT}", file=sys.stderr)
        return 1

    files = list(ROOT.rglob("*.pdf"))
    inodes = {(f.stat().st_dev, f.stat().st_ino): f.stat().st_size for f in files}
    print(f"logical pdf entries: {len(files)}")
    print(f"unique physical files: {len(inodes)}")
    print(f"physical size: {sum(inodes.values()) / 1e9:.2f} GB")

    countries = [p for p in sorted(ROOT.iterdir()) if p.is_dir()]
    print("\nCountries:")
    for d in countries:
        print(f"  {d.name:20} {len(list(d.rglob('*.pdf')))}")

    if not countries:
        return 0

    print("\nGroups:")
    for country in countries:
        for group in ("Exams", "Class Tests"):
            g = country / group
            if g.exists():
                print(f"  {country.name}/{group:12} {len(list(g.rglob('*.pdf')))}")

    print("\nExam groups in the largest country:")
    biggest = max(countries, key=lambda d: len(list(d.rglob("*.pdf"))))
    exams = biggest / "Exams"
    if exams.exists():
        for d in sorted(exams.iterdir()):
            if d.is_dir():
                print(f"  {d.name:28} {len(list(d.rglob('*.pdf')))}")

    print("\nYear folders (top 12):")
    years = Counter(f.parent.name for f in files)
    for name, count in years.most_common(12):
        print(f"  {name:18} {count}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
