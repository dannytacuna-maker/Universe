"""Render AuraShorts-style ranked compilation Shorts.

Usage (via make.py):
    python /workspace/shorts/make.py --ranking dogs_v2

Clip audio is the main bed. Meme SFX live in assets/sfx/ and are reused
across categories. Watermark defaults to config.WATERMARK_TEXT.
"""

from __future__ import annotations

import json
import math
import subprocess
import sys
from datetime import datetime, timezone
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter, ImageFont

from . import config
from . import mix_v1_style
from . import aura_v1_style

ROOT = config.ROOT
SERIES_DIR = ROOT / "series" / "ranking"
CLIPS_LOG = config.DATA_DIR / "ranking_used_clips.json"
MUSIC_DIR = ROOT / "assets" / "music"
MUSIC_LICENSES = MUSIC_DIR / "licenses.json"
SFX_DIR = getattr(config, "SFX_DIR", ROOT / "assets" / "sfx")
SFX_MYINSTANTS_DIR = getattr(config, "SFX_MYINSTANTS_DIR", SFX_DIR / "myinstants")
DEFAULT_WATERMARK = getattr(config, "WATERMARK_TEXT", "Peak Shorts")
DEFAULT_TITLE_BAR = getattr(config, "TITLE_BAR", {
    "name": "peak_crown",
    "gradient": [[0.0, [6, 24, 42]], [0.45, [10, 6, 14]], [1.0, [52, 8, 16]]],
    "accent": [245, 197, 24],
    "accent_height": 6,
    "glow": True,
    "glow_left": [0, 200, 235],
    "glow_right": [220, 30, 40],
})
PERCUSSIVE_SFX = {
    "vine_boom", "bruh", "metal_pipe", "metal_pipe_clang", "short_boom", "record_scratch",
    "airhorn", "whoosh", "whoosh_clean", "fart_reverb", "fart_quick",
    "vine_dramatic", "rizz", "wow", "anime_wow", "anime_ahh", "faaah", "piuw",
    "capcut_explosion", "punch_thud", "dramatic_ding", "rgb_glitch",
}

SOFT_SFX = {"whoosh_clean", "whoosh", "dramatic_ding", "aura", "sparkle", "rgb_glitch"}


def _sfx_profile(category: dict | None = None) -> dict:
    """Return the SFX intensity profile for a category (default: full)."""
    name = "full"
    if category:
        name = (
            category.get("sfx_intensity")
            or category.get("sfx_profile")
            or "full"
        )
    profiles = getattr(config, "SFX_PROFILES", {}) or {}
    prof = dict(profiles.get(name) or profiles.get("full") or {})
    prof["name"] = name
    if "volume_scale" not in prof:
        prof["volume_scale"] = float(getattr(config, "SFX_VOLUME_SCALE", 0.45))
    if "max_sfx_duration" not in prof:
        prof["max_sfx_duration"] = float(getattr(config, "SFX_MAX_DURATION", 1.25))
    return prof


def _allow_flash(profile: dict) -> bool:
    if not getattr(config, "RANKING_ALLOW_FLASH", False):
        return False
    return bool(profile.get("allow_flash", False))


def _allow_shake(profile: dict) -> bool:
    if not getattr(config, "RANKING_ALLOW_SHAKE", False):
        return False
    return float(profile.get("max_shake") or 0) > 0


def _allow_punch_zoom(profile: dict) -> bool:
    if profile.get("allow_punch_zoom"):
        return float(profile.get("max_punch_zoom") or 1.0) > 1.0
    if not getattr(config, "RANKING_ALLOW_PUNCH_ZOOM", False):
        return False
    return float(profile.get("max_punch_zoom") or 1.0) > 1.0


def _apply_profile_to_clip(clip: dict, profile: dict) -> None:
    """Enforce profile limits. Flash, punch-zoom, and shake stay off globally."""
    if not _allow_flash(profile):
        clip["flash"] = 0
        clip["flash_at"] = []
        for pu in clip.get("punches") or []:
            pu["flash"] = 0
    if not _allow_shake(profile):
        clip["punch_shake"] = 0.0
        for pu in clip.get("punches") or []:
            pu["shake"] = 0.0
    else:
        max_shake = profile.get("max_shake")
        if max_shake is not None:
            if float(clip.get("punch_shake") or 0) > float(max_shake):
                clip["punch_shake"] = float(max_shake)
            for pu in clip.get("punches") or []:
                if float(pu.get("shake") or 0) > float(max_shake):
                    pu["shake"] = float(max_shake)
    if not _allow_punch_zoom(profile):
        # Keep any static framing zoom; strip only the animated punch-in.
        clip["punch_zoom"] = 1.0
        for pu in clip.get("punches") or []:
            pu["zoom"] = 1.0
    else:
        max_zoom = profile.get("max_punch_zoom")
        if max_zoom:
            mz = float(max_zoom)
            if float(clip.get("punch_zoom") or 1.0) > mz:
                clip["punch_zoom"] = mz
            for pu in clip.get("punches") or []:
                if pu.get("zoom") is not None and float(pu["zoom"]) > mz:
                    pu["zoom"] = mz
    if clip.get("cut_sfx") is None and profile.get("cut_sfx"):
        clip["cut_sfx"] = profile["cut_sfx"]


def _profile_allows_sfx(name: str, profile: dict) -> bool:
    if _sfx_is_blocked(name):
        return False
    allow = profile.get("allow")
    deny = set(profile.get("deny") or [])
    if name in deny:
        return False
    if allow:
        return name in set(allow)
    return True

WIDTH = config.VIDEO_WIDTH
HEIGHT = config.VIDEO_HEIGHT
FPS = config.VIDEO_FPS


# Named style overlays. Production default is ref_hardcut. The old v7
# glitch + hook style stays available with --style v7 or "style": "v7".
RANKING_STYLES = {
    "ref_hardcut": {
        "transition": "cut",
        "transition_duration": 0.0,
        "hook": "",
        "hook_enabled": False,
        "chrome_delay_frames": 6,  # AniRank-style open
        "no_cut_sfx": True,
        "no_transition_sfx": True,
        "target_duration": (30.0, 35.0),
        "hard_max_duration": 35.5,
        "approved_sfx_only": True,
        "max_punch_sfx_per_clip": 1,
        "prefer_procedural_sfx": True,
    },
    "mix_v1": {
        "transition": "cut",
        "transition_duration": 0.0,
        "hook_enabled": True,
        "chrome_delay_frames": 0,
        "no_cut_sfx": True,
        "no_transition_sfx": True,
        "target_duration": (15.0, 25.0),
        "hard_max_duration": 25.5,
        "approved_sfx_only": True,
        "max_punch_sfx_per_clip": 1,
        "prefer_procedural_sfx": False,
    },
    "aura_v1": {
        "transition": "cut",
        "transition_duration": 0.0,
        "hook_enabled": False,
        "chrome_delay_frames": 0,
        "no_cut_sfx": True,
        "no_transition_sfx": True,
        "target_duration": (19.0, 23.0),
        "hard_max_duration": 25.0,
        "approved_sfx_only": True,
        "max_punch_sfx_per_clip": 0,
        "prefer_procedural_sfx": False,
    },
    "v7": {
        "transition": "rgb_glitch",
        "transition_duration": 0.50,
        "hook_enabled": True,
        "chrome_delay_frames": 0,
        "no_cut_sfx": False,
        "no_transition_sfx": False,
        "target_duration": (45.0, 58.0),
        "hard_max_duration": 59.5,
        "approved_sfx_only": False,
        "prefer_procedural_sfx": False,
    },
}
STYLE_ALIASES = {
    "hardcut": "ref_hardcut",
    "hard_cut": "ref_hardcut",
    "hard-cut": "ref_hardcut",
    "glitch": "v7",
    "rgb_glitch": "v7",
    "mix": "mix_v1",
    "mixed": "mix_v1",
    "mix-v1": "mix_v1",
    "aura": "aura_v1",
    "aura-v1": "aura_v1",
    "aurav1": "aura_v1",
}

_SFX_PREFER_PROCEDURAL = False


def _style_name(category: dict | None, override: str | None = None) -> str:
    raw = override if override not in (None, "") else (category or {}).get("style")
    if raw in (None, ""):
        raw = getattr(config, "RANKING_DEFAULT_STYLE", "ref_hardcut")
    name = str(raw).strip().lower()
    return STYLE_ALIASES.get(name, name)


def _apply_ranking_style(category: dict, override: str | None = None) -> dict:
    """Apply a named style. Default is ref_hardcut."""
    name = _style_name(category, override)
    category["style"] = name
    preset = RANKING_STYLES.get(name)
    if not preset:
        return category
    if "transition" in preset:
        category["transition"] = preset["transition"]
    if "transition_duration" in preset:
        category["transition_duration"] = preset["transition_duration"]
    if preset.get("hook_enabled") is False or preset.get("hook") == "":
        category["hook"] = ""
        category["_hook_enabled"] = False
    elif preset.get("hook_enabled"):
        category["_hook_enabled"] = True
        if category.get("hook") == "":
            category.pop("hook", None)
    if "chrome_delay_frames" in preset and category.get("chrome_delay_frames") is None:
        category["chrome_delay_frames"] = preset["chrome_delay_frames"]
    # v7 must force chrome on from frame 0 even if a stale delay is on the JSON,
    # unless the category explicitly set chrome_delay_frames after style apply.
    if name == "v7" and category.get("chrome_delay_frames") is None:
        category["chrome_delay_frames"] = 0
    if "target_duration" in preset and category.get("target_duration") is None:
        category["target_duration"] = list(preset["target_duration"])
    if "hard_max_duration" in preset and category.get("hard_max_duration") is None:
        category["hard_max_duration"] = preset["hard_max_duration"]
    if preset.get("no_cut_sfx") or preset.get("no_transition_sfx"):
        category["_no_cut_sfx"] = True
        for clip in category.get("clips") or []:
            clip["cut_sfx"] = ""
    else:
        category["_no_cut_sfx"] = False
    category["_approved_sfx_only"] = bool(preset.get("approved_sfx_only"))
    category["_max_punch_sfx_per_clip"] = int(preset.get("max_punch_sfx_per_clip") or 0)
    category["_prefer_procedural_sfx"] = bool(preset.get("prefer_procedural_sfx"))
    if name == "mix_v1":
        mix_v1_style.apply_overrides(category)
    if name == "aura_v1":
        aura_v1_style.apply_overrides(category)
    return category


def _chrome_delay_s(category: dict | None = None, layout: dict | None = None) -> float:
    frames = None
    if category is not None and category.get("chrome_delay_frames") is not None:
        frames = int(category.get("chrome_delay_frames") or 0)
    if layout is not None and layout.get("chrome_delay_frames") is not None:
        frames = int(layout["chrome_delay_frames"] or 0)
    if frames is None:
        default_style = str(getattr(config, "RANKING_DEFAULT_STYLE", "ref_hardcut") or "")
        if default_style in {"v7", "glitch", "rgb_glitch"}:
            frames = 0
        else:
            frames = int(getattr(config, "RANKING_CHROME_DELAY_FRAMES", 6) or 0)
    if frames <= 0:
        return 0.0
    return float(frames) / float(FPS)


# AuraShorts-matching header: full-width bar at y=0. Two-line 18.33% (352px),
# one-line 16.15% (310px). Title text sits in the lower half of the bar.
TITLE_BAR_RATIO_TWO = 0.1833
TITLE_BAR_RATIO_ONE = 0.1615
TITLE_BAR_H_TWO = 352
TITLE_BAR_H_ONE = 310

# YouTube Shorts safe area. Nothing important in the top, bottom, or right margins.
SAFE_TOP = int(round(HEIGHT * float(getattr(config, "RANKING_SAFE_TOP", 0.13))))
SAFE_BOTTOM = int(round(HEIGHT * float(getattr(config, "RANKING_SAFE_BOTTOM", 0.22))))
SAFE_RIGHT = int(round(WIDTH * float(getattr(config, "RANKING_SAFE_RIGHT", 0.14))))
SAFE_LEFT = int(getattr(config, "RANKING_SAFE_LEFT_PX", 48))
SAFE_TOP = SAFE_TOP // 2 * 2
SAFE_BOTTOM = SAFE_BOTTOM // 2 * 2
SAFE_RIGHT = SAFE_RIGHT // 2 * 2
# fit_blur default: ~half-screen action band just under the slim header.
# The #5-#2 list and @handle sit only in the blur beneath the video.
FIT_BLUR_BAND_H = 936          # 900-960px of the 1920px frame
FIT_BLUR_HEADER_GAP = 0        # flush under the header
FIT_BLUR_LIST_GAP = 40         # video bottom to first rank
FIT_BLUR_WM_GAP = 40           # last rank to watermark
FIT_BLUR_WM_MAX_Y = 1640       # keep @handle above Shorts' bottom UI
FIT_BLUR_EXTRA_ZOOM_MAX = 1.15
FIT_MODE = str(getattr(config, "RANKING_FIT_MODE", "contain"))
CONTENT_FOCUS_Y = 0.52

COLORS = {
    "white": (255, 255, 255, 255),
    "red": (255, 28, 36, 255),
    "cyan": (0, 229, 255, 255),
    "gold": (255, 210, 0, 255),
    "yellow": (255, 224, 0, 255),
    "orange": (255, 145, 0, 255),
    "rank_red": (230, 25, 25, 255),
    "black": (0, 0, 0, 255),
}

RANK_FILL = {
    1: COLORS["gold"],
    2: COLORS["orange"],
    3: COLORS["rank_red"],
}

MONTSERRAT = Path(
    "/usr/share/fonts/truetype/sand-box/google/Montserrat/Montserrat-VariableFont_wght.ttf"
)
EMOJI_FONT = Path("/usr/share/fonts/truetype/noto/NotoColorEmoji.ttf")
FALLBACK_FONT = config.FONT_FALLBACK

# Extra comedy catalog entry used if licenses.json has been updated.
DEFAULT_MUSIC = {
    "id": "monkeys-spinning-monkeys",
    "title": "Monkeys Spinning Monkeys",
    "artist": "Kevin MacLeod",
    "file": "monkeys_spinning_monkeys.mp3",
    "source_url": "https://incompetech.com/music/royalty-free/music.html?isrc=USUAN1400011",
    "download_url": "https://incompetech.com/music/royalty-free/mp3-royaltyfree/Monkeys%20Spinning%20Monkeys.mp3",
    "license": "CC BY 4.0",
    "license_url": "https://creativecommons.org/licenses/by/4.0/",
    "isrc": "USUAN1400011",
    "start_offset": 0.8,
    "attribution": (
        "Monkeys Spinning Monkeys Kevin MacLeod (incompetech.com) "
        "Licensed under Creative Commons: By Attribution 4.0 "
        "https://creativecommons.org/licenses/by/4.0/"
    ),
    "source": "Monkeys Spinning Monkeys by Kevin MacLeod (incompetech.com)",
}


def _load_font(size: int, weight: int = 900) -> ImageFont.FreeTypeFont:
    path = MONTSERRAT if MONTSERRAT.exists() else FALLBACK_FONT
    font = ImageFont.truetype(str(path), size)
    try:
        font.set_variation_by_axes([weight])
    except (AttributeError, OSError, ValueError):
        pass
    return font


def _text_size(font: ImageFont.ImageFont, text: str) -> tuple[int, int]:
    bbox = font.getbbox(text)
    return bbox[2] - bbox[0], bbox[3] - bbox[1]


def _draw_text_outlined(
    draw: ImageDraw.ImageDraw,
    xy: tuple[int, int],
    text: str,
    font: ImageFont.ImageFont,
    fill: tuple[int, int, int, int],
    stroke: int = 4,
    stroke_fill: tuple[int, int, int, int] = COLORS["black"],
) -> None:
    draw.text(
        xy,
        text,
        font=font,
        fill=fill,
        stroke_width=stroke,
        stroke_fill=stroke_fill,
        anchor="lt",
    )


def _probe(path: Path) -> dict:
    raw = subprocess.check_output(
        [
            config.FFPROBE,
            "-v",
            "error",
            "-show_entries",
            "stream=width,height,codec_type:format=duration",
            "-of",
            "json",
            str(path),
        ],
        text=True,
    )
    data = json.loads(raw)
    dur = float(data["format"]["duration"])
    vid = next(s for s in data["streams"] if s.get("codec_type") == "video")
    return {"width": int(vid["width"]), "height": int(vid["height"]), "duration": dur}


