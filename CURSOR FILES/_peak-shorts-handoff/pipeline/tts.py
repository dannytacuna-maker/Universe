"""Free TTS with word-level timings. Prefers edge-tts, falls back to gTTS."""

from __future__ import annotations

import asyncio
import json
import shutil
import subprocess
from dataclasses import asdict, dataclass
from pathlib import Path

from . import config


@dataclass
class WordTiming:
    text: str
    start: float
    end: float


@dataclass
class VoiceTrack:
    audio_path: Path
    duration: float
    words: list[WordTiming]
    voice: str
    rate: str
    engine: str


def ffprobe_duration(path: Path) -> float:
    cmd = [
        config.FFPROBE,
        "-v",
        "error",
        "-show_entries",
        "format=duration",
        "-of",
        "default=noprint_wrappers=1:nokey=1",
        str(path),
    ]
    out = subprocess.check_output(cmd, text=True).strip()
    return float(out)


def _to_wav(src: Path, dest: Path, speed: float = 1.0) -> None:
    """Decode to 48 kHz stereo wav, optionally changing tempo without pitch."""
    filters = ["aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo"]
    if abs(speed - 1.0) > 0.01:
        # atempo accepts 0.5-2.0
        filters.append(f"atempo={speed:.3f}")
    cmd = [
        config.FFMPEG,
        "-y",
        "-i",
        str(src),
        "-af",
        ",".join(filters),
        "-c:a",
        "pcm_s16le",
        str(dest),
    ]
    subprocess.run(cmd, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)


async def _edge_tts(
    text: str,
    dest_mp3: Path,
    voice: str,
    rate: str,
    pitch: str = "+0Hz",
) -> list[WordTiming]:
    import edge_tts

    dest_mp3.parent.mkdir(parents=True, exist_ok=True)
    communicate = edge_tts.Communicate(
        text,
        voice,
        rate=rate,
        pitch=pitch,
        boundary="WordBoundary",
    )
    audio = bytearray()
    words: list[WordTiming] = []
    async for chunk in communicate.stream():
        kind = chunk.get("type")
        if kind == "audio":
            audio.extend(chunk["data"])
        elif kind == "WordBoundary":
            start = float(chunk["offset"]) / 10_000_000.0
            end = start + float(chunk["duration"]) / 10_000_000.0
            token = (chunk.get("text") or "").strip()
            if token:
                words.append(WordTiming(text=token, start=start, end=end))
    dest_mp3.write_bytes(bytes(audio))
    if not audio:
        raise RuntimeError("edge-tts returned no audio")
    return words


def _gtts(text: str, dest_mp3: Path) -> list[WordTiming]:
    from gtts import gTTS

    dest_mp3.parent.mkdir(parents=True, exist_ok=True)
    tts = gTTS(text=text, lang="en", tld="com")
    tts.save(str(dest_mp3))
    return []  # filled after we know duration


def _estimate_word_timings(text: str, duration: float) -> list[WordTiming]:
    tokens = [t for t in text.replace("\n", " ").split(" ") if t]
    if not tokens or duration <= 0:
        return []
    weights = [max(len(re.sub(r"\W+", "", t)), 1) + 1 for t in tokens]
    total = sum(weights)
    # Leave a tiny lead-in similar to edge-tts.
    t = 0.08
    usable = max(duration - 0.15, 0.01)
    words: list[WordTiming] = []
    for token, w in zip(tokens, weights):
        dur = usable * (w / total)
        words.append(WordTiming(text=token.strip(".,!?;:"), start=t, end=t + dur))
        t += dur
    return [w for w in words if w.text]


# Imported lazily inside the function above; keep regex here for estimator.
import re  # noqa: E402


def _scale_timings(words: list[WordTiming], factor: float) -> list[WordTiming]:
    if abs(factor - 1.0) < 0.01:
        return words
    return [
        WordTiming(text=w.text, start=w.start / factor, end=w.end / factor)
        for w in words
    ]


def _rate_from_percent(percent: int) -> str:
    sign = "+" if percent >= 0 else ""
    return f"{sign}{percent}%"


