#!/usr/bin/env python3
"""Generate the Go Study starter podcast episodes.

Reads lessons.json, synthesises each script with edge-tts (French voices),
probes duration/size with ffprobe, then writes:
  output/audio/<id>.mp3
  output/podcasts.json          (R2 catalogue document)
  ../../src/data/starter-podcasts.ts
"""
from __future__ import annotations

import asyncio
import json
import subprocess
from pathlib import Path

import edge_tts

HERE = Path(__file__).resolve().parent
OUT = HERE / "output"
AUDIO = OUT / "audio"
CATALOG = OUT / "podcasts.json"
TS_OUT = HERE.parents[1] / "src" / "data" / "starter-podcasts.ts"
PUBLIC_BASE = "https://pub-91f336347bd944c48d724d28d0d3b647.r2.dev"
DESCRIPTION_LIMIT = 400


def ffprobe_duration(path: Path) -> float:
    result = subprocess.run(
        [
            "ffprobe",
            "-v",
            "error",
            "-show_entries",
            "format=duration",
            "-of",
            "default=noprint_wrappers=1:nokey=1",
            str(path),
        ],
        check=True,
        capture_output=True,
        text=True,
    )
    return float(result.stdout.strip())


def format_bytes(size: int) -> str:
    if size < 1024:
        return f"{size} B"
    if size < 1024 * 1024:
        return f"{size / 1024:.1f} KB"
    return f"{size / (1024 * 1024):.2f} MB"


async def synth(text: str, voice: str, dest: Path) -> None:
    last_error: Exception | None = None
    tmp = dest.with_suffix(".part.mp3")
    for attempt in range(1, 6):
        try:
            communicate = edge_tts.Communicate(
                text,
                voice,
                rate="+0%",
                connect_timeout=15,
                receive_timeout=30,
                max_retries=2,
                retry_delay=2,
            )
            await communicate.save(str(tmp))
            if tmp.stat().st_size < 10_000:
                raise RuntimeError("synthesised audio is empty")
            tmp.replace(dest)
            return
        except Exception as exc:
            last_error = exc
            tmp.unlink(missing_ok=True)
            print(f"  attempt {attempt} failed: {exc!r}")
            if attempt < 5:
                await asyncio.sleep(3 * attempt)
    assert last_error is not None
    raise last_error


async def main() -> None:
    lessons = json.loads((HERE / "lessons.json").read_text(encoding="utf-8"))
    AUDIO.mkdir(parents=True, exist_ok=True)

    rows = []
    for index, lesson in enumerate(lessons["podcasts"], start=1):
        dest = AUDIO / f"{lesson['id']}.mp3"
        if not dest.exists() or dest.stat().st_size < 10_000:
            print(f"[{index}/{len(lessons['podcasts'])}] generating {dest.name} …")
            await synth(lesson["script"], lesson["voice"], dest)
        else:
            print(f"[{index}/{len(lessons['podcasts'])}] reusing {dest.name}")
        duration = ffprobe_duration(dest)
        size = dest.stat().st_size
        rows.append(
            {
                "id": lesson["id"],
                "title": lesson["title"],
                "description": lesson["description"][:DESCRIPTION_LIMIT],
                "subject": lesson["subject"],
                "author": lesson["author"],
                "system": lesson.get("system", "apc"),
                "class_level": lesson.get("class_level"),
                "class_levels": lesson.get("class_levels") or [],
                "audio_url": f"{PUBLIC_BASE}/podcasts/audio/{dest.name}",
                "file_name": dest.name,
                "file_size": size,
                "file_size_formatted": format_bytes(size),
                "duration_seconds": round(duration, 1),
                "cover_url": None,
                "tags": lesson.get("tags", []),
                "language": lesson.get("language", "fr"),
                "episode_number": index,
                "downloads": 0,
                "published_at": "2026-12-31T00:00:00Z",
                "created_at": "2026-12-31T00:00:00Z",
            }
        )

    rows.sort(key=lambda row: row["episode_number"])
    doc = {"generated_at": "2026-12-31T00:00:00Z", "count": len(rows), "podcasts": rows}
    CATALOG.write_text(json.dumps(doc, ensure_ascii=False, indent=2), encoding="utf-8")

    TS_OUT.parent.mkdir(parents=True, exist_ok=True)
    ts_rows = json.dumps(rows, ensure_ascii=False, indent=2)
    TS_OUT.write_text(
        'import type { PodcastEpisode } from "@/types/podcast";\n\n'
        "/** Bundled starter episodes, used when catalog/podcasts.json cannot be reached. */\n"
        f"export const STARTER_PODCASTS: PodcastEpisode[] = {ts_rows};\n",
        encoding="utf-8",
    )
    print(f"wrote {CATALOG} ({len(rows)} episodes)")
    for row in rows:
        print(f"  {row['id']}: {row['duration_seconds']}s · {row['file_size_formatted']}")


if __name__ == "__main__":
    asyncio.run(main())
