"""Procedural, original 'satisfying' background loops. No third-party footage."""

from __future__ import annotations

import hashlib
import json
import subprocess
from dataclasses import dataclass
from pathlib import Path

import numpy as np

from . import config

# Original work generated on this machine. No third-party media is used.
BACKGROUND_LICENSE = "Original procedural animation generated locally. All rights reserved to the pipeline operator. Safe to use in these Shorts; not scraped from games, YouTube, or stock sites."
BACKGROUND_SOURCE = "procedural:numpy+ffmpeg (neon balls / gravity beads / orbit swirl)"


@dataclass
class BackgroundClip:
    path: Path
    style: str
    seed: int
    license: str
    source: str
    width: int
    height: int
    duration: float


def _ffmpeg_raw_writer(path: Path, width: int, height: int, fps: int) -> subprocess.Popen:
    cmd = [
        config.FFMPEG,
        "-y",
        "-f",
        "rawvideo",
        "-pix_fmt",
        "rgb24",
        "-s",
        f"{width}x{height}",
        "-r",
        str(fps),
        "-i",
        "-",
        "-an",
        "-c:v",
        "libx264",
        "-preset",
        "veryfast",
        "-crf",
        "18",
        "-pix_fmt",
        "yuv420p",
        "-movflags",
        "+faststart",
        str(path),
    ]
    return subprocess.Popen(
        cmd,
        stdin=subprocess.PIPE,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )


def _soft_circle(h: int, w: int, x: float, y: float, r: float) -> tuple[slice, slice, np.ndarray]:
    pad = r * 1.8
    x0 = max(0, int(x - pad))
    x1 = min(w, int(x + pad) + 1)
    y0 = max(0, int(y - pad))
    y1 = min(h, int(y + pad) + 1)
    if x0 >= x1 or y0 >= y1:
        return slice(0, 0), slice(0, 0), np.zeros((0, 0), dtype=np.float32)
    yy, xx = np.ogrid[y0:y1, x0:x1]
    dist = np.sqrt((xx - x) ** 2 + (yy - y) ** 2).astype(np.float32)
    core = np.clip((r - dist) / max(r * 0.28, 1.0), 0.0, 1.0)
    glow = np.clip((r * 1.75 - dist) / max(r * 1.75, 1.0), 0.0, 1.0) ** 2
    alpha = np.maximum(core, glow * 0.45)
    return slice(y0, y1), slice(x0, x1), alpha


def _stamp(canvas: np.ndarray, x: float, y: float, r: float, color: np.ndarray) -> None:
    sl_y, sl_x, alpha = _soft_circle(canvas.shape[0], canvas.shape[1], x, y, r)
    if alpha.size == 0:
        return
    a = alpha[..., None]
    canvas[sl_y, sl_x] = canvas[sl_y, sl_x] * (1.0 - a * 0.85) + color * a


def _palette(rng: np.random.Generator, n: int) -> np.ndarray:
    # Saturated neon hues, slightly different palettes per seed.
    hues = (rng.random() + np.linspace(0, 1, n, endpoint=False)) % 1.0
    colors = np.zeros((n, 3), dtype=np.float32)
    for i, h in enumerate(hues):
        colors[i] = _hsv(float(h), 0.85, 1.0)
    return colors


def _hsv(h: float, s: float, v: float) -> np.ndarray:
    i = int(h * 6.0)
    f = h * 6.0 - i
    p = v * (1.0 - s)
    q = v * (1.0 - f * s)
    t = v * (1.0 - (1.0 - f) * s)
    i = i % 6
    if i == 0:
        r, g, b = v, t, p
    elif i == 1:
        r, g, b = q, v, p
    elif i == 2:
        r, g, b = p, v, t
    elif i == 3:
        r, g, b = p, q, v
    elif i == 4:
        r, g, b = t, p, v
    else:
        r, g, b = v, p, q
    return np.array([r, g, b], dtype=np.float32)


