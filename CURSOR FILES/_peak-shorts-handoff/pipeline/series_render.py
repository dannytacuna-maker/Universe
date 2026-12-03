"""Serialized mythology Shorts: Ken Burns stills, title badge, cliffhanger CTA.

This module is the series path only. The Reddit story path in make.py is
untouched unless --series is passed, in which case make.py delegates here.
"""

from __future__ import annotations

import json
import re
import subprocess
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

from . import config
from .captions import build_caption_video
from .music import (
    CINEMA_LICENSE,
    CINEMA_SOURCE,
    SCORE_LICENSE,
    SCORE_SOURCE,
    TARGET_LUFS,
    TARGET_TRUE_PEAK,
    apply_loudnorm_to_video,
    duck_music_to_voice,
    generate_cinematic_drone,
    generate_cinematic_score,
    match_to_voice_lufs,
    prepare_licensed_track,
    resolve_licensed_music,
)
from .render import extract_frames, probe_video
from .tts import VoiceTrack, ffprobe_duration, synthesize, synthesize_with_pauses

SERIES_ROOT = config.ROOT / "series"
DEFAULT_SERIES_VOICE = "en-US-ChristopherNeural"
DEFAULT_SERIES_RATE = 25
DEFAULT_V2_VOICE = "en-AU-WilliamMultilingualNeural"
DEFAULT_V2_RATE = -5
DEFAULT_V2_PITCH = "-5Hz"
TARGET_WPM = 190.0
MIN_WPM = 180.0
MAX_WPM = 200.0
MIN_SECONDS = 32.0
MAX_SECONDS = 42.0
V2_TARGET_WPM = 147.0
V2_MIN_SECONDS = 50.0
V2_MAX_SECONDS = 58.5
CAPTION_CENTER_Y = 1340
CINZEL_PATH = Path(
    "/usr/share/fonts/truetype/sand-box/google/Cinzel/Cinzel-VariableFont_wght.ttf"
)
GOLD = (232, 201, 120, 255)
GOLD_DIM = (201, 168, 86, 255)
CREAM = (245, 234, 210, 255)

HASHTAGS = [
    "#shorts",
    "#mythology",
    "#greekmythology",
    "#odyssey",
    "#youtubeshorts",
    "#homer",
    "#ancientgreece",
]

MOTIONS = {
    "in-up": {"z0": 1.06, "z1": 1.18, "x0": 0.50, "x1": 0.50, "y0": 0.58, "y1": 0.40},
    "in": {"z0": 1.05, "z1": 1.16, "x0": 0.50, "x1": 0.50, "y0": 0.50, "y1": 0.48},
    "right": {"z0": 1.08, "z1": 1.14, "x0": 0.36, "x1": 0.64, "y0": 0.48, "y1": 0.50},
    "in-down": {"z0": 1.06, "z1": 1.18, "x0": 0.50, "x1": 0.50, "y0": 0.40, "y1": 0.60},
    "out": {"z0": 1.18, "z1": 1.06, "x0": 0.50, "x1": 0.48, "y0": 0.44, "y1": 0.52},
    "in-left": {"z0": 1.08, "z1": 1.18, "x0": 0.60, "x1": 0.40, "y0": 0.50, "y1": 0.48},
    # Keep faces and the Cyclops eye in the upper third of a tall 9:16 still.
    "in-upper": {"z0": 1.03, "z1": 1.10, "x0": 0.50, "x1": 0.50, "y0": 0.16, "y1": 0.08},
}

# Tighter, slower moves for the v2 storytelling pace.
MOTIONS_SLOW = {
    "in-up": {"z0": 1.03, "z1": 1.09, "x0": 0.50, "x1": 0.50, "y0": 0.55, "y1": 0.42},
    "in": {"z0": 1.02, "z1": 1.08, "x0": 0.50, "x1": 0.50, "y0": 0.50, "y1": 0.48},
    "right": {"z0": 1.04, "z1": 1.07, "x0": 0.38, "x1": 0.60, "y0": 0.48, "y1": 0.50},
    "in-down": {"z0": 1.03, "z1": 1.09, "x0": 0.50, "x1": 0.50, "y0": 0.42, "y1": 0.56},
    "out": {"z0": 1.09, "z1": 1.03, "x0": 0.50, "x1": 0.48, "y0": 0.46, "y1": 0.52},
    "in-left": {"z0": 1.04, "z1": 1.09, "x0": 0.58, "x1": 0.42, "y0": 0.50, "y1": 0.48},
    "in-upper": {"z0": 1.02, "z1": 1.07, "x0": 0.50, "x1": 0.50, "y0": 0.14, "y1": 0.08},
}


@dataclass
class BeatClip:
    image: Path
    start: float
    end: float
    frames: int
    motion: str
    fx: str | None


def _run_ffmpeg(cmd: list[str]) -> None:
    proc = subprocess.run(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE, text=True)
    if proc.returncode != 0:
        raise RuntimeError(f"ffmpeg failed:\n{proc.stderr[-4000:]}")


def load_outline(series_id: str) -> dict:
    path = SERIES_ROOT / series_id / "outline.json"
    if not path.exists():
        raise FileNotFoundError(f"No outline at {path}")
    return json.loads(path.read_text("utf-8"))


