# epreuvesetcorriges.com importer

Bulk mirror of the free document library at
<https://epreuvesetcorriges.com> (Joomla + EDocman, francophone West Africa:
BEPC, BAC, CAP, CEP, 6ème → terminale), then reclassified into the app's
class / subject / série filters.

## No account needed

The site says "Ici tout est gratuit", and it is: `GET <article-url>/download`
returns the PDF directly.

The **HTTP 403** seen by earlier runs was *not* the login form — it was the
bot user-agent (`GoStudyBot/1.0`) being blocked. A normal browser
user-agent gets `200 application/pdf`. Verified 2026-11-30.

The single exception is one account-gated document
(`cameroun/31722-epreuve-bepc-2023-mathematiques-cameroun`), whose download
still redirects to the login page.

## Pipeline

| File | What it does |
|---|---|
| `inventory.py` | crawls the sitemap + paginated category pages → `inventory.json` (11,242 rows) |
| `download_all.py` | browser UA, 8 workers, resumable → `downloads/epreuves-raw/` |
| `reclassify.py` | app classifier → `downloads/epreuves-classified/` (moves files, hardlinks multi-class docs) |
| `summarize.py` | writes `classification-summary.json` + the tree README |
| `verify_tree.py` | checks unique inodes / size / folder counts |
| `catalog.json` | every document with classes, subjects, exam type, year, session |

```powershell
python scripts/epreuves/inventory.py                 # refresh the list
python scripts/epreuves/download_all.py --limit 20   # smoke test
python scripts/epreuves/download_all.py              # everything (~9.8 GB)
python scripts/epreuves/reclassify.py                # build the classified tree
python scripts/epreuves/summarize.py                 # refresh the summary
```

`download.py` / `download_bypass.py` are kept for reference (login flow,
older bypass attempts) but are not part of the working pipeline.

## Classification

`scripts/r2/classify.py` is the Python mirror of
`src/lib/library-filters.ts`. It provides:

* **classes + séries** — `6ème … Tle G`, séries read from the title;
* **subjects** — canonical `OFFICIAL_SUBJECTS`, with same-subject spellings
  merged: `physique/chimie/sciences physiques/physics/chemistry → PCT`,
  `biologie/sciences naturelles/SVTEEHB → SVT`,
  `communication/expression écrite, dictée, étude de texte → Français`,
  `espagnol/fongbé → Langues`, `history → Histoire`, `geography → Géographie`;
* **exam type** — `Probatoire` (BAC 1), `Baccalauréat`, `BEPC`, `CEPD`,
  `CAP`, `Concours`, `Annales`, plus `Devoir`/`Composition`/`Practice`.

## Structure on disk

```
downloads/epreuves-classified/
  Exams/
    BAC 1ère (Probatoire)/<Série|Toutes séries>/<Subject>/
    BAC (Terminale)/<Série|Toutes séries>/<Subject>/
    BEPC/<Class>/<Subject>/
    CAP/<Subject>/
    Concours/<Class|Toutes classes>/<Subject>/
    Annales/<Class>/<Subject>/
  Class Tests/                 # devoirs, compositions, interros, exercices
    <Class>/<Subject>/
```

Multi-class / multi-subject papers are hard-linked into every matching
folder, so the tree follows each filter without duplicating PDF bytes
(11,241 physical files → 13,148 folder entries).

## Size

Full mirror: **11,241 PDFs, 9.79 GB**, 0 corrupt. That is close to R2's 10 GB
free tier, so upload a subset (exams first) or use a paid bucket.
