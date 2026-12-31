"""Report live Supabase Storage usage across every bucket (read-only).

The Supabase dashboard's "File storage" figure is a billing-period average
(GB-hours), so it stays above zero for a while after files are deleted. This
script reads the live object listing instead, which is what actually determines
whether the 1 GB free-tier storage limit is being exceeded.

Usage:
  python scripts/r2/check_supabase_storage.py
  python scripts/r2/check_supabase_storage.py --json

Exits with code 1 if any bucket still contains objects, 0 when storage is empty.
"""

from __future__ import annotations

import argparse
import json
import sys
import urllib.error
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[2]


def load_env() -> None:
    """Load the service-role key from exam-library-admin/.env if not in env."""
    import os

    if os.environ.get("VITE_SUPABASE_URL") and os.environ.get("VITE_SUPABASE_SERVICE_ROLE_KEY"):
        return
    env_path = ROOT / "exam-library-admin" / ".env"
    if not env_path.exists():
        raise SystemExit(f"missing {env_path}")
    for line in env_path.read_text(encoding="utf-8", errors="ignore").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, _, value = line.partition("=")
        if key.strip() in ("VITE_SUPABASE_URL", "VITE_SUPABASE_SERVICE_ROLE_KEY"):
            os.environ.setdefault(key.strip(), value.strip().strip('"').strip("'"))


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--json", action="store_true", help="machine-readable output")
    args = parser.parse_args()
    load_env()
    import os

    url = os.environ["VITE_SUPABASE_URL"].rstrip("/")
    key = os.environ["VITE_SUPABASE_SERVICE_ROLE_KEY"]

    def api(path: str, method: str = "GET", payload: Any = None, timeout: int = 120) -> Any:
        headers = {"apikey": key, "Authorization": "Bearer " + key}
        body = None
        if payload is not None:
            headers["Content-Type"] = "application/json"
            body = json.dumps(payload).encode()
        request = urllib.request.Request(url + path, method=method, headers=headers, data=body)
        try:
            with urllib.request.urlopen(request, timeout=timeout) as response:
                raw = response.read()
                return json.loads(raw) if raw else None
        except urllib.error.HTTPError as error:
            detail = error.read()[:300].decode("utf-8", "replace")
            raise SystemExit(f"Supabase Storage request failed (HTTP {error.code}): {detail}")

    buckets = api("/storage/v1/bucket")
    if not isinstance(buckets, list):
        raise SystemExit(f"unexpected bucket response: {buckets!r}")

    def list_prefix(bucket: str, prefix: str) -> list[dict[str, Any]]:
        rows: list[dict[str, Any]] = []
        offset = 0
        while True:
            page = api(
                f"/storage/v1/object/list/{urllib.parse.quote(bucket, safe='')}",
                method="POST",
                payload={
                    "prefix": prefix,
                    "limit": 1000,
                    "offset": offset,
                    "sortBy": {"column": "name", "order": "asc"},
                },
            )
            if not page:
                break
            rows.extend(page)
            if len(page) < 1000:
                break
            offset += len(page)
        return rows

    def scan_bucket(bucket: str) -> tuple[int, int, list[str]]:
        count = 0
        size = 0
        level = [""]
        while level:
            next_level: list[str] = []
            with ThreadPoolExecutor(max_workers=16) as pool:
                pages = list(pool.map(lambda prefix: (prefix, list_prefix(bucket, prefix)), level))
            for prefix, rows in pages:
                for row in rows:
                    name = row.get("name")
                    full = f"{prefix}/{name}" if prefix else name
                    if row.get("id") is None:
                        next_level.append(full)
                    else:
                        count += 1
                        size += (row.get("metadata") or {}).get("size") or 0
            level = next_level
        return count, size, []

    results = []
    total_count = 0
    total_size = 0
    for bucket in buckets:
        name = bucket.get("name") or bucket.get("id")
        count, size, _ = scan_bucket(name)
        total_count += count
        total_size += size
        results.append({"bucket": name, "objects": count, "bytes": size})

    report = {"buckets": results, "total_objects": total_count, "total_bytes": total_size}
    if args.json:
        print(json.dumps(report, indent=2))
    else:
        for row in results:
            print(f"{row['bucket']}: {row['objects']} objects, {row['bytes']} bytes ({row['bytes'] / 1048576:.2f} MB)")
        print(
            f"TOTAL: {total_count} objects, {total_size} bytes "
            f"({total_size / 1048576:.2f} MB, {total_size / 1073741824:.3f} GiB)"
        )
    return 0 if total_count == 0 else 1


if __name__ == "__main__":
    sys.exit(main())