def load_episode(outline: dict, part: int) -> dict:
    for ep in outline.get("episodes") or []:
        if int(ep["part"]) == int(part):
            return ep
    raise ValueError(f"Part {part} is not in the {outline.get('series_id')} outline")


def _norm_token(s: str) -> str:
    return re.sub(r"[^a-z0-9]+", "", s.lower())


def _norm_phrase(s: str) -> str:
    return " ".join(_norm_token(t) for t in s.split() if _norm_token(t))


def phrase_end_time(words, phrase: str, default: float) -> float:
    target = _norm_phrase(phrase)
    if not target or not words:
        return default
    texts = [w.text for w in words]
    for i in range(len(words)):
        for n in range(1, 8):
            j = i - n + 1
            if j < 0:
                break
            chunk = _norm_phrase(" ".join(texts[j : i + 1]))
            if chunk == target or chunk.endswith(target):
                return float(words[i].end)
    # Fallback: last word whose normalized form matches the last token.
    last = target.split()[-1]
    for w in reversed(words):
        if _norm_token(w.text) == last:
            return float(w.end)
    return default



def align_music_start(
    hit_video: float,
    video_dur: float,
    climax_times: list[float],
    track_dur: float,
    prefer: float | None = None,
) -> float:
    """Pick a start offset so a track climax lands on hit_video."""
    if not climax_times:
        return 0.0
    prefer = prefer if prefer is not None else climax_times[0]
    candidates: list[tuple[tuple[float, float], float, float]] = []
    for h in climax_times:
        start = h - hit_video
        if start >= -0.08 and (start + video_dur) <= (track_dur + 0.5):
            start = max(0.0, start)
            rank = (abs(h - prefer), start)
            candidates.append((rank, start, h))
    if candidates:
        candidates.sort()
        return round(candidates[0][1], 3)
    start = prefer - hit_video
    max_start = max(0.0, track_dur - video_dur)
    return round(min(max(start, 0.0), max_start), 3)


def map_beats(episode: dict, words, duration: float, stills_dir: Path, fps: int) -> list[BeatClip]:
    specs = episode["beats"]
    ends: list[float] = []
    for i, spec in enumerate(specs):
        default = duration * (i + 1) / len(specs)
        ends.append(min(phrase_end_time(words, spec["end_phrase"], default), duration))
    # Hold each still through the pause after its line, until the next phrase starts.
    for i in range(len(ends) - 1):
        for w in words:
            if w.start >= ends[i] - 1e-4:
                # Skip the ending word itself if we landed on it.
                if abs(w.end - ends[i]) < 0.08 and w.start < ends[i] - 0.02:
                    continue
                if w.start > ends[i] + 0.05:
                    ends[i] = w.start
                break
    # Force monotonic, last beat goes to the end.
    for i in range(1, len(ends)):
        if ends[i] <= ends[i - 1] + 0.35:
            ends[i] = min(ends[i - 1] + 0.35, duration)
    ends[-1] = duration
    starts = [0.0] + ends[:-1]

    raw_frames = [max(int(round((e - s) * fps)), 1) for s, e in zip(starts, ends)]
    total = max(int(round(duration * fps)), sum(raw_frames))
    raw_frames[-1] = max(raw_frames[-1] + (total - sum(raw_frames)), 1)

    clips: list[BeatClip] = []
    cursor = 0.0
    for spec, frames in zip(specs, raw_frames):
        image = stills_dir / spec["image"]
        if not image.exists():
            raise FileNotFoundError(f"Missing still: {image}")
        dur = frames / fps
        clips.append(
            BeatClip(
                image=image,
                start=cursor,
                end=cursor + dur,
                frames=frames,
                motion=spec.get("motion") or "in",
                fx=spec.get("fx"),
            )
        )
        cursor += dur
    return clips


def _cinzel(size: int, weight: int = 700) -> ImageFont.FreeTypeFont:
    font = ImageFont.truetype(str(CINZEL_PATH), size=size)
    try:
        font.set_variation_by_axes([weight])
    except Exception:
        pass
    return font


def _anton(size: int) -> ImageFont.FreeTypeFont:
    path = config.FONT_PATH if config.FONT_PATH.exists() else config.FONT_FALLBACK
    return ImageFont.truetype(str(path), size=size)


def _draw_tracked(draw: ImageDraw.ImageDraw, text: str, y: int, font, fill, tracking: int, stroke=0, stroke_fill=None, shadow=True) -> None:
    W = config.VIDEO_WIDTH
    widths = []
    for ch in text:
        bbox = draw.textbbox((0, 0), ch, font=font, stroke_width=stroke)
        widths.append(bbox[2] - bbox[0])
    total = sum(widths) + tracking * max(len(text) - 1, 0)
    x = (W - total) // 2
    for ch, w in zip(text, widths):
        if shadow:
            draw.text((x + 2, y + 3), ch, font=font, fill=(0, 0, 0, 180))
        draw.text(
            (x, y),
            ch,
            font=font,
            fill=fill,
            stroke_width=stroke,
            stroke_fill=stroke_fill or (0, 0, 0, 220),
        )
        x += w + tracking


