"""Render centered, word-pop captions as a transparent overlay video."""

from __future__ import annotations

import re
import subprocess
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

from . import config
from .tts import WordTiming

_DANGLING = {
    "a", "an", "the", "of", "to", "in", "on", "for", "and", "or",
    "with", "at", "from", "into", "onto", "upon", "your", "his",
    "her", "their", "toward", "towards", "over", "under",
}


def _font(path: Path, size: int) -> ImageFont.FreeTypeFont:
    return ImageFont.truetype(str(path), size=size)


def _font_path() -> Path:
    if config.FONT_PATH.exists():
        return config.FONT_PATH
    return config.FONT_FALLBACK


def group_phrases(words: list[WordTiming], max_words: int = 5) -> list[list[WordTiming]]:
    phrases: list[list[WordTiming]] = []
    current: list[WordTiming] = []
    for w in words:
        current.append(w)
        punct = w.text.endswith((".", "!", "?", ",", ";", ":")) or any(
            ch in w.text for ch in ".!?"
        )
        if (punct and len(current) >= 2) or len(current) >= max_words:
            phrases.append(current)
            current = []
    if current:
        phrases.append(current)
    return phrases



def _norm_token(s: str) -> str:
    return re.sub(r"[^a-z0-9]+", "", s.lower())


def _norm_phrase(s: str) -> str:
    return " ".join(_norm_token(t) for t in s.split() if _norm_token(t))


def group_phrases_from_script(
    words: list[WordTiming],
    script: str,
    max_words: int = 5,
) -> list[list[WordTiming]]:
    """Group TTS words using punctuation from the original script.

    edge-tts WordBoundary tokens usually drop commas and periods, so the
    default length-only grouper can run a caption across a sentence break.
    """
    script_tokens = [t for t in script.replace("\n", " ").split() if t]
    annotated: list[tuple[WordTiming, str]] = []
    si = 0
    for w in words:
        target = _norm_phrase(w.text)
        acc = ""
        punct = ""
        while si < len(script_tokens):
            tok = script_tokens[si]
            si += 1
            core = _norm_token(tok)
            if not core:
                m = re.search(r"[.,!?;:]+$", tok)
                if m:
                    punct = m.group(0)
                continue
            acc = (acc + " " + core).strip()
            m = re.search(r"[.,!?;:]+$", tok)
            if m:
                punct = m.group(0)
            if _norm_phrase(acc) == target:
                break
            # TTS sometimes merges tokens (e.g. "Part 2").
            if target.startswith(_norm_phrase(acc)) and len(acc) < len(target):
                continue
            # Mismatch: keep what we have and stop so we do not drift far.
            break
        annotated.append((w, punct))

    phrases: list[list[WordTiming]] = []
    current: list[WordTiming] = []
    for w, punct in annotated:
        current.append(w)
        strong = any(ch in punct for ch in ".!?")
        weak = any(ch in punct for ch in ",;:")
        if strong or (weak and len(current) >= 2) or len(current) >= max_words:
            if (
                len(current) >= max_words
                and not strong
                and _norm_token(current[-1].text) in _DANGLING
                and len(current) > 1
            ):
                leftover = current.pop()
                phrases.append(current)
                current = [leftover]
            else:
                phrases.append(current)
                current = []
    if current:
        phrases.append(current)
    return phrases


def _measure(draw: ImageDraw.ImageDraw, text: str, font: ImageFont.FreeTypeFont) -> tuple[int, int]:
    bbox = draw.textbbox((0, 0), text, font=font, stroke_width=config.CAPTION_STROKE)
    return bbox[2] - bbox[0], bbox[3] - bbox[1]


