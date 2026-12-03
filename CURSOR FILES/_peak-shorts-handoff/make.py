#!/usr/bin/env python3
"""Build ready-to-upload YouTube Shorts from Reddit stories or a series episode.

Usage:
    python /workspace/shorts/make.py --count 2
    python /workspace/shorts/make.py --series odyssey --part 1
    python /workspace/shorts/make.py --series odyssey --part 1 --v2
    python /workspace/shorts/make.py --ranking dogs --suffix sample
"""

from __future__ import annotations

import argparse
import os
import re
import sys
import traceback
from pathlib import Path

ROOT = Path(__file__).resolve().parent
VENV_PYTHON = ROOT / ".venv" / "bin" / "python"


def _ensure_venv() -> None:
    if not VENV_PYTHON.exists():
        return
    if Path(sys.executable).resolve() != VENV_PYTHON.resolve():
        os.execv(str(VENV_PYTHON), [str(VENV_PYTHON), *sys.argv])


_ensure_venv()

# Pipeline imports happen after the venv hop so edge-tts / pillow are visible.
from pipeline import config  # noqa: E402
from pipeline.background import STYLES, background_for_post  # noqa: E402
from pipeline.captions import build_caption_video  # noqa: E402
from pipeline.metadata import write_sidecar  # noqa: E402
from pipeline.music import music_for_post  # noqa: E402
from pipeline.reddit import (  # noqa: E402
    fetch_candidate_posts,
    load_used_ids,
    mark_used,
)
from pipeline.render import extract_frames, probe_video, render_short  # noqa: E402
from pipeline.script import rewrite_story  # noqa: E402
from pipeline.tts import synthesize  # noqa: E402


def slugify(post_id: str, hook: str) -> str:
    short = post_id[3:] if post_id.startswith("t3_") else post_id
    hook_s = re.sub(r"[^a-z0-9]+", "-", hook.lower())
    hook_s = hook_s.strip("-")[:42]
    return f"{short}_{hook_s or 'short'}"


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    p = argparse.ArgumentParser(description="Produce automated YouTube Shorts")
    p.add_argument("--count", type=int, default=1, help="How many videos to produce")
    p.add_argument("--out", type=Path, default=config.OUT_DIR, help="Output directory")
    p.add_argument("--work", type=Path, default=config.WORK_DIR, help="Scratch directory")
    p.add_argument("--voice", default=None, help="edge-tts voice name")
    p.add_argument("--no-music", action="store_true", help="Skip the procedural music bed")
    p.add_argument(
        "--series",
        default=None,
        help="Render a named series episode instead of a Reddit story, e.g. odyssey",
    )
    p.add_argument("--part", type=int, default=1, help="Series part number (use with --series)")
    p.add_argument(
        "--ranking",
        default=None,
        help="Render a licensed ranking Short, e.g. dogs (writes ranking_<id>.mp4)",
    )
    p.add_argument(
        "--rate",
        type=int,
        default=None,
        help="edge-tts rate percent for series mode, e.g. 25 for +25%%",
    )
    p.add_argument(
        "--v2",
        action="store_true",
        help="Render the slower v2 cut of a series episode (writes *_v2.mp4, leaves v1 in place)",
    )
    p.add_argument(
        "--version",
        type=int,
        default=1,
        help="Series render version (2 is the same as --v2)",
    )
    p.add_argument(
        "--music",
        default="C",
        help=(
            "Licensed music file or catalog id (A, B, C, lightless-dawn, "
            "the-descent, dark-walk). Series mode only. Default is C, "
            "Kevin MacLeod's Dark Walk."
        ),
    )
    p.add_argument(
        "--music-start",
        type=float,
        default=None,
        dest="music_start",
        help="Start offset in seconds inside the licensed track (series mode)",
    )
    p.add_argument(
        "--suffix",
        default=None,
        help="Optional output name suffix, e.g. final writes odyssey_part1_final.mp4",
    )
    p.add_argument(
        "--subreddit",
        action="append",
        default=None,
        help="Limit to one or more subreddits (repeatable)",
    )
    p.add_argument(
        "--preview-frames",
        type=int,
        default=3,
        help="Extract this many PNG frames from the first video",
    )
    p.add_argument(
        "--style",
        default=None,
        help="Ranking style. Default is ref_hardcut. Use --style aura_v1 for the approved Aura layout, mix_v1 for the rejected mixed format, or v7 for the old RGB glitch + hook style.",
    )
    p.add_argument(
        "--leave-1-empty",
        dest="leave_one_empty",
        action="store_true",
        default=None,
        help=(
            "Show list slots 1..5 but never fill #1, and end on a hard cut after #2. "
            "This is the default for --style aura_v1 when the category has 4 clips "
            "numbered 5..2 (no #1 clip). Use --no-leave-1-empty to opt out."
        ),
    )
    p.add_argument(
        "--no-leave-1-empty",
        dest="leave_one_empty",
        action="store_false",
        help="Fill a real #1 instead of leaving slot 1 empty.",
    )
    return p.parse_args(argv)