def build_title_overlay(dest: Path, part: int, parts: int, series_title: str, style: str = "v1") -> Path:
    W, H = config.VIDEO_WIDTH, config.VIDEO_HEIGHT
    img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)
    # Soft top bar so the title and badge stay readable on bright stills.
    for y in range(300):
        a = int(170 * (1 - y / 300) ** 1.15)
        draw.line([(0, y), (W, y)], fill=(0, 0, 0, a))
    # Very light bottom vignette, kept well below the captions.
    for i, y in enumerate(range(H - 160, H)):
        a = int(90 * ((i + 1) / 160) ** 1.3)
        draw.line([(0, y), (W, y)], fill=(0, 0, 0, a))

    if style == "v2":
        # Subtle PART 1 only. Never show a part total.
        label = f"PART {part}"
        font = _cinzel(36, 600)
        _draw_tracked(
            draw,
            label,
            y=56,
            font=font,
            fill=(232, 201, 120, 210),
            tracking=10,
            stroke=1,
            stroke_fill=(20, 12, 4, 200),
        )
        dest.parent.mkdir(parents=True, exist_ok=True)
        img.save(dest, "PNG")
        return dest

    title = series_title.strip().upper()
    title_font = _cinzel(44, 700)
    title_y = 70
    _draw_tracked(draw, title, y=title_y, font=title_font, fill=GOLD, tracking=12, stroke=1, stroke_fill=(40, 24, 8, 255))

    # Thin gold rule clearly below the painted glyph box (Cinzel has a large top bearing).
    bbox = draw.textbbox((0, title_y), title, font=title_font, stroke_width=1)
    rule_y = bbox[3] + 16
    cx = W // 2
    draw.line([(cx - 150, rule_y), (cx + 150, rule_y)], fill=GOLD_DIM, width=2)

    badge = f"PART {part} / {parts}"
    badge_font = _anton(48)
    bb = draw.textbbox((0, 0), badge, font=badge_font)
    bw, bh = bb[2] - bb[0], bb[3] - bb[1]
    pad_x, pad_y = 28, 10
    bx1 = (W - bw) // 2 - pad_x
    by1 = rule_y + 18
    bx2 = (W + bw) // 2 + pad_x
    by2 = by1 + bh + pad_y * 2
    draw.rounded_rectangle([bx1, by1, bx2, by2], radius=18, fill=(0, 0, 0, 170), outline=GOLD_DIM, width=2)
    tx = (W - bw) // 2
    ty = by1 + pad_y - 2
    draw.text((tx + 2, ty + 3), badge, font=badge_font, fill=(0, 0, 0, 180))
    draw.text((tx, ty), badge, font=badge_font, fill=CREAM)

    dest.parent.mkdir(parents=True, exist_ok=True)
    img.save(dest, "PNG")
    return dest


def _prepare_still(src: Path, dest: Path) -> Path:
    """Center-crop to 9:16 and scale to 1080x1920."""
    im = Image.open(src).convert("RGB")
    w, h = im.size
    target = config.VIDEO_WIDTH / config.VIDEO_HEIGHT
    if w / h > target:
        new_w = int(round(h * target))
        left = (w - new_w) // 2
        im = im.crop((left, 0, left + new_w, h))
    elif w / h < target:
        new_h = int(round(w / target))
        top = (h - new_h) // 2
        im = im.crop((0, top, w, top + new_h))
    im = im.resize((config.VIDEO_WIDTH, config.VIDEO_HEIGHT), Image.Resampling.LANCZOS)
    dest.parent.mkdir(parents=True, exist_ok=True)
    im.save(dest, "PNG")
    return dest


def ken_burns_filter(
    frames: int,
    motion: str,
    fx: str | None,
    fps: int = 30,
    motion_table: dict | None = None,
) -> str:
    table = motion_table or MOTIONS
    m = table.get(motion, table.get("in", MOTIONS["in"]))
    z0, z1 = m["z0"], m["z1"]
    x0, x1 = m["x0"], m["x1"]
    y0, y1 = m["y0"], m["y1"]
    dur = max(frames / fps, 0.001)
    # Zoom/pan by scaling up over time, then cropping a moving 1080x1920 window.
    # x0/y0 are 0-1 positions in the leftover margin (0=left/top, 1=right/bottom).
    shake = ""
    if fx in {"shake-soft", "flash-shake", "rumble-flash"}:
        if fx == "shake-soft":
            sx = "4*sin(2*PI*t*16)*exp(-3*t)"
            sy = "3*sin(2*PI*t*13+1)*exp(-3*t)"
        elif fx == "flash-shake":
            sx = "11*sin(2*PI*t*18)*exp(-5*t)"
            sy = "8*sin(2*PI*t*15+0.7)*exp(-5*t)"
        else:
            # Ongoing rumble that grows slightly, plus a hit at the start.
            sx = "5*sin(2*PI*t*11)+4*sin(2*PI*t*19)+8*sin(2*PI*t*17)*exp(-4*t)"
            sy = "3*sin(2*PI*t*13+0.4)+3*sin(2*PI*t*23)"
        shake_x = f"+({sx})"
        shake_y = f"+({sy})"
    else:
        shake_x = ""
        shake_y = ""

    xexpr = f"max(0\\,min(iw-ow\\,(iw-ow)*({x0}+({x1}-{x0})*t/{dur:.4f}){shake_x}))"
    yexpr = f"max(0\\,min(ih-oh\\,(ih-oh)*({y0}+({y1}-{y0})*t/{dur:.4f}){shake_y}))"
    vf = (
        f"scale={config.VIDEO_WIDTH}:{config.VIDEO_HEIGHT}:flags=lanczos,setsar=1,"
        f"scale=w='{config.VIDEO_WIDTH}*({z0}+({z1}-{z0})*t/{dur:.4f})':"
        f"h='{config.VIDEO_HEIGHT}*({z0}+({z1}-{z0})*t/{dur:.4f})':eval=frame:flags=bicubic,"
        f"crop={config.VIDEO_WIDTH}:{config.VIDEO_HEIGHT}:x='{xexpr}':y='{yexpr}',"
        f"fps={fps}"
    )
    if fx in {"flash-shake", "rumble-flash"}:
        # Two-frame white hit, then a short settle.
        vf += ",eq=brightness='if(lt(t,0.07),0.65*(1-t/0.07),0)':eval=frame"
    return vf