def _layout_phrase(
    words: list[str],
    highlight: int,
    base_size: int,
) -> list[list[tuple[str, int, bool, int]]]:
    """Return lines of (text, font_size, highlighted, width). May shrink to fit."""
    font_path = _font_path()
    # Dummy image for measuring.
    img = Image.new("RGBA", (config.VIDEO_WIDTH, 200), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)
    size = base_size
    space = None

    while size >= config.CAPTION_MIN_SIZE:
        fonts = {
            False: _font(font_path, size),
            True: _font(font_path, int(size * 1.12)),
        }
        space = _measure(draw, " ", fonts[False])[0] + 8
        # Pack into lines that fit CAPTION_MAX_WIDTH.
        lines: list[list[tuple[str, int, bool, int]]] = []
        line: list[tuple[str, int, bool, int]] = []
        line_w = 0
        ok = True
        for i, word in enumerate(words):
            label = word.upper()
            hi = i == highlight
            w, _ = _measure(draw, label, fonts[hi])
            extra = 0 if not line else space
            if line and line_w + extra + w > config.CAPTION_MAX_WIDTH:
                lines.append(line)
                line = [(label, int(size * (1.12 if hi else 1.0)), hi, w)]
                line_w = w
            else:
                line.append((label, int(size * (1.12 if hi else 1.0)), hi, w))
                line_w += extra + w
        if line:
            lines.append(line)
        # Reject if any single word is wider than the max at this size.
        for ln in lines:
            if any(item[3] > config.CAPTION_MAX_WIDTH for item in ln):
                ok = False
        if ok and len(lines) <= 3:
            return lines
        size -= 4
    return lines  # best effort at min size


