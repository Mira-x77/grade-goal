import os, sys
from collections import Counter
from pathlib import Path

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")

ROOT = Path("downloads/epreuves-classified")
OLD = Path("downloads/epreuves-et-corriges")
print("old tree exists:", OLD.exists())

files = list(ROOT.rglob("*.pdf"))
inodes = {}
for f in files:
    st = f.stat()
    inodes[(st.st_dev, st.st_ino)] = st.st_size

print(f"logical pdf entries: {len(files)}")
print(f"unique physical files: {len(inodes)}")
print(f"physical size: {sum(inodes.values())/1e9:.2f} GB")

top = Counter()
for f in files:
    rel = f.relative_to(ROOT).parts
    top[rel[0]] += 1
print("\ntop level:", dict(top))

print("\nExams:")
for d in sorted((ROOT / "Exams").iterdir()):
    if d.is_dir():
        n = len(list(d.rglob("*.pdf")))
        print(f"  {d.name:28} {n}")

print("\nClass Tests:")
for d in sorted((ROOT / "Class Tests").iterdir()):
    if d.is_dir():
        n = len(list(d.rglob("*.pdf")))
        print(f"  {d.name:16} {n}")

print("\nSample Class Tests/3ème:")
for d in sorted((ROOT / "Class Tests" / "3ème").iterdir()):
    print(f"  {d.name:16} {len(list(d.glob('*.pdf')))}")

print("\nSample BAC (Terminale):")
base = ROOT / "Exams" / "BAC (Terminale)"
for d in sorted(base.iterdir()):
    print(f"  {d.name:14} {len(list(d.rglob('*.pdf')))}")