def render_ken_burns_clip(
    still: Path,
    dest: Path,
    frames: int,
    motion: str,
    fx: str | None,
    fps: int = 30,
    motion_table: dict | None = None,
) -> Path:
    dest.parent.mkdir(parents=True, exist_ok=True)
    duration = frames / fps
    vf = ken_burns_filter(frames, motion, fx, fps, motion_table=motion_table)
    cmd = [
        config.FFMPEG,
        "-y",
        "-loop",
        "1",
        "-framerate",
        str(fps),
        "-t",
        f"{duration:.4f}",
        "-i",
        str(still),
        "-vf",
        vf,
        "-frames:v",
        str(frames),
        "-r",
        str(fps),
        "-an",
        "-c:v",
        "libx264",
        "-preset",
        "fast",
        "-crf",
        "14",
        "-pix_fmt",
        "yuv420p",
        str(dest),
    ]
    _run_ffmpeg(cmd)
    return dest


def concat_clips(clips: list[Path], dest: Path) -> Path:
    lst = dest.with_suffix(".concat")
    lines = ["ffconcat version 1.0"]
    for c in clips:
        lines.append(f"file '{c.resolve()}'")
    lst.write_text("\n".join(lines) + "\n", "utf-8")
    cmd = [
        config.FFMPEG,
        "-y",
        "-f",
        "concat",
        "-safe",
        "0",
        "-i",
        str(lst),
        "-c:v",
        "libx264",
        "-preset",
        "fast",
        "-crf",
        "14",
        "-pix_fmt",
        "yuv420p",
        "-r",
        str(config.VIDEO_FPS),
        "-an",
        str(dest),
    ]
    _run_ffmpeg(cmd)
    return dest


def _youtube_title(episode: dict) -> str:
    title = (episode.get("youtube_title") or episode.get("title") or "The Odyssey Part 1").strip()
    title = re.sub(r"\s+of\s+\d+\b", "", title, flags=re.I)
    title = re.sub(r"(Part\s+\d+)\s*/\s*\d+", r"\1", title, flags=re.I)
    if "#shorts" not in title.lower():
        title = title + " #Shorts"
    # YouTube soft limit around 100 chars.
    if len(title) > 100:
        title = title[:100].rsplit(" ", 1)[0]
    if "\u2014" in title or "–" in title:
        raise ValueError("Title contains an em dash or en dash")
    return title



def _cta_from_script(script: str) -> str:
    sentences = [s.strip() for s in re.split(r"(?<=[.!?])\s+", script) if s.strip()]
    if not sentences:
        return ""
    if len(sentences) >= 2:
        return " ".join(sentences[-2:])
    return sentences[-1]


def _music_credit(music_source: str | None, music_license: str | None) -> str:
    license_text = (music_license or "").strip()
    source_text = (music_source or "").strip()
    if license_text and "creativecommons.org" in license_text.lower():
        return license_text
    if source_text and license_text:
        return f"{source_text}. {license_text}"
    return source_text or license_text or f"{CINEMA_SOURCE}. {CINEMA_LICENSE}"


def _description(outline: dict, episode: dict, voice: VoiceTrack, music_source: str | None = None, music_license: str | None = None) -> str:
    hook = episode["script"].split(".")[0].strip() + "."
    # First two sentences make a stronger hook line in the description.
    sentences = [s.strip() for s in re.split(r"(?<=[.!?])\s+", episode["script"]) if s.strip()]
    hook_block = " ".join(sentences[:2]) if len(sentences) >= 2 else hook
    lines = [
        hook_block,
        "",
        f"{outline['series_title']}, Part {episode['part']}. {episode['title']}.",
        "A serialized retelling of Homer's Odyssey for Shorts.",
        "",
        _cta_from_script(episode.get("script") or ""),
        "",
        " ".join(HASHTAGS),
        "",
        f"Voice: {voice.voice} ({voice.engine}, {voice.rate})",
        "Background: original AI-generated cinematic stills, Ken Burns animation. No copyrighted footage.",
        f"Music: {_music_credit(music_source, music_license)}",
    ]
    text = "\n".join(lines)
    if "\u2014" in text or "–" in text:
        raise ValueError("Description contains an em dash or en dash")
    return text


