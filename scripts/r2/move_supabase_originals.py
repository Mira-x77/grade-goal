#!/usr/bin/env python3
"""Move everything still in the Supabase `exam-papers` bucket to Cloudflare R2.

Why: the Supabase Free plan allows 1 GB of file storage and the bucket still
holds files left over from the migration to R2.  The database already points at
R2 for every PDF; only a handful of previews / cover / feed images still point at
Supabase.  This script mirrors every remaining Supabase object to R2 under the
exact same key (so a URL domain swap keeps working), re-points the database
columns that still contain Supabase URLs, and can then delete the Supabase
originals.

Steps / flags
-------------
    python scripts/r2/move_supabase_originals.py                 # report only
    python scripts/r2/move_supabase_originals.py --execute       # copy missing keys to R2
    python scripts/r2/move_supabase_originals.py --repoint-db    # rewrite DB URLs to R2
    python scripts/r2/move_supabase_originals.py --delete-supabase  # delete Supabase originals

`--delete-supabase` refuses to run unless every Supabase object is present on R2
(allowing an existing R2 object at the same key whose bytes were intentionally
replaced, e.g. the corrected preview thumbnails).  It is also runnable together
with `--execute --repoint-db` for a one-shot migration.

Credentials:
  * exam-library-admin/.env -> VITE_SUPABASE_URL, VITE_SUPABASE_SERVICE_ROLE_KEY
  * scripts/r2/.env         -> R2_ACCOUNT_ID, R2_ACCESS_KEY_ID,
                               R2_SECRET_ACCESS_KEY, R2_BUCKET, R2_PUBLIC_URL
"""

from __future__ import annotations

import argparse
import json
import os
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
BUCKET_SUPABASE = "exam-papers"
BATCH_DELETE = 100

sys.path.insert(0, str(HERE))
import publish  # noqa: E402

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")


def read_supabase_env() -> dict[str, str]:
    env: dict[str, str] = {}
    for path in (ROOT / "exam-library-admin" / ".env", ROOT / ".env"):
        if not path.exists():
            continue
        for line in path.read_text(encoding="utf-8", errors="ignore").splitlines():
            line = line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            key, _, value = line.partition("=")
            env.setdefault(key.strip(), value.strip().strip('"').strip("'"))
    return env


def human(n: float) -> str:
    for unit in ("B", "KB", "MB", "GB"):
        if abs(n) < 1024 or unit == "GB":
            return f"{n:.2f} {unit}" if unit != "B" else f"{int(n)} B"
        n /= 1024
    return f"{n:.2f} GB"