def _crop_window(
    src_w: int,
    src_h: int,
    zoom: float,
    fx: float,
    fy: float,
    out_w: int,
    out_h: int,
    focus_out_y: float = 0.50,
) -> tuple[int, int, int, int]:
    """Return a source crop of aspect out_w/out_h, zoomed and focused."""
    aspect = out_w / out_h
    zoom = max(1.0, float(zoom))
    if src_w / src_h >= aspect:
        max_ch = src_h
        max_cw = src_h * aspect
    else:
        max_cw = src_w
        max_ch = src_w / aspect
    cw = max_cw / zoom
    ch = max_ch / zoom
    cw = min(cw, src_w)
    ch = min(ch, src_h)
    cx = fx * src_w - 0.5 * cw
    cy = fy * src_h - focus_out_y * ch
    cx = max(0.0, min(cx, src_w - cw))
    cy = max(0.0, min(cy, src_h - ch))
    cwi = max(2, int(cw) // 2 * 2)
    chi = max(2, int(ch) // 2 * 2)
    cxi = int(cx) // 2 * 2
    cyi = int(cy) // 2 * 2
    if cxi + cwi > src_w:
        cxi = (src_w - cwi) // 2 * 2
    if cyi + chi > src_h:
        cyi = (src_h - chi) // 2 * 2
    return max(0, cxi), max(0, cyi), cwi, chi


def _even(n: int | float) -> int:
    return max(2, int(round(n)) // 2 * 2)


def _src_crop_px(clip: dict, src_w: int, src_h: int) -> tuple[int, int, int, int] | None:
    """Optional pre-crop to drop source watermarks or letterboxing."""
    raw = clip.get("src_crop")
    if not raw or len(raw) != 4:
        return None
    x, y, w, h = [float(v) for v in raw]
    if max(abs(x), abs(y), abs(w), abs(h)) <= 1.01:
        x, y, w, h = x * src_w, y * src_h, w * src_w, h * src_h
    xi, yi, wi, hi = _even(x), _even(y), _even(w), _even(h)
    xi = max(0, min(xi, src_w - 2))
    yi = max(0, min(yi, src_h - 2))
    wi = min(wi, _even(src_w - xi))
    hi = min(hi, _even(src_h - yi))
    if wi < 2 or hi < 2:
        return None
    return xi, yi, wi, hi


def _punch_list(clip: dict) -> list[dict]:
    punches = list(clip.get("punches") or [])
    if punches:
        return punches
    if clip.get("punch_at") is not None:
        return [
            {
                "at": clip["punch_at"],
                "zoom": clip.get("punch_zoom") or 1.0,
                "shake": clip.get("punch_shake") or 0.0,
                "flash": clip.get("flash") or 0.0,
            }
        ]
    return []


def _punch_env(p: float, rise: float = 0.07, hold: float = 0.16, decay: float = 0.20) -> str:
    return (
        f"if(lt(t,{p:.4f}),0,"
        f"if(lt(t,{p + rise:.4f}),(t-{p:.4f})/{rise:.4f},"
        f"if(lt(t,{p + rise + hold:.4f}),1,"
        f"if(lt(t,{p + rise + hold + decay:.4f}),"
        f"1-(t-{p + rise + hold:.4f})/{decay:.4f},0))))"
    )


def _max_expr(terms: list[str]) -> str:
    if not terms:
        return "0"
    expr = terms[0]
    for t in terms[1:]:
        expr = f"max({expr},{t})"
    return expr


def _zoom_punch_filters(clip: dict, out_w: int, out_h: int) -> str:
    """Scale+crop expressions that punch-zoom and shake at each punch.

    Disabled by default (RANKING_ALLOW_PUNCH_ZOOM / RANKING_ALLOW_SHAKE).
    mix_v1 sets clip["_allow_punch_zoom"] so payoffs can punch in.
    A static freeze frame on #1 does not use this path.
    """
    allow_zoom = bool(clip.get("_allow_punch_zoom")) or getattr(
        config, "RANKING_ALLOW_PUNCH_ZOOM", False
    )
    allow_shake = getattr(config, "RANKING_ALLOW_SHAKE", False)
    if not allow_zoom and not allow_shake:
        return ""
    punches = _punch_list(clip)
    if not punches:
        return ""
    zoom_terms: list[str] = []
    shake_x_terms: list[str] = []
    shake_y_terms: list[str] = []
    for pu in punches:
        p = float(pu["at"])
        zval = pu.get("zoom")
        if zval is None:
            zval = clip.get("punch_zoom") or 1.0
        sval = pu.get("shake")
        if sval is None:
            sval = clip.get("punch_shake") or 0.0
        amp = max(0.0, float(zval) - 1.0) if float(zval) >= 1.0 else float(zval)
        shake = float(sval or 0.0)
        hold = float(pu.get("hold") or 0.16)
        env = _punch_env(p, hold=hold)
        if amp > 0:
            zoom_terms.append(f"({amp:.4f}*({env}))")
        if shake > 0:
            shake_x_terms.append(f"({10.0 * shake:.3f}*({env})*sin(2*PI*18*t))")
            shake_y_terms.append(f"({8.0 * shake:.3f}*({env})*sin(2*PI*23*t+1))")
    if not zoom_terms and not shake_x_terms:
        return ""
    z = f"(1+{_max_expr(zoom_terms)})" if zoom_terms else "1"
    sx = _max_expr(shake_x_terms) if shake_x_terms else "0"
    sy = _max_expr(shake_y_terms) if shake_y_terms else "0"
    # Anchor the zoom below center so heads stay under the title bar.
    ay = float(clip.get("punch_anchor_y") if clip.get("punch_anchor_y") is not None else 0.52)
    scale = f"scale=w='max(2,trunc(iw*{z}/2)*2)':h='max(2,trunc(ih*{z}/2)*2)':eval=frame"
    crop = (
        f"crop={out_w}:{out_h}:"
        f"'max(0,min(in_w-{out_w},(in_w-{out_w})/2+({sx})))':"
        f"'max(0,min(in_h-{out_h},(in_h-{out_h})*{ay:.3f}+({sy})))'"
    )
    return f"{scale},{crop}"


def _flash_filter(clip: dict, duration: float) -> str:
    if not getattr(config, "RANKING_ALLOW_FLASH", False):
        return ""
    flashes: list[tuple[float, float]] = []
    for pu in _punch_list(clip):
        amt = pu.get("flash")
        if amt:
            flashes.append((float(pu["at"]), float(amt if amt not in (True, 1) else 0.45)))
    for item in clip.get("flash_at") or []:
        if isinstance(item, (int, float)):
            flashes.append((float(item), 0.45))
        elif isinstance(item, dict) and item.get("at") is not None:
            flashes.append((float(item["at"]), float(item.get("amount") or 0.45)))
    if not flashes:
        return ""
    terms = []
    for t, amt in flashes:
        # 2-3 frames of flash, ~80ms.
        terms.append(f"between(t,{t:.4f},{t + 0.08:.4f})*{amt:.3f}")
    expr = "+".join(terms)
    return f"eq=brightness='min(0.85,{expr})':saturation='1+0.2*min(1,{expr})':eval=frame"



HOOK_HISTORY = Path(getattr(config, "RANKING_HOOK_HISTORY", config.DATA_DIR / "hook_history.json"))
HOOK_TOPIC_ALIASES = {
    "dogs_v2": "dogs",
    "dogs_v3": "dogs",
    "dogs_v4": "dogs",
    "dogs_p2": "dogs",
    "horses": "funny",
    "asmr_knife": "asmr",
    "asmr_detail": "asmr",
    "asmr_wood": "asmr",
}


def _normalize_hook(text: str | None) -> str:
    """Lowercase, parentheses, no em dashes."""
    if not text:
        return ""
    hook = (
        str(text)
        .replace("\u2014", "-")
        .replace("\u2013", "-")
        .replace("\u2011", "-")
        .strip()
        .lower()
    )
    if not hook:
        return ""
    if not hook.startswith("("):
        hook = "(" + hook
    if not hook.endswith(")"):
        hook = hook + ")"
    return hook


def _hook_pool(category: dict) -> list[str]:
    tables = getattr(config, "RANKING_HOOKS", {}) or {}
    cid = str(category.get("id") or "").lower()
    title = str(category.get("title") or "").lower()
    sfx = str(category.get("sfx_intensity") or category.get("sfx_profile") or "full").lower()
    topic = HOOK_TOPIC_ALIASES.get(cid, cid)
    specific: list[str] = []
    if topic in tables:
        specific = list(tables[topic] or [])
    elif topic.startswith("asmr") or sfx == "soft" or "asmr" in title or "satisfying" in title:
        specific = list(tables.get("asmr") or [])
    elif any(key in f"{topic} {title}" for key in ("cat", "dog", "husky", "parrot", "animal")):
        specific = list(tables.get("funny") or [])
    general = list(tables.get("general") or [])
    pool: list[str] = []
    seen: set[str] = set()
    for raw in specific + general:
        hook = _normalize_hook(raw)
        if hook and hook not in seen:
            seen.add(hook)
            pool.append(hook)
    if not pool:
        pool = ["(wait for #1)"]
    return pool


def _load_hook_history() -> dict:
    path = HOOK_HISTORY
    if path.exists():
        try:
            data = json.loads(path.read_text())
            if isinstance(data, dict):
                return data
        except json.JSONDecodeError:
            pass
    return {"last": None, "last_category": None, "by_category": {}, "used": []}


def _record_hook(category_id: str, hook: str) -> None:
    hist = _load_hook_history()
    hist["last"] = hook
    hist["last_category"] = category_id
    by_cat = dict(hist.get("by_category") or {})
    if category_id:
        by_cat[category_id] = hook
    hist["by_category"] = by_cat
    used = list(hist.get("used") or [])
    used.append(
        {
            "category": category_id,
            "hook": hook,
            "at": datetime.now(timezone.utc).isoformat(),
        }
    )
    hist["used"] = used[-80:]
    path = HOOK_HISTORY
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(hist, indent=2) + "\n")


def _hook_enabled(category: dict | None) -> bool:
    if not category:
        return False
    if category.get("_hook_enabled") is not None:
        return bool(category["_hook_enabled"])
    if category.get("hook") == "" or category.get("hook") is False:
        return False
    if isinstance(category.get("hook"), str) and str(category.get("hook")).strip():
        return True
    return bool(getattr(config, "RANKING_HOOK_ENABLED", False))


def _pick_hook(category: dict | None) -> str:
    """Choose a short hook for this category, avoiding an exact repeat in a row."""
    if not category or not _hook_enabled(category):
        if category is not None:
            category["_hook"] = ""
        return ""
    raw = category.get("hook")
    if raw is False or raw == "":
        hook = ""
        category["_hook"] = hook
        return hook
    if isinstance(raw, str) and raw.strip():
        hook = _normalize_hook(raw)
        category["_hook"] = hook
        _record_hook(str(category.get("id") or ""), hook)
        return hook
    if "_hook" in category:
        return category.get("_hook") or ""
    cid = str(category.get("id") or "")
    pool = _hook_pool(category)
    hist = _load_hook_history()
    last_cat = (hist.get("by_category") or {}).get(cid)
    last = hist.get("last")
    ordered = list(pool)
    if last_cat in pool:
        i = pool.index(last_cat)
        ordered = pool[i + 1 :] + pool[:i]
    hook = ""
    for cand in ordered:
        if cand != last and cand != last_cat:
            hook = cand
            break
    if not hook:
        for cand in ordered or pool:
            if cand != last_cat:
                hook = cand
                break
    if not hook:
        hook = (ordered or pool)[0]
    category["_hook"] = hook
    _record_hook(cid, hook)
    return hook


def _header_text_plan(
    lines: list[list[dict]],
    hook_text: str,
    bar_y: int,
    bar_h: int,
    accent_h: int,
    banner_w: int,
) -> dict:
    """Fit the title + hook inside the existing header without shrinking the title much."""
    n = max(1, len(lines) or 1)
    two = n > 1
    title_size = 62
    hook_size = int(getattr(config, "RANKING_HOOK_SIZE", 36) or 36)
    title_gap = 16
    hook_gap = 8
    title_stroke = 5
    hook_stroke = int(getattr(config, "RANKING_HOOK_STROKE", 3) or 3)
    # Slight nudge up from the approved 184/164 pads so the hook can sit
    # under the title, above the gold accent, inside the same bar height.
    preferred_pad = 160 if (hook_text and two) else (184 if two else 164)
    min_pad = 132 if two else 124
    max_w = int(banner_w) - 80
    floor = bar_y + bar_h - accent_h - 6

    def measure(size: int, weight: int, text: str) -> tuple[int, int, int, int]:
        font = _load_font(size, weight)
        bbox = font.getbbox(text or " ")
        return bbox[0], bbox[1], bbox[2], bbox[3]

    def attempt(t_size: int, h_size: int, gap: int, h_gap: int, pad_top: int) -> dict | None:
        font = _load_font(t_size, 900)
        widths, heights, bboxes = [], [], []
        for line in lines or [[{"text": " "}]]:
            text = "".join(part["text"] for part in line)
            w, h = _text_size(font, text)
            if w > max_w:
                return None
            bbox = font.getbbox(text or " ")
            widths.append(w)
            heights.append(h)
            bboxes.append(bbox)
        y = bar_y + pad_top
        line_ys = []
        visual_bottom = y
        for i, h in enumerate(heights):
            line_ys.append(y)
            visual_bottom = max(visual_bottom, y + bboxes[i][3] + title_stroke)
            y += h + (gap if i < n - 1 else 0)
        title_end = y
        hook_y = hook_x = hook_w = hook_h = hook_vis_bottom = None
        if hook_text:
            hook_font = _load_font(h_size, 800)
            hb = hook_font.getbbox(hook_text)
            hook_w, hook_h = hb[2] - hb[0], hb[3] - hb[1]
            if hook_w > max_w:
                return None
            hook_y = title_end + h_gap
            # hook visual top = hook_y + hb[1] - hook_stroke.
            # Keep at least 8px of clear header between the title stroke
            # and the hook, and 6px above the gold accent (floor).
            min_hook_y = visual_bottom + 8 - hb[1] + hook_stroke
            if hook_y < min_hook_y:
                hook_y = min_hook_y
            hook_x = (int(banner_w) - hook_w) // 2
            hook_vis_top = hook_y + hb[1] - hook_stroke
            hook_vis_bottom = hook_y + hb[3] + hook_stroke
            if hook_vis_top < visual_bottom + 8 or hook_vis_bottom > floor:
                return None
        elif visual_bottom > floor:
            return None
        return {
            "title_size": t_size,
            "title_pad_top": pad_top,
            "title_y": line_ys[0] if line_ys else bar_y + pad_top,
            "title_line_ys": line_ys,
            "title_gap": gap,
            "hook_text": hook_text,
            "hook_size": h_size if hook_text else 0,
            "hook_y": hook_y,
            "hook_x": hook_x,
            "hook_w": hook_w,
            "hook_h": hook_h,
            "hook_gap": h_gap,
            "hook_stroke": hook_stroke,
        }

    attempts: list[tuple[int, int, int, int, int]] = []
    # Slim overlay header (gated by bar_h): compact pads and title sizes so
    # two lines still fit inside ~200px with a readable stroke.
    if bar_h <= 280:
        slim_pad = 26 if two else 30
        slim_min = 12
        slim_pads = [slim_pad] + [pad for pad in range(slim_pad - 2, slim_min - 1, -2)]
        for t_size, h_size, gap, h_gap in (
            (56, hook_size, 10, 6),
            (54, hook_size, 8, 6),
            (52, 34, 8, 4),
            (50, 32, 8, 4),
            (48, 32, 6, 4),
            (46, 30, 6, 4),
            (44, 28, 6, 4),
        ):
            for pad in slim_pads:
                plan = attempt(t_size, h_size, gap, h_gap, pad)
                if plan:
                    return plan
    # Preferred, then tighten gaps, then nudge the title up, then a slightly
    # smaller hook, and only then shave a couple of pixels off the title.
    pads = [preferred_pad] + [pad for pad in range(preferred_pad - 2, min_pad - 1, -2)]
    for t_size, h_size, gap, h_gap in (
        (62, hook_size, 16, 8),
        (62, hook_size, 14, 8),
        (62, hook_size, 12, 8),
        (62, hook_size, 12, 6),
        (62, 34, 12, 6),
        (60, 34, 12, 6),
        (58, 34, 12, 6),
    ):
        for pad in pads:
            attempts.append((t_size, h_size, gap, h_gap, pad))
    for args in attempts:
        plan = attempt(*args)
        if plan:
            return plan
    # Last resort: keep title, drop the hook rather than crush the header.
    fallback = attempt(62, hook_size, 16, 8, 184 if two else 164)
    if fallback:
        fallback["hook_text"] = ""
        fallback["hook_size"] = 0
        fallback["hook_y"] = None
        return fallback
    return {
        "title_size": 62,
        "title_pad_top": 184 if two else 164,
        "title_y": bar_y + (184 if two else 164),
        "title_line_ys": [bar_y + (184 if two else 164)],
        "title_gap": 16,
        "hook_text": "",
        "hook_size": 0,
        "hook_y": None,
        "hook_x": None,
        "hook_w": None,
        "hook_h": None,
        "hook_gap": 8,
        "hook_stroke": hook_stroke,
    }


def _apply_fit_blur_layout(layout: dict, category: dict | None = None) -> dict:
    """Place the action band under the header and the countdown in the blur below."""
    bar_h = int(layout.get("bar_h") or 0)
    requested = (category or {}).get("fit_band_h")
    band_h = int(requested if requested is not None else FIT_BLUR_BAND_H)
    band_h = max(900, min(960, band_h))
    band_h = band_h // 2 * 2
    band_y = (bar_h + int(FIT_BLUR_HEADER_GAP)) // 2 * 2
    # Always leave enough blur below for the countdown plus the watermark.
    min_below = 700
    if band_y + band_h + min_below > HEIGHT:
        band_h = max(800, (HEIGHT - min_below - band_y) // 2 * 2)
    layout["action_x"] = 0
    layout["action_y"] = band_y
    layout["action_w"] = WIDTH
    layout["action_h"] = band_h
    ranks = list((category or {}).get("ranks") or [5, 4, 3, 2])
    n = max(1, len(ranks))
    y0 = band_y + band_h + int(FIT_BLUR_LIST_GAP)
    number_size = int(layout.get("rank_number_size") or 60)
    wm_y_max = int(FIT_BLUR_WM_MAX_Y)
    wm_gap = int(FIT_BLUR_WM_GAP)
    if n > 1:
        spacing = (wm_y_max - wm_gap - number_size - y0) // (n - 1)
        spacing = max(96, min(int(layout.get("rank_spacing") or 140), spacing))
        spacing = spacing // 2 * 2
    else:
        spacing = int(layout.get("rank_spacing") or 140)
    last_y = y0 + (n - 1) * spacing
    wm_y = min(last_y + number_size + wm_gap, wm_y_max)
    if wm_y < last_y + number_size + 24 and n > 1:
        spacing = max(96, (wm_y_max - wm_gap - number_size - y0) // (n - 1)) // 2 * 2
        last_y = y0 + (n - 1) * spacing
        wm_y = min(last_y + number_size + wm_gap, wm_y_max)
    layout["rank_y0"] = y0
    layout["rank_spacing"] = spacing
    layout["wm_y"] = wm_y
    return layout


def _layout(category: dict | None = None) -> dict:
    """AuraShorts-matching metrics for the title bar, rank list, video slot, and watermark."""
    lines = (category or {}).get("title_lines") or []
    two = len(lines) > 1
    header_style = str((category or {}).get("header_style") or "")
    if header_style == "overlay_slim":
        bar_h = int((category or {}).get("header_height") or 200)
        bar_h = max(80, bar_h // 2 * 2)
    elif header_style == "mix_v1" or mix_v1_style.is_mix_v1(category):
        bar_h = int((category or {}).get("header_height") or 220)
        bar_h = max(180, min(260, bar_h // 2 * 2))
    elif header_style == "aura_v1" or aura_v1_style.is_aura_v1(category):
        bar_h = int(aura_v1_style.BAR_H)
    else:
        bar_h = TITLE_BAR_H_TWO if two else TITLE_BAR_H_ONE
    bar_y = 0
    slot_y = bar_h
    slot_h = (HEIGHT - bar_h) // 2 * 2
    accent_h = int((DEFAULT_TITLE_BAR or {}).get("accent_height") or 6)
    hook = ""
    if category is not None:
        hook = _pick_hook(category)
    hook_for_plan = "" if (mix_v1_style.is_mix_v1(category) or aura_v1_style.is_aura_v1(category)) else hook
    plan = _header_text_plan(lines, hook_for_plan, bar_y, bar_h, accent_h, WIDTH)
    chrome_delay_frames = int((category or {}).get("chrome_delay_frames") or 0)
    chrome_fade_frames = int((category or {}).get("chrome_fade_frames") or 0)
    header_opacity = (category or {}).get("header_opacity")
    header_opacity = 1.0 if header_opacity is None else float(header_opacity)
    header_opacity = max(0.0, min(1.0, header_opacity))
    layout = {
        "bar_y": bar_y,
        "chrome_delay_frames": chrome_delay_frames,
        "chrome_delay_s": (chrome_delay_frames / float(FPS)) if chrome_delay_frames else 0.0,
        "bar_h": bar_h,
        "slot_y": slot_y,
        "slot_h": slot_h,
        "banner_x": 0,
        "banner_w": WIDTH,
        "title_pad_top": int(plan["title_pad_top"]),
        "title_size": int(plan["title_size"]),
        "title_y": int(plan["title_y"]),
        "title_line_ys": list(plan.get("title_line_ys") or []),
        "title_gap": int(plan.get("title_gap") or 16),
        "hook_text": plan.get("hook_text") or "",
        "hook_size": int(plan.get("hook_size") or 0),
        "hook_y": plan.get("hook_y"),
        "hook_x": plan.get("hook_x"),
        "hook_w": plan.get("hook_w"),
        "hook_h": plan.get("hook_h"),
        "hook_stroke": int(plan.get("hook_stroke") or 3),
        "rank_x": 76,
        "rank_y0": 768,
        "rank_spacing": 151,
        "rank_number_size": 60,
        "rank_label_size": 40,
        "wm_y": 1619,
        "safe_top": SAFE_TOP,
        "safe_bottom": SAFE_BOTTOM,
        "safe_right": SAFE_RIGHT,
        "safe_left": SAFE_LEFT,
        "accent_h": accent_h,
        "full_bleed": bool((category or {}).get("full_bleed")),
        "header_style": header_style,
        "header_opacity": header_opacity,
        "chrome_fade_frames": chrome_fade_frames,
        "chrome_fade_s": (chrome_fade_frames / float(FPS)) if chrome_fade_frames else 0.0,
        "frame_mode": str((category or {}).get("frame_mode") or ""),
        "fit_zoom": float((category or {}).get("fit_zoom") if (category or {}).get("fit_zoom") is not None else 1.0),
    }
    if header_style == "overlay_slim":
        # Leave a gap between the last rank label and the watermark so a
        # large lower-third webcam PIP can sit in that space.
        layout["rank_y0"] = 620
        layout["rank_spacing"] = 140
    if layout["full_bleed"]:
        # Gameplay fills the entire 9:16 frame; header, labels and watermark
        # stay painted over it. No letterbox or reserved bar in the video slot.
        layout["slot_y"] = 0
        layout["slot_h"] = HEIGHT
    if str(layout.get("frame_mode") or "") in {"fit_blur", "width_fit", "letterbox_blur"}:
        # New default: half-screen action band, countdown only in the blur below.
        _apply_fit_blur_layout(layout, category)
    if mix_v1_style.is_mix_v1(category, layout):
        layout["hook_text"] = hook
        mix_v1_style.apply_layout(layout, category)
    if aura_v1_style.is_aura_v1(category, layout):
        aura_v1_style.apply_layout(layout, category)
    return layout


def _paint_title_bar(width: int, bar_h: int, opacity: float = 1.0, header_style: str = "") -> Image.Image:
    """Peak Shorts banner artwork, any width (wider canvases are used to drift)."""
    if str(header_style or "") == "mix_v1":
        return mix_v1_style.paint_title_bar(width, bar_h)
    if str(header_style or "") == "aura_v1":
        return aura_v1_style.paint_title_bar(width, bar_h)
    style = DEFAULT_TITLE_BAR or {}
    stops = style.get("gradient") or [[0.0, [8, 8, 12]], [1.0, [8, 8, 12]]]
    bar = Image.new("RGBA", (width, bar_h), (0, 0, 0, 255))
    pix = bar.load()
    for x in range(width):
        color = _lerp_color(stops, x / max(1, width - 1))
        for y in range(bar_h):
            pix[x, y] = (*color, 255)
    if style.get("glow", True):
        glow = Image.new("RGBA", (width, bar_h), (0, 0, 0, 0))
        gd = ImageDraw.Draw(glow)
        left = tuple(style.get("glow_left") or [0, 200, 235])
        right = tuple(style.get("glow_right") or [220, 30, 40])
        gd.ellipse([-240, -90, 520, bar_h + 90], fill=(*left, 95))
        gd.ellipse([width - 540, -90, width + 240, bar_h + 90], fill=(*right, 90))
        glow = glow.filter(ImageFilter.GaussianBlur(42))
        bar = Image.alpha_composite(bar, glow)
    accent = tuple(style.get("accent") or [245, 197, 24])
    ah = int(style.get("accent_height") or 6)
    gold = Image.new("RGBA", (width, bar_h), (0, 0, 0, 0))
    gd = ImageDraw.Draw(gold)
    gd.rectangle([0, bar_h - ah - 10, width, bar_h], fill=(*accent, 90))
    gold = gold.filter(ImageFilter.GaussianBlur(6))
    bar = Image.alpha_composite(bar, gold)
    d = ImageDraw.Draw(bar)
    d.rectangle([0, bar_h - ah, width, bar_h], fill=(*accent, 255))
    opacity = max(0.0, min(1.0, float(opacity)))
    if opacity < 0.999:
        alpha = bar.split()[3].point(lambda p, o=opacity: int(p * o))
        bar.putalpha(alpha)
    return bar


def _draw_title_on(img: Image.Image, lines: list[list[dict]], layout: dict, glow: bool = False) -> None:
    """Draw the ranking title (and hook) inside the banner, with side margins."""
    draw = ImageDraw.Draw(img)
    n = max(1, len(lines))
    size = int(layout.get("title_size") or 62)
    gap = int(layout.get("title_gap") or 16)
    banner_x = int(layout.get("banner_x") or 0)
    banner_w = int(layout.get("banner_w") or WIDTH)
    font = _load_font(size, 900)
    line_ys = list(layout.get("title_line_ys") or [])
    y = int(layout.get("title_y") or (layout.get("bar_y", 0) + int(layout.get("title_pad_top") or (184 if n > 1 else 164))))
    for i, line in enumerate(lines):
        parts = []
        line_w = 0
        for part in line:
            tw, th = _text_size(font, part["text"])
            parts.append((part, tw, th))
            line_w += tw
        x = banner_x + (banner_w - line_w) // 2
        line_y = int(line_ys[i]) if i < len(line_ys) else y
        for part, tw, th in parts:
            fill = COLORS.get(part.get("color", "white"), COLORS["white"])
            if glow:
                fill = (fill[0], fill[1], fill[2], 255)
            _draw_text_outlined(
                draw, (x, line_y), part["text"], font, fill, stroke=5, stroke_fill=COLORS["black"]
            )
            x += tw
        y = line_y + th + gap
    hook_text = layout.get("hook_text") or ""
    hook_y = layout.get("hook_y")
    if hook_text and hook_y is not None:
        hook_size = int(layout.get("hook_size") or getattr(config, "RANKING_HOOK_SIZE", 36))
        hook_font = _load_font(hook_size, 800)
        hook_w, _hook_h = _text_size(hook_font, hook_text)
        hook_x = layout.get("hook_x")
        if hook_x is None:
            hook_x = banner_x + (banner_w - hook_w) // 2
        color = tuple(getattr(config, "RANKING_HOOK_COLOR", [255, 236, 186]))
        fill = (int(color[0]), int(color[1]), int(color[2]), 255)
        stroke = int(layout.get("hook_stroke") or getattr(config, "RANKING_HOOK_STROKE", 3))
        _draw_text_outlined(
            draw,
            (int(hook_x), int(hook_y)),
            hook_text,
            hook_font,
            fill,
            stroke=stroke,
            stroke_fill=COLORS["black"],
        )



def _rank_sequence(n: int) -> list[int]:
    """Consecutive ranks 1..N with no gaps."""
    return list(range(1, max(1, int(n)) + 1))


def _leave_one_empty(category: dict | None, clips: list[dict] | None = None) -> bool:
    """Show list slots 1..5 but never fill #1; end after #2.

    Standard for aura_v1 when the category has 4 clips numbered 5..2
    (Daniel, 21 Nov: attract comments like "bro forgot to post #1").
    Honors an explicit leave_one_empty flag, including --leave-1-empty
    / --no-leave-1-empty on make.py.
    """
    if not category:
        return False
    v = category.get("leave_one_empty")
    if v is True:
        return True
    if v is False:
        return False
    clips = list(clips) if clips is not None else list(category.get("clips") or [])
    style = str(category.get("style") or "").strip().lower().replace(" ", "")
    if style in {"aura_v1", "aura", "aura-v1", "aurav1"} and len(clips) == 4:
        ranks = {int(c["rank"]) for c in clips}
        if 1 not in ranks:
            return True
    return False


def _bait_mode(category: dict | None) -> bool:
    """Engagement-bait rank list (skipped numbers, omitted #1). Off in production.

    SFX: only place a meme accent where it matches the action on screen,
    at most one per clip (two only for distinct moments). Skip the clip
    if nothing fits. Clip audio must stay the loudest.
    """
    if not category:
        return False
    if category.get("bait_mode") is True:
        return True
    mode = str(category.get("ranking_mode") or category.get("mode") or "").lower()
    if mode in {"bait", "engagement_bait"}:
        return True
    return bool(getattr(config, "RANKING_BAIT_MODE", False))


def _display_ranks(category: dict, clips: list[dict] | None = None) -> list[int]:
    """Ranks drawn on the left. leave_one_empty keeps slot 1 blank; bait may keep 1..5,7."""
    clips = list(clips) if clips is not None else list(category.get("clips") or [])
    if _leave_one_empty(category, clips):
        rank_set = {int(c["rank"]) for c in clips}
        top = max(5, max(rank_set) if rank_set else 5)
        return list(range(1, top + 1))
    raw = category.get("ranks") or []
    ranks = [int(r) for r in raw] if raw else []
    if _bait_mode(category) and ranks:
        # Keep the authored list, including numbers that never get a clip/label.
        seen = set()
        out = []
        for r in ranks:
            if r not in seen:
                seen.add(r)
                out.append(r)
        return out
    if clips:
        return _rank_sequence(len(clips))
    return ranks or _rank_sequence(5)


def _normalize_ranks(category: dict, clips: list[dict] | None = None) -> list[int]:
    """Resolve the on-screen rank list.

    Production stays compact 1..N. Older category JSON that skipped a number
    is remapped. Bait mode keeps the authored list (e.g. 1,2,3,4,5,7 with no
    6) and does not remap clip ranks or play_order.
    """
    clips = list(clips) if clips is not None else list(category.get("clips") or [])
    if _leave_one_empty(category, clips):
        ranks = _display_ranks(category, clips)
        category["leave_one_empty"] = True
        category["ranks"] = ranks
        if clips and not category.get("play_order"):
            category["play_order"] = sorted({int(c["rank"]) for c in clips}, reverse=True)
        # Hard cut after the last played clip. Never a #1 reveal or "? " card.
        category["end_card"] = {"duration": 0, "title": "", "subtitle": ""}
        return ranks
    if _bait_mode(category):
        ranks = _display_ranks(category, clips)
        category["ranks"] = ranks
        return ranks
    n = len(clips) or len(category.get("play_order") or []) or len(category.get("ranks") or []) or 5
    ranks = _rank_sequence(n)
    if clips:
        unique = sorted({int(c["rank"]) for c in clips})
        if unique != ranks:
            mapping = {old: new for old, new in zip(unique, ranks)}
            for c in clips:
                c["rank"] = mapping[int(c["rank"])]
            if category.get("play_order"):
                category["play_order"] = [mapping.get(int(r), int(r)) for r in category["play_order"]]
    category["ranks"] = ranks
    return ranks


def _rank_block_geometry(layout: dict, ranks: list[int]) -> dict:
    n = max(1, len(ranks))
    x = int(layout.get("rank_x") or 76)
    y0 = int(layout.get("rank_y0") or 768)
    spacing = int(layout.get("rank_spacing") or 151)
    number_size = int(layout.get("rank_number_size") or 60)
    # Six-row bait lists (1,2,3,4,5,7) must stay above the watermark.
    wm_y = int(layout.get("wm_y") or 1619)
    if n >= 6:
        max_last = wm_y - number_size - 36
        fit = max(118, (max_last - y0) // max(1, n - 1))
        spacing = min(spacing, fit)
    return {
        "x": x,
        "y0": y0,
        "spacing": spacing,
        "number_size": number_size,
        "label_size": int(layout.get("rank_label_size") or 40),
        "max_label_w": WIDTH - 160 - x,
    }


def _draw_ranks_layer(
    revealed: dict[int, str],
    ranks: list[int],
    layout: dict,
    include: set[int] | None = None,
    labels_only: bool = False,
    label_alpha: float = 1.0,
) -> Image.Image:
    """Draw rank numbers and/or punchline labels inside the safe area."""
    img = Image.new("RGBA", (WIDTH, HEIGHT), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)
    label_layer = Image.new("RGBA", (WIDTH, HEIGHT), (0, 0, 0, 0)) if label_alpha < 0.999 else img
    label_draw = ImageDraw.Draw(label_layer) if label_alpha < 0.999 else draw
    geo = _rank_block_geometry(layout, ranks)
    number_font = _load_font(geo["number_size"], 900)
    label_font = _load_font(geo["label_size"], 800)
    x = geo["x"]
    y = geo["y0"]
    for rank in ranks:
        fill = (layout.get("rank_fill") or RANK_FILL).get(rank, COLORS["white"])
        num = f"{rank}."
        nw, nh = _text_size(number_font, num)
        if not labels_only:
            _draw_text_outlined(draw, (x, y), num, number_font, fill, stroke=5)
        label = revealed.get(rank) if (include is None or rank in include) else None
        if label:
            parts = label.rsplit(" ", 1)
            if len(parts) == 2 and len(parts[1]) <= 4 and not parts[1].isalnum():
                words, emoji = parts
            else:
                words, emoji = label, ""
            lx = x + nw + 14
            ly = y + 8
            if words:
                # Shrink the label if it would run into the like/comment column.
                size = geo["label_size"]
                lf = label_font
                ww, _ = _text_size(lf, words)
                while ww > geo["max_label_w"] - nw - 40 and size > 26:
                    size -= 2
                    lf = _load_font(size, 800)
                    ww, _ = _text_size(lf, words)
                _draw_text_outlined(label_draw, (lx, ly), words, lf, COLORS["white"], stroke=4)
                lx += ww + 8
            if emoji:
                target = label_layer if label_alpha < 0.999 else img
                ew = _try_draw_emoji(target, (lx, ly - 6), emoji, 44)
                if ew == 0:
                    _draw_text_outlined(
                        label_draw, (lx, ly), emoji, label_font, COLORS["white"], stroke=3
                    )
        y += geo["spacing"]
    if label_alpha < 0.999:
        # Dim previous punchlines the way Daily Ranked leaves earlier labels.
        faded = label_layer.copy()
        faded.putalpha(faded.split()[-1].point(lambda a: int(a * max(0.0, min(1.0, label_alpha)))))
        img = Image.alpha_composite(img, faded)
    return img


def _draw_watermark_layer(category: dict, layout: dict) -> Image.Image:
    img = Image.new("RGBA", (WIDTH, HEIGHT), (0, 0, 0, 0))
    wm = category.get("watermark") or DEFAULT_WATERMARK
    wm_font = _load_font(32, 700)
    ww, wh = _text_size(wm_font, wm)
    # Lower-center, matching AuraShorts (text top around y=1619).
    wx = (WIDTH - ww) // 2
    wy = int(layout.get("wm_y") or 1619)
    layer = Image.new("RGBA", (WIDTH, HEIGHT), (0, 0, 0, 0))
    ld = ImageDraw.Draw(layer)
    ld.text(
        (wx, wy),
        wm,
        font=wm_font,
        fill=(255, 255, 255, 255),
        stroke_width=2,
        stroke_fill=(0, 0, 0, 180),
        anchor="lt",
    )
    layer.putalpha(layer.split()[-1].point(lambda a: int(a * 0.62)))
    return Image.alpha_composite(img, layer)


def _make_shimmer_png(width: int = 280, height: int = 22) -> Image.Image:
    img = Image.new("RGBA", (width, height), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    d.ellipse([0, 0, width - 1, height - 1], fill=(255, 236, 160, 130))
    d.ellipse([width * 0.28, 2, width * 0.72, height - 3], fill=(255, 255, 240, 180))
    return img.filter(ImageFilter.GaussianBlur(5))



def _cam_pip_spec(clip: dict, src_w: int, src_h: int, live: float) -> dict | None:
    """Build a tight face-crop webcam PIP from the original source."""
    pip = clip.get("cam_pip")
    if not pip:
        return None
    raw = pip.get("crop") or pip.get("src_crop")
    if not raw or len(raw) != 4:
        return None
    x, y, w, h = [float(v) for v in raw]
    if max(abs(x), abs(y), abs(w), abs(h)) <= 1.01:
        x, y, w, h = x * src_w, y * src_h, w * src_w, h * src_h
    cx, cy, cw, ch = _even(x), _even(y), _even(w), _even(h)
    cx = max(0, min(cx, src_w - 2))
    cy = max(0, min(cy, src_h - 2))
    cw = min(cw, _even(src_w - cx))
    ch = min(ch, _even(src_h - cy))
    if cw < 8 or ch < 8:
        return None
    width_frac = float(pip.get("width_frac") if pip.get("width_frac") is not None else 0.38)
    width_frac = max(0.2, min(0.5, width_frac))
    border = int(pip.get("border") if pip.get("border") is not None else 4)
    border = max(0, border)
    pip_w = _even(WIDTH * width_frac)
    pip_h = _even(pip_w * ch / max(1, cw))
    inner_w = _even(pip_w - 2 * border)
    inner_h = _even(pip_h - 2 * border)
    if inner_w < 8 or inner_h < 8:
        return None
    pip_w = inner_w + 2 * border
    pip_h = inner_h + 2 * border
    anchor = str(pip.get("anchor") or "lower_left")
    margin_x = int(pip.get("margin_x") if pip.get("margin_x") is not None else 28)
    margin_bottom = int(pip.get("margin_bottom") if pip.get("margin_bottom") is not None else 400)
    if pip.get("x") is not None:
        px = int(pip["x"])
    elif anchor in {"lower_right", "right"}:
        px = WIDTH - margin_x - pip_w
    else:
        px = margin_x
    if pip.get("y") is not None:
        py = int(pip["y"])
    else:
        py = HEIGHT - margin_bottom - pip_h
    px = max(0, min(px, WIDTH - pip_w))
    py = max(0, min(py, HEIGHT - pip_h))
    color = str(pip.get("border_color") or "0xF5C518")
    filt = (
        f"[1:v]trim=duration={live:.4f},setpts=PTS-STARTPTS,"
        f"crop={cw}:{ch}:{cx}:{cy},scale={inner_w}:{inner_h}:flags=lanczos,"
        f"pad={pip_w}:{pip_h}:{border}:{border}:color={color},"
        f"setsar=1,format=yuv420p[pip]"
    )
    return {"filter": filt, "x": px, "y": py, "w": pip_w, "h": pip_h}


def _render_end_card(category: dict, dest: Path, duration: float, layout: dict | None = None) -> None:
    """Short branded end card that teases #1 without revealing it."""
    card = category.get("end_card") or {}
    title = str(card.get("title") or "#1 ?")
    subtitle = str(card.get("subtitle") or "Comment what you think #1 is")
    title = title.replace("\N{EM DASH}", "-").replace("\N{EN DASH}", "-")
    subtitle = subtitle.replace("\N{EM DASH}", "-").replace("\N{EN DASH}", "-")
    img = Image.new("RGBA", (WIDTH, HEIGHT), (6, 10, 16, 255))
    pix = img.load()
    stops = (DEFAULT_TITLE_BAR or {}).get("gradient") or [
        [0.0, [6, 24, 42]], [0.45, [10, 6, 14]], [1.0, [52, 8, 16]]
    ]
    for x in range(WIDTH):
        color = _lerp_color(stops, x / max(1, WIDTH - 1))
        for y in range(HEIGHT):
            pix[x, y] = (*color, 255)
    glow = Image.new("RGBA", (WIDTH, HEIGHT), (0, 0, 0, 0))
    gd = ImageDraw.Draw(glow)
    left = tuple((DEFAULT_TITLE_BAR or {}).get("glow_left") or [0, 200, 235])
    right = tuple((DEFAULT_TITLE_BAR or {}).get("glow_right") or [220, 30, 40])
    gd.ellipse([-280, 200, 620, 1400], fill=(*left, 80))
    gd.ellipse([WIDTH - 620, 200, WIDTH + 280, 1400], fill=(*right, 75))
    img = Image.alpha_composite(img, glow.filter(ImageFilter.GaussianBlur(80)))
    draw = ImageDraw.Draw(img)
    accent = tuple((DEFAULT_TITLE_BAR or {}).get("accent") or [245, 197, 24])
    rule_y = int(HEIGHT * 0.42)
    draw.rectangle([180, rule_y, WIDTH - 180, rule_y + 6], fill=(*accent, 255))
    title_font = _load_font(160, 900)
    tw, th = _text_size(title_font, title)
    tx = (WIDTH - tw) // 2
    ty = rule_y - th - 36
    _draw_text_outlined(draw, (tx, ty), title, title_font, COLORS.get("white", (255, 255, 255)), stroke=8, stroke_fill=COLORS["black"])
    sub_font = _load_font(48, 800)
    sw, sh = _text_size(sub_font, subtitle)
    # Shrink the CTA if it is wider than the safe area.
    if sw > WIDTH - 80:
        sub_font = _load_font(40, 800)
        sw, sh = _text_size(sub_font, subtitle)
    sx = (WIDTH - sw) // 2
    sy = rule_y + 36
    _draw_text_outlined(draw, (sx, sy), subtitle, sub_font, COLORS.get("white", (255, 255, 255)), stroke=4, stroke_fill=COLORS["black"])
    wm = (category.get("watermark") or DEFAULT_WATERMARK or "").strip()
    if wm:
        wm_font = _load_font(36, 800)
        ww, wh = _text_size(wm_font, wm)
        _draw_text_outlined(
            draw,
            ((WIDTH - ww) // 2, HEIGHT - 220),
            wm,
            wm_font,
            COLORS.get("white", (255, 255, 255)),
            stroke=3,
            stroke_fill=COLORS["black"],
        )
    png = dest.with_suffix(".png")
    img.convert("RGB").save(png, "PNG")
    dur = max(1.2, min(2.5, float(duration)))
    cmd = [
        config.FFMPEG,
        "-y",
        "-loop",
        "1",
        "-i",
        str(png),
        "-f",
        "lavfi",
        "-i",
        "anullsrc=r=48000:cl=stereo",
        "-t",
        f"{dur:.4f}",
        "-r",
        str(FPS),
        "-c:v",
        "libx264",
        "-preset",
        "fast",
        "-crf",
        "16",
        "-pix_fmt",
        "yuv420p",
        "-c:a",
        "aac",
        "-b:a",
        "192k",
        "-ar",
        "48000",
        "-ac",
        "2",
        "-shortest",
        str(dest),
    ]
    proc = subprocess.run(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE, text=True)
    if proc.returncode != 0:
        raise RuntimeError(f"ffmpeg end card failed:\n{proc.stderr[-2000:]}")


def _prepare_clip(clip: dict, base: Path, dest: Path, layout: dict) -> None:
    src = Path(clip["file"])
    if not src.is_absolute():
        src = base / src
    if not src.exists():
        raise FileNotFoundError(f"clip file missing: {src}")
    info = _probe(src)
    start = float(clip.get("src_start") or 0.0)
    live = float(clip["duration"])
    freeze = float(clip.get("freeze_end") or 0.0)
    if start + live > info["duration"] + 0.05:
        live = max(0.5, info["duration"] - start - 0.02)
    total = live + freeze
    clip["_live_duration"] = live
    clip["_actual_duration"] = total
    src_w, src_h = info["width"], info["height"]
    pre_chain = [f"trim=duration={live:.4f}", "setpts=PTS-STARTPTS"]
    pre_px = _src_crop_px(clip, src_w, src_h)
    if pre_px:
        px, py, pw, ph = pre_px
        shift = clip.get("src_crop_shift") or {}
        if shift and shift.get("y") is not None:
            y1 = _even(shift["y"])
            at = float(shift.get("at") or 0.0)
            ease = float(shift.get("ease") or 0.0)
            if ease > 0:
                yexpr = (
                    f"trunc((if(lt(t\\,{at:.4f})\\,{py}\\,"
                    f"if(gt(t\\,{at + ease:.4f})\\,{y1}\\,"
                    f"{py}+({y1}-{py})*(t-{at:.4f})/{ease:.4f})))/2)*2"
                )
            else:
                yexpr = f"if(lt(t\\,{at:.4f})\\,{py}\\,{y1})"
            pre_chain.append(f"crop={pw}:{ph}:{px}:{yexpr}")
        else:
            pre_chain.append(f"crop={pw}:{ph}:{px}:{py}")
    pre_chain += [f"fps={FPS}", "format=yuv420p"]
    pre = ",".join(pre_chain)

    # Cover fills the slot (old default). fit_blur places a ~half-screen
    # action band just under the slim header (about 900-960px tall) over a
    # blurred copy of the same clip. A gentle cover-crop keeps the full
    # action readable; the countdown lives only in the blur underneath.
    bar_h = int(layout["bar_h"])
    content_h = int(layout["slot_h"])
    fx = float(clip.get("focus_x") if clip.get("focus_x") is not None else 0.5)
    fy = float(clip.get("focus_y") if clip.get("focus_y") is not None else 0.5)
    zoom = max(1.0, float(clip.get("zoom") or 1.0))
    if layout.get("full_bleed") or content_h >= HEIGHT:
        bar_h = 0
        content_h = HEIGHT
        after_crop = "setsar=1[vpre]"
    else:
        after_crop = f"pad={WIDTH}:{HEIGHT}:0:{bar_h}:black,setsar=1[vpre]"
    punch_f = _zoom_punch_filters(clip, WIDTH, HEIGHT if content_h >= HEIGHT else content_h)
    if punch_f:
        after_crop = after_crop.replace("[vpre]", "[vbase]")
    scale_w = _even(WIDTH * zoom)
    scale_h = _even(content_h * zoom)
    eff_w, eff_h = (pre_px[2], pre_px[3]) if pre_px else (src_w, src_h)
    frame_mode = str(clip.get("frame_mode") or layout.get("frame_mode") or "")
    fit_zoom = float(clip.get("fit_zoom") if clip.get("fit_zoom") is not None else (layout.get("fit_zoom") or 1.0))
    fit_zoom = max(1.0, min(FIT_BLUR_EXTRA_ZOOM_MAX, fit_zoom))
    use_center = frame_mode in {"center_blur", "square_blur"}
    use_fit = frame_mode in {"fit_blur", "width_fit", "letterbox_blur"}
    fit_band = None
    if use_center:
        # Square (or any) clip is width-fit and vertically centered on the
        # full 9:16 frame. A zoomed, blurred copy of the same clip fills
        # the leftover top and bottom. Header chrome paints over the blur.
        aspect = eff_w / max(1, eff_h)
        fg_w = WIDTH
        fg_h = _even(max(2, int(WIDTH / aspect)))
        if fg_h > HEIGHT:
            fg_h = HEIGHT
            fg_w = _even(max(2, int(HEIGHT * aspect)))
        ox = _even(max(0, (WIDTH - fg_w) // 2))
        oy = _even(max(0, (HEIGHT - fg_h) // 2))
        # Zoom the blur plate so it is clearly a punch-in, not a 1:1 smear.
        blur_zoom = float(clip.get("blur_zoom") if clip.get("blur_zoom") is not None else 1.45)
        blur_zoom = max(1.15, min(2.0, blur_zoom))
        bw = _even(int(WIDTH * blur_zoom))
        bh = _even(int(HEIGHT * blur_zoom))
        vf = (
            f"[0:v]{pre},split=2[fgraw][bgraw];"
            f"[bgraw]scale={bw}:{bh}:force_original_aspect_ratio=increase:flags=lanczos,"
            f"crop={WIDTH}:{HEIGHT}:"
            f"'trunc((iw-{WIDTH})/2)*2':'trunc((ih-{HEIGHT})/2)*2',"
            f"boxblur=28:10,eq=brightness=-0.08:saturation=0.75,setsar=1[bg];"
            f"[fgraw]scale={fg_w}:{fg_h}:flags=lanczos,setsar=1,format=yuv420p[fg];"
            f"[bg][fg]overlay={ox}:{oy}:shortest=1,setsar=1[vpre]"
        )
        fit_band = {"w": fg_w, "h": fg_h, "x": ox, "y": oy}
        print(
            f"    [center_blur] fg={fg_w}x{fg_h} at {ox},{oy}"
            f"  blur_zoom={blur_zoom:.2f}  src={eff_w}x{eff_h}"
        )
    elif use_fit:
        band_w = _even(int(layout.get("action_w") or WIDTH))
        band_h = _even(int(layout.get("action_h") or FIT_BLUR_BAND_H))
        ox = int(layout.get("action_x") or 0)
        oy = int(layout.get("action_y") or int(layout.get("bar_h") or 0))
        ox, oy = max(0, ox), max(0, oy)
        aspect = eff_w / max(1, eff_h)
        # Tall 9:16: height-fit the whole frame into the action band (pillarbox)
        # so heads and feet stay visible. Wide 16:9: cover the band with a
        # gentle side crop. Optional fit_zoom adds a little extra punch-in.
        if aspect <= 0.72:
            fg_h = _even(band_h)
            fg_w = _even(band_h * aspect)
            fg_w = max(2, min(band_w, fg_w))
            if fit_zoom > 1.0:
                zw = min(band_w, _even(fg_w * fit_zoom))
                zh = min(band_h, _even(fg_h * fit_zoom))
                scale_f = (
                    f"scale={zw}:{zh}:force_original_aspect_ratio=increase:flags=lanczos,"
                    f"crop={fg_w}:{fg_h}:"
                    f"'trunc((iw-{fg_w})*{fx:.4f}/2)*2':"
                    f"'trunc((ih-{fg_h})*{fy:.4f}/2)*2'"
                )
            else:
                scale_f = f"scale={fg_w}:{fg_h}:flags=lanczos"
            ox = ox + (band_w - fg_w) // 2
            fit_band = {"w": fg_w, "h": fg_h, "x": ox, "y": oy}
            mode = "tall_fit"
        else:
            box_w = _even(band_w * fit_zoom)
            box_h = _even(band_h * fit_zoom)
            fg_w, fg_h = band_w, band_h
            scale_f = (
                f"scale={box_w}:{box_h}:force_original_aspect_ratio=increase:flags=lanczos,"
                f"crop={fg_w}:{fg_h}:"
                f"'trunc((iw-{fg_w})*{fx:.4f}/2)*2':"
                f"'trunc((ih-{fg_h})*{fy:.4f}/2)*2'"
            )
            fit_band = {"w": fg_w, "h": fg_h, "x": ox, "y": oy}
            mode = "cover"
        vf = (
            f"[0:v]{pre},split=2[fgraw][bgraw];"
            f"[bgraw]scale={WIDTH}:{content_h}:force_original_aspect_ratio=increase:flags=lanczos,"
            f"crop={WIDTH}:{content_h},boxblur=24:8,eq=brightness=-0.06:saturation=0.8,setsar=1[bg];"
            f"[fgraw]{scale_f},"
            f"setsar=1,format=yuv420p[fg];"
            f"[bg][fg]overlay={ox}:{oy}:shortest=1,{after_crop}"
        )
        print(
            f"    [fit_blur] {mode} fg={fit_band['w']}x{fit_band['h']} at {ox},{oy}"
            f"  extra_zoom={fit_zoom:.2f}  src={eff_w}x{eff_h}"
        )
    else:
        vf = (
            f"[0:v]{pre},"
            f"scale={scale_w}:{scale_h}:force_original_aspect_ratio=increase:flags=lanczos,"
            f"crop={WIDTH}:{content_h}:"
            f"'trunc((iw-{WIDTH})*{fx:.4f}/2)*2':"
            f"'trunc((ih-{content_h})*{fy:.4f}/2)*2',"
            f"{after_crop}"
        )
    if punch_f:
        vf += f";[vbase]{punch_f},setsar=1,format=yuv420p[vpre]"
        print(f"    [punch_zoom] applied for rank {clip.get('rank')}")
    pip = _cam_pip_spec(clip, src_w, src_h, live)
    if pip and fit_band and clip.get("cam_pip", {}).get("y") is None:
        # Sit the webcam in the lower-right of the action band so it stays
        # off the countdown list in the blur below.
        margin_y = int(clip.get("cam_pip", {}).get("margin_y") or 16)
        y = fit_band["y"] + fit_band["h"] - margin_y - pip["h"]
        pip["y"] = max(fit_band["y"], min(y, fit_band["y"] + fit_band["h"] - pip["h"]))
        if clip.get("cam_pip", {}).get("x") is None:
            margin_x = int(clip.get("cam_pip", {}).get("margin_x") or 28)
            pip["x"] = max(0, min(WIDTH - margin_x - pip["w"], WIDTH - pip["w"]))
    last_v = "vpre"
    extra_inputs: list[str] = []
    if pip:
        vf += f";{pip['filter']};[vpre][pip]overlay={pip['x']}:{pip['y']}:shortest=1[vpip]"
        last_v = "vpip"
        extra_inputs = ["-ss", f"{start:.3f}", "-accurate_seek", "-i", str(src)]
        print(
            f"    [cam_pip] {pip['w']}x{pip['h']} at {pip['x']},{pip['y']}"
            f"  crop face from {src_w}x{src_h}"
        )
    if freeze > 0:
        vf += f";[{last_v}]tpad=stop_mode=clone:stop_duration={freeze:.4f},setsar=1,format=yuv420p[vout]"
    else:
        vf += f";[{last_v}]setsar=1,format=yuv420p[vout]"

    vol = float(clip.get("volume") or 1.0)
    af_parts = [
        f"[0:a]atrim=duration={live:.4f}",
        "asetpts=PTS-STARTPTS",
        "aresample=48000",
        "aformat=channel_layouts=stereo",
        f"volume={vol:.3f}",
    ]
    if freeze > 0:
        af_parts.append(f"apad=pad_dur={freeze:.4f}")
    af_parts[-1] = af_parts[-1] + "[aout]"
    filt = vf + ";" + ",".join(af_parts)

    cmd = [
        config.FFMPEG,
        "-y",
        "-ss",
        f"{start:.3f}",
        "-accurate_seek",
        "-i",
        str(src),
        *extra_inputs,
        "-filter_complex",
        filt,
        "-map",
        "[vout]",
        "-map",
        "[aout]",
        "-c:v",
        "libx264",
        "-preset",
        "fast",
        "-crf",
        "16",
        "-pix_fmt",
        "yuv420p",
        "-r",
        str(FPS),
        "-c:a",
        "aac",
        "-b:a",
        "192k",
        "-ar",
        "48000",
        "-ac",
        "2",
        "-t",
        f"{total:.4f}",
        str(dest),
    ]
    proc = subprocess.run(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE, text=True)
    if proc.returncode != 0:
        raise RuntimeError(f"ffmpeg prepare failed for {src}:\n{proc.stderr[-2000:]}")
    clip["_prepared"] = str(dest)
    clip["_src_resolved"] = str(src)


def _lerp_color(stops: list, t: float) -> tuple[int, int, int]:
    t = max(0.0, min(1.0, t))
    if t <= float(stops[0][0]):
        c = stops[0][1]
        return int(c[0]), int(c[1]), int(c[2])
    for i in range(1, len(stops)):
        t0, c0 = float(stops[i - 1][0]), stops[i - 1][1]
        t1, c1 = float(stops[i][0]), stops[i][1]
        if t <= t1:
            u = 0.0 if t1 == t0 else (t - t0) / (t1 - t0)
            return (
                int(c0[0] + (c1[0] - c0[0]) * u),
                int(c0[1] + (c1[1] - c0[1]) * u),
                int(c0[2] + (c1[2] - c0[2]) * u),
            )
    c = stops[-1][1]
    return int(c[0]), int(c[1]), int(c[2])


def _draw_title_bar(img: Image.Image, bar_h: int) -> None:
    """Paint the Peak Shorts branded title bar (gradient, gold accent, side glows)."""
    style = DEFAULT_TITLE_BAR or {}
    stops = style.get("gradient") or [[0.0, [8, 8, 12]], [1.0, [8, 8, 12]]]
    bar = Image.new("RGBA", (WIDTH, bar_h), (0, 0, 0, 255))
    pix = bar.load()
    for x in range(WIDTH):
        color = _lerp_color(stops, x / max(1, WIDTH - 1))
        for y in range(bar_h):
            pix[x, y] = (*color, 255)
    if style.get("glow", True):
        glow = Image.new("RGBA", (WIDTH, bar_h), (0, 0, 0, 0))
        gd = ImageDraw.Draw(glow)
        left = tuple(style.get("glow_left") or [0, 200, 235])
        right = tuple(style.get("glow_right") or [220, 30, 40])
        gd.ellipse([-200, -90, 460, bar_h + 90], fill=(*left, 95))
        gd.ellipse([WIDTH - 500, -90, WIDTH + 220, bar_h + 90], fill=(*right, 90))
        glow = glow.filter(ImageFilter.GaussianBlur(42))
        bar = Image.alpha_composite(bar, glow)
    accent = tuple(style.get("accent") or [245, 197, 24])
    ah = int(style.get("accent_height") or 6)
    gold = Image.new("RGBA", (WIDTH, bar_h), (0, 0, 0, 0))
    gd = ImageDraw.Draw(gold)
    gd.rectangle([0, bar_h - ah - 10, WIDTH, bar_h], fill=(*accent, 90))
    gold = gold.filter(ImageFilter.GaussianBlur(6))
    bar = Image.alpha_composite(bar, gold)
    d = ImageDraw.Draw(bar)
    d.rectangle([0, bar_h - ah, WIDTH, bar_h], fill=(*accent, 255))
    img.paste(bar, (0, 0))


def _draw_title(draw: ImageDraw.ImageDraw, lines: list[list[dict]], bar_h: int) -> None:
    n = max(1, len(lines))
    size = 86 if n == 1 else 78
    font = _load_font(size, 900)
    gap = 10
    heights = []
    widths = []
    for line in lines:
        line_text = "".join(part["text"] for part in line)
        w, h = _text_size(font, line_text)
        widths.append(w)
        heights.append(h)
    total_h = sum(heights) + gap * (n - 1)
    accent_h = int((DEFAULT_TITLE_BAR or {}).get("accent_height") or 6)
    usable = bar_h - accent_h
    y = (usable - total_h) // 2 - 2
    for i, line in enumerate(lines):
        line_w = 0
        parts = []
        for part in line:
            tw, th = _text_size(font, part["text"])
            parts.append((part, tw, th))
            line_w += tw
        x = (WIDTH - line_w) // 2
        for part, tw, th in parts:
            fill = COLORS.get(part.get("color", "white"), COLORS["white"])
            # Dark stroke keeps white / red / cyan readable on the glow bar.
            _draw_text_outlined(
                draw, (x, y), part["text"], font, fill, stroke=5, stroke_fill=COLORS["black"]
            )
            x += tw
        y += heights[i] + gap


def _punch_label(clip: dict) -> str:
    """Build the aura_v1 rank-list label, e.g. "CJ 🔥" or "GTA IV 🗽".

    Optional clip["name"] (alias: label_name) is the on-screen subject
    (character, game, etc.). It is drawn before punchline when both are
    set, so a clip can be {"name": "CJ", "emoji": "🔥"} and appear as
    "#3 CJ 🔥" next to the colored rank number. Existing punchline-only
    clips keep the previous "grove street 🌴" style.
    """
    name = (clip.get("name") or clip.get("label_name") or "").strip()
    punchline = (clip.get("punchline") or "").strip()
    emoji = (clip.get("emoji") or "").strip()
    if name and punchline and punchline.lower() != name.lower():
        words = f"{name} {punchline}"
    else:
        words = name or punchline
    if emoji and emoji not in words:
        return f"{words} {emoji}".strip()
    return words


def _try_draw_emoji(
    canvas: Image.Image,
    xy: tuple[int, int],
    emoji: str,
    size: int,
) -> int:
    """Draw a color emoji if the font can render it. Returns width consumed."""
    if not emoji or not EMOJI_FONT.exists():
        return 0
    try:
        # Noto Color Emoji is a bitmap font and usually wants size 109.
        font = ImageFont.truetype(str(EMOJI_FONT), 109)
        tmp = Image.new("RGBA", (160, 160), (0, 0, 0, 0))
        d = ImageDraw.Draw(tmp)
        d.text((0, 0), emoji, font=font, embedded_color=True)
        bbox = tmp.getbbox()
        if not bbox:
            return 0
        cropped = tmp.crop(bbox)
        target_h = size
        scale = target_h / cropped.height
        new = cropped.resize(
            (max(1, int(cropped.width * scale)), target_h), Image.Resampling.LANCZOS
        )
        x, y = xy
        # Vertically center-ish against the rank text.
        canvas.alpha_composite(new, (x, y))
        return new.width + 4
    except Exception:
        return 0


def render_overlay(category: dict, revealed: dict[int, str], bar_h: int | None = None) -> Image.Image:
    """Static fallback overlay (safe-area layout, no motion)."""
    layout = _layout(category)
    if bar_h:
        layout = dict(layout)
        layout["bar_h"] = int(bar_h) // 2 * 2
        layout["slot_y"] = layout["bar_y"] + layout["bar_h"]
        layout["slot_h"] = (HEIGHT - layout["safe_bottom"] - layout["slot_y"]) // 2 * 2
        if str(layout.get("frame_mode") or "") in {"fit_blur", "width_fit", "letterbox_blur"}:
            _apply_fit_blur_layout(layout, category)
    img = Image.new("RGBA", (WIDTH, HEIGHT), (0, 0, 0, 0))
    bar = _paint_title_bar(
        layout["banner_w"],
        layout["bar_h"],
        opacity=float(layout.get("header_opacity") or 1.0),
        header_style=str(layout.get("header_style") or ""),
    )
    img.paste(bar, (layout["banner_x"], layout["bar_y"]), bar)
    _draw_title_on(img, category["title_lines"], layout)
    ranks = _normalize_ranks(category)
    ranks_img = _draw_ranks_layer(revealed, ranks, layout)
    img = Image.alpha_composite(img, ranks_img)
    img = Image.alpha_composite(img, _draw_watermark_layer(category, layout))
    return img


def _make_hit(dest: Path, n: int, sr: int = 44100) -> None:
    """Short original percussive hits at each hard cut (not copyrighted)."""
    try:
        import numpy as np
    except ImportError:
        return
    total = 0.16
    t = np.linspace(0, total, int(sr * total), endpoint=False)
    # Decaying noise click plus a short low thump.
    rng = np.random.default_rng(20261111 + n)
    noise = rng.normal(0, 1, t.shape) * np.exp(-t * 38)
    thump = np.sin(2 * np.pi * 92 * t) * np.exp(-t * 22)
    sig = 0.45 * noise + 0.55 * thump
    sig = sig / (np.max(np.abs(sig)) + 1e-9) * 0.55
    stereo = np.column_stack([sig, sig]).astype(np.float32)
    raw = dest.with_suffix(".f32")
    stereo.tofile(raw)
    subprocess.run(
        [
            config.FFMPEG,
            "-y",
            "-f",
            "f32le",
            "-ar",
            str(sr),
            "-ac",
            "2",
            "-i",
            str(raw),
            "-c:a",
            "aac",
            "-b:a",
            "160k",
            str(dest),
        ],
        check=True,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    raw.unlink(missing_ok=True)


def _concat_videos(paths: list[Path], dest: Path) -> None:
    inputs: list[str] = []
    parts: list[str] = []
    for i, path in enumerate(paths):
        inputs += ["-i", str(path)]
        parts.append(f"[{i}:v]setpts=PTS-STARTPTS[v{i}]")
        parts.append(f"[{i}:a]asetpts=PTS-STARTPTS[a{i}]")
    n = len(paths)
    concat_in = "".join(f"[v{i}][a{i}]" for i in range(n))
    parts.append(f"{concat_in}concat=n={n}:v=1:a=1[v][a]")
    proc = subprocess.run(
        [
            config.FFMPEG,
            "-y",
            *inputs,
            "-filter_complex",
            ";".join(parts),
            "-map",
            "[v]",
            "-map",
            "[a]",
            "-c:v",
            "libx264",
            "-preset",
            "fast",
            "-crf",
            "16",
            "-pix_fmt",
            "yuv420p",
            "-r",
            str(FPS),
            "-c:a",
            "aac",
            "-b:a",
            "192k",
            "-ar",
            "48000",
            "-ac",
            "2",
            str(dest),
        ],
        stdout=subprocess.DEVNULL,
        stderr=subprocess.PIPE,
        text=True,
    )
    if proc.returncode != 0:
        raise RuntimeError(f"ffmpeg concat failed:\n{proc.stderr[-2000:]}")



_ACTIVE_TRANSITION_DURATION: float | None = None
_COPYRIGHTED_SFX_TAGS = {"copyrighted_media"}


def _sfx_is_blocked(name: str) -> bool:
    """Refuse sounds tagged copyrighted_media until Daniel approves them."""
    rec = _sfx_meta().get(name) or {}
    if rec.get("do_not_use"):
        return True
    tag = str(rec.get("tag") or rec.get("restricted") or "").strip().lower()
    return tag in _COPYRIGHTED_SFX_TAGS


def _transition_duration() -> float:
    """Seconds of interstitial between clips. 0 means a hard cut.

    A category may set transition_duration (e.g. 0.25 for a fast test)
    without changing the 0.50s production default.
    """
    if _ACTIVE_TRANSITION_DURATION is not None:
        return float(_ACTIVE_TRANSITION_DURATION)
    style = str(getattr(config, "RANKING_TRANSITION", "cut") or "cut").lower()
    if style in {"cut", "none", "hard", ""}:
        return 0.0
    return float(getattr(config, "RANKING_TRANSITION_DURATION", 0.5))


def _clip_windows(clips: list[dict]) -> list[tuple[float, float]]:
    """Return (start, end) in the finished timeline for each play-ordered clip."""
    trans = _transition_duration()
    t = 0.0
    out: list[tuple[float, float]] = []
    for i, clip in enumerate(clips):
        if i > 0:
            t += trans
        dur = float(clip.get("_actual_duration") or clip["duration"])
        out.append((t, t + dur))
        t += dur
    return out


def _total_duration(clips: list[dict]) -> float:
    windows = _clip_windows(clips)
    return windows[-1][1] if windows else 0.0


def _glitch_clip() -> Path:
    from .glitch_transition import ensure_assets

    video, _sfx = ensure_assets(duration=_transition_duration())
    return video


def _concat_with_transitions(prepared: list[Path], dest: Path) -> None:
    if _transition_duration() <= 0 or len(prepared) < 2:
        _concat_videos(prepared, dest)
        return
    glitch = _glitch_clip()
    paths: list[Path] = []
    for i, path in enumerate(prepared):
        if i > 0:
            paths.append(glitch)
        paths.append(path)
    print(f"  [ranking] transition=rgb_glitch  { _transition_duration():.2f}s x {len(prepared)-1}")
    _concat_videos(paths, dest)


def _load_music(music_id: str) -> dict:
    catalog = {}
    if MUSIC_LICENSES.exists():
        data = json.loads(MUSIC_LICENSES.read_text())
        catalog = data.get("tracks") or {}
    # Allow lookup by character, id, or filename stem.
    for key, rec in catalog.items():
        rec = dict(rec)
        rec["_key"] = key
        if key == music_id or rec.get("id") == music_id or rec.get("file", "").startswith(music_id):
            return rec
        if rec.get("title", "").lower().replace(" ", "-") == music_id:
            return rec
    if music_id in {"monkeys-spinning-monkeys", "monkeys", "D", "comedy"}:
        return dict(DEFAULT_MUSIC)
    raise FileNotFoundError(f"unknown music id: {music_id}")


def _mix_audio(
    video: Path,
    music_path: Path | None,
    music_start: float,
    duration: float,
    events: list[dict],
    dest: Path,
    work: Path,
    music_volume: float = 0.10,
    target_lufs: float | None = None,
    true_peak: float | None = None,
    profile: dict | None = None,
    lra: float | None = None,
) -> None:
    """Mix original clip audio (main) with a light music bed and meme SFX."""
    profile = profile or _sfx_profile()
    if target_lufs is None:
        target_lufs = float(getattr(config, "RANKING_TARGET_LUFS", -13.0))
    if true_peak is None:
        true_peak = float(getattr(config, "RANKING_TRUE_PEAK", -1.0))
    if lra is None:
        lra = float((profile or {}).get("lra") or 9.0)
    scale = float(profile.get("volume_scale") or getattr(config, "SFX_VOLUME_SCALE", 0.45))
    end_pad = float(getattr(config, "SFX_END_PAD", 0.10))
    default_max = float(profile.get("max_sfx_duration") or getattr(config, "SFX_MAX_DURATION", 1.25))
    duck_ratio = float(profile.get("duck_ratio") if profile.get("duck_ratio") is not None else 1.25)
    duck_thr = float(profile.get("duck_threshold") if profile.get("duck_threshold") is not None else 0.20)
    inputs: list[str] = ["-i", str(video)]
    filter_parts: list[str] = []
    # Split clip audio so it can duck the music bed and be ducked under loud SFX.
    filter_parts.append(
        "[0:a]aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo,"
        "volume=1.08,asplit=2[clipraw][clipkey]"
    )
    next_idx = 1
    music_label = None
    if music_path and music_path.exists() and music_volume > 0:
        inputs += ["-ss", f"{music_start:.3f}", "-i", str(music_path)]
        fade_out_st = max(0.0, duration - 0.45)
        filter_parts.append(
            f"[{next_idx}:a]atrim=0:{duration:.3f},asetpts=PTS-STARTPTS,"
            "aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo,"
            f"afade=t=in:st=0:d=0.25,afade=t=out:st={fade_out_st:.3f}:d=0.45,"
            f"volume={music_volume:.3f}[musicraw]"
        )
        filter_parts.append(
            "[musicraw][clipkey]sidechaincompress=threshold=0.04:ratio=7:attack=15:release=220:makeup=1[music]"
        )
        music_label = "[music]"
        next_idx += 1
    else:
        filter_parts.append("[clipkey]anullsink")

    sfx_labels = []
    for i, ev in enumerate(events):
        ev_path = Path(ev["path"])
        if not ev_path.exists():
            print(f"  [ranking] missing sfx {ev_path}")
            continue
        inputs += ["-i", str(ev_path)]
        delay = max(0, int(round(float(ev["t"]) * 1000)))
        vol = float(ev.get("volume") or 0.75) * scale
        lab = f"sfx{i}"
        # Keep SFX short so long stings do not spill into the next clip.
        start_t = float(ev["t"])
        clip_end = float(ev.get("clip_end") or duration)
        is_finale = bool(ev.get("finale"))
        cap = float(ev.get("max_dur") or (duration - start_t - 0.04 if is_finale else default_max))
        max_dur = max(0.12, min(cap, clip_end - start_t - end_pad, duration - start_t - 0.04))
        fade = min(0.12, max(0.04, max_dur * 0.18))
        fade_st = max(0.0, max_dur - fade)
        filter_parts.append(
            f"[{next_idx}:a]aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo,"
            f"volume={vol:.3f},atrim=0:{max_dur:.3f},asetpts=PTS-STARTPTS,"
            f"afade=t=out:st={fade_st:.3f}:d={fade:.3f},adelay={delay}|{delay}[{lab}]"
        )
        sfx_labels.append(f"[{lab}]")
        next_idx += 1

    if sfx_labels:
        if len(sfx_labels) == 1:
            filter_parts.append(
                f"{sfx_labels[0]}apad=whole_dur={duration:.3f},atrim=0:{duration:.3f},asetpts=PTS-STARTPTS,asplit=2[sfxmix][sfxkey]"
            )
        else:
            filter_parts.append(
                "".join(sfx_labels)
                + f"amix=inputs={len(sfx_labels)}:duration=longest:dropout_transition=0:normalize=0,"
                f"apad=whole_dur={duration:.3f},atrim=0:{duration:.3f},asetpts=PTS-STARTPTS,asplit=2[sfxmix][sfxkey]"
            )
        # Clip audio stays in front. Default ducking is mild; soft profiles skip it.
        if duck_ratio <= 1.01:
            filter_parts.append("[clipraw]anull[clip]")
            filter_parts.append("[sfxkey]anullsink")
        else:
            filter_parts.append(
                f"[clipraw][sfxkey]sidechaincompress=threshold={duck_thr:.2f}:ratio={duck_ratio:.2f}:attack=12:release=180:makeup=1[clip]"
            )
    else:
        filter_parts.append("[clipraw]anull[clip]")

    mix_labels = ["[clip]"]
    if music_label:
        mix_labels.append(music_label)
    if sfx_labels:
        mix_labels.append("[sfxmix]")

    n = len(mix_labels)
    filter_parts.append(
        "".join(mix_labels)
        + f"amix=inputs={n}:duration=first:dropout_transition=0:normalize=0,"
        f"apad=whole_dur={duration:.3f},atrim=0:{duration:.3f},asetpts=PTS-STARTPTS[mixraw]"
    )
    filt = ";".join(filter_parts)
    # Two-stage audio: mix to WAV first, then loudnorm+limit in a simple
    # graph. Combining loudnorm with a large amix graph can trip
    # "Assertion best_input >= 0 failed" at EOF on some 50s+ renders.
    raw_wav = dest.with_suffix(".mix.wav")
    audio_tmp = dest.with_suffix(".m4a")
    cmd = [
        config.FFMPEG,
        "-y",
        *inputs,
        "-filter_complex",
        filt,
        "-map",
        "[mixraw]",
        "-c:a",
        "pcm_s16le",
        "-ar",
        "48000",
        "-ac",
        "2",
        "-t",
        f"{duration:.3f}",
        str(raw_wav),
    ]
    proc = subprocess.run(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE, text=True)
    if proc.returncode != 0:
        raise RuntimeError(f"ffmpeg audio mix failed:\n{proc.stderr[-2500:]}")
    ln = (
        f"loudnorm=I={target_lufs:.1f}:TP={true_peak:.1f}:LRA={lra:.1f}:print_format=summary,"
        f"alimiter=limit={max(0.80, min(0.99, 10 ** (min(0.0, true_peak) / 20))):.4f}:level=false:attack=1:release=15"
    )
    ln_cmd = [
        config.FFMPEG,
        "-y",
        "-i",
        str(raw_wav),
        "-af",
        ln,
        "-c:a",
        "aac",
        "-b:a",
        "192k",
        "-ar",
        "48000",
        "-t",
        f"{duration:.3f}",
        str(audio_tmp),
    ]
    ln_proc = subprocess.run(ln_cmd, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE, text=True)
    if ln_proc.returncode != 0:
        raise RuntimeError(f"ffmpeg loudnorm failed:\n{ln_proc.stderr[-2500:]}")
    dest.with_suffix(".loudnorm.txt").write_text(ln_proc.stderr[-3000:])
    try:
        raw_wav.unlink()
    except OSError:
        pass
    mux = [
        config.FFMPEG,
        "-y",
        "-i",
        str(video),
        "-i",
        str(audio_tmp),
        "-map",
        "0:v",
        "-map",
        "1:a",
        "-c:v",
        "copy",
        "-c:a",
        "copy",
        "-movflags",
        "+faststart",
        "-t",
        f"{duration:.3f}",
        str(dest),
    ]
    mux_proc = subprocess.run(mux, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE, text=True)
    if mux_proc.returncode != 0:
        raise RuntimeError(f"ffmpeg audio mux failed:\n{mux_proc.stderr[-1500:]}")
    try:
        audio_tmp.unlink()
    except OSError:
        pass



def _overlay_graphics(
    video: Path,
    overlays: list[tuple[float, float, Path]],
    dest: Path,
) -> None:
    inputs = ["-i", str(video)]
    filter_parts = []
    last = "[0:v]"
    for i, (start, end, png) in enumerate(overlays, start=1):
        inputs += ["-i", str(png)]
        out = f"[v{i}]"
        filter_parts.append(
            f"{last}[{i}:v]overlay=0:0:enable='between(t,{start:.3f},{end:.3f})'{out}"
        )
        last = out
    filt = ";".join(filter_parts)
    cmd = [
        config.FFMPEG,
        "-y",
        *inputs,
        "-filter_complex",
        filt,
        "-map",
        last,
        "-map",
        "0:a?",
        "-c:v",
        "libx264",
        "-preset",
        "fast",
        "-crf",
        "16",
        "-pix_fmt",
        "yuv420p",
        "-c:a",
        "copy",
        "-movflags",
        "+faststart",
        str(dest),
    ]
    subprocess.run(cmd, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)



def _write_motion_layers(category: dict, layout: dict, work: Path) -> dict:
    pad = 240
    bar = _paint_title_bar(
        layout["banner_w"] + pad,
        layout["bar_h"],
        opacity=float(layout.get("header_opacity") or 1.0),
        header_style=str(layout.get("header_style") or ""),
    )
    banner_path = work / "banner_wide.png"
    bar.save(banner_path)

    shimmer = _make_shimmer_png(280, max(20, layout["accent_h"] + 16))
    shimmer_path = work / "shimmer.png"
    shimmer.save(shimmer_path)

    title_full = Image.new("RGBA", (WIDTH, HEIGHT), (0, 0, 0, 0))
    _draw_title_on(title_full, category["title_lines"], layout, glow=False)
    bar_y = layout["bar_y"]
    bar_h = layout["bar_h"]
    bx = int(layout["banner_x"])
    bw = int(layout["banner_w"])
    title_strip = title_full.crop((bx, bar_y, bx + bw, bar_y + bar_h))
    title_path = work / "title_strip.png"
    title_strip.save(title_path)

    glow_full = Image.new("RGBA", (WIDTH, HEIGHT), (0, 0, 0, 0))
    _draw_title_on(glow_full, category["title_lines"], layout, glow=True)
    glow_strip = glow_full.crop((bx, bar_y, bx + bw, bar_y + bar_h)).filter(ImageFilter.GaussianBlur(7))
    glow_path = work / "title_glow_strip.png"
    glow_strip.save(glow_path)

    wm_path = work / "watermark.png"
    _draw_watermark_layer(category, layout).save(wm_path)
    return {
        "banner": banner_path,
        "banner_pad": pad,
        "shimmer": shimmer_path,
        "shimmer_w": shimmer.size[0],
        "shimmer_h": shimmer.size[1],
        "title": title_path,
        "title_glow": glow_path,
        "watermark": wm_path,
    }



def _overlay_graphics_mix_v1(
    video: Path,
    category: dict,
    clips: list[dict],
    layout: dict,
    work: Path,
    dest: Path,
    duration: float,
) -> None:
    """Full-bleed overlay: black bar, hook over footage, left list, captions, arrows."""
    bar_h = int(layout["bar_h"])
    bar_y = int(layout["bar_y"])
    banner_x = int(layout["banner_x"])
    banner_w = int(layout["banner_w"])

    bar = mix_v1_style.paint_title_bar(banner_w, bar_h)
    bar_path = work / "mix_bar.png"
    bar.save(bar_path)

    title_full = Image.new("RGBA", (WIDTH, HEIGHT), (0, 0, 0, 0))
    # Draw title only (hook is a separate full-frame layer).
    title_layout = dict(layout)
    title_layout["hook_text"] = ""
    _draw_title_on(title_full, category["title_lines"], title_layout, glow=False)
    title_strip = title_full.crop((banner_x, bar_y, banner_x + banner_w, bar_y + bar_h))
    title_path = work / "mix_title.png"
    title_strip.save(title_path)

    hook_path = work / "mix_hook.png"
    mix_v1_style.draw_hook_layer(layout).save(hook_path)

    wm_path = work / "mix_wm.png"
    _draw_watermark_layer(category, layout).save(wm_path)

    ranks = _normalize_ranks(category)
    revealed: dict[int, str] = {}
    windows: list[tuple[float, float, Path, Path]] = []
    prev_alpha = float(getattr(config, "RANKING_PREV_LABEL_ALPHA", 0.58))
    extra: list[tuple[float, float, Path]] = []
    for i, ((start, end), clip) in enumerate(zip(_clip_windows(clips), clips)):
        prev = dict(revealed)
        revealed[clip["rank"]] = _punch_label(clip)
        rp = work / f"mix_ranks_{i}.png"
        _draw_ranks_layer(prev, ranks, layout, label_alpha=prev_alpha).save(rp)
        npng = work / f"mix_newlabel_{i}.png"
        _draw_ranks_layer(
            {clip["rank"]: revealed[clip["rank"]]},
            ranks,
            layout,
            include={clip["rank"]},
            labels_only=True,
        ).save(npng)
        windows.append((start, end, rp, npng))
        extra.extend(mix_v1_style.caption_windows(clip, start, end, work, i))
        arr = mix_v1_style.arrow_window(clip, start, end, work, i)
        if arr:
            extra.append(arr)

    # 0 video, 1 bar, 2 title, 3 hook, 4 watermark, then rank pairs, then extras
    inputs: list[str] = ["-i", str(video)]
    for path in (bar_path, title_path, hook_path, wm_path):
        inputs += ["-loop", "1", "-t", f"{duration:.3f}", "-i", str(path)]
    for _s, _e, rp, npng in windows:
        inputs += ["-loop", "1", "-t", f"{duration:.3f}", "-i", str(rp), "-loop", "1", "-t", f"{duration:.3f}", "-i", str(npng)]
    for _s, _e, png in extra:
        inputs += ["-loop", "1", "-t", f"{duration:.3f}", "-i", str(png)]

    parts = [
        f"[0:v][1:v]overlay={banner_x}:{bar_y}[b]",
        f"[b][2:v]overlay={banner_x}:{bar_y}[tt]",
        "[tt][3:v]overlay=0:0[hk]",
        "[hk][4:v]overlay=0:0[w]",
    ]
    last = "[w]"
    inp = 5
    label_in = 0.18
    for i, (start, end, _rp, _np) in enumerate(windows):
        r_out = f"[r{i}]"
        n_out = f"[n{i}]"
        parts.append(
            f"{last}[{inp}:v]overlay=0:0:enable='gte(t,{start:.3f})*lt(t,{end:.3f})'{r_out}"
        )
        parts.append(
            f"[{inp + 1}:v]fade=t=in:st={start:.3f}:d={label_in}:alpha=1[lf{i}]"
        )
        parts.append(
            f"{r_out}[lf{i}]overlay=0:0:enable='gte(t,{start:.3f})*lt(t,{end:.3f})'{n_out}"
        )
        last = n_out
        inp += 2
    for j, (start, end, _png) in enumerate(extra):
        out = f"[fx{j}]"
        parts.append(
            f"{last}[{inp}:v]overlay=0:0:enable='gte(t,{start:.3f})*lt(t,{end:.3f})'{out}"
        )
        last = out
        inp += 1

    filt = ";".join(parts)
    cmd = [
        config.FFMPEG, "-y", *inputs,
        "-filter_complex", filt,
        "-map", last, "-map", "0:a?",
        "-c:v", "libx264", "-preset", "fast", "-crf", "16", "-pix_fmt", "yuv420p",
        "-c:a", "copy", "-t", f"{duration:.4f}", "-movflags", "+faststart",
        str(dest),
    ]
    proc = subprocess.run(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE, text=True)
    if proc.returncode != 0:
        raise RuntimeError(f"ffmpeg overlay (mix_v1) failed:\\n{proc.stderr[-2500:]}")



def _overlay_graphics_aura_v1(
    video: Path,
    category: dict,
    clips: list[dict],
    layout: dict,
    work: Path,
    dest: Path,
    duration: float,
) -> None:
    """Static black bar, title, left list that fills in, and watermark. No motion."""
    bar_h = int(layout["bar_h"])
    bar_y = int(layout["bar_y"])
    banner_x = int(layout.get("banner_x") or 0)

    bar = aura_v1_style.paint_title_bar(int(layout.get("banner_w") or WIDTH), bar_h)
    bar_path = work / "aura_bar.png"
    bar.save(bar_path)

    title_path = work / "aura_title.png"
    aura_v1_style.draw_title_layer(layout, category).save(title_path)

    wm_path = work / "aura_wm.png"
    aura_v1_style.draw_watermark_layer(category, layout).save(wm_path)

    shadow_path = work / "aura_rank_shadow.png"
    aura_v1_style.draw_rank_shadow_layer(layout).save(shadow_path)

    ranks = _normalize_ranks(category)
    revealed: dict[int, str] = {}
    windows: list[tuple[float, float, Path, Path]] = []
    prev_alpha = float(getattr(config, "RANKING_PREV_LABEL_ALPHA", 0.58))
    for i, ((start, end), clip) in enumerate(zip(_clip_windows(clips), clips)):
        prev = dict(revealed)
        revealed[clip["rank"]] = _punch_label(clip)
        rp = work / f"aura_ranks_{i}.png"
        _draw_ranks_layer(prev, ranks, layout, label_alpha=prev_alpha).save(rp)
        npng = work / f"aura_newlabel_{i}.png"
        _draw_ranks_layer(
            {clip["rank"]: revealed[clip["rank"]]},
            ranks,
            layout,
            include={clip["rank"]},
            labels_only=True,
        ).save(npng)
        windows.append((start, end, rp, npng))

    # 0 video, 1 bar, 2 title, 3 watermark, 4 list shadow, then rank pairs
    inputs: list[str] = ["-i", str(video)]
    for path in (bar_path, title_path, wm_path, shadow_path):
        inputs += ["-loop", "1", "-t", f"{duration:.3f}", "-i", str(path)]
    for _s, _e, rp, npng in windows:
        inputs += [
            "-loop", "1", "-t", f"{duration:.3f}", "-i", str(rp),
            "-loop", "1", "-t", f"{duration:.3f}", "-i", str(npng),
        ]

    parts = [
        f"[0:v][1:v]overlay={banner_x}:{bar_y}[b]",
        "[b][2:v]overlay=0:0[tt]",
        "[tt][3:v]overlay=0:0[w]",
        "[w][4:v]overlay=0:0[sh]",
    ]
    last = "[sh]"
    inp = 5
    label_in = 0.18
    for i, (start, end, _rp, _np) in enumerate(windows):
        r_out = f"[r{i}]"
        n_out = f"[n{i}]"
        parts.append(
            f"{last}[{inp}:v]overlay=0:0:enable='gte(t,{start:.3f})*lt(t,{end:.3f})'{r_out}"
        )
        parts.append(
            f"[{inp + 1}:v]fade=t=in:st={start:.3f}:d={label_in}:alpha=1[lf{i}]"
        )
        parts.append(
            f"{r_out}[lf{i}]overlay=0:0:enable='gte(t,{start:.3f})*lt(t,{end:.3f})'{n_out}"
        )
        last = n_out
        inp += 2

    filt = ";".join(parts)
    cmd = [
        config.FFMPEG, "-y", *inputs,
        "-filter_complex", filt,
        "-map", last, "-map", "0:a?",
        "-c:v", "libx264", "-preset", "fast", "-crf", "16", "-pix_fmt", "yuv420p",
        "-c:a", "copy", "-t", f"{duration:.4f}", "-movflags", "+faststart",
        str(dest),
    ]
    proc = subprocess.run(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE, text=True)
    if proc.returncode != 0:
        raise RuntimeError(f"ffmpeg overlay (aura_v1) failed:\n{proc.stderr[-2500:]}")


def _overlay_graphics_animated(
    video: Path,
    category: dict,
    clips: list[dict],
    layout: dict,
    work: Path,
    dest: Path,
    duration: float,
) -> None:
    """Composite the safe-area UI with calm ambient motion (no flashes or punches)."""
    if mix_v1_style.is_mix_v1(category, layout):
        _overlay_graphics_mix_v1(video, category, clips, layout, work, dest, duration)
        return
    if aura_v1_style.is_aura_v1(category, layout):
        _overlay_graphics_aura_v1(video, category, clips, layout, work, dest, duration)
        return
    layers = _write_motion_layers(category, layout, work)
    ranks = _normalize_ranks(category)
    revealed: dict[int, str] = {}
    windows: list[tuple[float, float, Path, Path]] = []
    prev_alpha = float(getattr(config, "RANKING_PREV_LABEL_ALPHA", 0.58))
    for i, ((start, end), clip) in enumerate(zip(_clip_windows(clips), clips)):
        prev = dict(revealed)
        revealed[clip["rank"]] = _punch_label(clip)
        rp = work / f"ranks_{i}.png"
        _draw_ranks_layer(prev, ranks, layout, label_alpha=prev_alpha).save(rp)
        npng = work / f"newlabel_{i}.png"
        _draw_ranks_layer(
            {clip["rank"]: revealed[clip["rank"]]},
            ranks,
            layout,
            include={clip["rank"]},
            labels_only=True,
        ).save(npng)
        windows.append((start, end, rp, npng))

    # 0: video, 1: banner, 2: shimmer, 3: title glow, 4: title, 5: watermark
    # then per-clip ranks / new-label pairs.
    inputs: list[str] = ["-i", str(video)]
    for path in (
        layers["banner"],
        layers["shimmer"],
        layers["title_glow"],
        layers["title"],
        layers["watermark"],
    ):
        inputs += ["-loop", "1", "-i", str(path)]
    for _start, _end, rp, npng in windows:
        inputs += ["-loop", "1", "-i", str(rp), "-loop", "1", "-i", str(npng)]

    bar_y = int(layout["bar_y"])
    bar_h = int(layout["bar_h"])
    banner_x = int(layout["banner_x"])
    banner_w = int(layout["banner_w"])
    half = int(layers["banner_pad"]) // 2
    shimmer_w = int(layers["shimmer_w"])
    shimmer_h = int(layers["shimmer_h"])
    shimmer_y = bar_y + bar_h - int(layout["accent_h"]) - (shimmer_h - int(layout["accent_h"])) // 2
    drift_period = 14.0
    shimmer_every = 5.2
    shimmer_len = 1.35
    glow_period = 4.6
    label_in = 0.58

    # Hide the banner, title and watermark during RGB-glitch interstitials
    # so the transition is full-frame, matching the Daily Ranked reference.
    chrome_on = "+".join(
        f"gte(t\\,{start:.3f})*lt(t\\,{end:.3f})" for start, end, *_ in windows
    ) or "1"
    chrome_delay = _chrome_delay_s(category, layout)
    if chrome_delay > 0:
        # AniRank-style: first 4-8 frames are footage (plus the black title pad)
        # before the header, ranks, and watermark pop on.
        chrome_on = f"gte(t\\,{chrome_delay:.3f})*({chrome_on})"
        print(f"  [ranking] chrome_delay={chrome_delay:.3f}s ({int(round(chrome_delay*FPS))} frames)")
    chrome_fade = float((layout or {}).get("chrome_fade_s") or 0.0)
    if chrome_fade > 0:
        print(f"  [ranking] chrome_fade={chrome_fade:.3f}s")

    def _fade_in(src: str, dest: str, already_rgba: bool = False) -> str:
        if chrome_fade <= 0:
            return "" if already_rgba else ""
        prefix = "" if already_rgba else "format=rgba,"
        return (
            f"{src}{prefix}fade=t=in:st={chrome_delay:.3f}:d={chrome_fade:.3f}:alpha=1{dest}"
        )

    if chrome_fade > 0:
        parts = [
            (
                f"[1:v]crop={banner_w}:{bar_h}:'trunc(({half}+{half}*sin(2*PI*t/{drift_period}))/2)*2':0[bcraw]"
            ),
            f"[bcraw]format=rgba,fade=t=in:st={chrome_delay:.3f}:d={chrome_fade:.3f}:alpha=1[bc]",
            f"[0:v][bc]overlay={banner_x}:{bar_y}:enable='{chrome_on}'[b]",
            (
                f"[b][2:v]overlay=x='{banner_x - shimmer_w}+({banner_w}+{shimmer_w * 2})*"
                f"min(1\\,mod(t\\,{shimmer_every})/{shimmer_len})':y={shimmer_y}:"
                f"enable='lt(mod(t\\,{shimmer_every})\\,{shimmer_len})*({chrome_on})'[s]"
            ),
            (
                f"[3:v]format=rgba,geq=r='r(X\\,Y)':g='g(X\\,Y)':b='b(X\\,Y)':"
                f"a='alpha(X\\,Y)*(0.28+0.22*sin(2*PI*T/{glow_period}))'[glowraw]"
            ),
            f"[glowraw]fade=t=in:st={chrome_delay:.3f}:d={chrome_fade:.3f}:alpha=1[glowa]",
            f"[s][glowa]overlay={banner_x}:{bar_y}:enable='{chrome_on}'[tg]",
            f"[4:v]format=rgba,fade=t=in:st={chrome_delay:.3f}:d={chrome_fade:.3f}:alpha=1[titlef]",
            f"[tg][titlef]overlay={banner_x}:{bar_y}:enable='{chrome_on}'[tt]",
            f"[5:v]format=rgba,fade=t=in:st={chrome_delay:.3f}:d={chrome_fade:.3f}:alpha=1[wmf]",
            f"[tt][wmf]overlay=0:0:enable='{chrome_on}'[w]",
        ]
    else:
        parts = [
            (
                f"[1:v]crop={banner_w}:{bar_h}:'trunc(({half}+{half}*sin(2*PI*t/{drift_period}))/2)*2':0[bc]"
            ),
            f"[0:v][bc]overlay={banner_x}:{bar_y}:enable='{chrome_on}'[b]",
            (
                f"[b][2:v]overlay=x='{banner_x - shimmer_w}+({banner_w}+{shimmer_w * 2})*"
                f"min(1\\,mod(t\\,{shimmer_every})/{shimmer_len})':y={shimmer_y}:"
                f"enable='lt(mod(t\\,{shimmer_every})\\,{shimmer_len})*({chrome_on})'[s]"
            ),
            (
                f"[3:v]format=rgba,geq=r='r(X\\,Y)':g='g(X\\,Y)':b='b(X\\,Y)':"
                f"a='alpha(X\\,Y)*(0.28+0.22*sin(2*PI*T/{glow_period}))'[glowa]"
            ),
            f"[s][glowa]overlay={banner_x}:{bar_y}:enable='{chrome_on}'[tg]",
            f"[tg][4:v]overlay={banner_x}:{bar_y}:enable='{chrome_on}'[tt]",
            f"[tt][5:v]overlay=0:0:enable='{chrome_on}'[w]",
        ]

    last = "[w]"
    inp = 6
    for i, (start, end, _rp, _np) in enumerate(windows):
        r_out = f"[r{i}]"
        n_out = f"[n{i}]"
        vis_start = max(start, chrome_delay)
        parts.append(
            f"{last}[{inp}:v]overlay=0:0:enable='gte(t,{vis_start:.3f})*lt(t,{end:.3f})'{r_out}"
        )
        parts.append(
            f"[{inp + 1}:v]fade=t=in:st={vis_start:.3f}:d={label_in}:alpha=1[lf{i}]"
        )
        parts.append(
            f"{r_out}[lf{i}]overlay=x='-18*(1-min(1\\,(t-{vis_start:.3f})/{label_in}))':y=0:"
            f"enable='gte(t,{vis_start:.3f})*lt(t,{end:.3f})'{n_out}"
        )
        last = n_out
        inp += 2

    filt = ";".join(parts)
    cmd = [
        config.FFMPEG,
        "-y",
        *inputs,
        "-filter_complex",
        filt,
        "-map",
        last,
        "-map",
        "0:a?",
        "-c:v",
        "libx264",
        "-preset",
        "fast",
        "-crf",
        "16",
        "-pix_fmt",
        "yuv420p",
        "-c:a",
        "copy",
        "-t",
        f"{duration:.4f}",
        "-movflags",
        "+faststart",
        str(dest),
    ]
    proc = subprocess.run(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE, text=True)
    if proc.returncode != 0:
        raise RuntimeError(f"ffmpeg overlay (animated) failed:\n{proc.stderr[-2500:]}")



def _load_category(name: str) -> dict:
    path = SERIES_DIR / f"{name}.json"
    if not path.exists():
        raise FileNotFoundError(f"ranking category not found: {path}")
    return json.loads(path.read_text())


def _sanitize_pub(text: str) -> str:
    return (text or "").replace("\u2014", "-").replace("\u2013", "-").strip()


def _publish_metadata(category: dict, music: dict, music_used: bool) -> tuple[str, str, list[str]]:
    """AuraShorts-style title, description, and 5 hashtags for new renders only."""
    emoji = (category.get("title_emoji") or "").strip()
    base = _sanitize_pub(category.get("title") or "Ranking Funniest Moments")
    titled = base
    if emoji and emoji not in titled:
        titled = f"{titled} {emoji}".strip()
    raw_title = category.get("youtube_title")
    if raw_title:
        title = _sanitize_pub(str(raw_title))
        if "#shorts" not in title.lower():
            title = f"{title} #shorts"
        desc_title = title
        for tok in (" #shorts", " #Shorts", " #SHORTS"):
            desc_title = desc_title.replace(tok, "")
        desc_title = desc_title.strip()
        if emoji and emoji not in desc_title:
            desc_title = f"{desc_title} {emoji}".strip()
    else:
        title = f"{titled} #shorts"
        desc_title = titled
    if len(title) > 100:
        title = title[:100].rstrip()
    tags = []
    seen = set()
    for t in category.get("hashtags") or ["#shorts"]:
        t = str(t).strip()
        if not t:
            continue
        if not t.startswith("#"):
            t = "#" + t
        key = t.lower()
        if key in seen:
            continue
        seen.add(key)
        tags.append(t)
    shorts = [t for t in tags if t.lower() == "#shorts"]
    rest = [t for t in tags if t.lower() != "#shorts"]
    tags = (shorts[:1] or ["#shorts"]) + rest
    tags = tags[:5]
    attr = music.get("attribution") or music.get("source") or ""
    custom = category.get("youtube_description") or category.get("description")
    if custom:
        body = _sanitize_pub(str(custom))
        lines = [body]
        if "Clips belong to their original creators." not in body:
            lines += ["", "Clips belong to their original creators."]
        if music_used and attr:
            lines += ["", attr]
        tag_line = " ".join(tags)
        if tag_line.lower() not in body.lower():
            lines += ["", tag_line]
        description = "\n".join(lines)
    else:
        lines = [desc_title, "", "Clips belong to their original creators."]
        if music_used and attr:
            lines += ["", attr]
        lines += ["", " ".join(tags)]
        description = "\n".join(lines)
    description = description.replace("\u2014", "-").replace("\u2013", "-")
    return title, description, tags


def _write_sidecar(
    dest: Path,
    category: dict,
    video_path: Path,
    render_info: dict,
    music: dict,
    clips: list[dict],
    music_used: bool = False,
) -> Path:
    title, description, tags = _publish_metadata(category, music, music_used)
    category["_publish_title"] = title
    category["_publish_description"] = description
    attr = music.get("attribution") or music.get("source") or ""
    payload = {
        "title": title,
        "description": description,
        "hashtags": tags,
        "privacyStatus": "private",
        "sfx_intensity": (category.get("sfx_intensity") or category.get("sfx_profile") or "full"),
        "category": category.get("id"),
        "format": "ranking",
        "video": str(video_path),
        "duration": render_info.get("duration"),
        "width": render_info.get("width"),
        "height": render_info.get("height"),
        "fps": FPS,
        "music": {
            "title": music.get("title"),
            "artist": music.get("artist"),
            "id": music.get("id"),
            "license": music.get("license"),
            "license_url": music.get("license_url"),
            "source_url": music.get("source_url"),
            "isrc": music.get("isrc"),
            "attribution": attr,
            "file": music.get("file"),
        },
        "watermark": category.get("watermark") or DEFAULT_WATERMARK,
        "title_bar": (DEFAULT_TITLE_BAR or {}).get("name"),
        "clips": [
            {
                "rank": c["rank"],
                "punchline": _punch_label(c),
                "duration": c.get("_actual_duration") or c["duration"],
                "src_start": c.get("src_start"),
                "source_url": (c.get("source") or {}).get("page_url"),
                "uploader": (c.get("source") or {}).get("uploader"),
                "view_count": (c.get("source") or {}).get("view_count"),
                "source": c.get("source"),
            }
            for c in clips
        ],
        "sfx_used": render_info.get("sfx_used") or [],
        "loudness_target_lufs": float(getattr(config, "RANKING_TARGET_LUFS", -13.0)),
        "hook": category.get("_hook") or category.get("hook") or "",
        "pinned_comment": _sanitize_pub(category.get("pinned_comment") or ""),
        "hook_layout": {
            "title_size": (category.get("_layout") or {}).get("title_size"),
            "title_y": (category.get("_layout") or {}).get("title_y"),
            "hook_size": (category.get("_layout") or {}).get("hook_size"),
            "hook_y": (category.get("_layout") or {}).get("hook_y"),
            "hook_x": (category.get("_layout") or {}).get("hook_x"),
        },
        "created_at": datetime.now(timezone.utc).isoformat(),
    }
    dest.write_text(json.dumps(payload, indent=2) + "\n")
    return dest


def _update_clip_log(category: dict, video_path: Path, clips: list[dict], music: dict) -> None:
    log = {"videos": [], "used_source_ids": []}
    if CLIPS_LOG.exists():
        try:
            log = json.loads(CLIPS_LOG.read_text())
        except json.JSONDecodeError:
            pass
    used = list(log.get("used_source_ids") or [])
    entry_clips = []
    for c in clips:
        src = c.get("source") or {}
        key = f"{src.get('provider', 'unknown')}:{src.get('id')}"
        if key not in used:
            used.append(key)
        entry_clips.append(
            {
                "rank": c["rank"],
                "punchline": _punch_label(c),
                "source_url": src.get("page_url"),
                "source_id": src.get("id"),
                "provider": src.get("provider"),
                "title": src.get("title"),
                "download_url": src.get("download_url"),
                "uploader": src.get("uploader"),
                "view_count": src.get("view_count"),
                "channel_id": src.get("channel_id"),
                "upload_date": src.get("upload_date"),
                "license": src.get("license"),
                "license_url": src.get("license_url"),
                "attribution_required": src.get("attribution_required", False),
                "file": c.get("_src_resolved") or c.get("file"),
                "duration_used": c.get("_actual_duration") or c["duration"],
                "src_start": c.get("src_start"),
            }
        )
    videos = list(log.get("videos") or [])
    videos.append(
        {
            "output": str(video_path),
            "category": category.get("id"),
            "title": category.get("_publish_title") or category.get("youtube_title") or category.get("title"),
            "hook": category.get("_hook") or category.get("hook") or "",
            "style": category.get("style") or "",
            "created_at": datetime.now(timezone.utc).isoformat(),
            "music": {
                "title": music.get("title"),
                "license": music.get("license"),
                "attribution": music.get("attribution"),
                "source_url": music.get("source_url"),
            },
            "clips": entry_clips,
        }
    )
    CLIPS_LOG.parent.mkdir(parents=True, exist_ok=True)
    CLIPS_LOG.write_text(
        json.dumps({"videos": videos, "used_source_ids": used}, indent=2) + "\n"
    )


def _extract_preview(video: Path, frames_dir: Path, times: list[float]) -> list[Path]:
    frames_dir.mkdir(parents=True, exist_ok=True)
    out = []
    for i, t in enumerate(times, start=1):
        dest = frames_dir / f"{video.stem}_t{i}_{t:.1f}s.png"
        subprocess.run(
            [
                config.FFMPEG,
                "-y",
                "-ss",
                f"{max(t, 0):.3f}",
                "-i",
                str(video),
                "-frames:v",
                "1",
                "-q:v",
                "2",
                str(dest),
            ],
            check=True,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )
        out.append(dest)
    return out


_SFX_META = None


def _sfx_meta() -> dict:
    global _SFX_META
    if _SFX_META is None:
        meta = {}
        src = SFX_MYINSTANTS_DIR / "sources.json"
        if src.exists():
            try:
                data = json.loads(src.read_text())
                for rec in data.get("sounds") or []:
                    if rec.get("key"):
                        meta[rec["key"]] = rec
            except json.JSONDecodeError:
                pass
        _SFX_META = meta
    return _SFX_META


def _sfx_file(name: str) -> Path:
    """Resolve a wav. ref_hardcut prefers procedural files when both exist."""
    if name == "rgb_glitch":
        from .glitch_transition import asset_paths

        _video, sfx = asset_paths(_transition_duration())
        if sfx.exists():
            return sfx
    procedural = SFX_DIR / f"{name}.wav"
    myinstants = SFX_MYINSTANTS_DIR / f"{name}.wav"
    if _SFX_PREFER_PROCEDURAL:
        for path in (procedural, myinstants):
            if path.exists():
                return path
        return procedural
    for path in (myinstants, procedural):
        if path.exists():
            return path
    return myinstants


def _sfx_hit_at(name: str) -> float:
    rec = _sfx_meta().get(name) or {}
    return float(rec.get("hit_at") or 0.0)


def _align_sfx_time(name: str, t: float, align: bool | None) -> float:
    """Shift start so the SFX transient lands on t, when alignment is on."""
    if align is False:
        return max(0.0, t)
    if align is None:
        align = name in PERCUSSIVE_SFX
    if not align:
        return max(0.0, t)
    hit = _sfx_hit_at(name)
    return max(0.0, t - hit)


def _iter_sfx_entries(raw) -> list[dict]:
    if not raw:
        return []
    if isinstance(raw, str):
        raw = [raw]
    out = []
    for item in raw:
        if isinstance(item, str):
            out.append({"name": item})
        elif isinstance(item, dict) and item.get("name"):
            out.append(item)
    return out


def _normalize_sfx_name(name: str) -> str:
    return str(name or "").strip().lower().replace(" ", "_").replace("-", "_")


def _map_sfx_name(name: str, profile: dict | None = None) -> str | None:
    """Map or drop SFX names for the active style. v7 leaves names alone."""
    profile = profile or {}
    name = _normalize_sfx_name(name)
    if not name:
        return None
    if profile.get("approved_sfx_only"):
        mapping = profile.get("sfx_name_map")
        if mapping is None:
            mapping = getattr(config, "RANKING_SFX_NAME_MAP", {}) or {}
        name = mapping.get(name, name)
        approved = { _normalize_sfx_name(n) for n in (getattr(config, "RANKING_APPROVED_MEME_SFX", ()) or ()) }
        if name not in approved:
            return None
        if _sfx_is_blocked(name):
            return None
        return name
    if not _profile_allows_sfx(name, profile):
        return None
    return name


def _collect_sfx_events(clips: list[dict], profile: dict | None = None) -> list[dict]:
    """Build a timeline of reusable SFX events from clip configs."""
    profile = profile or _sfx_profile()
    events = []
    acc = 0.0
    n_clips = len(clips)
    trans = _transition_duration()
    glitch_name = "rgb_glitch" if trans > 0 else None
    for i, clip in enumerate(clips):
        if i > 0 and glitch_name and _profile_allows_sfx(glitch_name, profile):
            events.append(
                {
                    "name": glitch_name,
                    "t": acc,
                    "hit_t": acc,
                    "volume": 0.90 if (profile.get("name") or "full") == "full" else 0.48,
                    "role": "transition",
                    "rank": clip["rank"],
                    "clip_end": acc + trans,
                    "finale": False,
                    "max_dur": trans + 0.04,
                }
            )
            acc += trans
        dur = float(clip.get("_actual_duration") or clip["duration"])
        live = float(clip.get("_live_duration") or (dur - float(clip.get("freeze_end") or 0)))
        cut = clip.get("cut_sfx")
        if profile.get("no_cut_sfx") or cut == "" or cut is False:
            cut = None
        elif cut is None:
            cut = "whoosh"
        # The RGB glitch interstitial replaces the mid-video cut whoosh.
        if trans > 0 and i > 0:
            cut = None
        if cut:
            if _profile_allows_sfx(cut, profile):
                ev_t = _align_sfx_time(cut, acc, True)
                cut_vol = profile.get("cut_volume")
                if cut_vol is None:
                    cut_vol = 0.50 if i == 0 else 0.64
                events.append(
                    {
                        "name": cut,
                        "t": ev_t,
                        "hit_t": acc,
                        "volume": float(cut_vol),
                        "role": "cut",
                        "rank": clip["rank"],
                        "clip_end": acc + dur,
                        "finale": i == n_clips - 1,
                    }
                )
        punch_at = clip.get("punch_at")
        if not punch_at and clip.get("punches"):
            punch_at = clip["punches"][0].get("at")
        punch_events = []
        for ev in _iter_sfx_entries(clip.get("sfx")):
            at = ev.get("at")
            if at is None:
                at = punch_at if punch_at is not None else 0.12
            name = _map_sfx_name(ev["name"], profile)
            if not name:
                continue
            hit_t = acc + float(at)
            ev_t = _align_sfx_time(name, hit_t, ev.get("align"))
            punch_events.append(
                {
                    "name": name,
                    "t": ev_t,
                    "hit_t": hit_t,
                    "volume": float(ev.get("volume") or 0.78),
                    "role": ev.get("role") or "punch",
                    "rank": clip["rank"],
                    "clip_end": acc + dur,
                    "finale": i == n_clips - 1,
                    "max_dur": ev.get("max_dur"),
                }
            )
        max_punch = int(profile.get("max_punch_sfx_per_clip") or 0)
        if max_punch > 0:
            punch_events = punch_events[:max_punch]
        events.extend(punch_events)
        freeze = float(clip.get("freeze_end") or 0.0)
        if freeze > 0:
            for ev in _iter_sfx_entries(clip.get("freeze_sfx")):
                at = ev.get("at")
                name = _map_sfx_name(ev["name"], profile)
                if not name:
                    continue
                if max_punch > 0 and len(punch_events) >= max_punch:
                    break
                hit_t = acc + (float(at) if at is not None else live)
                ev_t = _align_sfx_time(name, hit_t, ev.get("align"))
                ev_out = {
                    "name": name,
                    "t": ev_t,
                    "hit_t": hit_t,
                    "volume": float(ev.get("volume") or 0.8),
                    "role": ev.get("role") or "freeze",
                    "rank": clip["rank"],
                    "clip_end": acc + dur,
                    "finale": i == n_clips - 1,
                    "max_dur": ev.get("max_dur"),
                }
                events.append(ev_out)
                punch_events.append(ev_out)
        acc += dur
    return events


def render_category(
    category_id: str,
    out_dir: Path,
    work_root: Path,
    suffix: str | None = None,
    preview_frames: int = 4,
    style: str | None = None,
    leave_one_empty: bool | None = None,
) -> tuple[Path, Path, list[Path]]:
    global _ACTIVE_TRANSITION_DURATION, _SFX_PREFER_PROCEDURAL
    category = _load_category(category_id)
    if leave_one_empty is not None:
        category["leave_one_empty"] = bool(leave_one_empty)
    _apply_ranking_style(category, override=style)
    if leave_one_empty is not None:
        # CLI flag wins over style auto-detect.
        category["leave_one_empty"] = bool(leave_one_empty)
    _SFX_PREFER_PROCEDURAL = bool(category.get("_prefer_procedural_sfx"))
    if category.get("style"):
        print(
            f"  [ranking] style={category['style']}"
            f"  transition={category.get('transition')}"
            f"  hook={category.get('hook')!r}"
            f"  chrome_delay_frames={category.get('chrome_delay_frames')}"
        )
    style = str(category.get("transition") or getattr(config, "RANKING_TRANSITION", "cut") or "cut").lower()
    if style in {"cut", "none", "hard", ""}:
        _ACTIVE_TRANSITION_DURATION = 0.0
    elif category.get("transition_duration") is not None:
        _ACTIVE_TRANSITION_DURATION = float(category["transition_duration"])
    else:
        _ACTIVE_TRANSITION_DURATION = float(getattr(config, "RANKING_TRANSITION_DURATION", 0.5))
    if _ACTIVE_TRANSITION_DURATION > 0:
        from .glitch_transition import ensure_assets

        glitch_video, _glitch_sfx = ensure_assets(duration=_ACTIVE_TRANSITION_DURATION)
        try:
            raw = subprocess.check_output(
                [
                    config.FFPROBE,
                    "-v",
                    "error",
                    "-show_entries",
                    "format=duration",
                    "-of",
                    "default=nw=1:nk=1",
                    str(glitch_video),
                ],
                text=True,
            ).strip()
            actual = float(raw)
            if actual > 0:
                _ACTIVE_TRANSITION_DURATION = actual
        except (ValueError, subprocess.CalledProcessError):
            pass
    clips = list(category["clips"])
    _normalize_ranks(category, clips)
    if category.get("leave_one_empty"):
        print(
            f"  [ranking] leave_one_empty=True  list={','.join(str(r) for r in category.get('ranks') or [])}"
            f"  play_order={','.join(str(r) for r in (category.get('play_order') or []))}"
            "  slot 1 stays empty, hard cut after last clip"
        )
    play_order = category.get("play_order")
    if play_order:
        by_rank = {c["rank"]: c for c in clips}
        clips = [by_rank[int(r)] for r in play_order]
    work = work_root / f"ranking_{category_id}"
    work.mkdir(parents=True, exist_ok=True)
    profile = _sfx_profile(category)
    if category.get("_no_cut_sfx"):
        profile["no_cut_sfx"] = True
        profile["cut_sfx"] = None
    if category.get("_approved_sfx_only"):
        profile["approved_sfx_only"] = True
        profile["sfx_name_map"] = dict(getattr(config, "RANKING_SFX_NAME_MAP", {}) or {})
        profile["max_punch_sfx_per_clip"] = int(category.get("_max_punch_sfx_per_clip") or 1)
    if mix_v1_style.is_mix_v1(category):
        profile["allow_punch_zoom"] = True
        profile["max_punch_zoom"] = float(mix_v1_style.PRESET["max_punch_zoom"])
        profile["volume_scale"] = float(category.get("_sfx_volume_scale") or mix_v1_style.PRESET["sfx_volume_scale"])
        profile["duck_ratio"] = float(mix_v1_style.PRESET["duck_ratio"])
        profile["duck_threshold"] = float(mix_v1_style.PRESET["duck_threshold"])
        profile["lra"] = float(category.get("_lra") or mix_v1_style.PRESET["lra"])
        profile["sfx_name_map"] = mix_v1_style.sfx_name_map()
        profile["approved_sfx_only"] = True
        # vine boom sits beside the one meme SFX, so do not cap collection at 1 here.
        profile["max_punch_sfx_per_clip"] = 2
        print(f"  [ranking] mix_v1 audio I={category.get('_target_lufs')} TP={category.get('_true_peak')} scale={profile['volume_scale']}")
    if aura_v1_style.is_aura_v1(category):
        profile["allow_punch_zoom"] = False
        profile["max_punch_zoom"] = 1.0
        profile["volume_scale"] = 0.0
        profile["lra"] = float(category.get("_lra") or aura_v1_style.PRESET["lra"])
        profile["max_punch_sfx_per_clip"] = 0
        profile["no_cut_sfx"] = True
        profile["cut_sfx"] = None
        print(
            f"  [ranking] aura_v1 audio I={category.get('_target_lufs')}"
            f" TP={category.get('_true_peak')} LRA={profile['lra']} music=0 sfx=0"
        )
    print(f"  [ranking] sfx_intensity={profile.get('name')}  scale={profile.get('volume_scale')}")
    for clip in clips:
        _apply_profile_to_clip(clip, profile)
    layout = _layout(category)
    category["_layout"] = layout
    extra = ""
    if layout.get("action_h"):
        extra = (
            f" action={layout['action_y']}+{layout['action_h']}"
            f" ranks@{layout['rank_y0']}/{layout['rank_spacing']}"
            f" wm_y={layout['wm_y']}"
        )
    print(
        f"  [ranking] layout bar_y={layout['bar_y']} bar_h={layout['bar_h']}"
        f" slot={layout['slot_y']}+{layout['slot_h']}"
        f" safe L{layout['safe_left']}/R{layout['safe_right']}/B{layout['safe_bottom']}"
        f"{extra}"
    )
    if layout.get("hook_text"):
        print(
            f"  [ranking] hook={layout['hook_text']!r}"
            f" title={layout['title_size']}px @ y={layout['title_y']}"
            f" hook={layout['hook_size']}px @ y={layout['hook_y']}"
        )
    prepared = []
    for i, clip in enumerate(clips):
        dest = work / f"seg_{i}_{clip['rank']}.mp4"
        print(f"  [ranking] preparing rank {clip['rank']}: {clip.get('punchline')}")
        _prepare_clip(clip, SERIES_DIR, dest, layout)
        prepared.append(dest)

    concat = work / "concat.mp4"
    _concat_with_transitions(prepared, concat)
    duration = _total_duration(clips)

    pictured = work / "pictured.mp4"
    _overlay_graphics_animated(concat, category, clips, layout, work, pictured, duration)

    end_card = category.get("end_card") or {}
    end_dur = float(end_card.get("duration") or 0.0)
    if end_card and end_dur > 0:
        card_path = work / "end_card.mp4"
        _render_end_card(category, card_path, end_dur, layout)
        pictured_end = work / "pictured_end.mp4"
        _concat_videos([pictured, card_path], pictured_end)
        pictured = pictured_end
        duration = duration + end_dur
        print(f"  [ranking] end_card={end_dur:.2f}s  total={duration:.2f}s")
        category["_end_card_duration"] = end_dur

    music = _load_music(category.get("music") or "monkeys-spinning-monkeys")
    music_file = MUSIC_DIR / music["file"]
    if not music_file.exists():
        raise FileNotFoundError(f"music file missing: {music_file}")

    raw_events = _collect_sfx_events(clips, profile)
    if mix_v1_style.is_mix_v1(category):
        raw_events = mix_v1_style.inject_vine_booms(raw_events, clips, category)
        for ev in raw_events:
            if ev.get("align") or ev.get("name") == "vine_boom":
                ev["t"] = _align_sfx_time(ev["name"], float(ev.get("hit_t") or ev["t"]), True)
    events = []
    sfx_used = []
    for ev in raw_events:
        path = _sfx_file(ev["name"])
        if not path.exists():
            print(f"  [ranking] sfx missing: {path}")
            continue
        ev = dict(ev)
        ev["path"] = str(path)
        events.append(ev)
        sfx_used.append(
            {
                "name": ev["name"],
                "t": round(float(ev["t"]), 3),
                "hit_t": round(float(ev.get("hit_t") or ev["t"]), 3),
                "volume": ev["volume"],
                "role": ev.get("role"),
                "rank": ev.get("rank"),
                "file": path.name,
                "library": "myinstants" if path.parent == SFX_MYINSTANTS_DIR else "procedural",
            }
        )
        print(
            f"  [ranking] sfx {ev['name']} start {ev['t']:.2f}s"
            f" hit {ev.get('hit_t', ev['t']):.2f}s ({ev.get('role')}, {path.name})"
        )

    mixed = work / "mixed.mp4"
    start = float(music.get("start_offset") or 0.0)
    music_volume = float(category.get("music_volume") if category.get("music_volume") is not None else 0.10)
    _mix_audio(
        pictured,
        music_file,
        start,
        duration,
        events,
        mixed,
        work,
        music_volume=music_volume,
        target_lufs=float(category.get("_target_lufs") or getattr(config, "RANKING_TARGET_LUFS", -13.0)),
        true_peak=float(category["_true_peak"] if category.get("_true_peak") is not None else getattr(config, "RANKING_TRUE_PEAK", -1.0)),
        profile=profile,
        lra=float(profile.get("lra") or 9.0),
    )

    out_dir.mkdir(parents=True, exist_ok=True)
    stem = f"ranking_{category_id}"
    if suffix:
        stem = f"{stem}_{suffix}"
    video_path = out_dir / f"{stem}.mp4"
    subprocess.run(["cp", str(mixed), str(video_path)], check=True)
    # out/ is not durable across box hydration; keep a copy in archive/.
    try:
        config.publish_to_archive(video_path)
    except Exception as exc:  # noqa: BLE001 - never fail a render on the keep-copy
        print(f"  [ranking] warning: archive copy failed: {exc}")

    info_raw = subprocess.check_output(
        [
            config.FFPROBE,
            "-v",
            "error",
            "-show_entries",
            "format=duration,size:stream=width,height,codec_type",
            "-of",
            "json",
            str(video_path),
        ],
        text=True,
    )
    pdata = json.loads(info_raw)
    vid = next(s for s in pdata["streams"] if s.get("codec_type") == "video")
    render_info = {
        "duration": float(pdata["format"]["duration"]),
        "size": int(pdata["format"].get("size") or 0),
        "width": int(vid["width"]),
        "height": int(vid["height"]),
        "sfx_used": sfx_used,
    }
    sidecar = _write_sidecar(
        out_dir / f"{stem}.json",
        category,
        video_path,
        render_info,
        music,
        clips,
        music_used=music_volume > 0,
    )
    try:
        config.publish_to_archive(sidecar)
    except Exception as exc:  # noqa: BLE001
        print(f"  [ranking] warning: archive sidecar copy failed: {exc}")
    _update_clip_log(category, video_path, clips, music)
    _ACTIVE_TRANSITION_DURATION = None
    _SFX_PREFER_PROCEDURAL = False

    times = []
    if preview_frames > 0 and render_info["duration"] > 0:
        if preview_frames == 1:
            times = [0.4]
        else:
            times = [
                0.4 + i * ((render_info["duration"] - 0.8) / (preview_frames - 1))
                for i in range(preview_frames)
            ]
    frames = _extract_preview(video_path, out_dir / "frames", times) if times else []
    return video_path, sidecar, frames


def main(args) -> int:
    category_id = args.ranking
    out_dir = Path(args.out)
    work = Path(args.work)
    suffix = args.suffix
    print(f"[ranking] category={category_id}  suffix={suffix or '-'}")
    try:
        video, sidecar, frames = render_category(
            category_id,
            out_dir=out_dir,
            work_root=work,
            suffix=suffix,
            preview_frames=getattr(args, "preview_frames", 4),
            style=getattr(args, "style", None),
            leave_one_empty=getattr(args, "leave_one_empty", None),
        )
    except Exception as exc:
        print(f"[ranking] failed: {exc}")
        raise
    print(f"[ranking] wrote {video}")
    print(f"[ranking] sidecar {sidecar}")
    for f in frames:
        print(f"  frame {f}")
    return 0


if __name__ == "__main__":
    # Minimal standalone entry so `python -m pipeline.ranking_render dogs` works.
    import argparse

    p = argparse.ArgumentParser()
    p.add_argument("ranking")
    p.add_argument("--out", type=Path, default=config.OUT_DIR)
    p.add_argument("--work", type=Path, default=config.WORK_DIR)
    p.add_argument("--suffix", default=None)
    p.add_argument("--preview-frames", type=int, default=4)
    p.add_argument(
        "--style",
        default=None,
        help="Ranking style. Default is ref_hardcut. Use v7 for the old RGB glitch + hook style.",
    )
    p.add_argument(
        "--leave-1-empty",
        dest="leave_one_empty",
        action=argparse.BooleanOptionalAction,
        default=None,
        help="Show list slots 1..5 but never fill #1; end after #2. Default for aura_v1 with 4 clips and no #1.",
    )
    raise SystemExit(main(p.parse_args()))
