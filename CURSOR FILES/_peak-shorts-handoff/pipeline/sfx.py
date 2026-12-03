"""Reusable meme-style SFX library.

All sounds are original procedural synthesis (numpy), inspired by common
Shorts/meme SFX categories. They are not copies of copyrighted recordings
(Vine boom, the "bruh" sample, etc.).

Usage:
    python -m pipeline.sfx          # write /workspace/shorts/assets/sfx/
"""

from __future__ import annotations

import json
import math
import subprocess
from pathlib import Path

import numpy as np

from . import config

SR = 48000
SFX_DIR = config.SFX_DIR
PEAK = 10 ** (-1.5 / 20)  # -1.5 dBFS


def _env_exp(n: int, attack: float, decay: float, sr: int = SR) -> np.ndarray:
    t = np.arange(n) / sr
    att = np.clip(t / max(attack, 1e-4), 0, 1)
    att = att * att  # ease in
    dec = np.exp(-t / max(decay, 1e-4))
    # hold the attack ramp then decay from the end of attack
    out = np.empty_like(t)
    a_n = int(attack * sr)
    out[:a_n] = att[:a_n]
    if a_n < n:
        out[a_n:] = np.exp(-(t[a_n:] - attack) / max(decay, 1e-4))
    return out.astype(np.float32)


def _normalize(sig: np.ndarray, peak: float = PEAK) -> np.ndarray:
    m = np.max(np.abs(sig)) + 1e-12
    return (sig / m * peak).astype(np.float32)


def _stereo(sig: np.ndarray, width: float = 0.12) -> np.ndarray:
    if sig.ndim == 2:
        return sig
    # tiny mid/side width from a delayed copy
    d = int(0.0008 * SR)
    right = np.pad(sig, (d, 0))[: len(sig)]
    mid = 0.5 * (sig + right)
    side = 0.5 * (sig - right) * width
    l = mid + side
    r = mid - side
    return np.column_stack([l, r]).astype(np.float32)


