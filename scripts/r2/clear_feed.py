#!/usr/bin/env python3
"""Remove every Actus/feed post by publishing an empty catalog/feed.json.

The app reads Actus from ``catalog/feed.json`` on R2
(``.../catalog/feed.json``) and, on desktop, from a local copy. This script
rewrites those documents with ``posts: []`` so the tab has no posts.

The promo images under ``feed/`` are left in place, so the posts can be
regenerated later with ``seed_feed.py --execute``.

Usage:
  python scripts/r2/clear_feed.py             # dry run, no credentials needed
  python scripts/r2/clear_feed.py --execute   # upload empty feed + empty local copies
"""

from __future__ import annotations

import argparse
import json
import sys
from datetime import datetime, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from publish import load_env, make_client  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
BUCKET = "gostudy"
KEY = "catalog/feed.json"

LOCAL_COPIES = [
    Path(__file__).resolve().parent / "output" / "catalog" / "feed.json",
    ROOT / "electron" / "catalog" / "feed.json",
    ROOT / "releases" / "desktop" / "win-unpacked" / "resources" / "catalog" / "feed.json",
]

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--execute", action="store_true", help="upload the empty feed and rewrite local copies")
    args = parser.parse_args()

    generated_at = datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
    document = {"generated_at": generated_at, "count": 0, "posts": []}
    payload = json.dumps(document, ensure_ascii=False, indent=2) + "\n"

    print(f"document : {KEY} -> count 0, posts []")
    existing = [p for p in LOCAL_COPIES if p.exists()]
    for path in existing:
        print(f"local    : {path.relative_to(ROOT)}")

    if not args.execute:
        print("\ndry run: pass --execute to upload and rewrite local copies")
        return 0

    load_env()
    client = make_client()
    client.put_object(
        Bucket=BUCKET,
        Key=KEY,
        Body=payload.encode("utf-8"),
        ContentType="application/json",
        CacheControl="no-store, max-age=0",
    )
    print(f"\nuploaded {KEY} to {BUCKET} (cache disabled)")

    for path in existing:
        path.write_text(payload, encoding="utf-8")
        print(f"emptied  {path.relative_to(ROOT)}")

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
