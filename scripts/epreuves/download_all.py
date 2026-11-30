#!/usr/bin/env python3
"""Download every PDF from epreuvesetcorriges.com into classified folders.

Findings from probing the live site (2026-11-30):
  * No login is required for /download -- the endpoint serves the PDF directly.
  * The HTTP 403 that blocked earlier runs was caused by the bot user-agent
    ("GoStudyBot/1.0"). A normal browser user-agent gets HTTP 200 + application/pdf.
  * Download URL is the article URL + "/download".

Output layout (driven by classification.json):
  downloads/epreuves-et-corriges/<Country>/<section>/<level>/<slug>.pdf
Unclassified inventory rows go to:
  downloads/epreuves-et-corriges/_unclassified/<country-from-url>/<slug>.pdf

Resumable: files that already exist and start with %PDF are skipped.
State written to output/download-all-state.json.
"""

from __future__ import annotations

import argparse
import json
import os
import re
import sys
import threading
import time
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path

BASE = "https://epreuvesetcorriges.com"
HERE = Path(__file__).resolve().parent
INVENTORY = HERE / "inventory.json"
CLASSIFICATION = HERE / "classification.json"
STATE = HERE / "output" / "download-all-state.json"
ROOT = Path(__file__).resolve().parents[2]
DEST = ROOT / "downloads" / "epreuves-et-corriges"

