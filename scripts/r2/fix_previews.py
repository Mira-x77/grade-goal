#!/usr/bin/env python3
"""Regenerate wrong page-1 previews for exam papers stored on R2.

The catalogue thumbnail for a paper is `previews/edusocial_<sha256[:24]>.jpg`,
derived from the PDF's content hash. Some of those objects were created from
the wrong source (or before the PDF was replaced), so the library shows a
screenshot that does not match the paper's first page.

This script re-renders page 1 straight from the live R2 PDF, uploads it under a
new immutable key (`previews/edusocial_<sha256[:24]>_v2.jpg` so CDN caches are
bypassed), and re-points `catalog/papers.json` at it.

Usage:
  # 1. dry run: render + report, upload nothing
  python scripts/r2/fix_previews.py --ids edu-p-864,edu-p-895

  # 2. execute: upload previews and update the catalogue
  python scripts/r2/fix_previews.py --ids edu-p-864,edu-p-895 --execute

  # or read the ids from a JSON file (list of ids, or rows with an "id" key)
  python scripts/r2/fix_previews.py --ids-file wrong.json --execute

Renders with the same geometry as publish.py::make_preview (1000 px wide,
JPEG quality 78), so fixed previews look identical to the good ones.
"""

from __future__ import annotations

import argparse
import io
import json
import os
import sys
import time
import urllib.request
from pathlib import Path

import pymupdf

HERE = Path(__file__).resolve().parent
PREVIEW_WIDTH = 1000
PREVIEW_QUALITY = 78


def load_env(path: Path) -> None:
    if not path.exists():
        return
    for line in path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        key = key.strip()
        value = value.strip().strip('"').strip("'")
        os.environ.setdefault(key, value)


def fetch(url: str, timeout: int = 120) -> bytes:
    req = urllib.request.Request(url, headers={"User-Agent": "gostudy-preview-fix/1.0"})
    with urllib.request.urlopen(req, timeout=timeout) as response:
        return response.read()


def make_client():
    import boto3
    from botocore.config import Config

    account = os.environ.get("R2_ACCOUNT_ID")
    access = os.environ.get("R2_ACCESS_KEY_ID")
    secret = os.environ.get("R2_SECRET_ACCESS_KEY")
    if not all([account, access, secret]):
        sys.exit("missing R2_ACCOUNT_ID / R2_ACCESS_KEY_ID / R2_SECRET_ACCESS_KEY")
    return boto3.client(
        "s3",
        endpoint_url=f"https://{account}.r2.cloudflarestorage.com",
        aws_access_key_id=access,
        aws_secret_access_key=secret,
        region_name="auto",
        config=Config(retries={"max_attempts": 5, "mode": "standard"}),
    )


def render_page_one(pdf_bytes: bytes) -> bytes:
    doc = pymupdf.open(stream=pdf_bytes, filetype="pdf")
    try:
        if doc.page_count == 0:
            raise ValueError("PDF has no pages")
        page = doc.load_page(0)
        zoom = PREVIEW_WIDTH / page.rect.width if page.rect.width else 1.5
        zoom = min(max(zoom, 0.8), 2.5)
        pix = page.get_pixmap(
            matrix=pymupdf.Matrix(zoom, zoom), colorspace=pymupdf.csRGB, alpha=False
        )
        return pix.tobytes("jpeg", jpg_quality=PREVIEW_QUALITY)
    finally:
        doc.close()


def parse_ids(args: argparse.Namespace) -> list[str]:
    ids: list[str] = []
    if args.ids:
        ids.extend(part.strip() for part in args.ids.split(",") if part.strip())
    if args.ids_file:
        payload = json.loads(Path(args.ids_file).read_text(encoding="utf-8-sig"))
        if isinstance(payload, dict):
            payload = (
                payload.get("ids") or payload.get("papers")
                or payload.get("books") or payload.get("rows") or []
            )
        for item in payload:
            if isinstance(item, str):
                ids.append(item)
            elif isinstance(item, dict) and item.get("id"):
                ids.append(item["id"])
    # de-duplicate, keep order
    seen: set[str] = set()
    return [i for i in ids if not (i in seen or seen.add(i))]


