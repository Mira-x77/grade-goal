import re
from pathlib import Path

ROOT = Path("downloads/epreuves-et-corriges")
MAX_STEM = 110


def truncate(stem: str) -> str:
    if len(stem) <= MAX_STEM:
        return stem
    m = re.match(r"^(\d+)-", stem)
    if m:
        head = m.group(1) + "-"
        return head + stem[len(head):][: MAX_STEM - len(head)].rstrip("-")
    return stem[:MAX_STEM].rstrip("-")


removed = renamed = kept = 0
for f in ROOT.rglob("*.pdf"):
    stem = f.stem
    if len(stem) <= MAX_STEM:
        continue
    short = truncate(stem)
    target = f.with_name(short + ".pdf")
    if target.exists():
        f.unlink()
        removed += 1
    else:
        f.rename(target)
        renamed += 1
    kept += 1

print(f"long-named files processed={kept} removed_dupes={removed} renamed={renamed}")

# final tally
total = 0
size = 0
bad = 0
for f in ROOT.rglob("*.pdf"):
    total += 1
    size += f.stat().st_size
    with f.open("rb") as fh:
        if fh.read(5) != b"%PDF-":
            bad += 1
print(f"total_pdfs={total} size_gb={size/1e9:.2f} non_pdf={bad}")