def synthesize(
    text: str,
    dest_wav: Path,
    work_dir: Path,
    voice: str | None = None,
    target_min: float = config.TARGET_MIN_SECONDS,
    target_max: float = config.TARGET_MAX_SECONDS,
    rate_percent: int | None = None,
    auto_pace: bool = True,
    tempo: float | None = None,
    pitch: str = "+0Hz",
) -> VoiceTrack:
    """Create narration audio, adjusting speed to land in the target window.

    Default behavior (auto_pace=True) is unchanged for the Reddit path:
    start at rate 0, then atempo toward a ~155 WPM / 45-58s window.

    Series mode can pass a fixed edge-tts rate (e.g. 25 for +25%) and
    auto_pace=False, optionally with a small atempo `tempo` factor.
    """
    voice = voice or config.DEFAULT_VOICE
    work_dir.mkdir(parents=True, exist_ok=True)
    raw_mp3 = work_dir / "voice_raw.mp3"
    engine = "edge-tts"
    if rate_percent is None:
        rate_percent = 0
    words: list[WordTiming] = []

    def run_edge(rate: str) -> list[WordTiming]:
        return asyncio.run(_edge_tts(text, raw_mp3, voice, rate, pitch=pitch))

    try:
        words = run_edge(_rate_from_percent(rate_percent))
    except Exception as exc:
        print(f"  [tts] edge-tts failed ({exc}); trying fallback voice / gTTS")
        try:
            voice = config.FALLBACK_VOICE
            words = run_edge(_rate_from_percent(rate_percent))
        except Exception as exc2:
            print(f"  [tts] edge-tts fallback failed ({exc2}); using gTTS")
            engine = "gtts"
            _gtts(text, raw_mp3)

    # First pass duration at current rate.
    tmp_wav = work_dir / "voice_tmp.wav"
    _to_wav(raw_mp3, tmp_wav, speed=1.0)
    duration = ffprobe_duration(tmp_wav)

    if engine == "gtts" and not words:
        words = _estimate_word_timings(text, duration)

    if auto_pace:
        # edge-tts neural voices often land well above a natural story-time
        # pace (150-160 wpm). Stretch or squeeze toward that pace, then clamp
        # to the 45-58s window.
        word_count = max(len(text.split()), 1)
        ideal = (word_count / 155.0) * 60.0
        ideal = min(max(ideal, target_min), target_max)
        speed = duration / ideal if ideal else 1.0
        speed = min(max(speed, 0.70), 1.22)

        # If still over the hard cap, squeeze a little more.
        if duration / speed > config.HARD_MAX_SECONDS:
            speed = max(duration / config.HARD_MAX_SECONDS, speed)
            speed = min(speed, 1.28)
    else:
        speed = tempo if tempo is not None else 1.0
        speed = min(max(speed, 0.70), 1.35)

    if abs(speed - 1.0) > 0.02:
        _to_wav(tmp_wav, dest_wav, speed=speed)
        words = _scale_timings(words, speed)
        duration = ffprobe_duration(dest_wav)
        engine = f"{engine}+atempo"
    else:
        shutil.copyfile(tmp_wav, dest_wav)
        duration = ffprobe_duration(dest_wav)

    # Clamp last word end to duration.
    if words and words[-1].end > duration:
        words[-1].end = duration

    sidecar = dest_wav.with_suffix(".words.json")
    sidecar.write_text(
        json.dumps([asdict(w) for w in words], indent=2),
        "utf-8",
    )
    return VoiceTrack(
        audio_path=dest_wav,
        duration=duration,
        words=words,
        voice=voice,
        rate=_rate_from_percent(rate_percent) + (f", pitch {pitch}" if pitch and pitch != "+0Hz" else ""),
        engine=engine,
    )



def _load_wav_mono(path: Path) -> tuple["np.ndarray", int]:
    import numpy as np
    import wave

    with wave.open(str(path), "rb") as wf:
        sr = wf.getframerate()
        nch = wf.getnchannels()
        data = np.frombuffer(wf.readframes(wf.getnframes()), dtype=np.int16).astype(np.float64)
    if nch == 2:
        data = data.reshape(-1, 2).mean(axis=1)
    return data / 32768.0, sr


