"""RGB color-bar / analog-static transition, modeled on Daily Ranked
Short cqbUE93OTv0 (15 frames, 0.50s at 30 fps, full 1080x1920).

The reference uses the same pre-rendered interstitial on every cut, with
a matching 0.5s digital-static SFX. We generate our own frames and SFX
so we are not copying their pixels or audio.
"""

from __future__ import annotations

import subprocess
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

from . import config

FPS = 30
DURATION = 0.50
FRAMES = 15
WIDTH = 1080
HEIGHT = 1920

CYAN = (0, 220, 228)
LIME = (50, 230, 45)
MAGENTA = (226, 0, 210)
PURPLE = (90, 20, 150)
DARK_PURPLE = (42, 12, 72)
BLACK = (6, 6, 10)
WHITE = (236, 236, 240)
CYAN_DIM = (0, 200, 210)

TRANS_DIR = getattr(config, "ROOT") / "assets" / "transitions"
VIDEO_PATH = TRANS_DIR / "rgb_glitch.mp4"
SFX_PATH = Path(getattr(config, "SFX_DIR")) / "rgb_glitch.wav"


def _fill_rect(arr: np.ndarray, x0, y0, x1, y1, color) -> None:
    arr[max(0, y0) : min(HEIGHT, y1), max(0, x0) : min(WIDTH, x1)] = color


def _paint_layout(phase: float) -> np.ndarray:
    """phase 0 = grainy static bars; phase 1 = smeared duplicate bars."""
    arr = np.zeros((HEIGHT, WIDTH, 3), dtype=np.uint8)
    # Top three vertical bars (dominant motif).
    y_mid = int(HEIGHT * 0.52)
    y_band = int(HEIGHT * 0.68)
    x_a, x_b = int(WIDTH * 0.28), int(WIDTH * 0.70)
    _fill_rect(arr, 0, 0, x_a, y_mid, CYAN)
    _fill_rect(arr, x_a, 0, x_b, y_mid, LIME)
    _fill_rect(arr, x_b, 0, WIDTH, y_mid, MAGENTA)
    # Mid band: magenta / black / cyan, slightly staggered.
    _fill_rect(arr, 0, y_mid, int(WIDTH * 0.30), y_band, MAGENTA)
    _fill_rect(arr, int(WIDTH * 0.30), y_mid, int(WIDTH * 0.72), y_band, BLACK)
    _fill_rect(arr, int(WIDTH * 0.72), y_mid, WIDTH, int(y_mid + (y_band - y_mid) * 0.55), CYAN_DIM)
    _fill_rect(arr, int(WIDTH * 0.72), int(y_mid + (y_band - y_mid) * 0.55), WIDTH, y_band, BLACK)
    # Bottom: white sliver, dark purple, black.
    _fill_rect(arr, 0, y_band, 48, HEIGHT, WHITE)
    _fill_rect(arr, 48, y_band, int(WIDTH * 0.58), HEIGHT, DARK_PURPLE)
    _fill_rect(arr, int(WIDTH * 0.58), y_band, WIDTH, HEIGHT, BLACK)

    if phase > 0.35:
        # Second phase: the 3-bar motif also occupies the lower half,
        # with the mid band becoming a dark purple / black block row.
        y_split = int(HEIGHT * 0.50)
        _fill_rect(arr, 0, y_split, x_a, HEIGHT, CYAN)
        _fill_rect(arr, x_a, y_split, x_b, HEIGHT, LIME)
        _fill_rect(arr, x_b, y_split, WIDTH, HEIGHT, MAGENTA)
        # Keep a mid "corrupt" band over that.
        y0, y1 = int(HEIGHT * 0.38), int(HEIGHT * 0.58)
        _fill_rect(arr, 0, y0, int(WIDTH * 0.28), y1, MAGENTA)
        _fill_rect(arr, int(WIDTH * 0.16), int(y0 + 20), int(WIDTH * 0.62), y1, DARK_PURPLE)
        _fill_rect(arr, int(WIDTH * 0.62), y0, WIDTH, y1, BLACK)
        _fill_rect(arr, int(WIDTH * 0.70), y0, WIDTH, int(y0 + (y1 - y0) * 0.45), CYAN_DIM)
        _fill_rect(arr, 0, y0, 36, y1, WHITE)
    return arr


