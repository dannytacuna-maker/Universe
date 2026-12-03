#!/usr/bin/env python3
"""Build a ranking category JSON, pulling source metadata from a yt-dlp info.json."""
from __future__ import annotations
import json, sys
from pathlib import Path

SERIES = Path("/workspace/shorts/series/ranking")

def source_from(clip_file: str) -> dict:
    info = SERIES / Path(clip_file).with_suffix(".info.json")
    d = json.loads(info.read_text())
    w, h = d.get("width"), d.get("height")
    return {
        "provider": "YouTube",
        "id": d["id"],
        "title": d.get("fulltitle") or d.get("title"),
        "page_url": d.get("webpage_url") or f"https://www.youtube.com/watch?v={d['id']}",
        "uploader": d.get("uploader") or d.get("channel"),
        "channel_id": d.get("channel_id"),
        "view_count": d.get("view_count"),
        "upload_date": d.get("upload_date"),
        "license": "UGC (repost risk accepted)",
        "attribution_required": False,
        "resolution": f"{w}x{h}" if w and h else None,
    }

def main(path: Path, payload: dict) -> None:
    for c in payload["clips"]:
        if "source" not in c:
            c["source"] = source_from(c["file"])
        # no em dashes in punchlines / titles
        c["punchline"] = c["punchline"].replace("\u2014", "-").replace("\u2013", "-")
    text = json.dumps(payload, indent=2, ensure_ascii=False)
    if "\u2014" in text or "\u2013" in text:
        raise SystemExit("em dash found")
    path.write_text(text + "\n")
    print("wrote", path, "clips", len(payload["clips"]), "target", payload.get("target_duration"))

if __name__ == "__main__":
    pass