def write_series_sidecar(
    dest: Path,
    outline: dict,
    episode: dict,
    voice: VoiceTrack,
    render_info: dict,
    video_path: Path,
    stills: list[str],
    music_used: bool,
    word_count: int,
    wpm: float,
    music_source: str | None = None,
    music_license: str | None = None,
) -> Path:
    payload = {
        "video": str(video_path),
        "created_at": datetime.now(timezone.utc).isoformat(),
        "title": _youtube_title(episode),
        "description": _description(outline, episode, voice, music_source=music_source, music_license=music_license),
        "hashtags": HASHTAGS,
        "tags": [
            "shorts",
            "mythology",
            "greek mythology",
            "odyssey",
            "homer",
            "ancient greece",
            "odysseus",
            "the odyssey",
        ],
        "categoryId": "24",
        "privacyStatus": "private",
        "madeForKids": False,
        "notifySubscribers": False,
        "series": {
            "id": outline["series_id"],
            "title": outline["series_title"],
            "season": outline.get("season", 1),
            "part": episode["part"],
            "parts": outline.get("parts") or len(outline.get("episodes") or []),
            "episode_title": episode["title"],
        },
        "script": {
            "text": episode["script"],
            "word_count": word_count,
            "hook": " ".join(
                s.strip()
                for s in re.split(r"(?<=[.!?])\s+", episode["script"])[:2]
                if s.strip()
            ),
        },
        "voice": {
            "engine": voice.engine,
            "voice": voice.voice,
            "rate": voice.rate,
            "duration": voice.duration,
            "word_timings": len(voice.words),
            "wpm": round(wpm, 1),
        },
        "background": {
            "style": outline.get("art_style"),
            "stills": stills,
            "source": "original AI-generated cinematic stills, Ken Burns animation",
            "license": "Original images generated for this series. No third-party artwork or game footage.",
        },
        "music": {
            "used": music_used,
            "source": (music_source or CINEMA_SOURCE) if music_used else None,
            "license": (music_license or CINEMA_LICENSE) if music_used else None,
        },
        "render": render_info,
    }
    dest.write_text(json.dumps(payload, indent=2) + "\n", "utf-8")
    return dest


def _first_sentence_end(words, script: str) -> float | None:
    # First sentence of the Odyssey part 1 script is "Odysseus had the war won."
    first = script.strip().split(".")[0].strip()
    t = phrase_end_time(words, first, -1)
    return None if t < 0 else t


def synthesize_series_voice(
    script: str,
    work_dir: Path,
    voice_name: str,
    rate_percent: int,
) -> tuple[VoiceTrack, int, float]:
    word_count = len(script.split())
    voice = synthesize(
        script,
        dest_wav=work_dir / "voice.wav",
        work_dir=work_dir,
        voice=voice_name,
        rate_percent=rate_percent,
        auto_pace=False,
    )
    wpm = word_count / max(voice.duration, 0.01) * 60.0
    # If edge-tts at the requested rate is still under 180 WPM, apply a
    # modest atempo so delivery lands near 190, staying inside 32-42s.
    if wpm < MIN_WPM or voice.duration > MAX_SECONDS:
        target_dur = min(max((word_count / TARGET_WPM) * 60.0, MIN_SECONDS), MAX_SECONDS)
        tempo = voice.duration / target_dur
        tempo = min(max(tempo, 1.0), 1.18)
        if tempo > 1.02:
            print(f"  [tts] {wpm:.1f} WPM at +{rate_percent}%; applying atempo {tempo:.3f}")
            voice = synthesize(
                script,
                dest_wav=work_dir / "voice.wav",
                work_dir=work_dir,
                voice=voice_name,
                rate_percent=rate_percent,
                auto_pace=False,
                tempo=tempo,
            )
            wpm = word_count / max(voice.duration, 0.01) * 60.0
    return voice, word_count, wpm