def render_phrase_png(
    dest: Path,
    words: list[str],
    highlight: int,
    center_y: int | None = None,
    backdrop: bool = False,
) -> Path:
    W, H = config.VIDEO_WIDTH, config.VIDEO_HEIGHT
    img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)
    font_path = _font_path()
    lines = _layout_phrase(words, highlight, config.CAPTION_BASE_SIZE)

    # Measure line heights.
    line_heights = []
    line_widths = []
    font_cache: dict[int, ImageFont.FreeTypeFont] = {}
    for ln in lines:
        sizes = [item[1] for item in ln]
        fs = max(sizes) if sizes else config.CAPTION_BASE_SIZE
        font_cache[fs] = font_cache.get(fs) or _font(font_path, fs)
        # Height from a representative letter.
        _, h = _measure(draw, "Ag", font_cache[fs])
        line_heights.append(h)
        space = _measure(draw, " ", _font(font_path, min(sizes)))[0] + 8
        width = sum(item[3] for item in ln) + space * max(len(ln) - 1, 0)
        line_widths.append(width)

    gap = 8
    total_h = sum(line_heights) + gap * max(len(lines) - 1, 0)
    cy = config.CAPTION_CENTER_Y if center_y is None else center_y
    y = cy - total_h // 2

    if backdrop and line_widths:
        pad_x, pad_y = 40, 22
        box_w = max(line_widths)
        left = max(16, (W - box_w) // 2 - pad_x)
        right = min(W - 16, (W + box_w) // 2 + pad_x)
        top = max(16, y - pad_y)
        bottom = min(H - 16, y + total_h + pad_y)
        plate = Image.new("RGBA", (W, H), (0, 0, 0, 0))
        ImageDraw.Draw(plate).rounded_rectangle(
            [left, top, right, bottom],
            radius=28,
            fill=(0, 0, 0, 118),
        )
        img = Image.alpha_composite(img, plate)
        draw = ImageDraw.Draw(img)

    for ln, lh, lw in zip(lines, line_heights, line_widths):
        x = (W - lw) // 2
        for i, (label, fs, hi, ww) in enumerate(ln):
            font = font_cache.get(fs) or _font(font_path, fs)
            fill = config.CAPTION_HIGHLIGHT if hi else config.CAPTION_FILL
            # Soft drop shadow.
            draw.text(
                (x + 3, y + 4),
                label,
                font=font,
                fill=(0, 0, 0, 180),
                stroke_width=0,
            )
            draw.text(
                (x, y),
                label,
                font=font,
                fill=fill,
                stroke_width=config.CAPTION_STROKE,
                stroke_fill=config.CAPTION_STROKE_COLOR,
            )
            space = _measure(draw, " ", font)[0] + 8
            x += ww + space
        y += lh + gap

    dest.parent.mkdir(parents=True, exist_ok=True)
    img.save(dest, "PNG")
    return dest


def build_caption_video(
    words: list[WordTiming],
    duration: float,
    dest: Path,
    work_dir: Path,
    center_y: int | None = None,
    backdrop: bool = False,
    script: str | None = None,
    hold_gaps: float = 0.0,
    max_words: int | None = None,
) -> Path | None:
    """Build a transparent HEVC/VP9 or PNG-concat overlay matching `duration`."""
    if not words:
        return None
    if script:
        phrases = group_phrases_from_script(
            words, script, max_words=max_words or 5
        )
    else:
        phrases = group_phrases(words, max_words=max_words or 5)
    frames_dir = work_dir / "caption_frames"
    frames_dir.mkdir(parents=True, exist_ok=True)

    # concat demuxer list: still images with durations.
    events: list[tuple[float, float, Path]] = []  # start, end, png
    png_cache: dict[tuple, Path] = {}
    idx = 0
    for phrase in phrases:
        labels = [w.text for w in phrase]
        start = phrase[0].start
        end = phrase[-1].end
        # Extend a hair so the last word does not flash off too soon.
        end = min(max(end, start + 0.12), duration)
        for i, w in enumerate(phrase):
            key = (tuple(labels), i)
            if key not in png_cache:
                png = frames_dir / f"c_{idx:04d}.png"
                render_phrase_png(
                    png, labels, i, center_y=center_y, backdrop=backdrop
                )
                png_cache[key] = png
                idx += 1
            w_start = max(w.start, start)
            w_end = w.end if i < len(phrase) - 1 else end
            if i < len(phrase) - 1:
                w_end = phrase[i + 1].start
            if w_end <= w_start:
                w_end = w_start + 0.05
            events.append((w_start, w_end, png_cache[key]))

    if hold_gaps > 0 and events:
        held: list[tuple[float, float, Path]] = []
        for i, (start, end, png) in enumerate(events):
            if i + 1 < len(events):
                nxt = events[i + 1][0]
                if 0 < nxt - end <= hold_gaps:
                    end = nxt
            held.append((start, end, png))
        events = held

    # Fill any leading gap with a blank transparent frame.
    blank = frames_dir / "blank.png"
    if not blank.exists():
        Image.new("RGBA", (config.VIDEO_WIDTH, config.VIDEO_HEIGHT), (0, 0, 0, 0)).save(blank)

    concat = work_dir / "captions.concat"
    lines = ["ffconcat version 1.0"]
    cursor = 0.0
    for start, end, png in events:
        if start > cursor + 0.01:
            lines.append(f"file '{blank.resolve()}'")
            lines.append(f"duration {start - cursor:.4f}")
        lines.append(f"file '{png.resolve()}'")
        lines.append(f"duration {max(end - start, 0.04):.4f}")
        cursor = end
    if cursor < duration:
        lines.append(f"file '{blank.resolve()}'")
        lines.append(f"duration {duration - cursor:.4f}")
    # ffmpeg concat quirk: repeat the last file without duration.
    last_file = blank.resolve() if cursor >= duration or not events else events[-1][2].resolve()
    lines.append(f"file '{last_file}'")
    concat.write_text("\n".join(lines) + "\n", "utf-8")

    dest.parent.mkdir(parents=True, exist_ok=True)
    # Prefer returning the concat list. The final render consumes it as a
    # transparent still-image stream, which is much cheaper than a lossless mov.
    dest_concat = dest.with_suffix(".concat")
    dest_concat.write_text(concat.read_text("utf-8"), "utf-8")
    return dest_concat


def caption_ffmpeg_input(caption_path: Path) -> list[str]:
    """Extra ffmpeg input args for a caption concat list or a pre-rendered video."""
    if caption_path.suffix == ".concat" or caption_path.name.endswith(".concat"):
        return ["-f", "concat", "-safe", "0", "-i", str(caption_path)]
    return ["-i", str(caption_path)]