def _write_wav_stereo(path: Path, samples, sr: int) -> None:
    import numpy as np
    import wave

    samples = np.clip(samples, -1.0, 1.0)
    # store mono; ffmpeg will stereo later
    pcm = (samples * 32767.0).astype(np.int16)
    path.parent.mkdir(parents=True, exist_ok=True)
    with wave.open(str(path), "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(sr)
        wf.writeframes(pcm.tobytes())


def _trim_edges(samples, sr: int, words: list[WordTiming], thresh: float = 0.012, keep: float = 0.04):
    import numpy as np

    absv = np.abs(samples)
    # slightly smoothed
    win = max(int(0.01 * sr), 1)
    kernel = np.ones(win) / win
    env = np.convolve(absv, kernel, mode="same")
    voiced = np.where(env > thresh)[0]
    if len(voiced) == 0:
        return samples, words, 0.0
    start = max(int(voiced[0]) - int(keep * sr), 0)
    end = min(int(voiced[-1]) + int(keep * sr), len(samples))
    trimmed = samples[start:end]
    shift = start / sr
    new_words = [
        WordTiming(text=w.text, start=max(w.start - shift, 0.0), end=max(w.end - shift, 0.0))
        for w in words
    ]
    return trimmed, new_words, shift


def split_sentences(text: str) -> list[str]:
    parts = re.split(r"(?<=[.!?])\s+", text.strip())
    return [p.strip() for p in parts if p.strip()]


def synthesize_with_pauses(
    text: str,
    dest_wav: Path,
    work_dir: Path,
    voice: str,
    rate_percent: int = -5,
    pitch: str = "-5Hz",
    pauses: dict | None = None,
    default_pause: float = 0.50,
) -> VoiceTrack:
    """Narrate sentence by sentence and insert silence after key lines.

    Word timings are offset so captions stay in sync with the joined audio.
    """
    import numpy as np

    work_dir.mkdir(parents=True, exist_ok=True)
    sentences = split_sentences(text)
    if not sentences:
        raise ValueError("No sentences to narrate")
    pause_map = {re.sub(r"\s+", " ", k.strip()): v for k, v in (pauses or {}).items()}

    chunks: list = []
    all_words: list[WordTiming] = []
    cursor = 0.0
    rate = _rate_from_percent(rate_percent)

    for i, sent in enumerate(sentences):
        raw_mp3 = work_dir / f"sent_{i:02d}.mp3"
        tmp_wav = work_dir / f"sent_{i:02d}.wav"
        words = asyncio.run(_edge_tts(sent, raw_mp3, voice, rate, pitch=pitch))
        _to_wav(raw_mp3, tmp_wav, speed=1.0)
        samples, sr = _load_wav_mono(tmp_wav)
        # Keep a little lead-in on the first sentence; trim the rest so the
        # inserted pause is the pause we actually wanted.
        keep = 0.06 if i == 0 else 0.03
        samples, words, _ = _trim_edges(samples, sr, words, keep=keep)
        sent_dur = len(samples) / sr
        for w in words:
            all_words.append(WordTiming(text=w.text, start=w.start + cursor, end=min(w.end, sent_dur) + cursor))
        chunks.append(samples)
        cursor += sent_dur

        if i < len(sentences) - 1:
            key = re.sub(r"\s+", " ", sent)
            pause = pause_map.get(key, default_pause)
            pause = min(max(float(pause), 0.35), 0.95)
            chunks.append(np.zeros(int(pause * sr), dtype=np.float64))
            cursor += pause

    # Short tail after the CTA so the last word does not get clipped.
    sr = 44100
    if chunks:
        # prefer the sr from the first real clip; reload if needed
        _, sr = _load_wav_mono(work_dir / "sent_00.wav")
    tail = 0.35
    chunks.append(np.zeros(int(tail * sr), dtype=np.float64))
    cursor += tail

    audio = np.concatenate(chunks) if chunks else np.zeros(1)
    _write_wav_stereo(dest_wav, audio, sr)
    duration = ffprobe_duration(dest_wav)
    if all_words and all_words[-1].end > duration:
        all_words[-1].end = duration
    sidecar = dest_wav.with_suffix(".words.json")
    sidecar.write_text(
        json.dumps([asdict(w) for w in all_words], indent=2),
        "utf-8",
    )
    return VoiceTrack(
        audio_path=dest_wav,
        duration=duration,
        words=all_words,
        voice=voice,
        rate=_rate_from_percent(rate_percent) + (f", pitch {pitch}" if pitch and pitch != "+0Hz" else ""),
        engine="edge-tts+pauses",
    )



def pad_sentence_pauses(
    voice: VoiceTrack,
    script: str,
    dest_wav: Path,
    pauses: dict | None = None,
    default_pause: float = 0.50,
) -> VoiceTrack:
    """Keep a single natural take, then stretch the gaps after sentences."""
    import numpy as np

    samples, sr = _load_wav_mono(voice.audio_path)
    sentences = split_sentences(script)
    pause_map = {re.sub(r"\s+", " ", k.strip()): float(v) for k, v in (pauses or {}).items()}

    # Map each sentence to a [start, end] in the original take.
    bounds: list[tuple[float, float, float]] = []  # start, end, desired_pause
    words = list(voice.words)
    wi = 0
    for i, sent in enumerate(sentences):
        tokens = [t for t in re.findall(r"[A-Za-z0-9']+", sent)]
        if not tokens or wi >= len(words):
            continue
        start = words[wi].start
        # Consume TTS words until we have covered the sentence tokens.
        acc = []
        sent_end = words[wi].end
        while wi < len(words) and len(acc) < len(tokens):
            piece = re.findall(r"[A-Za-z0-9']+", words[wi].text)
            acc.extend(piece)
            sent_end = words[wi].end
            wi += 1
            if _norm_join(acc) == _norm_join(tokens) or len(acc) >= len(tokens):
                break
        desired = pause_map.get(re.sub(r"\s+", " ", sent), default_pause)
        if i == len(sentences) - 1:
            desired = 0.0
        desired = min(max(desired, 0.0), 0.95) if desired else 0.0
        bounds.append((start, sent_end, desired))

    # Rebuild audio with enforced pauses.
    out = []
    new_words: list[WordTiming] = []
    cursor = 0.0  # output time
    # leading audio before first word
    first_start = bounds[0][0] if bounds else 0.0
    if first_start > 0:
        out.append(samples[: int(first_start * sr)])
        cursor = first_start

    def shift_words(t0, t1, out_t0):
        for w in voice.words:
            if w.end <= t0 + 1e-4 or w.start >= t1 - 1e-4:
                continue
            new_words.append(
                WordTiming(
                    text=w.text,
                    start=out_t0 + max(w.start - t0, 0.0),
                    end=out_t0 + max(w.end - t0, 0.0),
                )
            )

    for i, (start, end, desired) in enumerate(bounds):
        # audio of this sentence from previous boundary
        a0 = int(start * sr)
        a1 = int(end * sr)
        out.append(samples[a0:a1])
        shift_words(start, end, cursor)
        cursor += max(end - start, 0.0)
        if desired > 0:
            # existing natural gap to the next sentence start
            natural = 0.0
            if i + 1 < len(bounds):
                natural = max(bounds[i + 1][0] - end, 0.0)
            extra = max(desired - natural, 0.0)
            # Always keep the natural gap, then add any extra needed.
            if natural > 0 and i + 1 < len(bounds):
                n0 = int(end * sr)
                n1 = int(bounds[i + 1][0] * sr)
                out.append(samples[n0:n1])
                cursor += natural
            if extra > 0:
                out.append(np.zeros(int(extra * sr), dtype=np.float64))
                cursor += extra
        elif i + 1 < len(bounds):
            # no enforced pause: keep the original in-between
            n0 = int(end * sr)
            n1 = int(bounds[i + 1][0] * sr)
            out.append(samples[n0:n1])
            cursor += max(bounds[i + 1][0] - end, 0.0)

    # tail after last word
    last_end = bounds[-1][1] if bounds else 0.0
    tail = samples[int(last_end * sr) :]
    out.append(tail)
    # plus a short fade tail
    out.append(np.zeros(int(0.30 * sr), dtype=np.float64))

    audio = np.concatenate([c for c in out if len(c)]) if out else samples
    _write_wav_stereo(dest_wav, audio, sr)
    duration = ffprobe_duration(dest_wav)
    if new_words and new_words[-1].end > duration:
        new_words[-1].end = duration
    sidecar = dest_wav.with_suffix(".words.json")
    sidecar.write_text(json.dumps([asdict(w) for w in new_words], indent=2), "utf-8")
    return VoiceTrack(
        audio_path=dest_wav,
        duration=duration,
        words=new_words,
        voice=voice.voice,
        rate=voice.rate,
        engine=(voice.engine or "edge-tts") + "+pauses",
    )


def _norm_join(tokens: list[str]) -> str:
    return " ".join(re.sub(r"[^a-z0-9]+", "", t.lower()) for t in tokens if t)