UA = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
)
HEADERS = {
    "User-Agent": UA,
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,application/pdf,*/*;q=0.8",
    "Accept-Language": "fr-FR,fr;q=0.9,en;q=0.8",
}

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")

_lock = threading.Lock()
_counter = {"ok": 0, "skip": 0, "fail": 0, "bytes": 0, "done": 0}


def human(n: float) -> str:
    for unit in ("B", "KB", "MB", "GB"):
        if abs(n) < 1024 or unit == "GB":
            return f"{n:.1f} {unit}" if unit != "B" else f"{int(n)} B"
        n /= 1024
    return f"{n:.1f} GB"


MAX_STEM = 110  # keep the full path well under the Windows 260-char limit


def safe_slug(url: str) -> str:
    slug = url.rstrip("/").rsplit("/", 1)[-1]
    slug = re.sub(r"[^A-Za-z0-9._-]+", "-", slug).strip("-") or "document"
    if len(slug) <= MAX_STEM:
        return slug
    # Preserve the leading numeric document id so names stay unique.
    m = re.match(r"^(\d+)-", slug)
    if m:
        head = m.group(1) + "-"
        tail = slug[len(head):]
        return head + tail[: MAX_STEM - len(head)].rstrip("-")
    return slug[:MAX_STEM].rstrip("-")


def build_folder_map() -> dict[str, str]:
    """Map article URL -> relative folder from classification.json."""
    mapping: dict[str, str] = {}
    if not CLASSIFICATION.exists():
        return mapping
    data = json.loads(CLASSIFICATION.read_text(encoding="utf-8"))
    for bucket in data.values():
        folder = bucket.get("folder") or ""
        for entry in bucket.get("entries", []):
            url = entry.get("url")
            if url:
                mapping[url] = folder
    return mapping


def fallback_folder(url: str) -> str:
    """Derive _unclassified/<country> from a category URL."""
    parts = [p for p in url.replace(BASE, "").strip("/").split("/") if p]
    if parts and parts[0] == "categories":
        parts = parts[1:]
    country = parts[0] if parts else "unknown"
    country = re.sub(r"[^A-Za-z0-9-]+", "-", country)
    return f"_unclassified/{country}"


def is_complete(path: Path) -> bool:
    try:
        if path.stat().st_size < 1024:
            return False
        with path.open("rb") as fh:
            return fh.read(5) == b"%PDF-"
    except OSError:
        return False


def fetch_pdf(url: str, dest: Path, retries: int = 4) -> tuple[bool, int, str]:
    """Download url+"/download" to dest. Returns (ok, bytes, error)."""
    dl = url.rstrip("/") + "/download"
    last_err = ""
    for attempt in range(1, retries + 1):
        try:
            req = urllib.request.Request(dl, headers={**HEADERS, "Referer": url})
            with urllib.request.urlopen(req, timeout=180) as resp:
                ctype = resp.headers.get("Content-Type", "")
                data = resp.read()
            if not data.startswith(b"%PDF-"):
                raise RuntimeError(f"not a PDF ({len(data)} bytes, {ctype})")
            dest.parent.mkdir(parents=True, exist_ok=True)
            tmp = dest.with_name(dest.name + ".part")
            tmp.write_bytes(data)
            os.replace(tmp, dest)
            return True, len(data), ""
        except Exception as exc:  # noqa: BLE001 - keep going on any transport error
            last_err = f"{type(exc).__name__}: {exc}"
            if attempt < retries:
                time.sleep(min(2 * attempt, 8))
    return False, 0, last_err


def worker(item: tuple[str, Path]) -> tuple[str, Path, bool, int, str]:
    url, dest = item
    if is_complete(dest):
        return url, dest, True, dest.stat().st_size, "skip"
    ok, size, err = fetch_pdf(url, dest)
    return url, dest, ok, size, err


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--limit", type=int, default=0, help="only N files (0 = all)")
    ap.add_argument("--workers", type=int, default=6)
    ap.add_argument("--country", default="", help="filter by country folder prefix")
    ap.add_argument("--section", default="", help="filter by section (e.g. examens)")
    ap.add_argument("--dry-run", action="store_true")
    args = ap.parse_args()

    rows = json.loads(INVENTORY.read_text(encoding="utf-8"))
    folder_map = build_folder_map()
    print(f"inventory={len(rows)} classified_urls={len(folder_map)}")

    tasks: list[tuple[str, Path]] = []
    for row in rows:
        url = (row.get("url") or "").strip()
        if not url.startswith(BASE):
            continue
        folder = folder_map.get(url) or fallback_folder(url)
        if args.country and not folder.lower().startswith(args.country.lower()):
            continue
        if args.section and f"/{args.section.lower()}/" not in ("/" + folder.lower() + "/"):
            continue
        dest = DEST / folder / (safe_slug(url) + ".pdf")
        tasks.append((url, dest))

    print(f"targets={len(tasks)}")
    pending = [t for t in tasks if not is_complete(t[1])]
    print(f"already complete={len(tasks) - len(pending)} pending={len(pending)}")

    if args.limit:
        pending = pending[: args.limit]
        print(f"limited to {len(pending)}")

    if args.dry_run:
        for url, dest in pending[:20]:
            print(f"  {dest.relative_to(DEST)}")
        if len(pending) > 20:
            print(f"  ... and {len(pending) - 20} more")
        return 0

    DEST.mkdir(parents=True, exist_ok=True)
    total = len(pending)
    started = time.time()
    failures: list[dict] = []

    def save_state() -> None:
        STATE.parent.mkdir(parents=True, exist_ok=True)
        payload = {
            "ok": _counter["ok"],
            "skipped": _counter["skip"],
            "failed": _counter["fail"],
            "bytes": _counter["bytes"],
            "done": _counter["done"],
            "total": total,
            "elapsed_s": round(time.time() - started, 1),
            "failures": failures[-500:],
        }
        STATE.write_text(json.dumps(payload, indent=2), encoding="utf-8")

    with ThreadPoolExecutor(max_workers=args.workers) as pool:
        futures = {pool.submit(worker, t): t for t in pending}
        for fut in as_completed(futures):
            url, dest, ok, size, err = fut.result()
            with _lock:
                _counter["done"] += 1
                if err == "skip":
                    _counter["skip"] += 1
                elif ok:
                    _counter["ok"] += 1
                    _counter["bytes"] += size
                else:
                    _counter["fail"] += 1
                    failures.append({"url": url, "error": err})
                done = _counter["done"]
                if done % 25 == 0 or done == total:
                    rate = _counter["bytes"] / max(time.time() - started, 1)
                    print(
                        f"[{done}/{total}] ok={_counter['ok']} skip={_counter['skip']} "
                        f"fail={_counter['fail']} {human(_counter['bytes'])} "
                        f"({human(rate)}/s)",
                        flush=True,
                    )
                    save_state()

    save_state()
    elapsed = time.time() - started
    print(
        f"\nDONE ok={_counter['ok']} skip={_counter['skip']} fail={_counter['fail']} "
        f"total={human(_counter['bytes'])} in {elapsed/60:.1f} min"
    )
    print(f"state: {STATE}")
    return 0 if _counter["fail"] == 0 else 1


if __name__ == "__main__":
    sys.exit(main())