def final_composite(
    dest: Path,
    background: Path,
    voice: VoiceTrack,
    caption_video: Path | None,
    overlay: Path,
    music_path: Path | None,
    duration: float,
    grain: bool = False,
    music_volume: float = 0.13,
) -> dict:
    dest.parent.mkdir(parents=True, exist_ok=True)
    W, H, fps = config.VIDEO_WIDTH, config.VIDEO_HEIGHT, config.VIDEO_FPS
    fade = min(0.35, duration / 8)

    cmd = [
        config.FFMPEG,
        "-y",
        "-i",
        str(background),
        "-i",
        str(voice.audio_path),
        "-loop",
        "1",
        "-i",
        str(overlay),
    ]
    input_idx = 3
    music_idx = None
    cap_idx = None
    if music_path is not None:
        cmd += ["-i", str(music_path)]
        music_idx = input_idx
        input_idx += 1
    if caption_video is not None:
        from .captions import caption_ffmpeg_input

        cmd += caption_ffmpeg_input(caption_video)
        cap_idx = input_idx
        input_idx += 1

    filters = [
        f"[0:v]scale={W}:{H}:flags=lanczos,setsar=1,fps={fps},"
        f"trim=duration={duration:.3f},setpts=PTS-STARTPTS,"
        f"eq=contrast=1.05:brightness=-0.01:gamma=0.99:saturation=0.96,"
        f"vignette=PI/6,"
        + ("noise=alls=5:allf=t+u," if grain else "")
        + f"fade=t=in:st=0:d=0.22,fade=t=out:st={duration - fade:.3f}:d={fade:.3f}[bg]",
        f"[2:v]fps={fps},format=rgba,scale={W}:{H}:flags=lanczos,trim=duration={duration:.3f},setpts=PTS-STARTPTS[ov]",
        "[bg][ov]overlay=0:0:format=auto[titled]",
    ]
    if cap_idx is not None:
        filters.append(
            f"[{cap_idx}:v]fps={fps},format=rgba,scale={W}:{H}:flags=lanczos,setpts=PTS-STARTPTS[cap]"
        )
        filters.append("[titled][cap]overlay=0:0:format=auto[vout]")
        vlabel = "[vout]"
    else:
        vlabel = "[titled]"

    if music_idx is not None:
        filters.append(
            f"[1:a]aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo,"
            f"atrim=0:{duration:.3f},afade=t=in:d=0.05,afade=t=out:st={duration - fade:.3f}:d={fade:.3f}[voice]"
        )
        filters.append(
            f"[{music_idx}:a]aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo,"
            f"volume={music_volume:.3f},atrim=0:{duration:.3f},afade=t=out:st={duration - fade:.3f}:d={fade:.3f}[mus]"
        )
        filters.append(
            "[voice][mus]amix=inputs=2:duration=first:dropout_transition=0:normalize=0[aout]"
        )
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
    try:
        ln = apply_loudnorm_to_video(dest, dest, I=TARGET_LUFS, TP=TARGET_TRUE_PEAK)
        info_note = (
            f"  [loudnorm] {float(ln.get('input_i', 0)):.1f} LUFS -> "
            f"{TARGET_LUFS:.0f} LUFS, TP {TARGET_TRUE_PEAK} dB"
        )
        print(info_note)
    except Exception as exc:
        print(f"  [warn] loudnorm failed ({exc}); leaving unnormalized mix")
        ln = None
    info = probe_video(dest)
    info["audio_duration"] = ffprobe_duration(dest)
    if ln is not None:
        info["loudnorm"] = {
            "input_i": ln.get("input_i"),
            "input_tp": ln.get("input_tp"),
            "target_I": TARGET_LUFS,
            "target_TP": TARGET_TRUE_PEAK,
        }
    return info


