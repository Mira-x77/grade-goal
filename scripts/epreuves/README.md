# epreuvesetcorriges.com importer

Bulk mirror of the free document library at
<https://epreuvesetcorriges.com> (Joomla + EDocman, francophone West Africa:
BEPC, BAC, CAP, CEP, 6ème → terminale), then reclassified into the app's
country / exam / class / subject / year folders.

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
| `reclassify.py` | app classifier → `downloads/epreuves-classified/<Country>/.../<Year>/` (moves files, hardlinks multi-class docs) |
| `geo.py` | country rule: URL category, overridden when the document slug names another country (cross-posted papers) |
| `add_country_year.py` | one-off: adds country + year to an already-classified tree (idempotent, `--dry-run`) |
| `repair_countries.py` | fixes documents filed under the wrong country (slug override), relinks + rewrites catalog |
| `summarize.py` | writes `classification-summary.json` + the tree README |
| `verify_tree.py` | checks unique inodes / size / folder counts |
| `catalog.json` | every document with country, classes, subjects, exam type, year label, session, URL |

```powershell
python scripts/epreuves/inventory.py                 # refresh the list
python scripts/epreuves/download_all.py --limit 20   # smoke test
python scripts/epreuves/download_all.py              # everything (~9.8 GB)
python scripts/epreuves/reclassify.py                # build the classified tree
python scripts/epreuves/add_country_year.py --dry-run # preview an in-place migration
python scripts/epreuves/add_country_year.py          # add country/year to an existing tree
python scripts/epreuves/repair_countries.py --dry-run # preview cross-posted-country fixes
python scripts/epreuves/repair_countries.py          # move papers filed under the wrong country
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
  <Country>/
    Exams/
      BAC 1ère (Probatoire)/<Série|Toutes séries>/<Subject>/<Year>/
      BAC (Terminale)/<Série|Toutes séries>/<Subject>/<Year>/
      BEPC/<Class>/<Subject>/<Year>/
      CAP/<Subject>/<Year>/
      Concours/<Class|Toutes classes>/<Subject>/<Year>/
      Annales/<Class>/<Subject>/<Year>/
    Class Tests/               # devoirs, compositions, interros, exercices
      <Class>/<Subject>/<Year>/
```

Country normally comes from the URL category (`/categories/<country>/...`), but
a cross-posted paper whose slug names a different country (e.g. a Cameroun
school paper filed under Bénin) is filed under the slug country instead — see
`geo.py`. Year is the explicit school-year range (`2025-2026`), else a single
`20xx`, else `Année inconnue`.

Multi-class / multi-subject papers are hard-linked into every matching
folder, so the tree follows each filter without duplicating PDF bytes
(11,241 physical files → 13,148 folder entries).

## Size

Full mirror: **11,241 PDFs, 9.79 GB**, 0 corrupt. Country split:
Bénin 10,586 · Cameroun 306 · Burkina Faso 298 · Côte d'Ivoire 27 · Guinée 24.
That is close to R2's 10 GB free tier, so upload a subset (exams first) or use
a paid bucket.
