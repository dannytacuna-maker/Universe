"""aura_v1 style: approved Peak Shorts layout after the AuraShorts study.

Simple black header with the title starting at y=200 (below the Shorts
top UI), footage cover-cropped under the bar, a small left rank list
that fills in labels as clips play, and @PeakShortsRanked above the
bottom UI. Rank labels can name the subject via clip["name"] (alias
label_name), e.g. {"name": "CJ", "emoji": "🔥"} draws "#3 CJ 🔥".
Clip audio only. No music bed, meme SFX, hooks, arrows, punch zooms,
or end card.
"""

from __future__ import annotations

from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter, ImageFont

from . import config

WIDTH = config.VIDEO_WIDTH
HEIGHT = config.VIDEO_HEIGHT

YELLOW = (255, 214, 0, 255)
CYAN = (80, 230, 255, 255)
WHITE = (255, 255, 255, 255)
BLACK = (0, 0, 0, 255)

RANK_FILL = {
    1: (255, 210, 0, 255),
    2: (255, 140, 40, 255),
    3: (230, 50, 50, 255),
    4: (80, 230, 255, 255),
    5: (255, 255, 255, 255),
}

# Locked 21 Nov 2026: title starts at y=200, bar just under the second line.
BAR_H = 324
TITLE_Y = 200
TITLE_SIZE = 48
TITLE_GAP = 8
WM_Y = 1488
RANK_X = 44
RANK_Y0 = BAR_H + 28  # 352, just under the bar in the footage
RANK_SPACING = 68
RANK_NUMBER_SIZE = 44
RANK_LABEL_SIZE = 38

ANTON = Path("/usr/share/fonts/truetype/sand-box/google/Anton/Anton-Regular.ttf")
LATO_BOLD = Path("/usr/share/fonts/truetype/sand-box/google/Lato/Lato-Bold.ttf")

PRESET = {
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
    "allow_punch_zoom": False,
    "auto_vine_boom": False,
    "target_lufs": -10.0,
    "true_peak": -0.5,
    "lra": 5.0,
    "sfx_volume_scale": 0.0,
    "music_volume": 0.0,
    "full_bleed": False,
    "frame_mode": "cover",
    "header_style": "aura_v1",
    "header_height": BAR_H,
    "header_opacity": 1.0,
    "bait_mode": False,
}

ALIASES = {"aura_v1", "aura", "aura-v1", "aurav1"}


def is_aura_v1(category: dict | None, layout: dict | None = None) -> bool:
    name = ""
    if category:
        name = str(category.get("style") or "")
    if not name and layout:
        name = str(layout.get("style") or layout.get("header_style") or "")
    return name.strip().lower().replace(" ", "") in ALIASES or name.strip().lower() == "aura_v1"


