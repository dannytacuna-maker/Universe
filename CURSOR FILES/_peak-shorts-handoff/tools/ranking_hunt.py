#!/usr/bin/env python3
"""Search YouTube Shorts / TikTok-repost results for ranking clip candidates."""
from __future__ import annotations

import json
import re
import subprocess
import sys
import urllib.parse
from pathlib import Path

YDL = Path("/workspace/shorts/.venv/bin/yt-dlp")
OUT = Path("/workspace/shorts/work/ranking_batch/search")
OUT.mkdir(parents=True, exist_ok=True)

SKIP_RE = re.compile(
    r"("
    r"compil(?:ation|e)|best of|try not to laugh|you laugh you lose|"
    r"\d+\s*minutes?|hours?\s+of|livestream|live\s*stream|\blive\b|"
    r"cartoon|animation|animated|toon|tom and jerry|looney|anime|"
    r"minecraft|fortnite|gta\b|roblox|gameplay|trailer|recap|"
    r"\bnbc\b|\bcnn\b|\bespn\b|nightly news|highlights|"
    r"\bnba\b|\bnfl\b|\bmlb\b|\bufc\b|\bwwe\b|"
    r"ranking\b|top\s*10|top\s*5|movie clip|film clip|tv show|"
    r"family guy|simpsons|spongebob|titanic alternate"
    r")",
    re.I,
)
NEWS_RE = re.compile(r"\b(NBC|CNN|ESPN|BBC|Fox News|ABC News|MSNBC|Sky News)\b", re.I)

SHORTS_SP = "EgIYAQ%3D%3D"


def load_used() -> set[str]:
    p = Path("/workspace/shorts/data/ranking_used_clips.json")
    used = set()
    if not p.exists():
        return used
    d = json.loads(p.read_text())
    for k in d.get("used_source_ids") or []:
        used.add(str(k).split(":")[-1])
    for v in d.get("videos") or []:
        for c in v.get("clips") or []:
            if c.get("source_id"):
                used.add(str(c["source_id"]))
    return used


def ytsearch_url(query: str) -> str:
    q = urllib.parse.quote_plus(query)
    return f"https://www.youtube.com/results?search_query={q}&sp={SHORTS_SP}"


def run_search(name: str, query: str, n: int = 25, shorts: bool = True, timeout: int = 90) -> list[dict]:
    if query.startswith("http") or query.startswith("ytsearch"):
        target = query
    elif shorts:
        target = ytsearch_url(query)
    else:
        target = f"ytsearch{n}:{query}"
    cmd = [
        str(YDL),
        "--flat-playlist",
        "--no-warnings",
        "--ignore-no-formats-error",
        "--playlist-end",
        str(n),
        "--print",
        "%(.{id,title,duration,view_count,uploader,channel,channel_id,webpage_url,original_url})j",
        target,
    ]
    print(f"[search] {name}: {target}", flush=True)
    try:
        proc = subprocess.run(cmd, capture_output=True, text=True, timeout=timeout)
    except subprocess.TimeoutExpired:
        print(f"  TIMEOUT {name}", flush=True)
        return []
    rows = []
    err = proc.stderr.strip()
    if err:
        (OUT / f"{name}.err").write_text(err[:8000])
    for line in proc.stdout.splitlines():
        line = line.strip()
        if not line:
            continue
        try:
            d = json.loads(line)
        except json.JSONDecodeError:
            continue
        d["_search"] = name
        d["_query"] = query
        rows.append(d)
    (OUT / f"{name}.jsonl").write_text("\n".join(json.dumps(r) for r in rows) + ("\n" if rows else ""))
    print(f"  got {len(rows)} raw  rc={proc.returncode}", flush=True)
    return rows


