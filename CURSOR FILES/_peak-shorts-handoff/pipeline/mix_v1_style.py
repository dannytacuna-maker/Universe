"""mix_v1 style helpers: Clips Blast packing plus Peak Shorts identity.

Used by ranking_render when --style mix_v1 (or category style mix_v1).
"""

from __future__ import annotations

import math
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter, ImageFont

from . import config

WIDTH = config.VIDEO_WIDTH
HEIGHT = config.VIDEO_HEIGHT
FPS = config.VIDEO_FPS

YELLOW = (255, 224, 0, 255)
WHITE = (255, 255, 255, 255)
BLACK = (0, 0, 0, 255)
RED_ARROW = (230, 16, 16, 255)
HOOK_YELLOW = (255, 230, 40, 255)

RANK_FILL_MIX = {
    1: (255, 210, 0, 255),    # gold
    2: (255, 145, 0, 255),    # orange
    3: (230, 25, 25, 255),    # red
    4: (0, 229, 255, 255),    # cyan
    5: (255, 255, 255, 255),  # white
}

PRESET = {
    "transition": "cut",
    "transition_duration": 0.0,
    "hook_enabled": True,
    "default_hook": "(the last one is crazy)",
    "chrome_delay_frames": 0,
    "no_cut_sfx": True,
    "no_transition_sfx": True,
    "target_duration": (15.0, 25.0),
    "hard_max_duration": 25.5,
    "approved_sfx_only": True,
    "max_punch_sfx_per_clip": 1,
    "prefer_procedural_sfx": False,
    "allow_punch_zoom": True,
    "max_punch_zoom": 1.22,
    "default_punch_zoom": 1.16,
    "auto_vine_boom": True,
    "target_lufs": -10.0,
    "true_peak": 0.0,
    "lra": 3.0,
    "sfx_volume_scale": 0.90,
    "duck_ratio": 1.12,
    "duck_threshold": 0.28,
    "music_volume": 0.0,
    "full_bleed": True,
    "frame_mode": "cover",
    "header_style": "mix_v1",
    "header_height": 220,
    "header_opacity": 1.0,
    "bait_mode": False,
}


def is_mix_v1(category: dict | None, layout: dict | None = None) -> bool:
    name = ""
    if category:
        name = str(category.get("style") or "")
    if not name and layout:
        name = str(layout.get("style") or layout.get("header_style") or "")
    return name.strip().lower() in {"mix_v1", "mix", "mixed"}


def apply_overrides(category: dict) -> dict:
    """Force mixed-format fields even if the JSON still has the old layout."""
    p = PRESET
    category["style"] = "mix_v1"
    category["transition"] = "cut"
    category["transition_duration"] = 0.0
    category["full_bleed"] = True
    category["frame_mode"] = "cover"
    category.pop("fit_zoom", None)
    category["header_style"] = "mix_v1"
    category["header_height"] = int(category.get("header_height") or p["header_height"])
    category["header_opacity"] = 1.0
    category["chrome_delay_frames"] = 0
    category["chrome_fade_frames"] = 0
    category["music_volume"] = 0.0
    category["bait_mode"] = False
    category["_hook_enabled"] = True
    hook = category.get("hook")
    if hook in (None, "", False):
        category["hook"] = p["default_hook"]
    # Drop the hidden-#1 end card.
    category["end_card"] = {"duration": 0, "title": "", "subtitle": ""}
    category["target_duration"] = list(p["target_duration"])
    category["hard_max_duration"] = p["hard_max_duration"]
    category["_no_cut_sfx"] = True
    category["_approved_sfx_only"] = True
    category["_max_punch_sfx_per_clip"] = 1
    category["_prefer_procedural_sfx"] = False
    category["_allow_punch_zoom"] = True
    category["_auto_vine_boom"] = category.get("auto_vine_boom", True)
    category["_target_lufs"] = float(category.get("target_lufs") or p["target_lufs"])
    category["_true_peak"] = float(category.get("true_peak") if category.get("true_peak") is not None else p["true_peak"])
    category["_lra"] = float(category.get("lra") or p["lra"])
    category["_sfx_volume_scale"] = float(category.get("sfx_volume_scale") or p["sfx_volume_scale"])
    # Show #1 last. If play_order/ranks omitted 1, they get rebuilt from clips.
    clips = list(category.get("clips") or [])
    ranks = sorted({int(c["rank"]) for c in clips}, reverse=True)
    if ranks:
        category["ranks"] = ranks
        category["play_order"] = ranks
    # Default punch zoom on each clip so payoffs pop.
    for clip in clips:
        clip["_allow_punch_zoom"] = True
        if not clip.get("punches") and clip.get("punch_at") is None:
            dur = float(clip.get("duration") or 3.0)
            clip["punch_at"] = max(0.35, dur - 0.55)
        if float(clip.get("punch_zoom") or 1.0) <= 1.0:
            clip["punch_zoom"] = float(p["default_punch_zoom"])
        # Soft / none meme SFX for ASMR still keep an optional quiet boom later.
        clip["cut_sfx"] = ""
    return category


