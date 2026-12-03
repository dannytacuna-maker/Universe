"""Shared paths and tunables for the Shorts pipeline."""

from __future__ import annotations

from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT / "data"
CACHE_DIR = DATA_DIR / "cache"
USED_IDS_PATH = DATA_DIR / "used_ids.json"
OUT_DIR = ROOT / "out"
# Finished renders are also copied here. out/ is not durable: a box
# workspace hydration on 21 Nov 2026 restored archive/work/series
# (birth times 07:31-07:36) and left out/ missing, which deleted
# ranking_gta6_npc_funny_aura_v3.mp4 and the v1/v2 masters.
ARCHIVE_DIR = ROOT / "archive"
WORK_DIR = ROOT / "work"
SECRETS_DIR = ROOT / "secrets"
FRAMES_DIR = OUT_DIR / "frames"

USER_AGENT = "linux:shorts-pipeline:1.0 (educational; local automation)"

SUBREDDITS = [
    "AmItheAsshole",
    "tifu",
    "pettyrevenge",
    "MaliciousCompliance",
    "TrueOffMyChest",
]

# Official Reddit endpoints. JSON is preferred; RSS is the public fallback
# when JSON is blocked (common from datacenter IPs).
REDDIT_JSON_URL = "https://www.reddit.com/r/{sub}/{sort}.json"
REDDIT_RSS_URL = "https://www.reddit.com/r/{sub}/{sort}.rss"
# Public archive of Reddit submissions, used only if official endpoints fail.
ARCTIC_SHIFT_URL = "https://arctic-shift.photon-reddit.com/api/posts/search"

MIN_STORY_CHARS = 450
MAX_STORY_CHARS = 8000
FEED_CACHE_SECONDS = 6 * 60 * 60
REDDIT_MIN_INTERVAL_SECONDS = 8.0

# Narration target: 45-58 seconds at roughly 150 words/minute.
TARGET_MIN_SECONDS = 45.0
TARGET_MAX_SECONDS = 58.0
HARD_MAX_SECONDS = 59.5
TARGET_WORDS = 138
MIN_WORDS = 110
MAX_WORDS = 160

DEFAULT_VOICE = "en-US-AndrewNeural"
FALLBACK_VOICE = "en-US-JennyNeural"

VIDEO_WIDTH = 1080
VIDEO_HEIGHT = 1920
VIDEO_FPS = 30

FONT_PATH = Path(
    "/usr/share/fonts/truetype/sand-box/google/Anton/Anton-Regular.ttf"
)
# Fallback if Anton is missing on another machine.
FONT_FALLBACK = Path("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf")

CAPTION_MAX_WIDTH = 980
CAPTION_BASE_SIZE = 82
CAPTION_MIN_SIZE = 54
CAPTION_STROKE = 8
CAPTION_FILL = (255, 255, 255, 255)
CAPTION_HIGHLIGHT = (255, 224, 20, 255)
CAPTION_STROKE_COLOR = (0, 0, 0, 255)
# Slightly below vertical center, classic storytime placement.
CAPTION_CENTER_Y = 1180

BACKGROUND_LOOP_SECONDS = 20
BACKGROUND_RENDER_WIDTH = 540
BACKGROUND_RENDER_HEIGHT = 960

FFMPEG = "ffmpeg"
FFPROBE = "ffprobe"

# Channel branding for the Peak Shorts rankings channel.
WATERMARK_TEXT = "@PeakShortsRanked"
SFX_DIR = ROOT / "assets" / "sfx"
SFX_MYINSTANTS_DIR = SFX_DIR / "myinstants"

# Peak Shorts title bar, reused by every ranking Short.
# Matches the pfp: gold crown, cyan glow left, red glow right, black field.
# Intentionally not AuraShorts' flat black bar.
TITLE_BAR = {
    "name": "peak_crown",
    "gradient": [
        [0.0, [6, 24, 42]],
        [0.45, [10, 6, 14]],
        [1.0, [52, 8, 16]],
    ],
    "accent": [245, 197, 24],
    "accent_height": 6,
    "glow": True,
    "glow_left": [0, 200, 235],
    "glow_right": [220, 30, 40],
}