def render_episode(
    series_id: str,
    part: int,
    out_dir: Path,
    work_root: Path,
    voice_name: str | None = None,
    rate_percent: int | None = None,
    no_music: bool = False,
    preview_frames: int = 3,
    version: int = 1,
    pitch: str | None = None,
    music_file: str | None = None,
    music_start: float | None = None,
    suffix: str | None = None,
) -> tuple[Path, Path, dict]:
    outline = load_outline(series_id)
    episode = load_episode(outline, part)
    script = (episode.get("script") or "").strip()
    if not script:
        raise ValueError(f"Part {part} has no script in the outline yet")
    if "\u2014" in script or "–" in script:
        raise ValueError("Script contains an em dash or en dash")

    v2 = version >= 2
    parts_count = int(outline.get("parts") or len(outline.get("episodes") or []))
    suffix = (suffix or "").strip() or None
    if v2:
        voice_name = voice_name or DEFAULT_V2_VOICE
        rate_percent = DEFAULT_V2_RATE if rate_percent is None else rate_percent
        pitch = pitch or DEFAULT_V2_PITCH
        work_dir = work_root / f"{series_id}_part{part}_{suffix or f'v{version}'}"
        slug = f"{series_id}_part{part}_{suffix or f'v{version}'}"
    else:
        voice_name = voice_name or DEFAULT_SERIES_VOICE
        rate_percent = DEFAULT_SERIES_RATE if rate_percent is None else rate_percent
        work_dir = work_root / f"{series_id}_part{part}{'_' + suffix if suffix else ''}"
        slug = f"{series_id}_part{part}{'_' + suffix if suffix else ''}"

    work_dir.mkdir(parents=True, exist_ok=True)
    stills_dir = SERIES_ROOT / series_id / "stills"
    out_dir.mkdir(parents=True, exist_ok=True)

    print(f"[series] {outline['series_title']}  part {part}" + ("" if v2 else f"/{parts_count}"))
    print(f"         {episode['title']}" + (f"  (v{version})" if v2 else ""))
    print(f"  [script] {len(script.split())} words")

    if v2:
        from pipeline.tts import pad_sentence_pauses

        raw = synthesize(
            script,
            dest_wav=work_dir / "voice_raw_take.wav",
            work_dir=work_dir,
            voice=voice_name,
            rate_percent=rate_percent,
            auto_pace=False,
            pitch=pitch or DEFAULT_V2_PITCH,
        )
        default_pause = float(episode.get("default_pause") or 0.80)
        voice = pad_sentence_pauses(
            raw,
            script,
            dest_wav=work_dir / "voice.wav",
            pauses=episode.get("pauses") or {},
            default_pause=default_pause,
        )
        word_count = len(script.split())
        wpm = word_count / max(voice.duration, 0.01) * 60.0
    else:
        voice, word_count, wpm = synthesize_series_voice(script, work_dir, voice_name, rate_percent)

    hook_end = _first_sentence_end(voice.words, script)
    print(
        f"  [tts] {voice.engine} {voice.voice} {voice.rate}  "
        f"{voice.duration:.2f}s  {wpm:.1f} WPM  {len(voice.words)} timings"
    )
    if hook_end is not None:
        print(f"  [tts] first sentence ends at {hook_end:.2f}s")

    if v2:
        if not (V2_MIN_SECONDS - 2.0 <= voice.duration <= V2_MAX_SECONDS + 1.0):
            print(
                f"  [warn] duration {voice.duration:.2f}s is outside the "
                f"{V2_MIN_SECONDS}-{V2_MAX_SECONDS}s window"
            )
        if not (140 - 10 <= wpm <= 155 + 10):
            print(f"  [warn] {wpm:.1f} WPM is outside the 140-155 target")
    else:
        if not (MIN_SECONDS - 1.5 <= voice.duration <= MAX_SECONDS + 1.5):
            print(
                f"  [warn] duration {voice.duration:.2f}s is outside the "
                f"{MIN_SECONDS}-{MAX_SECONDS}s window"
            )
        if not (MIN_WPM - 8 <= wpm <= MAX_WPM + 8):
            print(f"  [warn] {wpm:.1f} WPM is outside the {MIN_WPM}-{MAX_WPM} target")

    clips_meta = map_beats(episode, voice.words, voice.duration, stills_dir, config.VIDEO_FPS)
    prepared_dir = work_dir / "stills"
    kb_dir = work_dir / "clips"
    prepared_dir.mkdir(exist_ok=True)
    kb_dir.mkdir(exist_ok=True)
    motion_table = MOTIONS_SLOW if v2 else MOTIONS
    clip_paths: list[Path] = []
    for i, beat in enumerate(clips_meta, start=1):
        prepared = _prepare_still(beat.image, prepared_dir / beat.image.name)
        clip_path = kb_dir / f"beat_{i:02d}.mp4"
        print(
            f"  [beat {i}] {beat.start:.2f}-{beat.end:.2f}s  {beat.frames}f  "
            f"{beat.motion} {beat.fx or ''}  {beat.image.name}"
        )
        render_ken_burns_clip(
            prepared,
            clip_path,
            beat.frames,
            beat.motion,
            beat.fx,
            config.VIDEO_FPS,
            motion_table=motion_table,
        )
        clip_paths.append(clip_path)

    bg_path = work_dir / "kenburns.mp4"
    concat_clips(clip_paths, bg_path)
    print(f"  [bg] Ken Burns concat  {bg_path}")

    overlay = build_title_overlay(
        work_dir / "overlay.png",
        part=episode["part"],
        parts=parts_count,
        series_title=outline["series_title"],
        style="v2" if v2 else "v1",
    )

    captions = build_caption_video(
        voice.words,
        voice.duration,
        work_dir / "captions.mov",
        work_dir / "captions",
        center_y=CAPTION_CENTER_Y,
        backdrop=True,
        script=script,
        hold_gaps=1.05 if v2 else 0.95,
        max_words=3 if v2 else 5,
    )
    print(f"  [captions] {captions}")

    music_path = None
    music_volume = 0.13
    music_source = CINEMA_SOURCE
    music_license = CINEMA_LICENSE
    if not no_music:
        if music_file:
            track = resolve_licensed_music(music_file)
            start = music_start
            if start is None:
                hit_phrase = (episode.get("music_hit_phrase") or "").strip()
                if not hit_phrase:
                    sentences = [x.strip() for x in re.split(r"(?<=[.!?])\s+", script) if x.strip()]
                    if len(sentences) >= 2:
                        hit_phrase = sentences[-2]
                hit_t = phrase_end_time(voice.words, hit_phrase, -1) if hit_phrase else -1
                climaxes = [float(x) for x in (track.get("climax_times") or [])]
                track_dur = float(track.get("duration") or 0.0)
                if not track_dur:
                    try:
                        track_dur = float(probe_video(Path(track["file"]))["duration"])
                    except Exception:
                        track_dur = 0.0
                if hit_t and hit_t > 0 and climaxes and track_dur > 0:
                    prefer = float(track.get("prefer_climax") or climaxes[0])
                    start = align_music_start(
                        hit_t, voice.duration + 0.6, climaxes, track_dur, prefer=prefer
                    )
                    print(
                        f"  [music] auto-start {start:.2f}s so climax ~{prefer:.2f}s "
                        f"lands on '{hit_phrase}' at {hit_t:.2f}s"
                    )
                else:
                    start = float(track.get("start_offset") or 0.0)
            raw_music = work_dir / "score_raw.wav"
            prepare_licensed_track(
                Path(track["file"]),
                raw_music,
                duration=voice.duration + 0.6,
                start=start,
            )
            matched = work_dir / "score_matched.wav"
            match_to_voice_lufs(raw_music, voice.audio_path, matched)
            music_path = work_dir / "score_ducked.wav"
            duck_music_to_voice(
                matched,
                voice.audio_path,
                music_path,
                duration=voice.duration + 0.4,
                depth_db=-9.0,
                pause_db=-4.0,
            )
            music_volume = 1.0
            music_source = track.get("source") or (
                f"{track.get('title', 'Licensed track')} by {track.get('artist', 'unknown')}"
            )
            music_license = track.get("attribution") or track.get("license") or ""
            print(
                f"  [music] licensed '{track.get('title', music_file)}' "
                f"start={start:.1f}s, ducked  {music_path}"
            )
        elif v2:
            raw_music = work_dir / "score_raw.wav"
            hit_times = []
            hungry_t = phrase_end_time(voice.words, "he is hungry", -1)
            if hungry_t and hungry_t > 0:
                hit_times.append(hungry_t - 0.08)
            look_t = phrase_end_time(voice.words, "looks down at you", -1)
            riser_at = (look_t - 8.0) if look_t and look_t > 0 else max(voice.duration - 10.0, 0)
            generate_cinematic_score(
                raw_music,
                voice.duration + 0.6,
                hit_times=hit_times,
                riser_start=riser_at,
            )
            matched = work_dir / "score_matched.wav"
            match_to_voice_lufs(raw_music, voice.audio_path, matched)
            music_path = work_dir / "score_ducked.wav"
            duck_music_to_voice(
                matched,
                voice.audio_path,
                music_path,
                duration=voice.duration + 0.4,
                depth_db=-9.0,
                pause_db=-4.0,
            )
            music_volume = 1.0
            music_source = SCORE_SOURCE
            music_license = SCORE_LICENSE
            print(f"  [music] cinematic score, ducked  {music_path}")
        else:
            whooshes = [0.35]
            if len(clips_meta) >= 7:
                whooshes.append(clips_meta[6].start)
            if len(clips_meta) >= 8:
                whooshes.append(clips_meta[7].start + 0.4)
            if len(clips_meta) >= 9:
                whooshes.append(clips_meta[8].start + 0.2)
            music_path = work_dir / "drone.wav"
            generate_cinematic_drone(music_path, voice.duration + 0.4, whoosh_times=whooshes)
            print(f"  [music] cinematic drone  {music_path}")

    video_path = out_dir / f"{slug}.mp4"
    bg_dur = probe_video(bg_path)["duration"]
    duration = min(voice.duration, bg_dur, 59.5)
    info = final_composite(
        dest=video_path,
        background=bg_path,
        voice=voice,
        caption_video=captions,
        overlay=overlay,
        music_path=music_path,
        duration=duration,
        grain=v2,
        music_volume=music_volume,
    )
    print(
        f"  [render] {info['width']}x{info['height']}  "
        f"{info['duration']:.2f}s  {info.get('size', 0)} bytes"
    )

    sidecar = write_series_sidecar(
        dest=out_dir / f"{slug}.json",
        outline=outline,
        episode=episode,
        voice=voice,
        render_info=info,
        video_path=video_path,
        stills=[str(b.image) for b in clips_meta],
        music_used=music_path is not None,
        word_count=word_count,
        wpm=wpm,
        music_source=music_source if music_path is not None else None,
        music_license=music_license if music_path is not None else None,
    )

    if preview_frames > 0:
        frames_dir = out_dir / "frames"
        frames = extract_frames(video_path, frames_dir, count=preview_frames)
        print("  [preview]")
        for f in frames:
            print(f"    {f}")
        review_dir = work_dir / "review_frames"
        review_dir.mkdir(exist_ok=True)
        stamps = {
            "open": 0.25,
            "hook": min((hook_end or 1.5) + (0.35 if v2 else 0.0), duration - 0.05),
            "mid": duration * 0.45,
            "turn": clips_meta[6].start + 0.5 if len(clips_meta) > 6 else duration * 0.7,
            "close": max(duration - 1.6, duration * 0.9),
        }
        for name, ts in stamps.items():
            out = review_dir / f"{slug}_{name}.png"
            _run_ffmpeg(
                [
                    config.FFMPEG,
                    "-y",
                    "-ss",
                    f"{min(ts, duration - 0.05):.3f}",
                    "-i",
                    str(video_path),
                    "-frames:v",
                    "1",
                    "-q:v",
                    "2",
                    str(out),
                ]
            )
            print(f"    review {name} t={ts:.2f}s  {out}")

    qc = {
        "video": str(video_path),
        "sidecar": str(sidecar),
        "duration": info["duration"],
        "word_count": word_count,
        "wpm": wpm,
        "voice": voice.voice,
        "rate": voice.rate,
        "engine": voice.engine,
        "hook_end": hook_end,
        "script": script,
        "version": version,
    }
    print(f"  [done] {video_path}")
    return video_path, sidecar, qc


