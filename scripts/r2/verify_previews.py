#!/usr/bin/env python3
"""Check that every R2 catalogue thumbnail matches its PDF's first page.

For each unique PDF (grouped by content_hash) the live R2 PDF is rendered at
page 1 and matched against the catalogue preview with ORB keypoints +
RANSAC homography. Genuine thumbnails of the same page score hundreds of
inliers; a wrong screenshot scores single digits. Low scores are flagged for
review/regeneration (see fix_previews.py).

Usage:
  python scripts/r2/verify_previews.py                 # full papers audit
  python scripts/r2/verify_previews.py --books         # book covers instead
  python scripts/r2/verify_previews.py --ids edu-p-864,edu-p-895 --threshold 50
  python scripts/r2/verify_previews.py --out report.json --workers 6

The report is rewritten after every item so an interrupted run can resume
(pass the same --out again; finished ids are reused unless --fresh is set).
"""

from __future__ import annotations

import argparse
import concurrent.futures
import io
import json
import os
import statistics
import sys
import urllib.request
from pathlib import Path

import cv2
import numpy as np
import pymupdf

HERE = Path(__file__).resolve().parent


def load_env(path: Path) -> None:
    if not path.exists():
        return
    for line in path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        os.environ.setdefault(key.strip(), value.strip().strip('"').strip("'"))


def fetch(url: str, timeout: int = 120) -> bytes:
    req = urllib.request.Request(url, headers={"User-Agent": "gostudy-preview-verify/1.0"})
    with urllib.request.urlopen(req, timeout=timeout) as response:
        return response.read()


def orb_score(pdf_bytes: bytes, preview_bytes: bytes) -> dict:
    doc = pymupdf.open(stream=pdf_bytes, filetype="pdf")
    try:
        if doc.page_count == 0:
            raise ValueError("PDF has no pages")
        page = doc.load_page(0)
        zoom = 900 / page.rect.width if page.rect.width else 1.5
        pix = page.get_pixmap(
            matrix=pymupdf.Matrix(zoom, zoom), colorspace=pymupdf.csRGB, alpha=False
        )
        page_img = np.frombuffer(pix.samples, dtype=np.uint8).reshape(pix.height, pix.width, pix.n)
        gray = cv2.cvtColor(
            page_img, cv2.COLOR_RGBA2GRAY if pix.n == 4 else cv2.COLOR_RGB2GRAY
        )
    finally:
        doc.close()

    thumb = cv2.imdecode(np.frombuffer(preview_bytes, np.uint8), cv2.IMREAD_GRAYSCALE)
    if thumb is None:
        raise ValueError("preview is not a readable image")

    orb = cv2.ORB_create(nfeatures=1500)
    kp_page, des_page = orb.detectAndCompute(gray, None)
    kp_thumb, des_thumb = orb.detectAndCompute(thumb, None)
    if des_page is None or des_thumb is None:
        return {"kp_pdf": len(kp_page or []), "kp_prev": len(kp_thumb or []),
                "good": 0, "inliers": 0, "ratio": 0.0}

    matcher = cv2.BFMatcher(cv2.NORM_HAMMING, crossCheck=True)
    matches = sorted(matcher.match(des_page, des_thumb), key=lambda m: m.distance)
    good = [m for m in matches if m.distance < 60]
    inliers = 0
    if len(good) >= 4:
        src = np.float32([kp_page[m.queryIdx].pt for m in good]).reshape(-1, 1, 2)
        dst = np.float32([kp_thumb[m.trainIdx].pt for m in good]).reshape(-1, 1, 2)
        homography, mask = cv2.findHomography(src, dst, cv2.RANSAC, 5.0)
        if homography is not None and mask is not None:
            inliers = int(mask.sum())
    ratio = len(good) / max(1, min(len(kp_page), len(kp_thumb)))
    return {"kp_pdf": len(kp_page), "kp_prev": len(kp_thumb),
            "good": len(good), "inliers": inliers, "ratio": round(ratio, 4)}


