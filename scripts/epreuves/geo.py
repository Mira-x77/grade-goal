"""Country resolution for the epreuves mirror.

Country normally comes from the source URL category
(``/categories/<country>/...``), but a few papers are cross-posted into the
wrong category. When the *document slug* names exactly one known country and
that country differs from the category, the slug wins — e.g. a Cameroun school
paper filed under Bénin, or a Côte d'Ivoire BAC paper filed under Bénin.

Only the slug (the last URL segment) is consulted, never the free-text title:
titles sometimes name a country as a *topic* ("la géographie du Cameroun"),
which must not move a Bénin paper out of Bénin.
"""

from __future__ import annotations

import re
import unicodedata

COUNTRY_LABELS = {
    "benin": "Bénin",
    "burkina-faso": "Burkina Faso",
    "cameroun": "Cameroun",
    "cote-d-ivoire": "Côte d'Ivoire",
    "guinee": "Guinée",
    "mali": "Mali",
    "niger": "Niger",
    "senegal": "Sénégal",
    "togo": "Togo",
}

# Canonical country -> regex matched against an accent-folded, lower-case slug.
# The slug has "-" / "_" turned into spaces, so "cote-d-ivoire" becomes
# "cote d ivoire".
COUNTRY_PATTERNS: list[tuple[str, str]] = [
    ("Bénin", r"\bbenin\b"),
    ("Burkina Faso", r"\bburkina\b"),
    ("Cameroun", r"\bcameroun\b|\bcameroon\b"),
    ("Côte d'Ivoire", r"\bcote d ivoire\b|\bcote divoire\b|\bivory coast\b"),
    ("Guinée", r"\bguinee\b|\bguinea\b"),
    ("Togo", r"\btogo\b"),
    ("Sénégal", r"\bsenegal\b"),
    ("Mali", r"\bmali\b"),
    ("Niger", r"\bniger\b(?!ia)"),
    ("Gabon", r"\bgabon\b"),
    ("Congo", r"\bcongo\b"),
    ("Tchad", r"\btchad\b"),
]


def _fold(text: str) -> str:
    s = unicodedata.normalize("NFD", text or "")
    s = "".join(c for c in s if unicodedata.category(c) != "Mn")
    return s.lower()


def slug_of(url: str) -> str:
    """Last URL segment, hyphens/underscores turned into spaces."""
    last = url.rstrip("/").rsplit("/", 1)[-1]
    return last.replace("-", " ").replace("_", " ")


def countries_in(text: str) -> list[str]:
    folded = _fold(text)
    return [label for label, pat in COUNTRY_PATTERNS if re.search(pat, folded)]


def country_from_url(url: str) -> str:
    parts = url.split("/categories/", 1)
    if len(parts) < 2:
        return "Inconnu"
    raw = parts[1].split("/", 1)[0].strip().lower()
    if raw in COUNTRY_LABELS:
        return COUNTRY_LABELS[raw]
    return re.sub(r"[-_]+", " ", raw).strip().title() or "Inconnu"


def country_for_doc(url: str, title: str = "") -> str:
    """Best country for a document.

    Start from the URL category; if the slug names exactly one *other* known
    country, trust the slug instead. ``title`` is accepted for callers that
    have it but is deliberately not used (topic-mention false positives).
    """
    base = country_from_url(url)
    other = {c for c in countries_in(slug_of(url)) if c != base}
    if len(other) == 1:
        return other.pop()
    return base
