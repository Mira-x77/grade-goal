#!/usr/bin/env python3
"""Classify epreuves inventory into country/section/level folders."""

import json
from pathlib import Path

INVENTORY = Path("scripts/epreuves/inventory.json")
OUTPUT = Path("scripts/epreuves/classification.json")

with open(INVENTORY, encoding="utf8") as f:
    data = json.load(f)

classifications = {}
for item in data:
    url = item.get("url", "")
    base = "https://epreuvesetcorriges.com"
    if url.startswith(base):
        rel = url[len(base):]
    else:
        rel = url
    parts = rel.strip("/").split("/")

    if len(parts) >= 4 and parts[0] == "categories":
        country = parts[1].replace("-", " ")  # benin -> benin, burkina-faso -> burkina faso
        section = parts[2]  # college, examens, primaire
        level = parts[3] if len(parts) > 3 else "unknown"

        # Normalize country names
        country_map = {
            "benin": "Benin",
            "burkina-faso": "Burkina Faso",
            "cameroun": "Cameroon",
            "cote-d-ivoire": "Côte d'Ivoire",
            "guinee": "Guinea",
        }
        country = country_map.get(country, country.title())

        # Create folder path
        folder = f"{country}/{section}/{level}"

        # Create classification key
        key = f"{country}|{section}|{level}"
        if key not in classifications:
            classifications[key] = {
                "country": country,
                "section": section,
                "level": level,
                "folder": folder,
                "entries": [],
            }
        classifications[key]["entries"].append(
            {"url": item.get("url", ""), "title": item.get("title", "")}
        )

# Print summary
print("Classification summary:")
for key in sorted(classifications.keys()):
    c = classifications[key]
    print(
        f"  {c['country']:15} {c['section']:12} {c['level']:10} {len(c['entries'])} entries | folder: {c['folder']}"
    )
total = sum(len(v["entries"]) for v in classifications.values())
print(f"\nTotal classified: {total}")
print(f"Number of categories: {len(classifications)}")

# Save classification
with open(OUTPUT, "w", encoding="utf8") as f:
    json.dump(classifications, f, ensure_ascii=False, indent=2)
print(f"\nSaved classification to {OUTPUT}")