def main(args) -> int:
    out_dir = Path(getattr(args, "out", None) or config.OUT_DIR)
    work_root = Path(getattr(args, "work", None) or config.WORK_DIR)
    series_id = args.series
    part = int(getattr(args, "part", 1) or 1)
    version = 2 if getattr(args, "v2", False) else int(getattr(args, "version", 1) or 1)
    voice_name = getattr(args, "voice", None)
    if not voice_name or voice_name == config.DEFAULT_VOICE:
        voice_name = DEFAULT_V2_VOICE if version >= 2 else DEFAULT_SERIES_VOICE
    rate = getattr(args, "rate", None)
    no_music = bool(getattr(args, "no_music", False))
    preview = int(getattr(args, "preview_frames", 3) or 0)
    music_file = getattr(args, "music", None)
    music_start = getattr(args, "music_start", None)
    suffix = getattr(args, "suffix", None)
    try:
        render_episode(
            series_id=series_id,
            part=part,
            out_dir=out_dir,
            work_root=work_root,
            voice_name=voice_name,
            rate_percent=rate,
            no_music=no_music,
            preview_frames=preview,
            version=version,
            music_file=music_file,
            music_start=music_start,
            suffix=suffix,
        )
        return 0
    except Exception:
        import traceback

        traceback.print_exc()
        return 1
