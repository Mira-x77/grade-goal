#!/usr/bin/env python3
"""Upload starter podcast audio and catalog/podcasts.json to Cloudflare R2.

Reads R2_* credentials from scripts/r2/.env (same as scripts/r2/publish.py).
Existing objects with the same key are overwritten; no other keys are touched.
"""
from __future__ import annotations

import json
import mimetypes
import os
import sys
from pathlib import Path

import boto3

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
OUT = HERE / "output"
CATALOG = OUT / "podcasts.json"

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")


def load_env() -> None:
    for path in (ROOT / "scripts" / "r2" / ".env", ROOT / ".env"):
        if not path.exists():
            continue
        for line in path.read_text(encoding="utf-8", errors="ignore").splitlines():
            line = line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            key, _, value = line.partition("=")
            key = key.strip()
            if key.startswith("R2_") and key not in os.environ:
                os.environ[key] = value.strip().strip('"').strip("'")


def main() -> None:
    load_env()
    account_id = os.environ["R2_ACCOUNT_ID"]
    bucket = os.environ["R2_BUCKET"]
    client = boto3.client(
        "s3",
        endpoint_url=f"https://{account_id}.r2.cloudflarestorage.com",
        aws_access_key_id=os.environ["R2_ACCESS_KEY_ID"],
        aws_secret_access_key=os.environ["R2_SECRET_ACCESS_KEY"],
        region_name="auto",
    )

    doc = json.loads(CATALOG.read_text(encoding="utf-8"))
    for row in doc["podcasts"]:
        audio = OUT / "audio" / row["file_name"]
        key = f"podcasts/audio/{row['file_name']}"
        client.upload_file(
            str(audio),
            bucket,
            key,
            ExtraArgs={
                "ContentType": "audio/mpeg",
                "CacheControl": "public, max-age=31536000, immutable",
            },
        )
        print(f"uploaded {key} ({row['file_size_formatted']})")

    catalog_key = "catalog/podcasts.json"
    client.put_object(
        Bucket=bucket,
        Key=catalog_key,
        Body=json.dumps(doc, ensure_ascii=False, indent=2).encode("utf-8"),
        ContentType="application/json",
        CacheControl="public, max-age=300",
    )
    print(f"uploaded {catalog_key} ({doc['count']} episodes)")


if __name__ == "__main__":
    main()