def _add_grain(arr: np.ndarray, rng: np.random.Generator, amount: float) -> np.ndarray:
    if amount <= 0:
        return arr
    noise = rng.integers(-48, 49, size=arr.shape, dtype=np.int16)
    # Slightly coarser grain: downsample and upscale.
    small = noise[::2, ::2]
    grain = np.repeat(np.repeat(small, 2, axis=0), 2, axis=1)[: HEIGHT, : WIDTH]
    out = arr.astype(np.int16) + (grain * amount).astype(np.int16)
    return np.clip(out, 0, 255).astype(np.uint8)


def _scanline_smear(arr: np.ndarray, strength: float, rng: np.random.Generator) -> np.ndarray:
    """Horizontal smear / analog scanline whip, plus mild RGB split."""
    if strength <= 0:
        return arr
    out = arr.copy()
    h, w, _ = arr.shape
    max_shift = int(8 + 70 * strength)
    # Each row is shifted by a slowly changing offset plus a little jitter.
    base = (np.sin(np.arange(h) * 0.045 + strength * 7.0) * max_shift).astype(int)
    jitter = rng.integers(-3, 4, size=h)
    shifts = base + (jitter * int(2 + 6 * strength))
    for y in range(h):
        s = int(shifts[y])
        if s == 0:
            continue
        out[y] = np.roll(arr[y], s, axis=0)
    # Chromatic aberration: shift R left, B right.
    split = int(2 + 6 * strength)
    r = np.roll(out[:, :, 0], -split, axis=1)
    b = np.roll(out[:, :, 2], split, axis=1)
    out[:, :, 0] = r
    out[:, :, 2] = b
    # Horizontal scanline darkening every other pair of rows.
    if strength > 0.4:
        dark = np.linspace(0.72, 1.0, 2, dtype=np.float32)
        for y in range(0, h - 1, 2):
            out[y] = (out[y].astype(np.float32) * 0.82).astype(np.uint8)
    return out


def render_frames(n_frames: int | None = None) -> list[Image.Image]:
    n = int(n_frames or FRAMES)
    rng = np.random.default_rng(20261112)
    frames = []
    # Match the 15-frame original: hold grain for the first third, then smear.
    hold = max(1, int(round(5 / 15 * n)))
    smear_span = max(1, n - hold)
    for i in range(n):
        t = i / max(1, n - 1)
        phase = 0.0 if i < hold else min(1.0, (i - (hold - 1)) / smear_span)
        arr = _paint_layout(phase)
        grain = 0.85 if i < hold else 0.28 + 0.15 * (1 - t)
        arr = _add_grain(arr, rng, grain)
        if i >= hold:
            strength = 0.45 + 0.55 * ((i - hold) / smear_span)
            arr = _scanline_smear(arr, strength, rng)
        frames.append(Image.fromarray(arr, "RGB"))
    return frames


