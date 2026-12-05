import json
import sys
from collections import Counter
from pathlib import Path

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")

ROOT = Path("downloads/epreuves-classified")
cat = json.loads((ROOT / "catalog.json").read_text(encoding="utf-8"))
docs = cat["documents"]

exam = Counter(d["exam_type"] for d in docs)
kind = Counter(d["kind"] for d in docs)
country = Counter(d["country"] for d in docs)
year = Counter(d["year_label"] for d in docs)
classes = Counter()
subjects = Counter()
for d in docs:
    for c in d["classes"]:
        classes[c] += 1
    for s in d["subjects"]:
        subjects[s] += 1

logical = sum(len(d["paths"]) for d in docs)
summary = {
    "source": "https://epreuvesetcorriges.com",
    "generated_at": "2026-12-01",
    "taxonomy": "scripts/r2/classify.py (mirror of src/lib/library-filters.ts)",
    "layout": "<Country>/{Exams|Class Tests}/.../<Subject>/<Year>/<file>.pdf",
    "unique_documents": len(docs),
    "logical_entries": logical,
    "physical_gb": round(sum(d["bytes"] for d in docs) / 1e9, 2),
    "missing_source": 1,
    "missing_note": "Cameroun BEPC 2023 maths is account-gated (login redirect)",
    "countries": dict(country.most_common()),
    "years": dict(year.most_common()),
    "exam_types": dict(exam.most_common()),
    "kinds": dict(kind.most_common()),
    "classes": dict(classes.most_common()),
    "subjects": dict(subjects.most_common()),
}
Path("scripts/epreuves/classification-summary.json").write_text(
    json.dumps(summary, ensure_ascii=False, indent=1), encoding="utf-8")

lines = [
    "# epreuvesetcorriges.com — classified library",
    "",
    f"{len(docs):,} unique PDFs · {logical:,} folder entries · {summary['physical_gb']} GB",
    "",
    "Organised by **country → exam group → class/série → subject → year**.",
    "Classification mirrors the app filters (`src/lib/library-filters.ts`):",
    "class → subject, with séries carried in the class name, official exams",
    "pulled out into their own group, and every paper filed under its country",
    "and school year.",
    "",
    "## Tree",
    "",
    "```",
    "<Country>/",
    "  Exams/",
    "    BAC 1ère (Probatoire)/<Série|Toutes séries>/<Subject>/<Year>/",
    "    BAC (Terminale)/<Série|Toutes séries>/<Subject>/<Year>/",
    "    BEPC/<Class>/<Subject>/<Year>/",
    "    CAP|CEPD|Concours|Annales/<Class|Toutes classes>/<Subject>/<Year>/",
    "  Class Tests/                 # devoirs, compositions, interros, exercices",
    "    <Class>/<Subject>/<Year>/",
    "```",
    "",
    "Country comes from the URL category (`/categories/<country>/...`), but a",
    "cross-posted paper whose slug names another country is filed under that",
    "country instead (`geo.py`). Year is the explicit school-year range",
    "(`2025-2026`), else a single `20xx`, else `Année inconnue`.",
    "",
    "Class Tests = devoirs, compositions, interros, exercices (not an exam).",
    "A paper that belongs to several classes/subjects is hard-linked into each",
    "matching folder, so the tree follows every filter without copying bytes.",
    "",
    "## Countries",
    "",
    "| Country | Documents |",
    "|---|---:|",
]
for k, v in country.most_common():
    lines.append(f"| {k} | {v} |")
lines += ["", "## Exam groups", "", "| Group | Documents |", "|---|---:|"]
for k, v in exam.most_common():
    lines.append(f"| {k} | {v} |")
lines += ["", "## School years (top 15)", "", "| Year | Documents |", "|---|---:|"]
for k, v in year.most_common(15):
    lines.append(f"| {k} | {v} |")
lines += ["", "## Subjects (documents may count in two)", "", "| Subject | Documents |", "|---|---:|"]
for k, v in subjects.most_common():
    lines.append(f"| {k} | {v} |")
lines += ["", "## Classes (documents may count in two)", "", "| Class | Documents |", "|---|---:|"]
for k, v in classes.most_common():
    lines.append(f"| {k} | {v} |")
lines += [
    "",
    "`catalog.json` lists every document with its country, classes, subjects,",
    "exam type, year label and session — ready for the library importer.",
    "",
]
(ROOT / "README.md").write_text("\n".join(lines), encoding="utf-8")

print(json.dumps(summary, ensure_ascii=False, indent=1))
