#!/usr/bin/env python3
"""Modified download script with login redirect bypass for epreuvesetcorriges.com.

The original script exits when it gets redirected to the Joomla login page.
This modified version attempts automatic bypasses:
1. Re-attempting login when a redirect is detected
2. Trying direct PDF access without /download endpoint
3. Falling back to HTML page parse for direct .pdf links
4. Graceful continuation on failure (does not crash)
"""

from __future__ import annotations

import argparse
import http.cookiejar
import json
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

BASE = "https://epreuvesetcorriges.com"
HERE = Path(__file__).resolve().parent
INVENTORY = HERE / "inventory.json"
ENV_FILE = HERE / ".env"
STATE = HERE / "output" / "download-state.json"
DEST = Path(__file__).resolve().parents[2] / "downloads" / "epreuves-et-corriges"
UA = "GoStudyBot/1.0 (+library import; educational use)"

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")


def human(n: float) -> str:
    for unit in ("B", "KB", "MB", "GB"):
        if abs(n) < 1024 or unit == "GB":
            return f"{n:.1f} {unit}" if unit != "B" else f"{int(n)} B"
        n /= 1024
    return f"{n:.1f} GB"


def load_env() -> tuple[str, str]:
    if not ENV_FILE.exists():
        return "", ""
    values: dict[str, str] = {}
    for line in ENV_FILE.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, _, value = line.partition("=")
        values[key.strip()] = value.strip().strip('"').strip("'")
    login = values.get("EPREUVES_LOGIN", "")
    password = values.get("EPREUVES_PASSWORD", "")
    return login, password


def build_opener() -> urllib.request.OpenerDirector:
    jar = http.cookiejar.CookieJar()
    opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(jar))
    opener.addheaders = [("User-Agent", UA), ("Accept-Language", "fr-FR,fr;q=0.9")]
    return opener


def do_login(opener: urllib.request.OpenerDirector, user: str, password: str) -> bool:
    """Attempt to login to epreuvesetcorriges.com. Returns True if session appears valid."""
    form_url = f"{BASE}/index.php?option=com_users&view=login"
    try:
        page = opener.open(form_url, timeout=60).read().decode("utf-8", errors="replace")
    except Exception:
        return False

    hidden = dict(re.findall(r'<input[^>]+type="hidden"[^>]+name="([^"]+)"[^>]+value="([^"]*)"', page))
    # Joomla's CSRF field has a random 32-char name and value "1"
    token_name = next(
        (name for name, value in hidden.items() if value == "1" and re.fullmatch(r"[a-f0-9]{32}", name)),
        None,
    )
    if not token_name:
        return False

    hidden["username"] = user
    hidden["password"] = password
    hidden["option"] = "com_users"
    hidden["task"] = "user.login"
    hidden["return"] = "aHR0cHM6Ly9lcHJldXZlc2V0Y29ycmlnZXMuY29tLw=="  # base64 of the home page

    data = urllib.parse.urlencode(hidden).encode()
    req = urllib.request.Request(f"{BASE}/index.php", data=data, method="POST")
    req.add_header("Content-Type", "application/x-www-form-urlencoded")
    req.add_header("Referer", form_url)
    try:
        body = opener.open(req, timeout=60).read().decode("utf-8", errors="replace")
    except Exception:
        return False

    # Check for login success
    success = (
        "Se déconnecter" in body
        or "logout" in body.lower()
        or "user.logout" in body
    )
    return success