# Ranking Short defaults, reused by every category.
RANKING_TARGET_LUFS = -13.0
RANKING_TRUE_PEAK = -1.5
# ~7 dB quieter than the v3 authored volumes, so clip audio stays in front.
SFX_VOLUME_SCALE = 0.45
SFX_MAX_DURATION = 1.25
SFX_END_PAD = 0.10
# Production default (ref_hardcut): punch-led clips, cut to the laugh,
# about 3.5-8s each, total 30-35s, never padded. The old v7 window
# (45-58s, hard max 59.5s) is restored with --style v7.
RANKING_TARGET_DURATION = (30.0, 35.0)
RANKING_HARD_MAX_DURATION = 35.5
# Permanent motion-effect defaults for every ranking category.
# No blinking/white flash, no punch-in zooms, no shakes. A static freeze
# frame on #1 is allowed (held last frame, not a zoom).
RANKING_ALLOW_FLASH = False
RANKING_ALLOW_PUNCH_ZOOM = False
RANKING_ALLOW_SHAKE = False
# Clip-to-clip transition. Production default is a hard cut (ref_hardcut).
# "rgb_glitch" inserts a 0.50s full-frame RGB color-bar / static
# interstitial and is kept behind --style v7 (or "style": "v7").
RANKING_DEFAULT_STYLE = "ref_hardcut"
RANKING_TRANSITION = "cut"
RANKING_TRANSITION_DURATION = 0.0
RANKING_CHROME_DELAY_FRAMES = 6  # AniRank-style open; v7 forces this back to 0
RANKING_PREV_LABEL_ALPHA = 0.58
# Approved meme SFX. At most 1 per clip (mix_v1 also adds a vine boom on
# the payoff). Unlisted names are mapped or dropped.
# Daniel approved vine_boom for mix_v1 on 20 Nov 2026.
# Dexter, Among Us, Tuco, and Fortnite stay blocked.
RANKING_APPROVED_MEME_SFX = (
    "faaah",
    "piuw",
    "anime_ahh",
    "bruh",
    "anime_wow",
    "rizz",
    "capcut_explosion",
    "metal_pipe",
    "metal_pipe_clang",  # same family as metal pipe
    "vine_boom",
)
RANKING_SFX_NAME_MAP = {
    "vine_dramatic": "vine_boom",
    "short_boom": "vine_boom",
    "dramatic_ding": "rizz",
    "wow": "anime_wow",
    "punch_thud": "metal_pipe",
    "aura": "rizz",
    "sparkle": "piuw",
}
MIX_V1_TARGET_LUFS = -10.0
MIX_V1_TRUE_PEAK = 0.0
MIX_V1_LRA = 3.0
# When True on a category (bait_mode), the rank list can skip numbers
# (e.g. 1,2,3,4,5,7 with no 6) and play_order can omit #1. Production stays off.
# Bait-mode SFX rule: sounds only where they make sense. At most 1 meme
# accent per clip (2 only if two genuinely distinct moments call for it).
# Time each hit to the exact action frame. Skip a clip entirely if nothing
# fits. Clip audio stays clearly the loudest. Suggested matches:
#   bruh = fake or disappointing beat
#   metal_pipe_clang / capcut_explosion = impact
#   anime_wow / rizz = smooth or impressive move
#   faaah = dramatic fall or shock
#   piuw = quick jump or zip
# Never use sounds tagged copyrighted_media (Dexter, Among Us, Tuco, Fortnite).
RANKING_BAIT_MODE = False
# Short hook line under the two-line title, inside the existing header.
# Lowercase, in parentheses, teasing #1. Family-friendly. No em dashes.
# Off for the ref_hardcut default. --style v7 turns the hook back on.
RANKING_HOOK_ENABLED = False
RANKING_HOOK_SIZE = 36
RANKING_HOOK_COLOR = [255, 236, 186]  # soft gold
RANKING_HOOK_STROKE = 3
RANKING_HOOK_HISTORY = DATA_DIR / "hook_history.json"
# Curated per-topic lists. _pick_hook rotates and avoids an exact repeat in a row.
RANKING_HOOKS = {
    "general": [
        "(wait for #1)",
        "(the last one is unreal)",
        "(#1 broke me)",
        "(don't skip the last one)",
        "(you have to see #1)",
        "(stay for #1)",
        "(the last one is wild)",
        "(#1 is the best one)",
    ],
    "funny": [
        "(the last one is hilarious)",
        "(#1 is too funny)",
        "(don't skip #1)",
        "(wait for the last one)",
        "(#1 gets me every time)",
        "(the last one is unreal)",
    ],
    "asmr": [
        "(#1 is pure satisfaction)",
        "(the last one is so satisfying)",
        "(wait for the last one)",
        "(#1 is oddly perfect)",
        "(don't skip the last one)",
        "(the last one is so good)",
        "(#1 is worth the wait)",
    ],
    "cats": [
        "(the last one is unreal)",
        "(wait for #1)",
        "(#1 is peak cat chaos)",
        "(don't skip the last one)",
        "(#1 broke me)",
        "(the last cat wins)",
    ],
    "dogs": [
        "(the last one is unreal)",
        "(#1 is a very good boy)",
        "(wait for #1)",
        "(don't skip the last one)",
        "(#1 is too funny)",
        "(the last one is hilarious)",
    ],
    "dogcat": [
        "(the last one is the showdown)",
        "(wait for #1)",
        "(#1 settles it)",
        "(don't skip the last one)",
        "(the last one is unreal)",
    ],
    "huskies": [
        "(#1 has a lot to say)",
        "(wait for #1)",
        "(the last one is unreal)",
        "(don't skip the last one)",
        "(#1 broke me)",
    ],
    "huskies_p2": [
        "(#1 has even more to say)",
        "(wait for #1)",
        "(the last one is unreal)",
        "(don't skip the last one)",
        "(#1 broke me)",
    ],
    "parrots": [
        "(#1 has a lot to say)",
        "(wait for #1)",
        "(the last one talks back)",
        "(don't skip the last one)",
        "(the last one is unreal)",
    ],
    "asmr_soap": [
        "(#1 is the cleanest cut)",
        "(the last slice is perfect)",
        "(#1 is pure satisfaction)",
        "(don't skip the last one)",
        "(wait for the last one)",
    ],
    "asmr_unbox": [
        "(#1 is so satisfying to open)",
        "(#1 is pure satisfaction)",
        "(wait for the last one)",
        "(don't skip the last one)",
        "(the last one is so good)",
    ],
    "asmr_wash": [
        "(#1 is the most satisfying blast)",
        "(#1 is pure satisfaction)",
        "(wait for the last one)",
        "(the last one is so clean)",
        "(don't skip the last one)",
    ],
    "asmr_restore": [
        "(#1 is the best restore)",
        "(#1 is pure satisfaction)",
        "(wait for the last one)",
        "(the last one is so good)",
        "(don't skip the last one)",
    ],
    "asmr_carpet": [
        "(#1 is so clean)",
        "(#1 is pure satisfaction)",
        "(wait for the last one)",
        "(the last one is so satisfying)",
        "(don't skip the last one)",
    ],
    "asmr_press": [
        "(#1 is the slow crush)",
        "(#1 is pure satisfaction)",
        "(wait for the last one)",
        "(the last one is so satisfying)",
        "(don't skip the last one)",
    ],
    "pets_vac": [
        "(#1 starts a fight)",
        "(#1 is too funny)",
        "(wait for the last one)",
        "(the last one is hilarious)",
        "(don't skip the last one)",
    ],
    "goats": [
        "(#1 has a lot to say)",
        "(the last one is hilarious)",
        "(wait for the last one)",
        "(#1 is too funny)",
        "(don't skip the last one)",
    ],
    "asmr_pottery": [
        "(#1 is so smooth)",
        "(#1 is pure satisfaction)",
        "(wait for the last one)",
        "(the last pull is perfect)",
        "(don't skip the last one)",
    ],
    "explode_fast": [
        "(#1 is the biggest boom)",
        "(#1 launches the table)",
        "(wait for the last one)",
        "(the last one is unreal)",
        "(don't skip #1)",
    ],
    "bait": [
        "(wait for #1)",
        "(don't skip #1)",
        "(the last one is unreal)",
    ],
    "pet_chaos_bait": [
        "(wait for #1)",
        "(don't skip #1)",
        "(the last one is unreal)",
    ],
}