def _vignette(h: int, w: int) -> np.ndarray:
    yy, xx = np.ogrid[0:h, 0:w]
    cy, cx = (h - 1) / 2.0, (w - 1) / 2.0
    ny = (yy - cy) / cy
    nx = (xx - cx) / cx
    r = np.sqrt(nx * nx * 0.7 + ny * ny)
    v = np.clip(1.2 - 0.55 * r, 0.45, 1.0).astype(np.float32)
    return v[..., None]


def _collide(pos: np.ndarray, vel: np.ndarray, radii: np.ndarray) -> None:
    n = pos.shape[0]
    for i in range(n):
        for j in range(i + 1, n):
            delta = pos[j] - pos[i]
            dist = float(np.linalg.norm(delta))
            min_d = float(radii[i] + radii[j])
            if dist < 1e-4 or dist >= min_d:
                continue
            nvec = delta / dist
            overlap = min_d - dist
            pos[i] -= nvec * overlap * 0.5
            pos[j] += nvec * overlap * 0.5
            vi = vel[i].copy()
            vj = vel[j].copy()
            rel = np.dot(vi - vj, nvec)
            if rel > 0:
                continue
            vel[i] = vi - rel * nvec
            vel[j] = vj + rel * nvec


def _style_balls(
    rng: np.random.Generator,
    width: int,
    height: int,
    n_frames: int,
    n: int = 16,
    gravity: float = 0.0,
) -> np.ndarray:
    """Generator of frames is streamed; this sets up state and yields frames."""
    radii = rng.uniform(16, 38, size=n).astype(np.float32)
    pos = np.stack(
        [
            rng.uniform(radii, width - radii),
            rng.uniform(radii, height - radii),
        ],
        axis=1,
    ).astype(np.float32)
    vel = rng.uniform(-4.2, 4.2, size=(n, 2)).astype(np.float32)
    if gravity == 0:
        # Guarantee visible motion.
        speeds = np.linalg.norm(vel, axis=1, keepdims=True)
        vel = vel / np.maximum(speeds, 0.3) * rng.uniform(2.4, 4.6, size=(n, 1))
    colors = _palette(rng, n)
    canvas = np.zeros((height, width, 3), dtype=np.float32)
    # Deep navy base, not pure black.
    base = np.array([0.03, 0.035, 0.07], dtype=np.float32)
    vig = _vignette(height, width)
    trail = 0.88 if gravity == 0 else 0.84

    for _ in range(n_frames):
        canvas *= trail
        vel[:, 1] += gravity
        pos += vel
        # Wall bounce.
        for i in range(n):
            r = radii[i]
            if pos[i, 0] < r:
                pos[i, 0] = r
                vel[i, 0] *= -0.98
            elif pos[i, 0] > width - r:
                pos[i, 0] = width - r
                vel[i, 0] *= -0.98
            if pos[i, 1] < r:
                pos[i, 1] = r
                vel[i, 1] *= -0.98
            elif pos[i, 1] > height - r:
                pos[i, 1] = height - r
                vel[i, 1] *= -0.92 if gravity else -0.98
                if gravity:
                    vel[i, 0] *= 0.995
        _collide(pos, vel, radii)
        for i in range(n):
            _stamp(canvas, float(pos[i, 0]), float(pos[i, 1]), float(radii[i]), colors[i])
        frame = (base + canvas)
        frame *= vig
        yield np.clip(frame * 255.0, 0, 255).astype(np.uint8)


