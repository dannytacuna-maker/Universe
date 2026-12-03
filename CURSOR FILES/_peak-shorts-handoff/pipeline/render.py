"""Compose background, captions, voice and optional music into a 1080x1920 Short."""

from __future__ import annotations

import subprocess
from pathlib import Path

from . import config
from .background import BackgroundClip
from .captions import caption_ffmpeg_input
from .tts import VoiceTrack, ffprobe_duration


def _run_ffmpeg(cmd: list[str]) -> None:
    proc = subprocess.run(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE, text=True)
    if proc.returncode != 0:
        raise RuntimeError(f"ffmpeg render failed:\n{proc.stderr[-3000:]}")


def probe_video(path: Path) -> dict:
    cmd = [
        config.FFPROBE,
        "-v",
        "error",
        "-select_streams",
        "v:0",
        "-show_entries",
        "stream=width,height,codec_name,avg_frame_rate,nb_frames,duration",
        "-show_entries",
        "format=duration,size",
        "-of",
        "json",
        str(path),
    ]
    import json

    data = json.loads(subprocess.check_output(cmd, text=True))
    stream = (data.get("streams") or [{}])[0]
    fmt = data.get("format") or {}
    duration = float(fmt.get("duration") or stream.get("duration") or 0)
    width = int(stream.get("width") or 0)
    height = int(stream.get("height") or 0)
    return {
        "width": width,
        "height": height,
        "duration": duration,
        "codec": stream.get("codec_name"),
        "size": int(fmt.get("size") or 0),
        "avg_frame_rate": stream.get("avg_frame_rate"),
    }


def extract_frames(video: Path, dest_dir: Path, count: int = 3) -> list[Path]:
    dest_dir.mkdir(parents=True, exist_ok=True)
    info = probe_video(video)
    duration = max(info["duration"], 0.1)
    # Sample at 15%, 50%, 85% so we avoid pure fade/black edges.
    fracs = [0.15, 0.50, 0.85] if count == 3 else [((i + 1) / (count + 1)) for i in range(count)]
    paths: list[Path] = []
    for i, frac in enumerate(fracs, start=1):
        ts = min(duration * frac, max(duration - 0.05, 0))
        out = dest_dir / f"{video.stem}_frame{i}.png"
        cmd = [
            config.FFMPEG,
            "-y",
            "-ss",
            f"{ts:.3f}",
            "-i",
            str(video),
            "-frames:v",
            "1",
            "-q:v",
            "2",
            str(out),
        ]
        _run_ffmpeg(cmd)
        paths.append(out)
    return paths


def render_short(
    dest: Path,
    background: BackgroundClip,
    voice: VoiceTrack,
    caption_video: Path | None,
    music_path: Path | None,
    work_dir: Path,
) -> dict:
    dest.parent.mkdir(parents=True, exist_ok=True)
    duration = min(voice.duration, config.HARD_MAX_SECONDS)
    W, H, fps = config.VIDEO_WIDTH, config.VIDEO_HEIGHT, config.VIDEO_FPS

    # Scale + loop the procedural background, slight zoom for motion, fade out.
    fade = min(0.35, duration / 8)
    bg_filter = (
        f"scale={W}:{H}:flags=lanczos,setsar=1,fps={fps},"
        f"trim=duration={duration:.3f},setpts=PTS-STARTPTS,"
        f"fade=t=in:st=0:d=0.2,fade=t=out:st={duration - fade:.3f}:d={fade:.3f}"
    )

    cmd = [
        config.FFMPEG,
        "-y",
        "-stream_loop",
        "-1",
        "-i",
        str(background.path),
        "-i",
        str(voice.audio_path),
    ]
    input_idx = 2
    music_idx = None
    cap_idx = None
    if music_path is not None:
        cmd += ["-i", str(music_path)]
        music_idx = input_idx
        input_idx += 1
    if caption_video is not None:
        cmd += caption_ffmpeg_input(caption_video)
        cap_idx = input_idx
        input_idx += 1

    filters = [f"[0:v]{bg_filter}[bg]"]
    if cap_idx is not None:
        filters.append(
            f"[{cap_idx}:v]fps={fps},format=rgba,scale={W}:{H}:flags=lanczos,setpts=PTS-STARTPTS[cap]"
        )
        filters.append("[bg][cap]overlay=0:0:format=auto[vout]")
        vlabel = "[vout]"
    else:
        vlabel = "[bg]"

    if music_idx is not None:
        filters.append(
            f"[1:a]aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo,"
            f"atrim=0:{duration:.3f},afade=t=in:d=0.05,afade=t=out:st={duration - fade:.3f}:d={fade:.3f}[voice]"
        )
        filters.append(
            f"[{music_idx}:a]aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo,"
            f"volume=0.16,atrim=0:{duration:.3f},afade=t=out:st={duration - fade:.3f}:d={fade:.3f}[mus]"
        )
        filters.append("[voice][mus]amix=inputs=2:duration=first:dropout_transition=0:normalize=0[aout]")
        alabel = "[aout]"
    else:
        filters.append(
            f"[1:a]aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo,"
            f"atrim=0:{duration:.3f},afade=t=out:st={duration - fade:.3f}:d={fade:.3f}[aout]"
        )
        alabel = "[aout]"

    cmd += [
        "-filter_complex",
        ";".join(filters),
        "-map",
        vlabel,
        "-map",
        alabel,
        "-t",
        f"{duration:.3f}",
        "-r",
        str(fps),
        "-c:v",
        "libx264",
        "-preset",
        "fast",
        "-crf",
        "18",
        "-pix_fmt",
        "yuv420p",
        "-profile:v",
        "high",
        "-level",
        "4.2",
        "-c:a",
        "aac",
        "-b:a",
        "160k",
        "-movflags",
        "+faststart",
        "-shortest",
        str(dest),
    ]
    _run_ffmpeg(cmd)
    info = probe_video(dest)
    # Attach audio duration too.
    info["audio_duration"] = ffprobe_duration(dest)
    return info