# YouTube Shorts safe area on 1080x1920. Keep titles, ranks, and the
# watermark out of these margins (phone status bar + top icons, the
# like/comment column, and the bottom description / tab bar).
RANKING_SAFE_TOP = 0.13
RANKING_SAFE_BOTTOM = 0.22
RANKING_SAFE_RIGHT = 0.14
RANKING_SAFE_LEFT_PX = 48
# Show the source more fully in a clear mid-frame slot. Leftover space
# is filled with a blurred, darkened copy of the same clip.
RANKING_FIT_MODE = "cover"

# Per-category SFX intensity. Set "sfx_intensity" on a category JSON.
# "full" is the default brain-rot edit. "soft" is for ASMR / satisfying clips.
# Flash, punch-zoom, and shake stay off in every profile.
SFX_PROFILES = {
    "full": {
        "volume_scale": 0.45,
        "deny": [],
        "max_shake": 0.0,
        "allow_flash": False,
        "max_punch_zoom": 1.0,
        "duck_ratio": 1.25,
        "duck_threshold": 0.20,
        "max_sfx_duration": 1.25,
        "cut_sfx": "whoosh_clean",
    },
    "soft": {
        "volume_scale": 0.30,
        "allow": [
            "whoosh_clean",
            "whoosh",
            "dramatic_ding",
            "aura",
            "sparkle",
            "rgb_glitch",
        ],
        "deny": [
            "vine_boom",
            "bruh",
            "airhorn",
            "auughhh",
            "laugh_meme",
            "goofy_laugh",
            "risitas_laugh",
            "metal_pipe",
            "fart_reverb",
            "fart_quick",
            "short_boom",
            "oh_no",
            "anime_wow",
            "wow",
            "emotional_damage",
            "record_scratch",
            "punch_thud",
        ],
        "max_shake": 0.0,
        "allow_flash": False,
        "max_punch_zoom": 1.0,
        "duck_ratio": 1.0,
        "duck_threshold": 1.0,
        "max_sfx_duration": 0.90,
        "cut_sfx": "whoosh_clean",
        "cut_volume": 0.32,
    },
    "bait": {
        # Heavier cap than production, but still an accent. Use sparingly
        # and only on a matching action; see RANKING_BAIT_MODE notes.
        "volume_scale": 0.72,
        "deny": [
            "sus",
            "dexter_meme",
            "among_us_role_reveal",
            "tuco_get_out",
            "fortnite_death",
        ],
        "max_shake": 0.0,
        "allow_flash": False,
        "max_punch_zoom": 1.0,
        "duck_ratio": 1.15,
        "duck_threshold": 0.28,
        "max_sfx_duration": 1.20,
        "cut_sfx": "whoosh_clean",
        "cut_volume": 0.40,
    },
}


def publish_to_archive(*paths: Path) -> list[Path]:
    """Copy finished outputs to archive/ so they survive if out/ is wiped.

    Do not delete out/ or archive/ from this helper. out/ stays the working
    deliverable path; archive/ is the keep copy.
    """
    import shutil

    ARCHIVE_DIR.mkdir(parents=True, exist_ok=True)
    copied: list[Path] = []
    for raw in paths:
        if not raw:
            continue
        src = Path(raw)
        if not src.exists() or not src.is_file():
            continue
        dest = ARCHIVE_DIR / src.name
        shutil.copy2(src, dest)
        copied.append(dest)
    return copied