def check(row: dict) -> dict:
    try:
        pdf_bytes = fetch(row["file_url"])
        preview_bytes = fetch(row["cover_url"] if "cover_url" in row else row["preview_url"])
        score = orb_score(pdf_bytes, preview_bytes)
        return {"id": row["id"], "title": row["title"],
                "hash": (row.get("content_hash") or "")[:24],
                "preview_url": row.get("cover_url") or row.get("preview_url"),
                "file_url": row["file_url"], **score}
    except Exception as exc:  # noqa: BLE001
        return {"id": row["id"], "title": row.get("title", ""), "error": repr(exc)}


def main() -> None:
    try:
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    except Exception:  # noqa: BLE001
        pass
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--books", action="store_true", help="audit catalog/books.json covers")
    parser.add_argument("--ids", help="comma-separated ids to check (default: all)")
    parser.add_argument("--ids-file", help="JSON file with ids or scan rows")
    parser.add_argument("--out", default="preview-orb.json", help="report path to write/resume")
    parser.add_argument("--threshold", type=int, default=50, help="flag below this many inliers")
    parser.add_argument("--workers", type=int, default=6)
    parser.add_argument("--fresh", action="store_true", help="ignore existing --out")
    args = parser.parse_args()

    load_env(HERE / ".env")
    base = (os.environ.get("R2_PUBLIC_URL") or "").rstrip("/")
    if not base:
        sys.exit("missing R2_PUBLIC_URL (scripts/r2/.env)")

    kind = "books" if args.books else "papers"
    rows = json.loads(fetch(f"{base}/catalog/{kind}.json"))[kind]

    wanted: set[str] | None = None
    wanted_raw = []
    if args.ids:
        wanted_raw += [part.strip() for part in args.ids.split(",") if part.strip()]
    if args.ids_file:
        payload = json.loads(Path(args.ids_file).read_text(encoding="utf-8-sig"))
        for item in payload:
            wanted_raw.append(item["id"] if isinstance(item, dict) else item)
    if wanted_raw:
        wanted = set(wanted_raw)

    # one check per content_hash (rows with identical PDFs share a preview)
    unique: dict[str, dict] = {}
    for row in rows:
        if wanted is not None and row["id"] not in wanted:
            continue
        unique.setdefault(row.get("content_hash") or row["id"], row)
    items = list(unique.values())

    out_path = Path(args.out)
    done: dict[str, dict] = {}
    if out_path.exists() and not args.fresh:
        for entry in json.loads(out_path.read_text(encoding="utf-8")):
            done[entry["id"]] = entry
    pending = [row for row in items if row["id"] not in done]

    # When auditing a subset, recheck the freshly regenerated ones even if a
    # previous report has a stale score.
    if wanted is not None:
        pending = list(items)

    failures: dict[str, dict] = {}
    print(f"{kind}: {len(items)} unique PDFs | {len(pending)} to check", flush=True)

    with concurrent.futures.ThreadPoolExecutor(max_workers=args.workers) as pool:
        for index, result in enumerate(pool.map(check, pending), 1):
            if "error" in result:
                failures[result["id"]] = result
            else:
                done[result["id"]] = result
            out_path.write_text(
                json.dumps(list(done.values()), ensure_ascii=False, indent=1), encoding="utf-8"
            )
            if index % 25 == 0 or index == len(pending):
                print(f"{index}/{len(pending)}", flush=True)

    results = list(done.values())
    scored = [r for r in results if "inliers" in r]
    if scored:
        values = sorted(scored, key=lambda r: r["inliers"])
        print(
            "inliers min/median/max:",
            values[0]["inliers"],
            statistics.median(r["inliers"] for r in values),
            values[-1]["inliers"],
        )
        flagged = [r for r in values if r["inliers"] < args.threshold]
        print(f"flagged below {args.threshold} inliers: {len(flagged)}")
        for r in flagged:
            print(f"  {r['inliers']:5d} inl {r['good']:5d} good {r['ratio']:.3f} {r['id']} {r['title'][:65]}")
        print("complete!", flush=True)
        if flagged:
            print("ids: " + ",".join(r["id"] for r in flagged))
    for failure in failures.values():
        print("ERR", failure["id"], failure["error"])


if __name__ == "__main__":
    main()
    # PyMuPDF + OpenCV can raise an access violation while Windows tears down
    # the interpreter after the report is written; exit cleanly instead.
    sys.stdout.flush()
    sys.stderr.flush()
    os._exit(0)