def apply_overrides(category: dict) -> dict:
    """Force the approved layout even if the JSON still has an older style."""
    p = PRESET
    category["style"] = "aura_v1"
    category["transition"] = "cut"
    category["transition_duration"] = 0.0
    category["full_bleed"] = False
    # Default cover-crop under the bar. Honor an explicit center/square
    # blur-fill so a square source can sit in the middle of 9:16 with a
    # zoomed blurred copy of the same clip filling the top and bottom.
    requested = str(category.get("frame_mode") or "").strip().lower()
    if requested in {"center_blur", "square_blur"}:
        category["frame_mode"] = requested
    else:
        category["frame_mode"] = "cover"
        category.pop("fit_zoom", None)
    category["header_style"] = "aura_v1"
    category["header_height"] = BAR_H
    category["header_opacity"] = 1.0
    category["chrome_delay_frames"] = 0
    category["chrome_fade_frames"] = 0
    category["music_volume"] = 0.0
    category["hook"] = ""
    category["_hook_enabled"] = False
    category["bait_mode"] = False
    category["end_card"] = {"duration": 0, "title": "", "subtitle": ""}
    # Default 19-23s / 25s hard max. Honor a category that already
    # set a longer window (Daniel, 21 Nov: ~5-7s clips, total ~28-35s).
    if not category.get("target_duration"):
        category["target_duration"] = list(p["target_duration"])
    if category.get("hard_max_duration") is None:
        category["hard_max_duration"] = p["hard_max_duration"]
    category["watermark"] = category.get("watermark") or "@PeakShortsRanked"
    category["_no_cut_sfx"] = True
    category["_approved_sfx_only"] = True
    category["_max_punch_sfx_per_clip"] = 0
    category["_prefer_procedural_sfx"] = False
    category["_allow_punch_zoom"] = False
    category["_auto_vine_boom"] = False
    category["_target_lufs"] = float(category.get("target_lufs") or p["target_lufs"])
    category["_true_peak"] = float(
        category.get("true_peak") if category.get("true_peak") is not None else p["true_peak"]
    )
    category["_lra"] = float(category.get("lra") or p["lra"])
    category["_sfx_volume_scale"] = 0.0

    clips = list(category.get("clips") or [])
    rank_set = {int(c["rank"]) for c in clips}
    # Standard (Daniel, 21 Nov): 4 clips numbered 5..2, list shows
    # 1..5, slot 1 stays empty, hard cut after #2. Auto-on for aura_v1
    # when there are 4 clips and no rank 1. Opt out with leave_one_empty=false
    # or --no-leave-1-empty. A real #1 clip still plays last if present.
    leave = category.get("leave_one_empty")
    if leave is None and len(clips) == 4 and 1 not in rank_set:
        leave = True
    if leave:
        category["leave_one_empty"] = True
        category["end_card"] = {"duration": 0, "title": "", "subtitle": ""}
        if rank_set:
            category["play_order"] = sorted(rank_set, reverse=True)
        top = max(5, max(rank_set) if rank_set else 5)
        category["ranks"] = list(range(1, top + 1))
    else:
        ranks = sorted(rank_set, reverse=True)
        if ranks:
            category["play_order"] = ranks
        # Display list is 1..N top to bottom when #1 is a real clip.
        if clips:
            category["ranks"] = list(range(1, len(clips) + 1))

    for clip in clips:
        clip["_allow_punch_zoom"] = False
        clip.pop("punches", None)
        clip["punch_sfx"] = ""
        clip["cut_sfx"] = ""
        clip["punch_at"] = None
        # NPC payoffs: no webcam PIP unless the category explicitly asks
        # and marks the reaction as the payoff.
        if not clip.get("cam_pip_required"):
            clip.pop("cam_pip", None)
    return category


def apply_layout(layout: dict, category: dict | None = None) -> dict:
    """Place the bar, title, list, and watermark in the approved safe zone."""
    layout["style"] = "aura_v1"
    layout["header_style"] = "aura_v1"
    layout["bar_y"] = 0
    layout["bar_h"] = BAR_H
    layout["full_bleed"] = False
    requested = ""
    if category:
        requested = str(category.get("frame_mode") or "").strip().lower()
    if requested in {"center_blur", "square_blur"}:
        layout["frame_mode"] = requested
    else:
        layout["frame_mode"] = "cover"
    layout["slot_y"] = BAR_H
    layout["slot_h"] = (HEIGHT - BAR_H) // 2 * 2
    layout["accent_h"] = 0
    layout["header_opacity"] = 1.0
    layout["chrome_delay_frames"] = 0
    layout["chrome_delay_s"] = 0.0
    layout["chrome_fade_frames"] = 0
    layout["chrome_fade_s"] = 0.0
    layout["hook_text"] = ""
    layout["hook_y"] = None
    layout["title_size"] = TITLE_SIZE
    layout["title_pad_top"] = TITLE_Y
    layout["title_gap"] = TITLE_GAP
    # Two-line title starting at y=200, second line just below.
    layout["title_y"] = TITLE_Y
    layout["title_line_ys"] = [TITLE_Y, TITLE_Y + TITLE_SIZE + TITLE_GAP]
    layout["rank_x"] = RANK_X
    layout["rank_y0"] = RANK_Y0
    layout["rank_spacing"] = RANK_SPACING
    layout["rank_number_size"] = RANK_NUMBER_SIZE
    layout["rank_label_size"] = RANK_LABEL_SIZE
    layout["rank_fill"] = RANK_FILL
    layout["wm_y"] = WM_Y
    layout["safe_top"] = 180
    layout["safe_bottom"] = 390
    layout["safe_right"] = 120
    layout["safe_left"] = 48
    return layout


