"""Original, procedurally generated background bed. No third-party samples."""

from __future__ import annotations

import json
import subprocess
import wave
from pathlib import Path

import numpy as np

from . import config

MUSIC_LICENSE = (
    "Original procedural audio generated locally with numpy. "
    "No samples, loops, or third-party tracks were used."
)
MUSIC_SOURCE = "procedural:numpy (soft pad + light kick)"


MUSIC_DIR = config.ROOT / "assets" / "music"
LICENSES_PATH = MUSIC_DIR / "licenses.json"
TARGET_LUFS = -14.0
TARGET_TRUE_PEAK = -1.5
TARGET_LRA = 11.0
DEFAULT_DEPTH_DB = -9.0
DEFAULT_PAUSE_DB = -4.0


def _write_wav(path: Path, samples: np.ndarray, sr: int = 44100) -> None:
    samples = np.clip(samples, -1.0, 1.0)
    pcm = (samples * 32767.0).astype(np.int16)
    path.parent.mkdir(parents=True, exist_ok=True)
    with wave.open(str(path), "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(sr)
        wf.writeframes(pcm.tobytes())


def generate_bed(dest: Path, duration: float, seed: int, sr: int = 44100) -> Path:
    rng = np.random.default_rng(seed)
    n = int(sr * duration) + sr  # a little extra for looping / fade
    t = np.arange(n) / sr

    # Quiet C-minor-ish pad, slightly detuned, slow pulse.
    base_freqs = [130.81, 155.56, 196.00, 261.63]
    detune = rng.uniform(-0.4, 0.4, size=len(base_freqs))
    pad = np.zeros(n, dtype=np.float64)
    for f, d in zip(base_freqs, detune):
        pad += 0.18 * np.sin(2 * np.pi * (f + d) * t)
        pad += 0.08 * np.sin(2 * np.pi * (f * 2 + d * 0.5) * t)
    trem = 0.72 + 0.28 * np.sin(2 * np.pi * 0.12 * t + rng.random() * 2)
    pad *= trem

    # Very soft kick on beats, 84 BPM.
    bpm = 84.0
    beat = 60.0 / bpm
    kick = np.zeros(n, dtype=np.float64)
    beat_index = 0
    start = 0.0
    while start < duration + 1:
        # Accent 1 and 3 lightly, 2 and 4 almost silent.
        amp = 0.22 if beat_index % 2 == 0 else 0.07
        length = int(0.18 * sr)
        i0 = int(start * sr)
        i1 = min(n, i0 + length)
        if i0 < n:
            tt = np.arange(i1 - i0) / sr
            env = np.exp(-tt * 22)
            freq = 62 * np.exp(-tt * 8)
            kick[i0:i1] += amp * env * np.sin(2 * np.pi * freq * tt)
        start += beat
        beat_index += 1

    # A little filtered noise for texture.
    noise = rng.normal(0, 0.02, size=n)
    # Crude one-pole lowpass.
    for i in range(1, n):
        noise[i] = 0.05 * noise[i] + 0.95 * noise[i - 1]

    mix = pad * 0.55 + kick * 0.7 + noise * 0.35
    # Fade in / out.
    fade = int(0.4 * sr)
    mix[:fade] *= np.linspace(0, 1, fade)
    tail = int(0.8 * sr)
    mix[-tail:] *= np.linspace(1, 0, tail)

    peak = np.max(np.abs(mix)) or 1.0
    mix = mix / peak * 0.22  # keep the bed quiet; voice stays in front
    _write_wav(dest, mix.astype(np.float32), sr=sr)
    return dest


def music_for_post(post_id: str, duration: float, work_dir: Path) -> tuple[Path, str, str]:
    seed = int.from_bytes(post_id.encode("utf-8")[:8].ljust(8, b"0"), "little") % (2**31)
    dest = work_dir / "music.wav"
    # Generate a loop a bit longer than the narration so amix does not stall.
    generate_bed(dest, duration + 1.5, seed)
    return dest, MUSIC_SOURCE, MUSIC_LICENSE



CINEMA_LICENSE = (
    "Original procedural cinematic drone generated locally with numpy. "
    "No samples, loops, or third-party tracks were used."
)
CINEMA_SOURCE = "procedural:numpy (low drone + whoosh)"


def generate_cinematic_drone(
    dest: Path,
    duration: float,
    whoosh_times: list[float] | None = None,
    sr: int = 44100,
    seed: int = 11,
) -> Path:
    """Low cinematic drone with soft whooshes under a narration track."""
    rng = np.random.default_rng(seed)
    n = int(sr * (duration + 1.5)) + 1
    t = np.arange(n) / sr

    # Eb minor pedal: deep, tense, not a jaunty pad.
    freqs = [38.89, 58.27, 77.78, 116.54, 155.56]
    amps = [0.42, 0.30, 0.16, 0.09, 0.05]
    drone = np.zeros(n, dtype=np.float64)
    for f, a in zip(freqs, amps):
        drift = 1.0 + 0.0025 * np.sin(2 * np.pi * 0.045 * t + rng.random() * 2)
        drone += a * np.sin(2 * np.pi * f * drift * t)

    swell = 0.60 + 0.40 * (0.5 + 0.5 * np.sin(2 * np.pi * 0.065 * t))
    rise = np.clip((t - (duration - 10.0)) / 10.0, 0.0, 1.0) ** 1.35
    drone *= swell * (0.82 + 0.40 * rise)
    # Thin dissonance as the cliffhanger tightens.
    drone += rise * 0.06 * np.sin(2 * np.pi * 185.0 * t)
    drone += rise * 0.04 * np.sin(2 * np.pi * 196.0 * t)

    def _whoosh(center: float, length: float, amp: float) -> np.ndarray:
        noise = rng.normal(0.0, 1.0, size=n).astype(np.float64)
        # Crude lowpass.
        alpha = 0.07
        for i in range(1, n):
            noise[i] = alpha * noise[i] + (1.0 - alpha) * noise[i - 1]
        env = np.exp(-0.5 * ((t - center) / (length / 2.3)) ** 2)
        return amp * noise * env

    bed = drone * 0.55
    times = whoosh_times if whoosh_times is not None else [0.4, duration * 0.55, max(duration - 6.0, 1.0)]
    shapes = [
        (1.6, 0.48),
        (1.3, 0.34),
        (1.8, 0.42),
        (2.1, 0.55),
        (1.4, 0.30),
    ]
    for i, center in enumerate(times):
        length, amp = shapes[i % len(shapes)]
        if 0 <= center <= duration + 0.5:
            bed += _whoosh(center, length, amp)

    fade_in = int(0.28 * sr)
    fade_out = int(0.7 * sr)
    bed[:fade_in] *= np.linspace(0, 1, fade_in)
    # Fade against the true end of the file, but keep strength through narration.
    end = min(n, int(duration * sr) + fade_out)
    tail = bed[int(duration * sr) - fade_out : int(duration * sr)]
    if len(tail):
        bed[int(duration * sr) - fade_out : int(duration * sr)] = tail * np.linspace(1, 0.15, len(tail))
    if int(duration * sr) < n:
        rest = bed[int(duration * sr) : end]
        if len(rest):
            bed[int(duration * sr) : end] = rest * np.linspace(0.15, 0, len(rest))
        if end < n:
            bed[end:] = 0

    peak = np.max(np.abs(bed)) or 1.0
    bed = bed / peak * 0.20
    _write_wav(dest, bed.astype(np.float32), sr=sr)
    return dest



SCORE_LICENSE = (
    "Original procedural cinematic score generated locally with numpy. "
    "Layered detuned saw pads, low pulses, a riser and an impact. "
    "No samples, loops, or third-party tracks were used."
)
SCORE_SOURCE = "procedural:numpy (minor-key pads, pulse, riser, hit)"


def _one_pole_lowpass(x: np.ndarray, alpha: np.ndarray | float) -> np.ndarray:
    y = np.zeros_like(x)
    if np.isscalar(alpha):
        a = np.full(len(x), float(alpha), dtype=np.float64)
    else:
        a = alpha
    y[0] = x[0] * a[0]
    acc = y[0]
    for i in range(1, len(x)):
        acc = a[i] * x[i] + (1.0 - a[i]) * acc
        y[i] = acc
    return y


def _comb_reverb(
    x: np.ndarray,
    sr: int,
    delays_ms: tuple[float, ...] = (31.0, 47.0, 67.0, 89.0),
    decays: tuple[float, ...] = (0.52, 0.46, 0.40, 0.34),
) -> np.ndarray:
    y = x.astype(np.float64).copy()
    for d_ms, dec in zip(delays_ms, decays):
        n = max(int(sr * d_ms / 1000.0), 1)
        delayed = np.zeros_like(y)
        delayed[n:] = y[:-n]
        y = y + dec * delayed
    return y


def _saw(freq: np.ndarray | float, t: np.ndarray) -> np.ndarray:
    return 2.0 * np.mod(freq * t, 1.0) - 1.0


def generate_cinematic_score(
    dest: Path,
    duration: float,
    hit_times: list[float] | None = None,
    riser_start: float | None = None,
    sr: int = 44100,
    seed: int = 17,
) -> Path:
    """Dark minor-key underscore: detuned saw pads, low pulses, riser, hit."""
    rng = np.random.default_rng(seed)
    n = int(sr * (duration + 1.8)) + 1
    t = np.arange(n) / sr

    # D minor pedal: D, A, F, with a slow add9 later.
    root = 36.71  # D1
    cents = [-11, -6, -2, 2, 7, 12]
    pad = np.zeros(n, dtype=np.float64)
    partials = [
        (1.00, 0.55),  # D1
        (1.50, 0.22),  # A1 fifth
        (1.19, 0.28),  # F1ish (actually 1.189 = minor third above D? 2**(3/12)=1.189)
        (2.00, 0.30),  # D2
        (2.378, 0.16),  # F2
        (3.00, 0.12),  # A2
        (4.00, 0.08),  # D3
    ]
    for ratio, amp in partials:
        for c in cents:
            det = 2 ** (c / 1200.0)
            freq = root * ratio * det
            # very slow pitch drift
            drift = 1.0 + 0.0015 * np.sin(2 * np.pi * 0.03 * t + rng.random() * 6)
            pad += amp / len(cents) * _saw(freq * drift, t)

    # Slow filter breath: darker most of the time, opens a little on swells.
    swell = 0.5 + 0.5 * np.sin(2 * np.pi * 0.045 * t)
    rise_t0 = duration - 10.0 if riser_start is None else riser_start
    rise = np.clip((t - rise_t0) / max(duration - rise_t0, 0.5), 0.0, 1.0)
    alpha = 0.018 + 0.04 * swell + 0.07 * rise
    pad = _one_pole_lowpass(pad, alpha)
    pad *= 0.62 + 0.28 * swell + 0.25 * rise

    # A thin high string-like layer that enters with the rise (tension).
    high = np.zeros(n, dtype=np.float64)
    for c in (-5, 0, 6):
        freq = 146.83 * (2 ** (c / 1200.0))  # D3
        high += 0.12 * _saw(freq, t)
        high += 0.08 * _saw(freq * 1.189, t)  # F3
    high = _one_pole_lowpass(high, 0.08)
    pad = pad + high * (0.08 + 0.55 * rise)

    # Soft low pulses, about 50 BPM, like a distant heartbeat.
    pulse = np.zeros(n, dtype=np.float64)
    bpm = 50.0
    beat = 60.0 / bpm
    start = 0.8
    idx = 0
    while start < duration + 0.5:
        i0 = int(start * sr)
        length = int(0.28 * sr)
        i1 = min(n, i0 + length)
        if i0 < n:
            tt = np.arange(i1 - i0) / sr
            env = np.exp(-tt * 14)
            freq = 46 * np.exp(-tt * 5)
            amp = 0.42 if idx % 2 == 0 else 0.22
            pulse[i0:i1] += amp * env * np.sin(2 * np.pi * freq * tt)
        start += beat
        idx += 1

    # Riser: filtered noise + slowly rising tone.
    noise = rng.normal(0.0, 1.0, size=n)
    # Highpass-ish then open the lowpass.
    hp = np.zeros(n)
    for i in range(1, n):
        hp[i] = 0.96 * (hp[i - 1] + noise[i] - noise[i - 1])
    riser_alpha = 0.01 + 0.10 * rise
    whoosh = _one_pole_lowpass(hp, riser_alpha) * (rise ** 1.6) * 0.7
    tone_f = 40 + 90 * (rise ** 1.2)
    tone = (rise ** 1.4) * 0.18 * np.sin(2 * np.pi * tone_f * t)

    bed = pad * 0.70 + pulse * 0.55 + whoosh + tone

    # Impacts on key hits (cliffhanger look / "hungry").
    for center in hit_times or []:
        if center < 0 or center > duration + 0.4:
            continue
        i0 = int(max(center - 0.02, 0) * sr)
        length = int(1.4 * sr)
        i1 = min(n, i0 + length)
        tt = np.arange(i1 - i0) / sr
        env = np.exp(-tt * 6.5)
        thump = 0.95 * env * np.sin(2 * np.pi * (48 * np.exp(-tt * 7)) * tt)
        crack = 0.28 * env * _one_pole_lowpass(
            rng.normal(0.0, 1.0, size=i1 - i0), 0.25
        )
        bed[i0:i1] += thump + crack

    bed = _comb_reverb(bed, sr)
    # Fade in / out.
    fade_in = int(0.6 * sr)
    bed[:fade_in] *= np.linspace(0, 1, fade_in)
    end_i = min(n, int(duration * sr))
    fade_out = int(0.9 * sr)
    a0 = max(0, end_i - fade_out)
    if end_i > a0:
        bed[a0:end_i] *= np.linspace(1, 0.08, end_i - a0)
    if end_i < n:
        tail = min(n, end_i + int(0.8 * sr))
        bed[end_i:tail] *= np.linspace(0.08, 0, tail - end_i)
        bed[tail:] = 0

    peak = np.max(np.abs(bed)) or 1.0
    # Leave headroom; ducking will set the final relationship to the voice.
    bed = bed / peak * 0.35
    _write_wav(dest, bed.astype(np.float32), sr=sr)
    return dest


def duck_music_to_voice(
    music_path: Path,
    voice_path: Path,
    dest: Path,
    duration: float,
    depth_db: float = DEFAULT_DEPTH_DB,
    pause_db: float = DEFAULT_PAUSE_DB,
    attack: float = 0.06,
    release: float = 0.45,
    sr: int = 48000,
) -> Path:
    """Lower the score under speech, and let it bloom a little in the pauses.

    Music is kept stereo. The voice envelope is mono. depth_db and pause_db are
    gains applied to the music (about -8 to -10 dB under speech, a few dB
    louder in the gaps) after the bed has been loudness-matched to the voice.
    """

    def _decode(path: Path, channels: int) -> np.ndarray:
        raw = subprocess.check_output(
            [
                config.FFMPEG, "-v", "error", "-i", str(path),
                "-ac", str(channels), "-ar", str(sr),
                "-f", "f32le", "-",
            ]
        )
        data = np.frombuffer(raw, dtype=np.float32)
        if channels == 1:
            return data.astype(np.float64)
        return data.reshape(-1, channels).astype(np.float64)

    voice = _decode(voice_path, 1)
    music = _decode(music_path, 2)
    total = int(round(duration * sr)) + sr
    if len(voice) < total:
        voice = np.pad(voice, (0, total - len(voice)))
    else:
        voice = voice[:total]
    if len(music) < total:
        pad = np.zeros((total - len(music), music.shape[1]), dtype=np.float64)
        music = np.vstack([music, pad])
    else:
        music = music[:total]

    hop = max(int(sr * 0.01), 1)
    win = max(int(sr * 0.05), 1)
    env = np.zeros(total)
    for i in range(0, total, hop):
        seg = voice[i : i + win]
        env[i : i + hop] = np.sqrt(np.mean(seg * seg)) if len(seg) else 0.0
    alpha_a = 1 - np.exp(-1 / (attack * sr))
    alpha_r = 1 - np.exp(-1 / (release * sr))
    sm = np.zeros(total)
    acc = 0.0
    for i in range(total):
        a = alpha_a if env[i] > acc else alpha_r
        acc = acc + a * (env[i] - acc)
        sm[i] = acc
    peak = np.max(sm) or 1.0
    sm = np.clip(sm / (peak * 0.35), 0.0, 1.0)

    speech_gain = 10 ** (depth_db / 20.0)
    pause_gain = 10 ** (pause_db / 20.0)
    gain = pause_gain + (speech_gain - pause_gain) * sm
    ducked = music * gain[:, None]
    # Leave headroom for the later loudnorm pass; only prevent hard clips.
    peak = np.max(np.abs(ducked)) or 1.0
    if peak > 0.95:
        ducked = ducked / peak * 0.95
    _write_wav_stereo(dest, ducked.astype(np.float32), sr=sr)
    return dest


def _write_wav_stereo(path: Path, samples: np.ndarray, sr: int = 48000) -> None:
    """Write a float32 array shaped (n,) or (n, ch) as 16-bit WAV."""
    path.parent.mkdir(parents=True, exist_ok=True)
    if samples.ndim == 1:
        samples = samples[:, None]
    samples = np.clip(samples, -1.0, 1.0)
    pcm = (samples * 32767.0).astype(np.int16)
    ch = pcm.shape[1]
    interleaved = np.ascontiguousarray(pcm).reshape(-1)
    with wave.open(str(path), "wb") as wf:
        wf.setnchannels(ch)
        wf.setsampwidth(2)
        wf.setframerate(sr)
        wf.writeframes(interleaved.tobytes())


def load_music_catalog() -> dict:
    if not LICENSES_PATH.exists():
        return {"tracks": {}}
    return json.loads(LICENSES_PATH.read_text(encoding="utf-8"))


def resolve_licensed_music(spec: str | Path) -> dict:
    """Resolve a catalog id (A, B, C, lightless-dawn) or a file path to a track dict."""
    catalog = load_music_catalog()
    tracks: dict = catalog.get("tracks") or {}
    key = str(spec).strip()
    needle = key.lower().replace("_", "-").replace(" ", "-")

    def _abs(track: dict) -> dict:
        out = dict(track)
        file_path = Path(out["file"])
        if not file_path.is_absolute():
            file_path = MUSIC_DIR / file_path
        out["file"] = str(file_path)
        out["start_offset"] = float(out.get("start_offset") or 0.0)
        return out

    for k, track in tracks.items():
        slugs = {
            str(k).lower(),
            str(track.get("id") or "").lower(),
            str(track.get("character") or "").lower(),
            str(track.get("title") or "").lower().replace(" ", "-"),
            Path(str(track.get("file") or "")).stem.lower().replace("_", "-"),
        }
        if needle in slugs or key == k:
            return _abs(track)

    path = Path(key).expanduser()
    if path.exists():
        return {
            "title": path.stem,
            "artist": "unknown",
            "file": str(path.resolve()),
            "source_url": "",
            "download_url": "",
            "license": "unknown - add this file to assets/music/licenses.json",
            "license_url": "",
            "attribution": f"Music: {path.name}",
            "source": path.name,
            "start_offset": 0.0,
            "id": path.stem,
        }
    known = ", ".join(sorted(tracks.keys())) or "(none)"
    raise FileNotFoundError(
        f"Licensed music {spec!r} not found. Use a catalog id ({known}) or a file path."
    )


def prepare_licensed_track(
    src: Path,
    dest: Path,
    duration: float,
    start: float = 0.0,
    fade_in: float = 0.5,
    fade_out: float = 1.0,
    sr: int = 48000,
) -> Path:
    """Cut a licensed track to duration, looping if needed, with fades. Stereo 48 kHz."""
    dest.parent.mkdir(parents=True, exist_ok=True)
    src = Path(src)
    probe = subprocess.run(
        [
            config.FFPROBE, "-v", "error", "-show_entries", "format=duration",
            "-of", "default=noprint_wrappers=1:nokey=1", str(src),
        ],
        check=True,
        capture_output=True,
        text=True,
    )
    src_dur = float(probe.stdout.strip() or 0.0)
    need = duration + 0.25
    start = max(0.0, float(start))
    cmd = [config.FFMPEG, "-y"]
    if src_dur > 0 and start + need > src_dur + 0.05:
        # Loop the source, then seek and trim.
        cmd += ["-stream_loop", "2", "-i", str(src)]
    else:
        cmd += ["-i", str(src)]
    fade_out_st = max(duration - fade_out, 0.0)
    afilters = [
        f"atrim=start={start:.3f}:duration={need:.3f}",
        "asetpts=PTS-STARTPTS",
        f"aformat=sample_fmts=s16:sample_rates={sr}:channel_layouts=stereo",
        f"afade=t=in:st=0:d={fade_in:.3f}",
        f"afade=t=out:st={fade_out_st:.3f}:d={min(fade_out, duration):.3f}",
    ]
    cmd += [
        "-af", ",".join(afilters),
        "-t", f"{need:.3f}",
        "-c:a", "pcm_s16le",
        str(dest),
    ]
    subprocess.run(cmd, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    return dest


def measure_loudness(path: Path) -> dict:
    """Return ffmpeg loudnorm measurement keys (input_i, input_tp, ...)."""
    proc = subprocess.run(
        [
            config.FFMPEG, "-nostats", "-i", str(path),
            "-af", f"loudnorm=I={TARGET_LUFS}:TP={TARGET_TRUE_PEAK}:LRA={TARGET_LRA}:print_format=json",
            "-f", "null", "-",
        ],
        check=True,
        capture_output=True,
        text=True,
    )
    err = proc.stderr
    start = err.rfind("{")
    end = err.rfind("}")
    if start < 0 or end <= start:
        raise RuntimeError(f"loudnorm did not print stats for {path}")
    return json.loads(err[start : end + 1])


def apply_gain(src: Path, dest: Path, gain_db: float, sr: int = 48000) -> Path:
    dest.parent.mkdir(parents=True, exist_ok=True)
    subprocess.run(
        [
            config.FFMPEG, "-y", "-i", str(src),
            "-af", f"volume={gain_db:.3f}dB,aformat=sample_rates={sr}",
            "-c:a", "pcm_s16le",
            str(dest),
        ],
        check=True,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    return dest


def match_to_voice_lufs(
    music_path: Path,
    voice_path: Path,
    dest: Path,
    offset_db: float = 0.0,
) -> Path:
    """Gain-match the music bed so its integrated LUFS equals the voice LUFS + offset."""
    voice = measure_loudness(voice_path)
    music = measure_loudness(music_path)
    gain = float(voice["input_i"]) + offset_db - float(music["input_i"])
    return apply_gain(music_path, dest, gain)


def two_pass_loudnorm(
    src: Path,
    dest: Path,
    I: float = TARGET_LUFS,
    TP: float = TARGET_TRUE_PEAK,
    LRA: float = TARGET_LRA,
) -> dict:
    """Two-pass EBU R128 loudnorm to a PCM wav (or any audio-only dest)."""
    measured = measure_loudness(src)
    filt = (
        f"loudnorm=I={I}:TP={TP}:LRA={LRA}:"
        f"measured_I={measured['input_i']}:"
        f"measured_TP={measured['input_tp']}:"
        f"measured_LRA={measured['input_lra']}:"
        f"measured_thresh={measured['input_thresh']}:"
        f"offset={measured.get('target_offset', 0)}:"
        f"linear=true:print_format=json"
    )
    dest.parent.mkdir(parents=True, exist_ok=True)
    tmp = dest if dest.resolve() != Path(src).resolve() else dest.with_suffix(".ln" + dest.suffix)
    subprocess.run(
        [
            config.FFMPEG, "-y", "-i", str(src),
            "-af", filt,
            "-c:a", "pcm_s16le",
            str(tmp),
        ],
        check=True,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    if tmp != dest:
        tmp.replace(dest)
    measured["target_I"] = I
    measured["target_TP"] = TP
    return measured


# -1.8 dB sample-peak ceiling leaves about 0.3 dB of AAC encoder overshoot
# so the finished file stays at or under a -1.5 dB true peak.
AAC_PEAK_LIMIT = 10 ** (-1.8 / 20.0)
AAC_LIMITER = (
    f"volume=-0.3dB,alimiter=limit={AAC_PEAK_LIMIT:.5f}:attack=5:release=50:level=0"
)


def apply_loudnorm_to_video(
    src: Path,
    dest: Path | None = None,
    I: float = TARGET_LUFS,
    TP: float = TARGET_TRUE_PEAK,
    LRA: float = TARGET_LRA,
) -> dict:
    """Two-pass loudnorm on a video file, copying the video stream."""
    dest = dest or src
    measured = measure_loudness(src)
    filt = (
        f"loudnorm=I={I}:TP={TP}:LRA={LRA}:"
        f"measured_I={measured['input_i']}:"
        f"measured_TP={measured['input_tp']}:"
        f"measured_LRA={measured['input_lra']}:"
        f"measured_thresh={measured['input_thresh']}:"
        f"offset={measured.get('target_offset', 0)}:"
        f"linear=true:print_format=json"
    )
    tmp = dest.with_suffix(".ln" + dest.suffix)
    subprocess.run(
        [
            config.FFMPEG, "-y", "-i", str(src),
            "-map", "0:v:0", "-map", "0:a:0",
            "-c:v", "copy",
            "-af", f"{filt},{AAC_LIMITER}",
            "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-ac", "2",
            "-movflags", "+faststart",
            str(tmp),
        ],
        check=True,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    tmp.replace(dest)
    measured["target_I"] = I
    measured["target_TP"] = TP
    return measured


def remux_video_with_audio(video_path: Path, audio_path: Path, dest: Path) -> Path:
    """Replace a video's audio, copying the video stream."""
    dest.parent.mkdir(parents=True, exist_ok=True)
    subprocess.run(
        [
            config.FFMPEG, "-y",
            "-i", str(video_path),
            "-i", str(audio_path),
            "-map", "0:v:0", "-map", "1:a:0",
            "-c:v", "copy",
            "-af", AAC_LIMITER,
            "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-ac", "2",
            "-movflags", "+faststart",
            "-shortest",
            str(dest),
        ],
        check=True,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    return dest


def mix_voice_and_music(
    voice_path: Path,
    music_path: Path,
    dest_wav: Path,
    duration: float,
    depth_db: float = DEFAULT_DEPTH_DB,
    pause_db: float = DEFAULT_PAUSE_DB,
) -> Path:
    """Sum already-ducked (or raw) stereo music with the voice to a stereo wav."""
    dest_wav.parent.mkdir(parents=True, exist_ok=True)
    fade = min(0.25, duration / 8)
    subprocess.run(
        [
            config.FFMPEG, "-y",
            "-i", str(voice_path),
            "-i", str(music_path),
            "-filter_complex",
            (
                f"[0:a]aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo,"
                f"atrim=0:{duration:.3f},asetpts=PTS-STARTPTS,"
                f"afade=t=in:d=0.05,afade=t=out:st={duration - fade:.3f}:d={fade:.3f}[voice];"
                f"[1:a]aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo,"
                f"atrim=0:{duration:.3f},asetpts=PTS-STARTPTS,"
                f"afade=t=out:st={duration - fade:.3f}:d={fade:.3f}[mus];"
                f"[voice][mus]amix=inputs=2:duration=first:dropout_transition=0:normalize=0[aout]"
            ),
            "-map", "[aout]",
            "-t", f"{duration:.3f}",
            "-c:a", "pcm_s16le",
            str(dest_wav),
        ],
        check=True,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    return dest_wav