def main(argv: list[str] | None = None) -> int:
    args = parse_args(argv)
    if args.ranking:
        from pipeline.ranking_render import main as ranking_main

        return ranking_main(args)
    if args.series:
        from pipeline.series_render import main as series_main

        return series_main(args)

    if not args.voice:
        args.voice = config.DEFAULT_VOICE

    out_dir: Path = args.out
    work_root: Path = args.work
    out_dir.mkdir(parents=True, exist_ok=True)
    work_root.mkdir(parents=True, exist_ok=True)
    config.CACHE_DIR.mkdir(parents=True, exist_ok=True)

    used = load_used_ids()
    print(f"[make] used stories already on file: {len(used)}")
    needed = max(args.count * 4, args.count + 3)
    posts = fetch_candidate_posts(
        used=used,
        subreddits=args.subreddit,
        needed=needed,
    )
    print(f"[make] usable unused stories: {len(posts)}")
    if not posts:
        print("[make] no usable stories found. Check network / Reddit rate limits.")
        return 2

    produced: list[tuple[Path, Path]] = []
    errors: list[str] = []

    for post in posts:
        if len(produced) >= args.count:
            break
        print(f"\n[make] story {post.id}  r/{post.subreddit}  ({len(post.selftext)} chars)")
        print(f"       title: {post.title[:100]}")
        work_dir = work_root / post.short_id
        work_dir.mkdir(parents=True, exist_ok=True)
        try:
            script = rewrite_story(post)
            print(f"  [script] {script.word_count} words via {script.method}")
            print(f"  [script] hook: {script.hook}")
            print(f"  [script] {script.text[:220]}...")

            voice = synthesize(
                script.text,
                dest_wav=work_dir / "voice.wav",
                work_dir=work_dir,
                voice=args.voice,
            )
            print(
                f"  [tts] {voice.engine} {voice.voice}  "
                f"{voice.duration:.2f}s  {len(voice.words)} word timings"
            )
            if voice.duration < 20:
                raise RuntimeError(f"narration too short ({voice.duration:.1f}s)")

            style = STYLES[len(produced) % len(STYLES)]
            bg = background_for_post(post.id, work_dir, style=style)
            print(f"  [bg] style={bg.style} seed={bg.seed}  {bg.path}")

            cap_path = work_dir / "captions.mov"
            captions = build_caption_video(
                voice.words, voice.duration, cap_path, work_dir / "captions"
            )
            print(f"  [captions] {captions}")

            music_path = music_source = music_license = None
            if not args.no_music:
                music_path, music_source, music_license = music_for_post(
                    post.id, voice.duration, work_dir
                )
                print(f"  [music] procedural bed  {music_path}")

            slug = slugify(post.id, script.hook)
            video_path = out_dir / f"{slug}.mp4"
            info = render_short(
                dest=video_path,
                background=bg,
                voice=voice,
                caption_video=captions,
                music_path=music_path,
                work_dir=work_dir,
            )
            print(
                f"  [render] {info['width']}x{info['height']}  "
                f"{info['duration']:.2f}s  {info.get('size', 0)} bytes"
            )
            sidecar = write_sidecar(
                dest=out_dir / f"{slug}.json",
                post=post,
                script=script,
                voice=voice,
                background=bg,
                render_info=info,
                music_source=music_source,
                music_license=music_license,
                video_path=video_path,
            )
            mark_used(post.id)
            produced.append((video_path, sidecar))
            try:
                copied = config.publish_to_archive(video_path, sidecar)
                if copied:
                    print(f"  [archive] {[str(c) for c in copied]}")
            except Exception as exc:  # noqa: BLE001
                print(f"  [archive] warning: copy failed: {exc}")
            print(f"  [done] {video_path}")
        except Exception as exc:
            traceback.print_exc()
            errors.append(f"{post.id}: {exc}")
            print(f"  [error] skipping {post.id}: {exc}")
            continue

    if not produced:
        print("[make] failed to produce any videos")
        for e in errors:
            print("  -", e)
        return 1

    first_video = produced[0][0]
    if args.preview_frames > 0:
        frames_dir = out_dir / "frames"
        frames = extract_frames(first_video, frames_dir, count=args.preview_frames)
        print(f"\n[make] preview frames from {first_video.name}:")
        for f in frames:
            print(f"  {f}")

    print("\n[make] finished videos:")
    for video, sidecar in produced:
        info = probe_video(video)
        print(
            f"  {video}  {info['width']}x{info['height']}  {info['duration']:.2f}s  "
            f"sidecar={sidecar.name}"
        )
    if errors:
        print("[make] some stories failed:")
        for e in errors:
            print("  -", e)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
