import json
from collections import defaultdict
from pathlib import Path

ROOT = Path("downloads/epreuves-et-corriges")
rows = []
agg = defaultdict(lambda: [0, 0])

for f in ROOT.rglob("*.pdf"):
    rel = f.relative_to(ROOT)
    parts = rel.parts
    country = parts[0]
    section = parts[1] if len(parts) > 2 else ""
    size = f.stat().st_size
    agg[(country, section)][0] += 1
    agg[(country, section)][1] += size
    rows.append({"path": str(rel).replace("\\", "/"), "bytes": size})

rows.sort(key=lambda r: r["path"])
manifest = {
    "source": "https://epreuvesetcorriges.com",
    "downloaded_at": "2026-11-30",
    "total_files": len(rows),
    "total_bytes": sum(r["bytes"] for r in rows),
    "files": rows,
}
Path("downloads/epreuves-et-corriges/manifest.json").write_text(
    json.dumps(manifest, indent=1), encoding="utf-8"
)

print(f"{'country':<16}{'section':<12}{'files':>7}{'size':>12}")
for (c, s), (n, b) in sorted(agg.items()):
    print(f"{c:<16}{s:<12}{n:>7}{b/1e9:>10.2f} GB")
print(f"\nTOTAL {len(rows)} files, {manifest['total_bytes']/1e9:.2f} GB")