def _write_wav(path: Path, stereo: np.ndarray, sr: int = SR) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    raw = path.with_suffix(".f32")
    stereo.astype(np.float32).tofile(raw)
    subprocess.run(
        [
            "ffmpeg",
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
            "pcm_s16le",
            str(path),
        ],
        check=True,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    raw.unlink(missing_ok=True)


def vine_boom(sr: int = SR) -> np.ndarray:
    """Deep sub hit with a click transient and long decay."""
    dur = 0.85
    t = np.arange(int(sr * dur)) / sr
    # slightly falling sub
    freq = 52 + 10 * np.exp(-t * 8)
    sub = np.sin(2 * np.pi * np.cumsum(freq) / sr)
    sub2 = 0.45 * np.sin(2 * np.pi * np.cumsum(freq * 2) / sr)
    body = (sub + sub2) * np.exp(-t * 3.6)
    # click / cabinet thump
    click_n = int(0.012 * sr)
    click = np.zeros_like(t)
    rng = np.random.default_rng(11)
    click[:click_n] = rng.normal(0, 1, click_n) * np.linspace(1, 0, click_n)
    # mid punch
    punch = np.sin(2 * np.pi * 140 * t) * np.exp(-t * 28)
    sig = 1.0 * body + 0.35 * click + 0.28 * punch
    # soft clip for "speaker" character
    sig = np.tanh(sig * 1.6) * 0.95
    return _stereo(_normalize(sig))


def bruh(sr: int = SR) -> np.ndarray:
    """Short falling voiced grunt (original, not the meme sample)."""
    dur = 0.42
    t = np.arange(int(sr * dur)) / sr
    # pulse train with falling f0
    f0 = 130 * (1 - 0.28 * (t / dur))
    phase = np.cumsum(f0) / sr
    pulse = (np.mod(phase, 1.0) < 0.18).astype(np.float32)
    pulse = pulse - pulse.mean()
    # two formants via resonant IIR-ish: ring filters
    def formant(x, freq, q_decay):
        y = np.zeros_like(x)
        w = 2 * np.pi * freq / sr
        a = np.exp(-q_decay / sr)
        yh = 0.0
        yhh = 0.0
        for i, s in enumerate(x):
            yi = s + 2 * a * np.cos(w) * yh - a * a * yhh
            yhh, yh = yh, yi
            y[i] = yi
        return y

    v = formant(pulse, 420, 18) + 0.55 * formant(pulse, 980, 22)
    env = _env_exp(len(t), 0.012, 0.16)
    # close the mouth toward the end (lowpass by leaky avg)
    closed = np.zeros_like(v)
    acc = 0.0
    for i, s in enumerate(v):
        a = 0.18 + 0.7 * (t[i] / dur)
        acc = acc * a + s * (1 - a)
        closed[i] = acc
    sig = closed * env
    return _stereo(_normalize(sig), width=0.06)


def record_scratch(sr: int = SR) -> np.ndarray:
    """Noise burst with a rapidly falling then flicking pitch."""
    dur = 0.28
    t = np.arange(int(sr * dur)) / sr
    rng = np.random.default_rng(23)
    noise = rng.normal(0, 1, t.shape)
    # sweeping bandpass via ring modulation / sine window
    sweep = 2400 * np.exp(-t * 9) + 180 + 400 * np.sin(2 * np.pi * 18 * t)
    carrier = np.sin(2 * np.pi * np.cumsum(sweep) / sr)
    # crude resonant sweep: noise * carrier, then another
    sig = noise * carrier
    sig = np.convolve(sig, np.ones(12) / 12, mode="same")
    sig = sig * carrier
    env = _env_exp(len(t), 0.004, 0.09)
    sig = sig * env
    return _stereo(_normalize(sig), width=0.22)


def airhorn(sr: int = SR) -> np.ndarray:
    """Two-note synthesized honk (original; not a sampled airhorn)."""
    dur = 0.48
    t = np.arange(int(sr * dur)) / sr
    # slightly inharmonic square-ish pair
    def honk(freq):
        sq = np.sign(np.sin(2 * np.pi * freq * t))
        # drop aliasing a bit
        kernel = np.hanning(21)
        kernel /= kernel.sum()
        sq = np.convolve(sq, kernel, mode="same")
        # slight vibrato
        vib = np.sin(2 * np.pi * freq * (t + 0.003 * np.sin(2 * np.pi * 6 * t)))
        return 0.55 * sq + 0.45 * vib

    sig = 0.65 * honk(370) + 0.5 * honk(415)
    env = np.ones_like(t)
    att = int(0.015 * sr)
    rel = int(0.08 * sr)
    env[:att] = np.linspace(0, 1, att)
    env[-rel:] = np.linspace(1, 0, rel)
    # mid dip to feel like two burps
    dip = 0.72 + 0.28 * np.sin(2 * np.pi * 7 * t)
    sig = np.tanh(sig * 1.3) * env * dip
    return _stereo(_normalize(sig), width=0.08)


def oh_no(sr: int = SR) -> np.ndarray:
    """Descending two-tone 'oh no' sting."""
    dur = 0.55
    t = np.arange(int(sr * dur)) / sr
    # first note then second
    f1 = np.linspace(520, 390, len(t))
    f2 = np.linspace(390, 250, len(t))
    split = int(0.20 * sr)
    freq = f1.copy()
    freq[split:] = f2[split:]
    tone = np.sin(2 * np.pi * np.cumsum(freq) / sr)
    # add a fifth down for body
    tone += 0.35 * np.sin(2 * np.pi * np.cumsum(freq * 0.5) / sr)
    env = np.ones_like(t)
    env[: int(0.02 * sr)] = np.linspace(0, 1, int(0.02 * sr))
    # little bump at the second note
    env *= np.exp(-np.maximum(0, t - 0.02) * 2.2)
    env[split : split + int(0.03 * sr)] += 0.25 * np.linspace(0, 1, int(0.03 * sr))[::-1] if False else 0
    bump = np.exp(-((t - 0.22) ** 2) / (2 * 0.012**2))
    env = np.clip(env + 0.35 * bump, 0, 1.2)
    sig = tone * env
    return _stereo(_normalize(sig), width=0.1)


def dramatic_ding(sr: int = SR) -> np.ndarray:
    """Bright bell ding with a long-ish tail."""
    dur = 0.7
    t = np.arange(int(sr * dur)) / sr
    partials = [(1320, 1.0, 6.5), (1980, 0.45, 8.0), (2640, 0.22, 10.0), (660, 0.18, 5.0)]
    sig = np.zeros_like(t)
    for f, amp, d in partials:
        sig += amp * np.sin(2 * np.pi * f * t) * np.exp(-t * d)
    # strike noise
    rng = np.random.default_rng(7)
    n = int(0.02 * sr)
    strike = np.zeros_like(t)
    strike[:n] = rng.normal(0, 1, n) * np.linspace(1, 0, n)
    sig = sig + 0.15 * strike
    return _stereo(_normalize(sig), width=0.18)


def whoosh(sr: int = SR) -> np.ndarray:
    """Short noise sweep for hard cuts."""
    dur = 0.26
    t = np.arange(int(sr * dur)) / sr
    rng = np.random.default_rng(5)
    noise = rng.normal(0, 1, t.shape)
    # rising then falling center
    center = 400 + 2600 * np.sin(np.pi * np.clip(t / dur, 0, 1)) ** 1.4
    # 1-pole bandpass-ish: demodulate, smooth, rematch
    carrier = np.sin(2 * np.pi * np.cumsum(center) / sr)
    ring = noise * carrier
    kernel = np.hanning(48)
    kernel /= kernel.sum()
    ring = np.convolve(ring, kernel, mode="same")
    sig = ring * carrier
    env = _env_exp(len(t), 0.03, 0.07)
    sig = sig * env
    return _stereo(_normalize(sig), width=0.35)


def rizz(sr: int = SR) -> np.ndarray:
    """Rising bass + sparkle sting."""
    dur = 0.45
    t = np.arange(int(sr * dur)) / sr
    freq = 70 + 160 * (t / dur) ** 1.2
    bass = np.sin(2 * np.pi * np.cumsum(freq) / sr)
    bass += 0.3 * np.sin(2 * np.pi * np.cumsum(freq * 2) / sr)
    bass *= _env_exp(len(t), 0.04, 0.18)
    rng = np.random.default_rng(17)
    spark = rng.normal(0, 1, t.shape)
    # highpass-ish
    spark = np.diff(spark, prepend=0)
    twinkle = np.sin(2 * np.pi * (2400 + 900 * t / dur) * t)
    spark = (0.7 * spark + 0.6 * twinkle) * (t / dur) * np.exp(-((t - 0.22) ** 2) / 0.03)
    sig = 0.85 * bass + 0.4 * spark
    sig = np.tanh(sig * 1.4)
    return _stereo(_normalize(sig), width=0.2)


def aura(sr: int = SR) -> np.ndarray:
    """Airy shimmer swell with a soft low tone."""
    dur = 0.62
    t = np.arange(int(sr * dur)) / sr
    rng = np.random.default_rng(29)
    noise = rng.normal(0, 1, t.shape)
    # cluster of high sines
    shimmer = np.zeros_like(t)
    for f in (1760, 1980, 2210, 2630, 3120):
        shimmer += np.sin(2 * np.pi * f * t + rng.random() * 6) / 5
    kernel = np.hanning(80)
    kernel /= kernel.sum()
    air = np.convolve(noise, kernel, mode="same")
    swell = 0.5 + 0.5 * np.sin(np.pi * np.clip(t / 0.45, 0, 1))
    low = np.sin(2 * np.pi * 92 * t) * np.exp(-t * 2.5) * 0.35
    env = _env_exp(len(t), 0.06, 0.22)
    sig = (0.55 * shimmer + 0.4 * air) * swell * env + low
    return _stereo(_normalize(sig), width=0.4)


def punch_thud(sr: int = SR) -> np.ndarray:
    """Short mid thud for zoom punches."""
    dur = 0.22
    t = np.arange(int(sr * dur)) / sr
    rng = np.random.default_rng(3)
    thud = np.sin(2 * np.pi * (130 - 40 * t / dur) * t) * np.exp(-t * 18)
    slap = rng.normal(0, 1, t.shape) * np.exp(-t * 70)
    mid = np.sin(2 * np.pi * 320 * t) * np.exp(-t * 30)
    sig = 0.8 * thud + 0.25 * slap + 0.28 * mid
    return _stereo(_normalize(sig), width=0.08)


LIBRARY = {
    "vine_boom": {
        "fn": vine_boom,
        "title": "Vine boom style hit",
        "use": "Punchline impacts, #1 reveals",
    },
    "bruh": {
        "fn": bruh,
        "title": "Bruh-style grunt",
        "use": "Deadpan reactions, tantrums",
    },
    "record_scratch": {
        "fn": record_scratch,
        "title": "Record scratch style",
        "use": "Freeze-frames, sudden stops",
    },
    "airhorn": {
        "fn": airhorn,
        "title": "Airhorn style honk",
        "use": "Loud scream / over-the-top punches",
    },
    "oh_no": {
        "fn": oh_no,
        "title": "Oh-no descending sting",
        "use": "Guilty reveals, mess reveals",
    },
    "dramatic_ding": {
        "fn": dramatic_ding,
        "title": "Dramatic ding",
        "use": "Rank reveals, freeze on #1",
    },
    "whoosh": {
        "fn": whoosh,
        "title": "Cut whoosh",
        "use": "Hard cuts between ranked clips",
    },
    "rizz": {
        "fn": rizz,
        "title": "Rizz rising sting",
        "use": "Charisma / howl punches",
    },
    "aura": {
        "fn": aura,
        "title": "Aura shimmer",
        "use": "Glow-up / #1 freeze accents",
    },
    "punch_thud": {
        "fn": punch_thud,
        "title": "Zoom punch thud",
        "use": "Synced to zoom-punch / shake",
    },
}


def build_library(dest: Path | None = None) -> dict:
    dest = Path(dest) if dest else SFX_DIR
    dest.mkdir(parents=True, exist_ok=True)
    written = {}
    for name, meta in LIBRARY.items():
        sig = meta["fn"]()
        path = dest / f"{name}.wav"
        _write_wav(path, sig)
        written[name] = {
            "file": path.name,
            "title": meta["title"],
            "use": meta["use"],
            "license": "Original procedural audio, generated for this pipeline. CC0-equivalent (no copyright claimed).",
            "source": "Synthesized in pipeline/sfx.py (numpy). Inspired by common Shorts meme SFX categories; not a copy of any copyrighted recording.",
            "sample_rate": SR,
            "channels": 2,
        }
        print(f"  wrote {path}  samples={len(sig)}")
    catalog = {
        "description": (
            "Original meme-style sound effects for Peak Shorts ranking videos. "
            "All files are procedurally generated. Do not replace them with ripped Vine/TikTok samples."
        ),
        "license": "Original procedural audio. No copyright claimed (treat as CC0).",
        "generator": "pipeline/sfx.py",
        "sounds": written,
    }
    (dest / "sources.json").write_text(json.dumps(catalog, indent=2) + "\n")
    print(f"  catalog {dest / 'sources.json'}")
    return catalog


def main() -> int:
    print(f"[sfx] building library at {SFX_DIR}")
    build_library()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