def _style_swirl(
    rng: np.random.Generator,
    width: int,
    height: int,
    n_frames: int,
    n: int = 70,
) -> np.ndarray:
    # Particles orbiting two slow-moving attractors, with trails.
    angles = rng.uniform(0, 2 * np.pi, size=n).astype(np.float32)
    radii = rng.uniform(40, min(width, height) * 0.48, size=n).astype(np.float32)
    speeds = rng.uniform(0.02, 0.06, size=n).astype(np.float32) * rng.choice([-1, 1], size=n)
    sizes = rng.uniform(5, 13, size=n).astype(np.float32)
    colors = _palette(rng, n)
    canvas = np.zeros((height, width, 3), dtype=np.float32)
    base = np.array([0.04, 0.02, 0.06], dtype=np.float32)
    vig = _vignette(height, width)
    cx0, cy0 = width * 0.5, height * 0.46
    cx1, cy1 = width * 0.5, height * 0.58

    for t in range(n_frames):
        canvas *= 0.90
        a0x = cx0 + np.sin(t * 0.01) * 40
        a0y = cy0 + np.cos(t * 0.008) * 30
        a1x = cx1 + np.cos(t * 0.011) * 36
        a1y = cy1 + np.sin(t * 0.009) * 50
        angles += speeds
        # Half the dots around each attractor.
        x = np.where(np.arange(n) % 2 == 0, a0x + np.cos(angles) * radii, a1x + np.cos(angles * 1.15) * radii * 0.7)
        y = np.where(np.arange(n) % 2 == 0, a0y + np.sin(angles) * radii * 1.15, a1y + np.sin(angles * 1.15) * radii * 0.85)
        for i in range(n):
            _stamp(canvas, float(x[i]), float(y[i]), float(sizes[i]), colors[i])
        frame = (base + canvas) * vig
        yield np.clip(frame * 255.0, 0, 255).astype(np.uint8)


STYLES = ("neon_balls", "gravity_beads", "orbit_swirl")


def _write_frames(path: Path, frames, width: int, height: int, fps: int) -> None:
    proc = _ffmpeg_raw_writer(path, width, height, fps)
    assert proc.stdin is not None
    try:
        for frame in frames:
            proc.stdin.write(frame.tobytes())
    finally:
        proc.stdin.close()
        rc = proc.wait()
    if rc != 0:
        raise RuntimeError(f"ffmpeg failed writing background ({rc})")


def generate_background(
    dest: Path,
    style: str,
    seed: int,
    duration: float = config.BACKGROUND_LOOP_SECONDS,
    width: int = config.BACKGROUND_RENDER_WIDTH,
    height: int = config.BACKGROUND_RENDER_HEIGHT,
    fps: int = config.VIDEO_FPS,
) -> BackgroundClip:
    dest.parent.mkdir(parents=True, exist_ok=True)
    rng = np.random.default_rng(seed)
    n_frames = int(round(duration * fps))
    if style == "gravity_beads":
        frames = _style_balls(rng, width, height, n_frames, n=22, gravity=0.28)
    elif style == "orbit_swirl":
        frames = _style_swirl(rng, width, height, n_frames, n=80)
    else:
        style = "neon_balls"
        frames = _style_balls(rng, width, height, n_frames, n=16, gravity=0.0)
    _write_frames(dest, frames, width, height, fps)
    meta = {
        "style": style,
        "seed": seed,
        "source": BACKGROUND_SOURCE,
        "license": BACKGROUND_LICENSE,
        "width": width,
        "height": height,
        "duration": duration,
        "fps": fps,
    }
    dest.with_suffix(".json").write_text(json.dumps(meta, indent=2), "utf-8")
    return BackgroundClip(
        path=dest,
        style=style,
        seed=seed,
        license=BACKGROUND_LICENSE,
        source=BACKGROUND_SOURCE,
        width=width,
        height=height,
        duration=duration,
    )


def background_for_post(post_id: str, work_dir: Path, style: str | None = None) -> BackgroundClip:
    """Return a cached loop for this post id, generating it if needed."""
    seed = int(hashlib.sha256(post_id.encode('utf-8')).hexdigest(), 16) % (2**31)
    if style is None:
        style = STYLES[seed % len(STYLES)]
    cache = config.CACHE_DIR / "backgrounds"
    cache.mkdir(parents=True, exist_ok=True)
    dest = cache / f"bg_{style}_{seed}.mp4"
    if dest.exists() and dest.stat().st_size > 1000:
        return BackgroundClip(
            path=dest,
            style=style,
            seed=seed,
            license=BACKGROUND_LICENSE,
            source=BACKGROUND_SOURCE,
            width=config.BACKGROUND_RENDER_WIDTH,
            height=config.BACKGROUND_RENDER_HEIGHT,
            duration=config.BACKGROUND_LOOP_SECONDS,
        )
    # Work dir is unused except as an alternative dest if cache fails.
    try:
        return generate_background(dest, style, seed)
    except Exception:
        fallback = work_dir / dest.name
        return generate_background(fallback, style, seed)