def apply_layout(layout: dict, category: dict | None = None) -> dict:
    """Black bar, hook over the footage, left overlay list, low watermark."""
    bar_h = int((category or {}).get("header_height") or PRESET["header_height"])
    bar_h = max(180, min(260, bar_h // 2 * 2))
    layout["style"] = "mix_v1"
    layout["header_style"] = "mix_v1"
    layout["header_opacity"] = 1.0
    layout["bar_y"] = 0
    layout["bar_h"] = bar_h
    layout["accent_h"] = 5
    layout["full_bleed"] = True
    layout["slot_y"] = 0
    layout["slot_h"] = HEIGHT
    layout["frame_mode"] = "cover"
    layout["chrome_delay_frames"] = 0
    layout["chrome_delay_s"] = 0.0
    layout["chrome_fade_frames"] = 0
    layout["chrome_fade_s"] = 0.0
    # Hook sits just under the bar, over the video.
    hook_text = layout.get("hook_text") or ""
    hook_size = 42
    hook_y = bar_h + 18
    layout["hook_size"] = hook_size
    layout["hook_y"] = hook_y
    layout["hook_stroke"] = 5
    layout["hook_over_footage"] = True
    # Title stays inside the black bar.
    # Rank list starts under the hook, left side.
    hook_block = (hook_size + 16) if hook_text else 8
    layout["rank_x"] = 40
    layout["rank_y0"] = hook_y + hook_block + 8
    layout["rank_spacing"] = 112
    layout["rank_number_size"] = 56
    layout["rank_label_size"] = 32
    layout["wm_y"] = 1620
    layout["rank_fill"] = dict(RANK_FILL_MIX)
    # Title plan may have placed the hook inside the bar; move it out.
    # Keep title_y / title_size from the header plan if they already fit.
    if layout.get("title_y") is None or int(layout.get("title_y") or 0) < 20:
        layout["title_y"] = 36
    return layout


def paint_title_bar(width: int, bar_h: int) -> Image.Image:
    """Solid black bar with a thin yellow rule along the bottom edge."""
    bar = Image.new("RGBA", (width, bar_h), (0, 0, 0, 255))
    d = ImageDraw.Draw(bar)
    d.rectangle([0, bar_h - 5, width, bar_h], fill=(255, 210, 0, 255))
    return bar


def _font(size: int, weight: int = 900) -> ImageFont.FreeTypeFont:
    path = Path("/usr/share/fonts/truetype/sand-box/google/Montserrat/Montserrat-VariableFont_wght.ttf")
    fallback = Path(getattr(config, "FONT_FALLBACK", "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"))
    font = ImageFont.truetype(str(path if path.exists() else fallback), size)
    try:
        font.set_variation_by_axes([weight])
    except (AttributeError, OSError, ValueError):
        pass
    return font


def _text_size(font, text: str) -> tuple[int, int]:
    bbox = font.getbbox(text)
    return bbox[2] - bbox[0], bbox[3] - bbox[1]


def _outlined(draw, xy, text, font, fill, stroke=6, stroke_fill=BLACK):
    draw.text(xy, text, font=font, fill=fill, stroke_width=stroke, stroke_fill=stroke_fill, anchor="lt")


def draw_hook_layer(layout: dict) -> Image.Image:
    img = Image.new("RGBA", (WIDTH, HEIGHT), (0, 0, 0, 0))
    text = (layout.get("hook_text") or "").strip()
    if not text:
        return img
    font = _font(int(layout.get("hook_size") or 42), 800)
    tw, th = _text_size(font, text)
    x = (WIDTH - tw) // 2
    y = int(layout.get("hook_y") or (int(layout.get("bar_h") or 220) + 18))
    d = ImageDraw.Draw(img)
    _outlined(d, (x, y), text, font, HOOK_YELLOW, stroke=int(layout.get("hook_stroke") or 5))
    return img


def _caption_words(clip: dict) -> list[dict]:
    """Return [{text, at, color}, ...] for word-pop captions."""
    raw = clip.get("captions")
    dur = float(clip.get("_actual_duration") or clip.get("duration") or 3.0)
    punch = clip.get("punch_at")
    if punch is None:
        punch = max(0.4, dur - 0.5)
    punch = float(punch)
    if not raw:
        # Fall back to a short punchline split.
        text = (clip.get("punchline") or "").strip()
        words = [w for w in text.replace("  ", " ").split(" ") if w]
        # Keep 2-4 tokens, drop a trailing emoji-only last word already handled upstream.
        raw = words[:4] if words else []
    out = []
    if not raw:
        return out
    if isinstance(raw, str):
        raw = [w for w in raw.split(" ") if w]
    t0 = 0.28
    step = 0.28
    for i, item in enumerate(raw):
        if isinstance(item, str):
            word, at, color = item, None, None
        else:
            word = str(item.get("text") or "").strip()
            at = item.get("at")
            color = item.get("color")
        if not word:
            continue
        if at is None:
            at = t0 + i * step
            # Last word lands near the payoff if timing was not authored.
            if i == len(raw) - 1:
                at = min(max(float(at), punch - 0.15), max(0.2, dur - 0.12))
        color = color or ("yellow" if i % 2 == 0 else "white")
        out.append({"text": word, "at": float(at), "color": color})
    return out


def draw_captions_png(words_visible: list[dict], y: int = 1380) -> Image.Image:
    """Stack visible caption words in the lower center (yellow / white)."""
    img = Image.new("RGBA", (WIDTH, HEIGHT), (0, 0, 0, 0))
    if not words_visible:
        return img
    font = _font(78, 900)
    sizes = []
    for w in words_visible:
        tw, th = _text_size(font, w["text"])
        sizes.append((tw, th))
    total_h = sum(s[1] for s in sizes) + 8 * (len(sizes) - 1)
    y0 = int(y) - total_h // 2
    d = ImageDraw.Draw(img)
    cy = y0
    for w, (tw, th) in zip(words_visible, sizes):
        fill = YELLOW if str(w.get("color") or "yellow") == "yellow" else WHITE
        x = (WIDTH - tw) // 2
        # Nudge right of the left rank list a little if needed, but keep centered.
        _outlined(d, (x, cy), w["text"], font, fill, stroke=8)
        cy += th + 8
    return img


def draw_arrow_png(angle_deg: float = -25.0, scale: float = 1.0) -> Image.Image:
    """A big curved red arrow, tip at the top-left of a transparent canvas."""
    w, h = int(420 * scale), int(620 * scale)
    img = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    # Build a curved shaft as a thick arc, then a triangular head.
    # Coordinates are authored pointing up-left, then rotated.
    # Shaft: quadratic-ish polygon.
    pts_outer = []
    pts_inner = []
    # Parametric curve from bottom-right to upper-left.
    steps = 24
    thick = 42 * scale
    for i in range(steps + 1):
        t = i / steps
        # Ease: start (0.82w, 0.92h) to (0.28w, 0.28h)
        x = (0.82 - 0.54 * t) * w
        y = (0.92 - 0.64 * t * t) * h
        # Tangent for thickness
        if i == 0:
            dx, dy = -0.4, -0.6
        else:
            x0 = (0.82 - 0.54 * (t - 1 / steps)) * w
            y0 = (0.92 - 0.64 * (t - 1 / steps) ** 2) * h
            dx, dy = x - x0, y - y0
        mag = math.hypot(dx, dy) or 1
        nx, ny = -dy / mag, dx / mag
        pts_outer.append((x + nx * thick / 2, y + ny * thick / 2))
        pts_inner.append((x - nx * thick / 2, y - ny * thick / 2))
    poly = pts_outer + list(reversed(pts_inner))
    d.polygon(poly, fill=RED_ARROW)
    # Arrow head at the end of the curve.
    tip_x, tip_y = pts_outer[-1][0] * 0.5 + pts_inner[-1][0] * 0.5, (pts_outer[-1][1] + pts_inner[-1][1]) / 2
    # Extend tip further up-left
    tip_x -= 18 * scale
    tip_y -= 18 * scale
    # Head orientation
    hx, hy = -0.55, -0.84
    mag = math.hypot(hx, hy)
    hx, hy = hx / mag, hy / mag
    px, py = -hy, hx
    head_len = 150 * scale
    head_w = 92 * scale
    base_x = tip_x - hx * head_len * 0.55
    base_y = tip_y - hy * head_len * 0.55
    head = [
        (tip_x, tip_y),
        (base_x + px * head_w, base_y + py * head_w),
        (base_x - px * head_w, base_y - py * head_w),
    ]
    d.polygon(head, fill=RED_ARROW)
    # Soft edge
    glow = img.filter(ImageFilter.GaussianBlur(1))
    out = Image.alpha_composite(Image.new("RGBA", img.size, (0, 0, 0, 0)), glow)
    out = Image.alpha_composite(out, img)
    if abs(angle_deg) > 0.5:
        out = out.rotate(angle_deg, resample=Image.Resampling.BICUBIC, expand=True)
    return out


def place_arrow(clip: dict) -> dict:
    """Default arrow placement: tip near the subject, from the lower-right."""
    raw = clip.get("arrow")
    if raw is False:
        return {}
    raw = dict(raw or {})
    fx = float(clip.get("focus_x") if clip.get("focus_x") is not None else 0.55)
    fy = float(clip.get("focus_y") if clip.get("focus_y") is not None else 0.48)
    # Keep the tip in the open field, right of the list, under the hook.
    tip_x = int(raw.get("x") if raw.get("x") is not None else min(980, max(420, fx * WIDTH + 40)))
    tip_y = int(raw.get("y") if raw.get("y") is not None else min(1250, max(520, fy * HEIGHT + 80)))
    angle = float(raw.get("angle") if raw.get("angle") is not None else -22)
    scale = float(raw.get("scale") if raw.get("scale") is not None else 1.0)
    at = raw.get("at")
    if at is None:
        at = clip.get("punch_at")
        if at is None:
            dur = float(clip.get("_actual_duration") or clip.get("duration") or 3.0)
            at = max(0.4, dur - 0.6)
    return {"x": tip_x, "y": tip_y, "angle": angle, "scale": scale, "at": float(at)}


def draw_arrow_layer(spec: dict, work: Path | None = None) -> Image.Image:
    img = Image.new("RGBA", (WIDTH, HEIGHT), (0, 0, 0, 0))
    if not spec:
        return img
    arrow = draw_arrow_png(angle_deg=float(spec.get("angle") or 0), scale=float(spec.get("scale") or 1.0))
    # Place so the tip (approx top-left after rotation) sits on (x, y).
    # After rotation the tip is near the bounding-box top; pin that to the tip point.
    # Use the first opaque pixel from the top as the tip.
    alpha = arrow.split()[-1]
    bbox = alpha.getbbox()
    if not bbox:
        return img
    # Find the top-most opaque pixel, then the leftmost on that row, as tip.
    tip_ax, tip_ay = bbox[0], bbox[1]
    for yy in range(bbox[1], bbox[3]):
        found = False
        for xx in range(bbox[0], bbox[2]):
            if alpha.getpixel((xx, yy)) > 80:
                tip_ax, tip_ay = xx, yy
                found = True
                break
        if found:
            break
    dest_x = int(spec["x"]) - tip_ax
    dest_y = int(spec["y"]) - tip_ay
    # Clip paste
    tmp = Image.new("RGBA", (WIDTH, HEIGHT), (0, 0, 0, 0))
    tmp.paste(arrow, (dest_x, dest_y), arrow)
    return tmp


def caption_windows(clip: dict, start: float, end: float, work: Path, idx: int) -> list[tuple[float, float, Path]]:
    """Timed caption (and later arrow-combined) overlays for one clip."""
    words = _caption_words(clip)
    out = []
    if not words:
        return out
    for i in range(len(words)):
        visible = words[: i + 1]
        t0 = start + float(visible[-1]["at"])
        t1 = end
        png = work / f"cap_{idx}_{i}.png"
        draw_captions_png(visible).save(png)
        out.append((t0, t1, png))
    # Later windows should replace earlier ones, so the caller overlays in order
    # and later enable-windows sit on top. Trim previous window end to next start
    # so we do not stack stale earlier-only states... actually later pngs already
    # include earlier words, so we should end previous when the next starts.
    trimmed = []
    for i, (t0, t1, png) in enumerate(out):
        if i + 1 < len(out):
            t1 = out[i + 1][0]
        if t1 - t0 >= 0.04:
            trimmed.append((t0, t1, png))
    return trimmed


def arrow_window(clip: dict, start: float, end: float, work: Path, idx: int) -> tuple[float, float, Path] | None:
    spec = place_arrow(clip)
    if not spec:
        return None
    t0 = start + float(spec["at"])
    if t0 >= end - 0.05:
        t0 = max(start, end - 0.45)
    png = work / f"arrow_{idx}.png"
    draw_arrow_layer(spec).save(png)
    return (t0, end, png)


def sfx_name_map() -> dict:
    """Keep vine_boom itself; map close cousins onto it."""
    mapping = dict(getattr(config, "RANKING_SFX_NAME_MAP", {}) or {})
    mapping.pop("vine_boom", None)
    mapping["short_boom"] = "vine_boom"
    mapping["vine_dramatic"] = "vine_boom"
    return mapping


def approved_sfx() -> set[str]:
    base = {str(n).strip().lower().replace(" ", "_") for n in (getattr(config, "RANKING_APPROVED_MEME_SFX", ()) or ())}
    base.add("vine_boom")
    return base


def soft_category(category: dict | None) -> bool:
    if not category:
        return False
    name = str(category.get("sfx_intensity") or category.get("sfx_profile") or "").lower()
    cid = str(category.get("id") or "")
    title = str(category.get("title") or "").lower()
    if name == "soft":
        return True
    if "asmr" in cid or "honey" in cid or "slime" in cid:
        return True
    if "asmr" in title or "satisfying" in title or "honey" in title:
        return True
    return False


def inject_vine_booms(events: list[dict], clips: list[dict], category: dict | None = None) -> list[dict]:
    """Add a vine boom on each clip's payoff. Keep at most 1 other meme SFX."""
    if category is not None and category.get("_auto_vine_boom") is False:
        return events
    soft = soft_category(category)
    # Rebuild, grouping by rank/clip.
    trans = [e for e in events if e.get("role") == "transition"]
    rest = [e for e in events if e.get("role") != "transition"]
    # Timeline acc from clip durations (events already have absolute times).
    acc = 0.0
    out = list(trans)
    n = len(clips)
    for i, clip in enumerate(clips):
        dur = float(clip.get("_actual_duration") or clip["duration"])
        start = acc
        end = acc + dur
        punch = clip.get("punch_at")
        if punch is None and clip.get("punches"):
            punch = clip["punches"][0].get("at")
        if punch is None:
            punch = max(0.35, dur - 0.5)
        hit_t = start + float(punch)
        # Existing punch SFX for this clip, excluding vine_boom.
        existing = [e for e in rest if e.get("rank") == clip["rank"] and start - 0.01 <= float(e.get("hit_t") or e["t"]) < end + 0.01]
        booms = [e for e in existing if e.get("name") == "vine_boom"]
        others = [e for e in existing if e.get("name") != "vine_boom"]
        if soft:
            # ASMR: no extra meme SFX. Quiet vine boom, or skip if clip asked for none.
            others = []
            if clip.get("no_vine_boom"):
                booms = []
            elif not booms:
                booms = [{
                    "name": "vine_boom",
                    "t": max(0.0, hit_t),
                    "hit_t": hit_t,
                    "volume": 0.32,
                    "role": "vine_boom",
                    "rank": clip["rank"],
                    "clip_end": end,
                    "finale": i == n - 1,
                    "max_dur": 0.7,
                    "align": True,
                }]
            else:
                for b in booms:
                    b["volume"] = min(float(b.get("volume") or 0.32), 0.36)
        else:
            others = others[:1]
            if not booms and not clip.get("no_vine_boom"):
                booms = [{
                    "name": "vine_boom",
                    "t": max(0.0, hit_t),
                    "hit_t": hit_t,
                    "volume": 0.92,
                    "role": "vine_boom",
                    "rank": clip["rank"],
                    "clip_end": end,
                    "finale": i == n - 1,
                }]
        out.extend(others)
        out.extend(booms)
        acc += dur
    return out