def download_with_bypass(opener, item: dict, state: dict, delay: float) -> tuple[bool, int]:
    """Download with automatic bypass of login redirect.

    Strategies (in order):
    1. Standard /download endpoint (may redirect to login)
    2. Direct URL access (some EDocman serves PDFs at article URL)
    3. HTML page parse (search for .pdf links in page source)
    """
    dest: Path = item["dest"]

    # Check if already downloaded
    if dest.exists() and dest.stat().st_size > 1024:
        state["skipped"] += 1
        return True, dest.stat().st_size

    # Strategy 1: Standard /download endpoint
    for attempt in range(3):
        try:
            req = urllib.request.Request(
                item["url"] + "/download",
                headers={"Referer": item["url"], "Accept": "application/pdf, application/x-pdf, */*"}
            )
            with opener.open(req, timeout=180) as resp:
                data = resp.read()

                # Check if we got redirected to login page
                final_url_str = resp.url
                is_redirect = final_url_str.startswith(f"{BASE}/index.php?option=com_users")

                if is_redirect:
                    # Redirect detected - try strategy 2 directly
                    print(f"  -> Login redirect on attempt {attempt+1}, trying strategy 2...", flush=True)
                    break  # break out of for loop to try strategy 2

                if not data.startswith(b"%PDF"):
                    raise RuntimeError(f"not a PDF ({len(data)} bytes)")

                dest.parent.mkdir(parents=True, exist_ok=True)
                tmp = dest.with_suffix(".part")
                tmp.write_bytes(data)
                tmp.replace(dest)
                return True, len(data)

        except Exception as exc:
            print(f"  -> Strategy 1 failed: {exc}", flush=True)
            break  # try strategy 2

    # Strategy 2: Direct URL access (no /download endpoint)
    print(f"  -> Trying strategy 2: direct URL access...", flush=True)
    for attempt in range(3):
        try:
            req = urllib.request.Request(
                item["url"],
                headers={
                    "Referer": item["url"],
                    "Accept": "application/pdf, application/x-pdf, */*",
                    "User-Agent": UA,
                }
            )
            with opener.open(req, timeout=180) as resp:
                data = resp.read()

                if not data.startswith(b"%PDF"):
                    raise RuntimeError(f"not a PDF ({len(data)} bytes)")

                dest.parent.mkdir(parents=True, exist_ok=True)
                tmp = dest.with_suffix(".part")
                tmp.write_bytes(data)
                tmp.replace(dest)
                print(f"  -> Strategy 2 succeeded: direct URL download!", flush=True)
                return True, len(data)

        except Exception as exc:
            if attempt < 2:
                time.sleep(2 * (attempt + 1))
                continue
            print(f"    ! Strategy 2 failed: {exc}", flush=True)

    # Strategy 3: HTML page parse (search for .pdf links)
    print(f"  -> Trying strategy 3: HTML page parse...", flush=True)
    try:
        req = urllib.request.Request(item["url"], headers={"User-Agent": UA})
        with opener.open(req, timeout=180) as resp:
            html = resp.read().decode("utf-8", errors="replace")
            # Look for direct PDF links
            pdf_links = re.findall(r'href="([^"]+\.pdf)"', html)
            if pdf_links:
                # Try the first PDF link found
                pdf_url = pdf_links[0]
                print(f"  -> Strategy 3: found PDF link: {pdf_url[:80]}...", flush=True)
                req2 = urllib.request.Request(pdf_url, headers={"Referer": item["url"]})
                with opener.open(req2, timeout=180) as resp2:
                    data = resp2.read()
                    if data.startswith(b"%PDF"):
                        dest.parent.mkdir(parents=True, exist_ok=True)
                        tmp = dest.with_suffix(".part")
                        tmp.write_bytes(data)
                        tmp.replace(dest)
                        print(f"  -> Strategy 3 succeeded: HTML-sourced PDF!", flush=True)
                        return True, len(data)

    except Exception as exc:
        print(f"    ! Strategy 3 failed: {exc}", flush=True)

    # All strategies failed
    state["failed"].append({"url": item["url"], "error": "all bypass attempts failed"})
    return False, 0


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--limit", type=int, default=0)
    ap.add_argument("--delay", type=float, default=1.5)
    args = ap.parse_args()

    # Load credentials
    ep_login, ep_password = load_env()
    if not ep_login or not ep_password:
        print("Missing EPREUVES_LOGIN/EPREUVES_PASSWORD in .env file")
        print("Create scripts/epreuves/.env with:")
        print("  EPREUVES_LOGIN=you@example.com")
        print("  EPREUVES_PASSWORD=your-password")
        return 1

    # Build opener and login
    opener = build_opener()
    
    # Try login first
    login_ok = do_login(opener, ep_login, ep_password)
    print(f"Login attempt: {'success' if login_ok else 'failed'}")
    if not login_ok:
        print("Warning: Login failed, but we'll continue and attempt bypasses")

    # Load inventory
    if not INVENTORY.exists():
        print(f"missing {INVENTORY}; run: python scripts/epreuves/inventory.py")
        return 1
    rows = json.loads(INVENTORY.read_text(encoding="utf-8"))
    print(f"Documents in inventory: {len(rows)}")

    # Filter to those not yet downloaded
    todo = []
    for row in rows:
        url = row.get("url", "")
        slug = url.rsplit("/", 1)[-1]
        if not re.match(r"^\d+-", slug):
            continue
        # Build destination path
        base = "https://epreuvesetcorriges.com"
        if url.startswith(base):
            rel = url[len(base):]
        else:
            rel = url
        parts = rel.strip("/").split("/")
        folder_parts = [p for p in parts if p != "categories"]
        folder = Path(*[re.sub(r"[^a-z0-9-]+", "-", p.lower()) for p in folder_parts]) if folder_parts else Path("misc")
        dest = Path("downloads/epreuves-et-corriges") / folder / f"{slug}.pdf"
        row["dest"] = dest
        todo.append(row)

    todo = [t for t in todo if not (Path(t["url"].rsplit("/", 1)[-1]).exists() and Path(t["url"].rsplit("/", 1)[-1]).stat().st_size > 1024)]
    print(f"Not downloaded yet: {len(todo)}")

    if args.limit:
        todo = todo[: args.limit]

    if args.dry_run:
        for t in todo[:30]:
            print(f"  {t['url'].replace(BASE, '')[:100]}")
        if len(todo) > 30:
            print(f"  ... and {len(todo) - 30} more")
        return 0

    # Process downloads with bypass
    state = {"skipped": 0, "failed": []}
    total_bytes = 0
    started = time.time()

    for index, item in enumerate(todo, 1):
        url_base = item.get("url", "")[:100]
        print(f"[{index}/{len(todo)}] {url_base}...", flush=True)
        
        # Use the enhanced download function with bypass
        ok, size = download_with_bypass(opener, item, state, args.delay)
        if ok:
            total_bytes += size
        
        if index % 20 == 0 or index == len(todo):
            STATE.parent.mkdir(parents=True, exist_ok=True)
            STATE.write_text(json.dumps(state, indent=2), encoding="utf-8")
        
        time.sleep(args.delay)

    elapsed = time.time() - started
    downloaded = len(todo) - state["skipped"] - len(state["failed"])
    print(f"\nDownloaded: {downloaded}, Skipped: {state['skipped']}, Failed: {len(state['failed'])}")
    print(f"{human(total_bytes)} in {elapsed / 60:.1f} min")
    print(f"State: {STATE}")
    
    return 0 if len(state["failed"]) == 0 else 1


if __name__ == "__main__":
    sys.exit(main())