def supabase_api(url: str, key: str, method: str, path: str,
                 payload: dict | None = None) -> tuple[int, bytes]:
    data = json.dumps(payload).encode() if payload is not None else None
    req = urllib.request.Request(
        url + path,
        data=data,
        method=method,
        headers={
            "apikey": key,
            "Authorization": f"Bearer {key}",
            "Content-Type": "application/json",
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=120) as resp:
            return resp.status, resp.read()
    except urllib.error.HTTPError as exc:
        return exc.code, exc.read()
    except Exception as exc:  # noqa: BLE001
        return 0, str(exc).encode()


def list_supabase_bucket(url: str, key: str, bucket: str) -> list[dict]:
    """Recursively list every file in the bucket, in parallel across folders."""
    def list_prefix(prefix: str) -> tuple[list[dict], list[str]]:
        files: list[dict] = []
        folders: list[str] = []
        offset = 0
        while True:
            code, body = supabase_api(
                url, key, "POST", f"/storage/v1/object/list/{bucket}",
                {"prefix": prefix, "limit": 100, "offset": offset},
            )
            if code != 200:
                raise RuntimeError(
                    f"list {prefix or '/'} -> {code} "
                    f"{body[:200].decode('utf-8', 'replace')}")
            rows = json.loads(body)
            if not rows:
                break
            for row in rows:
                full = f"{prefix}/{row['name']}" if prefix else row["name"]
                if row.get("id") is None:
                    folders.append(full)
                else:
                    size = int((row.get("metadata") or {}).get("size") or 0)
                    files.append({
                        "path": full,
                        "size": size,
                        "created_at": row.get("created_at"),
                    })
            if len(rows) < 100:
                break
            offset += 100
        return files, folders

    all_files: list[dict] = []
    seen = {""}
    frontier = [""]
    with ThreadPoolExecutor(max_workers=16) as pool:
        while frontier:
            results = pool.map(list_prefix, frontier)
            nxt: list[str] = []
            for files, folders in results:
                all_files.extend(files)
                for folder in folders:
                    if folder not in seen:
                        seen.add(folder)
                        nxt.append(folder)
            frontier = nxt
    return all_files


def list_r2_objects(client, bucket: str) -> dict[str, int]:
    out: dict[str, int] = {}
    for page in client.get_paginator("list_objects_v2").paginate(Bucket=bucket):
        for obj in page.get("Contents", []):
            out[obj["Key"]] = int(obj["Size"])
    return out


def content_type(path: str, fallback: str | None = None) -> str:
    ext = os.path.splitext(path)[1].lower()
    return {
        ".pdf": "application/pdf",
        ".jpg": "image/jpeg",
        ".jpeg": "image/jpeg",
        ".jfif": "image/jpeg",
        ".png": "image/png",
        ".webp": "image/webp",
        ".gif": "image/gif",
        ".json": "application/json",
    }.get(ext, fallback or "application/octet-stream")


def cache_control(path: str) -> str:
    if path.lower().endswith(".json"):
        return "public, max-age=300"
    return "public, max-age=31536000, immutable"


def fetch_supabase_object(url: str, key: str, path: str) -> tuple[bytes, str]:
    quoted = urllib.parse.quote(path, safe="/")
    req = urllib.request.Request(
        f"{url}/storage/v1/object/public/{BUCKET_SUPABASE}/{quoted}",
        headers={"apikey": key, "Authorization": f"Bearer {key}"},
    )
    last: Exception | None = None
    for attempt in range(4):
        try:
            with urllib.request.urlopen(req, timeout=180) as resp:
                return resp.read(), resp.headers.get("content-type", "")
        except Exception as exc:  # noqa: BLE001
            last = exc
            time.sleep(1 + attempt * 2)
    raise RuntimeError(f"download {path}: {last}")


def copy_to_r2(client, bucket: str, url: str, key: str,
               obj: dict, concurrency: int) -> list[str]:
    errors: list[str] = []
    done = 0
    total = len(obj)
    lock_path = HERE / "output" / "supabase-copy-state.json"

    def work(item: dict) -> str | None:
        path = item["path"]
        try:
            data, ctype = fetch_supabase_object(url, key, path)
            if item.get("size") and len(data) != item["size"]:
                return f"{path}: size {len(data)} != expected {item['size']}"
            client.put_object(
                Bucket=bucket,
                Key=path,
                Body=data,
                ContentType=content_type(path, ctype),
                CacheControl=cache_control(path),
            )
            return None
        except Exception as exc:  # noqa: BLE001
            return f"{path}: {exc}"

    with ThreadPoolExecutor(max_workers=concurrency) as pool:
        for result in pool.map(work, obj):
            done += 1
            if result:
                errors.append(result)
                print(f"  ! {result}", flush=True)
            elif done % 25 == 0 or done == total:
                print(f"  copied {done}/{total}", flush=True)

    try:
        lock_path.parent.mkdir(parents=True, exist_ok=True)
        lock_path.write_text(json.dumps({
            "finished_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
            "copied": total - len(errors),
            "errors": errors[:50],
        }, indent=2), encoding="utf-8")
    except OSError:
        pass
    return errors


def repoint_database(url: str, key: str, r2_public: str) -> int:
    old_prefix = f"{url}/storage/v1/object/public/{BUCKET_SUPABASE}"
    new_prefix = r2_public.rstrip("/")
    tables = {
        "exam_papers": ("id", ("file_url", "preview_url")),
        "library_books": ("id", ("file_url", "cover_url")),
        "course_posts": ("id", ("image_url", "image_urls")),
        "admin_notifications": ("id", ("image_url",)),
        "app_updates": ("id", ("apk_file_path",)),
    }

    def rest(method: str, path: str, payload: dict | None = None) -> tuple[int, bytes]:
        body = json.dumps(payload).encode() if payload is not None else None
        req = urllib.request.Request(
            f"{url}/rest/v1{path}", data=body, method=method,
            headers={
                "apikey": key,
                "Authorization": f"Bearer {key}",
                "Content-Type": "application/json",
                "Prefer": "return=minimal",
            },
        )
        try:
            with urllib.request.urlopen(req, timeout=60) as resp:
                return resp.status, resp.read()
        except urllib.error.HTTPError as exc:
            return exc.code, exc.read()
        except Exception as exc:  # noqa: BLE001
            return 0, str(exc).encode()

    changed_total = 0
    for table, (pk, fields) in tables.items():
        select = ",".join([pk, *fields])
        code, body = rest("GET", f"/{table}?select={select}&limit=1000")
        if code != 200:
            print(f"  ! {table}: GET {code} {body[:160].decode('utf-8', 'replace')}")
            continue
        rows = json.loads(body)
        changed = 0
        for row in rows:
            payload: dict = {}
            for field in fields:
                value = row.get(field)
                if isinstance(value, str) and old_prefix in value:
                    payload[field] = value.replace(old_prefix, new_prefix)
                elif isinstance(value, list):
                    updated = [
                        v.replace(old_prefix, new_prefix)
                        if isinstance(v, str) and old_prefix in v else v
                        for v in value
                    ]
                    if updated != value:
                        payload[field] = updated
            if not payload:
                continue
            pcode, pbody = rest("PATCH", f"/{table}?{pk}=eq.{row[pk]}", payload)
            if pcode in (200, 204):
                changed += 1
            else:
                print(f"  ! {table} {row[pk]}: PATCH {pcode} "
                      f"{pbody[:160].decode('utf-8', 'replace')}")
        print(f"  {table}: {changed} row(s) re-pointed to R2")
        changed_total += changed
    return changed_total


def delete_supabase_objects(url: str, key: str, objects: list[dict]) -> int:
    deleted = 0
    for start in range(0, len(objects), BATCH_DELETE):
        chunk = objects[start:start + BATCH_DELETE]
        paths = [o["path"] for o in chunk]
        code, body = supabase_api(
            url, key, "DELETE", f"/storage/v1/object/{BUCKET_SUPABASE}",
            {"prefixes": paths},
        )
        if code not in (200, 204):
            print(f"  ! batch {start}-{start + len(chunk)} -> {code} "
                  f"{body[:240].decode('utf-8', 'replace')}")
            break
        deleted += len(chunk)
        print(f"  deleted {deleted}/{len(objects)}", flush=True)
        time.sleep(0.15)
    return deleted


def main() -> int:
    ap = argparse.ArgumentParser(description="Move remaining Supabase Storage objects to R2")
    ap.add_argument("--execute", action="store_true",
                    help="copy Supabase-only objects to R2 (same keys)")
    ap.add_argument("--repoint-db", action="store_true",
                    help="rewrite Supabase storage URLs in the database to R2")
    ap.add_argument("--delete-supabase", action="store_true",
                    help="delete all Supabase objects (requires all keys present on R2)")
    ap.add_argument("--concurrency", type=int, default=8)
    args = ap.parse_args()

    publish.load_env()
    r2_bucket = os.environ["R2_BUCKET"]
    r2_public = os.environ["R2_PUBLIC_URL"].rstrip("/")
    sup_env = read_supabase_env()
    sb_url = (sup_env.get("VITE_SUPABASE_URL") or "").rstrip("/")
    sb_key = sup_env.get("VITE_SUPABASE_SERVICE_ROLE_KEY") or ""
    if not sb_url or not sb_key:
        sys.exit("need VITE_SUPABASE_URL and VITE_SUPABASE_SERVICE_ROLE_KEY "
                 "in exam-library-admin/.env")
    client = publish.make_client()

    print("listing R2 ...", flush=True)
    r2 = list_r2_objects(client, r2_bucket)
    print(f"  {len(r2)} objects, {human(sum(r2.values()))}", flush=True)

    print("listing Supabase Storage ...", flush=True)
    try:
        sb_objects = list_supabase_bucket(sb_url, sb_key, BUCKET_SUPABASE)
    except RuntimeError as exc:
        print(f"! {exc}")
        return 1
    sb_total = sum(o["size"] for o in sb_objects)
    print(f"  {len(sb_objects)} objects, {human(sb_total)}", flush=True)

    missing = [o for o in sb_objects if o["path"] not in r2]
    existing = [o for o in sb_objects if o["path"] in r2]
    size_diff = [o for o in existing if r2[o["path"]] != o["size"]]
    mbytes = sum(o["size"] for o in missing)
    print(f"\n  already on R2 (same key) : {len(existing):5}  {human(sum(o['size'] for o in existing))}")
    print(f"    of which different size : {len(size_diff):5}  (R2 copy kept as-is)")
    print(f"  only on Supabase         : {len(missing):5}  {human(mbytes)}")

    if not args.execute:
        if not (args.repoint_db or args.delete_supabase):
            print("\ndry run. Run with --execute to copy, --repoint-db to update the DB,")
            print("and/or --delete-supabase to remove the Supabase originals.")
            return 0
    else:
        if missing:
            print(f"\ncopying {len(missing)} objects ({human(mbytes)}) to R2 ...", flush=True)
            errors = copy_to_r2(client, r2_bucket, sb_url, sb_key, missing, args.concurrency)
            if errors:
                print(f"\n! {len(errors)} copy error(s); not deleting anything.")
                return 1
            r2 = list_r2_objects(client, r2_bucket)
            still_missing = [o for o in sb_objects if o["path"] not in r2]
            if still_missing:
                print(f"\n! {len(still_missing)} object(s) still missing on R2; aborting.")
                for o in still_missing[:20]:
                    print(f"    {o['path']}")
                return 1
            print(f"\nverified: all {len(sb_objects)} Supabase keys are on R2 "
                  f"({len(r2)} objects now, {human(sum(r2.values()))})", flush=True)
        else:
            print("\nnothing to copy; all Supabase keys already exist on R2.")

    if args.repoint_db:
        print("\nre-pointing database URLs to R2 ...", flush=True)
        changed = repoint_database(sb_url, sb_key, r2_public)
        print(f"  total rows updated: {changed}")

    if args.delete_supabase:
        print("\nverifying every Supabase object exists on R2 before delete ...", flush=True)
        r2 = list_r2_objects(client, r2_bucket)
        missing_now = [o for o in sb_objects if o["path"] not in r2]
        if missing_now:
            print(f"! refusing to delete: {len(missing_now)} Supabase objects are not on R2")
            for o in missing_now[:20]:
                print(f"    {o['path']}")
            return 1
        if not sb_objects:
            print("  Supabase bucket already empty.")
            return 0
        print(f"deleting {len(sb_objects)} objects ({human(sb_total)}) from Supabase ...", flush=True)
        deleted = delete_supabase_objects(sb_url, sb_key, sb_objects)
        print(f"\ndeleted {deleted}/{len(sb_objects)} objects")
        if deleted != len(sb_objects):
            return 1
        remaining = list_supabase_bucket(sb_url, sb_key, BUCKET_SUPABASE)
        print(f"remaining in Supabase Storage: {len(remaining)} objects "
              f"({human(sum(o['size'] for o in remaining))})")
        return 0 if not remaining else 1

    return 0


if __name__ == "__main__":
    sys.exit(main())