def main() -> None:
    try:
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    except Exception:  # noqa: BLE001
        pass
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--books", action="store_true", help="rebuild book covers instead of paper previews")
    parser.add_argument("--ids", help="comma-separated paper ids, e.g. edu-p-864,edu-p-895")
    parser.add_argument("--ids-file", help="JSON file with ids (list or rows)")
    parser.add_argument("--execute", action="store_true", help="upload previews and write the catalogue")
    parser.add_argument("--suffix", default="_v2", help="key suffix for regenerated previews (default: _v2)")
    parser.add_argument("--base-url", help="public R2 base; defaults to R2_PUBLIC_URL")
    args = parser.parse_args()

    load_env(HERE / ".env")
    base = (args.base_url or os.environ.get("R2_PUBLIC_URL") or "").rstrip("/")
    bucket = os.environ.get("R2_BUCKET")
    if not base or not bucket:
        sys.exit("missing R2_PUBLIC_URL / R2_BUCKET (scripts/r2/.env)")

    kind = "books" if args.books else "papers"
    catalog_key = f"catalog/{kind}.json"
    url_field = "cover_url" if args.books else "preview_url"
    preview_dir = "book-covers" if args.books else "previews"

    wanted = parse_ids(args)
    if not wanted:
        sys.exit(f"no {kind} ids given (--ids or --ids-file)")

    catalog = json.loads(fetch(f"{base}/{catalog_key}"))
    rows = catalog.get(kind) or []
    by_id = {row["id"]: row for row in rows}

    missing = [pid for pid in wanted if pid not in by_id]
    if missing:
        sys.exit(f"ids not in catalogue: {', '.join(missing)}")

    # One preview object per content hash; several rows can share it.
    targets: dict[str, list[dict]] = {}
    for pid in wanted:
        row = by_id[pid]
        digest = row.get("content_hash") or ""
        if len(digest) < 24:
            sys.exit(f"{pid} has no usable content_hash")
        targets.setdefault(digest[:24], []).append(row)

    client = make_client() if args.execute else None
    stamp = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
    updated_hashes: dict[str, str] = {}
    failures: list[str] = []

    print(f"{kind}: {len(wanted)} | preview objects to rebuild: {len(targets)}")
    for index, (hash24, group) in enumerate(targets.items(), 1):
        label = group[0]["title"]
        print(f"[{index}/{len(targets)}] {hash24} {label[:70]}", flush=True)
        try:
            pdf_bytes = fetch(group[0]["file_url"])
            preview = render_page_one(pdf_bytes)
        except Exception as exc:  # noqa: BLE001
            failures.append(f"{hash24}: {exc}")
            print(f"    ! render failed: {exc}", flush=True)
            continue
        key = f"{preview_dir}/edusocial_{hash24}{args.suffix}.jpg"
        url = f"{base}/{key}"
        print(f"    {len(pdf_bytes) / 1024:.0f} KB PDF -> {len(preview) / 1024:.0f} KB preview {key}", flush=True)
        if client is None:
            updated_hashes[hash24] = url
            continue
        try:
            client.put_object(
                Bucket=bucket,
                Key=key,
                Body=preview,
                ContentType="image/jpeg",
                CacheControl="public, max-age=31536000, immutable",
            )
            updated_hashes[hash24] = url
        except Exception as exc:  # noqa: BLE001
            failures.append(f"{hash24}: upload {exc}")
            print(f"    ! upload failed: {exc}", flush=True)

    if not updated_hashes:
        sys.exit("nothing regenerated; catalogue untouched")

    changed = 0
    for row in rows:
        hash24 = (row.get("content_hash") or "")[:24]
        if hash24 in updated_hashes and row.get(url_field) != updated_hashes[hash24]:
            row[url_field] = updated_hashes[hash24]
            changed += 1
    catalog["generated_at"] = stamp
    catalog["count"] = len(rows)

    print(f"\nrows re-pointed: {changed}")
    if client is None:
        print("dry run: catalogue not written (pass --execute)")
        for hash24, url in updated_hashes.items():
            print(f"  would set {hash24} -> {url}")
        return

    body = json.dumps(catalog, ensure_ascii=False).encode("utf-8")
    client.put_object(
        Bucket=bucket,
        Key=catalog_key,
        Body=body,
        ContentType="application/json",
        CacheControl="no-store, max-age=0",
    )
    print(f"wrote {catalog_key} ({len(body) / 1024:.0f} KB) at {stamp}")

    for hash24, url in updated_hashes.items():
        try:
            size = len(fetch(url, timeout=60))
            print(f"  ok {url} ({size / 1024:.0f} KB)")
        except Exception as exc:  # noqa: BLE001
            failures.append(f"{hash24}: verify {exc}")
            print(f"  ! verify failed for {url}: {exc}")

    if failures:
        print("\nFAILURES:")
        for failure in failures:
            print(f"  {failure}")
        sys.exit(1)


if __name__ == "__main__":
    main()
