#!/usr/bin/env python3
from __future__ import annotations
import subprocess, sys
from pathlib import Path

YDL = Path("/workspace/shorts/.venv/bin/yt-dlp")

def _cmd(vid: str, out_tmpl: str, extractor_args: str | None) -> list[str]:
    cmd = [
        str(YDL),
        "-f", "bv*[height<=1080]+ba/b[height<=1080]/b",
        "--merge-output-format", "mp4",
        "--write-info-json",
        "--no-warnings",
        "--no-playlist",
        "--js-runtimes", "node",
        "-o", out_tmpl,
        f"https://www.youtube.com/watch?v={vid}",
    ]
    if extractor_args:
        cmd[1:1] = ["--extractor-args", extractor_args]
    return cmd

def download(vid: str, dest_dir: Path, slug: str) -> Path | None:
    dest_dir.mkdir(parents=True, exist_ok=True)
    out_tmpl = str(dest_dir / f"{slug}.%(ext)s")
    mp4 = dest_dir / f"{slug}.mp4"
    if mp4.exists() and mp4.stat().st_size > 10000:
        print(f"  exists {mp4}", flush=True)
        return mp4
    print(f"[dl] {slug} {vid}", flush=True)
    attempts = [None, "youtube:player_client=android,web"]
    last_err = ""
    for args in attempts:
        proc = subprocess.run(_cmd(vid, out_tmpl, args), capture_output=True, text=True, timeout=300)
        if proc.returncode == 0 and mp4.exists() and mp4.stat().st_size > 10000:
            print(f"  ok {mp4} {mp4.stat().st_size}", flush=True)
            return mp4
        last_err = (proc.stderr or proc.stdout or "")[-400:]
        # clean partials before retry
        for p in dest_dir.glob(f"{slug}.*"):
            if p.suffix in {".part", ".ytdl"} or p.name.endswith(".part"):
                p.unlink(missing_ok=True)
        print(f"  retry next client ({'android' if args else 'default'} failed)", flush=True)
    print(f"  FAIL {slug}: {last_err}", flush=True)
    found = list(dest_dir.glob(f"{slug}.*"))
    print(f"  files {found}", flush=True)
    return mp4 if mp4.exists() else None

if __name__ == "__main__":
    dest = Path(sys.argv[1])
    for item in sys.argv[2:]:
        vid, slug = item.split(":", 1)
        download(vid, dest, slug)