def render_sfx(dest: Path, duration: float | None = None) -> Path:
    """Digital-static burst: click + band-limited noise + a short zap."""
    sr = 48000
    dur = float(DURATION if duration is None else duration)
    n = max(1, int(round(sr * dur)))
    rng = np.random.default_rng(20261112)
    t = np.arange(n) / sr
    # Envelope: fast attack, full body, quick tail.
    env = np.ones(n, dtype=np.float32)
    att = int(0.012 * sr)
    rel = int(0.070 * sr)
    env[:att] = np.linspace(0, 1, att)
    env[-rel:] = np.linspace(1, 0, rel)
    # White noise, then a mid/high emphasis (digital static).
    noise = rng.standard_normal(n).astype(np.float32)
    # Very simple 1-pole filters for a thin "TV static" tone.
    hp = np.zeros(n, dtype=np.float32)
    a = 0.88
    for i in range(1, n):
        hp[i] = a * (hp[i - 1] + noise[i] - noise[i - 1])
    # A downward zap / sweep mixed in.
    sweep = np.sin(2 * np.pi * (2400 - 1600 * t) * t) * np.exp(-t * 7) * 0.22
    click = np.zeros(n, dtype=np.float32)
    click[: int(0.004 * sr)] = rng.standard_normal(int(0.004 * sr)) * 0.9
    mono = (hp * 0.72 + sweep + click) * env
    peak = float(np.max(np.abs(mono)) + 1e-9)
    mono = np.clip(mono / peak * 0.89, -1, 1)
    # Slight stereo width.
    delay = int(0.0012 * sr)
    L = mono
    R = np.concatenate([np.zeros(delay, dtype=np.float32), mono[:-delay]]) * 0.96
    stereo = np.stack([L, R], axis=1)
    pcm = (stereo * 32767).astype(np.int16)
    dest.parent.mkdir(parents=True, exist_ok=True)
    import wave

    with wave.open(str(dest), "wb") as w:
        w.setnchannels(2)
        w.setsampwidth(2)
        w.setframerate(sr)
        w.writeframes(pcm.tobytes())
    return dest


def asset_paths(duration: float | None = None) -> tuple[Path, Path]:
    """Return (video, sfx) paths for a glitch duration. 0.50s keeps production names."""
    d = float(DURATION if duration is None else duration)
    if abs(d - DURATION) < 0.02:
        return VIDEO_PATH, SFX_PATH
    tag = f"{d:.2f}".replace(".", "")
    return TRANS_DIR / f"rgb_glitch_{tag}.mp4", Path(getattr(config, "SFX_DIR")) / f"rgb_glitch_{tag}.wav"


def ensure_assets(force: bool = False, duration: float | None = None) -> tuple[Path, Path]:
    """Build the silent glitch clip and the SFX wav if they are missing.

    The default 0.50s production assets are never overwritten when generating
    a shorter (or longer) variant.
    """
    dur = float(DURATION if duration is None else duration)
    video_path, sfx_path = asset_paths(dur)
    TRANS_DIR.mkdir(parents=True, exist_ok=True)
    n_frames = max(2, int(round(dur * FPS)))
    if not sfx_path.exists() or force:
        render_sfx(sfx_path, duration=dur)
    if video_path.exists() and not force:
        return video_path, sfx_path
    frames = render_frames(n_frames)
    tmp = TRANS_DIR / f"_rgb_glitch_frames_{n_frames}"
    tmp.mkdir(parents=True, exist_ok=True)
    for i, im in enumerate(frames):
        im.save(tmp / f"f{i:03d}.png")
    silent = TRANS_DIR / f"_silence_{n_frames}.wav"
    subprocess.run(
        [
            config.FFMPEG,
            "-y",
            "-f",
            "lavfi",
            "-i",
            f"anullsrc=r=48000:cl=stereo:d={dur:.3f}",
            str(silent),
        ],
        check=True,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    dest = video_path
    proc = subprocess.run(
        [
            config.FFMPEG,
            "-y",
            "-framerate",
            str(FPS),
            "-i",
            str(tmp / "f%03d.png"),
            "-i",
            str(silent),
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
            "128k",
            "-ar",
            "48000",
            "-ac",
            "2",
            "-t",
            f"{dur:.3f}",
            "-movflags",
            "+faststart",
            str(dest),
        ],
        stdout=subprocess.DEVNULL,
        stderr=subprocess.PIPE,
        text=True,
    )
    silent.unlink(missing_ok=True)
    if proc.returncode != 0:
        raise RuntimeError(f"glitch encode failed:\n{proc.stderr[-1500:]}")
    return dest, sfx_path