def probe_ids(ids: list[str], name: str = "probe") -> list[dict]:
    if not ids:
        return []
    cmd = [
        str(YDL),
        "--skip-download",
        "--no-warnings",
        "--print",
        "%(.{id,title,duration,view_count,uploader,channel,channel_id,webpage_url,width,height,description,categories,tags})j",
        *ids,
    ]
    print(f"[probe] {name}: {len(ids)} ids", flush=True)
    try:
        proc = subprocess.run(cmd, capture_output=True, text=True, timeout=180)
    except subprocess.TimeoutExpired:
        print("  TIMEOUT probe", flush=True)
        return []
    rows = []
    for line in proc.stdout.splitlines():
        line = line.strip()
        if not line.startswith("{"):
            continue
        try:
            d = json.loads(line)
        except json.JSONDecodeError:
            continue
        d["_search"] = name
        rows.append(d)
    (OUT / f"{name}.jsonl").write_text("\n".join(json.dumps(r) for r in rows) + ("\n" if rows else ""))
    if proc.stderr.strip():
        (OUT / f"{name}.err").write_text(proc.stderr[:8000])
    print(f"  probed {len(rows)}  rc={proc.returncode}", flush=True)
    return rows


def filter_rows(rows: list[dict], used: set[str], min_dur=7, max_dur=58, min_views=20_000) -> list[dict]:
    out = []
    for r in rows:
        vid = r.get("id") or ""
        title = r.get("title") or ""
        uploader = r.get("uploader") or r.get("channel") or ""
        dur = r.get("duration")
        views = r.get("view_count") or 0
        if not vid or vid in used:
            continue
        if dur is None:
            continue
        try:
            dur = float(dur)
        except (TypeError, ValueError):
            continue
        if dur < min_dur or dur > max_dur:
            continue
        if views and views < min_views:
            continue
        if SKIP_RE.search(title) or NEWS_RE.search(uploader):
            continue
        r["duration"] = dur
        r["view_count"] = views
        out.append(r)
    best = {}
    for r in out:
        vid = r["id"]
        if vid not in best or (r.get("view_count") or 0) > (best[vid].get("view_count") or 0):
            best[vid] = r
    return sorted(best.values(), key=lambda x: -(x.get("view_count") or 0))


def write_kept(name: str, kept: list[dict]) -> None:
    tsv = OUT / f"{name}.kept.tsv"
    with tsv.open("w") as f:
        for r in kept:
            f.write(
                f"{r.get('id')}\t{r.get('duration')}\t{r.get('view_count')}\t{r.get('title')}\t{r.get('uploader') or r.get('channel')}\t{r.get('webpage_url')}\n"
            )
    print(f"  kept {len(kept)} -> {tsv}", flush=True)


if __name__ == "__main__":
    if len(sys.argv) < 2:
        sys.exit("usage: ranking_hunt.py search NAME QUERY [--long] [--n=N] | probe NAME id id...")
    cmd = sys.argv[1]
    if cmd == "search":
        name, query = sys.argv[2], sys.argv[3]
        shorts = "--long" not in sys.argv
        n = 25
        for a in sys.argv[4:]:
            if a.startswith("--n="):
                n = int(a.split("=", 1)[1])
        rows = run_search(name, query, n=n, shorts=shorts)
        used = load_used()
        # For shorts filter searches, duration/views can be missing in flat mode.
        # Keep those too if title passes, we'll probe later.
        kept = filter_rows(rows, used, min_views=20_000)
        loose = []
        for r in rows:
            vid = r.get("id") or ""
            title = r.get("title") or ""
            if not vid or vid in used:
                continue
            if SKIP_RE.search(title):
                continue
            if r.get("duration") is None or r.get("view_count") is None:
                loose.append(r)
        write_kept(name, kept)
        if loose:
            (OUT / f"{name}.needprobe.jsonl").write_text("\n".join(json.dumps(r) for r in loose) + "\n")
            print(f"  needprobe {len(loose)}", flush=True)
    elif cmd == "probe":
        name = sys.argv[2]
        ids = sys.argv[3:]
        rows = probe_ids(ids, name)
        used = load_used()
        kept = filter_rows(rows, used, min_views=0)
        write_kept(name, kept)
    else:
        sys.exit("unknown command")