def paint_title_bar(width: int, bar_h: int) -> Image.Image:
    """Solid black letterbox. No gold rule, no glow."""
    return Image.new("RGBA", (width, int(bar_h)), BLACK)


def _font(path: Path, size: int, fallback_size: int | None = None) -> ImageFont.FreeTypeFont:
    if path.exists():
        return ImageFont.truetype(str(path), size)
    fallback = Path(str(getattr(config, "FONT_FALLBACK", "") or ""))
    if fallback.exists():
        return ImageFont.truetype(str(fallback), fallback_size or size)
    return ImageFont.load_default()


def draw_title_layer(layout: dict, category: dict) -> Image.Image:
    """Two-line Ranking + accent title, centered in the lower part of the bar."""
    img = Image.new("RGBA", (WIDTH, HEIGHT), (0, 0, 0, 0))
    lines = list(category.get("title_lines") or [])
    if not lines:
        title = str(category.get("title") or "")
        lines = [[{"text": title, "color": "white"}]]
    font = _font(ANTON, int(layout.get("title_size") or TITLE_SIZE))
    colors = {
        "white": WHITE,
        "yellow": YELLOW,
        "gold": YELLOW,
        "cyan": CYAN,
        "red": (230, 50, 50, 255),
        "orange": (255, 140, 40, 255),
    }
    line_ys = list(layout.get("title_line_ys") or [TITLE_Y])
    gap = int(layout.get("title_gap") or TITLE_GAP)
    draw = ImageDraw.Draw(img)
    y = int(line_ys[0]) if line_ys else TITLE_Y
    for i, line in enumerate(lines):
        if i < len(line_ys):
            y = int(line_ys[i])
        # Measure the whole line, then draw centered.
        parts = []
        total_w = 0
        space = 16
        for j, part in enumerate(line):
            text = str(part.get("text") or "")
            if not text:
                continue
            bbox = font.getbbox(text)
            w = bbox[2] - bbox[0]
            parts.append((text, colors.get(str(part.get("color") or "white"), WHITE), w, bbox))
            total_w += w
            if j < len(line) - 1:
                total_w += space
        x = (WIDTH - total_w) // 2
        for text, fill, w, bbox in parts:
            draw.text(
                (x - bbox[0], y - bbox[1]),
                text,
                font=font,
                fill=fill,
                stroke_width=5,
                stroke_fill=BLACK,
            )
            x += w + space
        y = y + (bbox[3] - bbox[1] if parts else TITLE_SIZE) + gap
    return img


def draw_watermark_layer(category: dict, layout: dict) -> Image.Image:
    img = Image.new("RGBA", (WIDTH, HEIGHT), (0, 0, 0, 0))
    wm = category.get("watermark") or "@PeakShortsRanked"
    font = _font(LATO_BOLD, 36)
    draw = ImageDraw.Draw(img)
    bbox = font.getbbox(wm)
    ww = bbox[2] - bbox[0]
    x = (WIDTH - ww) // 2 - bbox[0]
    y = int(layout.get("wm_y") or WM_Y) - bbox[1]
    draw.text((x, y), wm, font=font, fill=(235, 235, 235, 255), stroke_width=4, stroke_fill=(0, 0, 0, 255))
    return img


def draw_rank_shadow_layer(layout: dict) -> Image.Image:
    """Soft dark blotch behind the small left list so it reads over footage."""
    img = Image.new("RGBA", (WIDTH, HEIGHT), (0, 0, 0, 0))
    x = int(layout.get("rank_x") or RANK_X)
    y0 = int(layout.get("rank_y0") or RANK_Y0)
    spacing = int(layout.get("rank_spacing") or RANK_SPACING)
    n = 5
    left = max(0, x - 40)
    top = max(0, y0 - 28)
    right = min(WIDTH, x + 370)
    bottom = min(HEIGHT, y0 + spacing * (n - 1) + 60)
    blob = Image.new("RGBA", (WIDTH, HEIGHT), (0, 0, 0, 0))
    d = ImageDraw.Draw(blob)
    d.rounded_rectangle([left, top, right, bottom], radius=52, fill=(0, 0, 0, 150))
    return blob.filter(ImageFilter.GaussianBlur(30))
