import json, re, sys, unicodedata
from collections import Counter
from pathlib import Path

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")

rows = json.loads(Path("scripts/epreuves/inventory.json").read_text(encoding="utf-8"))

def norm(s):
    s = unicodedata.normalize("NFD", s or "")
    s = "".join(c for c in s if unicodedata.category(c) != "Mn")
    return s.lower()

pats = {
    "probatoire": r"\bprobatoire\b",
    "bac": r"\bbac(?:calaureat)?\b",
    "bepc": r"\bbepc\b",
    "cap": r"\bcap\b",
    "cep": r"\bcep\b|\bcepd\b",
    "concours": r"\bconcours\b",
    "composition": r"\bcomposition\b",
    "devoir": r"\bdevoir\b",
    "interro": r"\binterro\b",
    "exercice": r"\bexercice",
    "sequence": r"\bsequence\b",
    "cours": r"\bcours\b",
    "examen": r"\bexamen",
}
c = Counter()
ex = {}
for r in rows:
    t = norm(r.get("title", "") + " " + r.get("url", ""))
    for k, p in pats.items():
        if re.search(p, t):
            c[k] += 1
            ex.setdefault(k, []).append(r.get("title", ""))

for k in pats:
    print(f"{k:12} {c[k]:>6}")
    for e in ex.get(k, [])[:3]:
        print("      ", e[:120])

# bac titles that mention 1ere
print("\n-- bac + 1ere --")
n = 0
for r in rows:
    t = norm(r.get("title", ""))
    if re.search(r"\bbac", t) and re.search(r"\b1ere\b|\bpremiere\b", t):
        print("  ", r.get("title", "")[:120]); n += 1
        if n >= 10: break
print("count", n)
