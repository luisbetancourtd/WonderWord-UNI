"""Acoustic analysis for the WonderWord shadowing laboratory.

The service uses Praat (through the ``parselmouth`` bindings) to measure the
learner's production and to compare it with a synthesized reference.  It is
deliberately conservative: every heuristic is labelled as such in the response
so the React client never presents a guess as a clinical measurement.
"""

from __future__ import annotations

import base64
import io
import json
import logging
import math
import os
import re
import shutil
import subprocess
import tempfile
import time
import unicodedata
import urllib.error
import urllib.parse
import urllib.request
import wave
from dataclasses import dataclass
from typing import Any

import numpy as np
import parselmouth

logger = logging.getLogger("wonderword.phonetics")

__version__ = "0.1.0"

SUPPORTED_LANGUAGES = {"fr", "de", "en", "es", "ru"}
ESPEAK_VOICES = {
    "fr": "fr-fr",
    "de": "de-de",
    "en": "en-us",
    "es": "es-es",
    "ru": "ru",
}
SYLLABLE_RATE_BASELINE = {"fr": 4.6, "de": 4.1, "en": 4.2, "es": 4.8, "ru": 4.4}

# Canonical F1/F2 centroids (Hz) for a mixed adult voice.  They are used to
# place a measured vowel on the chart and to compare it with the target.  The
# tolerance is intentionally wide: vocal-tract length varies a lot between
# speakers, so the decisive contrasts (e.g. /y/ vs /u/) rely on F2 direction.
VOWEL_PROTOTYPES: dict[str, tuple[float, float]] = {
    "i": (280.0, 2400.0),
    "y": (290.0, 1900.0),
    "ʏ": (380.0, 1650.0),
    "u": (330.0, 800.0),
    "e": (420.0, 2100.0),
    "ø": (430.0, 1600.0),
    "o": (480.0, 900.0),
    "ə": (500.0, 1450.0),
    "ɜ": (560.0, 1350.0),
    "ɛ": (600.0, 1900.0),
    "œ": (600.0, 1400.0),
    "ɔ": (600.0, 950.0),
    "ɪ": (390.0, 1950.0),
    "ʊ": (440.0, 1050.0),
    "ʌ": (640.0, 1250.0),
    "æ": (660.0, 1700.0),
    "ɨ": (350.0, 1500.0),
    "a": (750.0, 1450.0),
    "ɑ": (750.0, 1050.0),
    "ɛ\u0303": (600.0, 1850.0),
    "ɑ\u0303": (700.0, 1200.0),
    "ɔ\u0303": (550.0, 1000.0),
    "œ\u0303": (600.0, 1400.0),
}

LANGUAGE_VOWEL_INVENTORIES: dict[str, set[str]] = {
    "fr": {"i", "y", "u", "e", "ø", "o", "ə", "ɛ", "œ", "ɔ", "a", "ɑ"},
    "de": {"i", "ɪ", "y", "ʏ", "u", "ʊ", "e", "ø", "o", "ə", "ɛ", "œ", "ɔ", "a", "ɑ"},
    "en": {"i", "ɪ", "u", "ʊ", "e", "o", "ə", "ɜ", "ɛ", "ɔ", "ʌ", "æ", "a", "ɑ"},
    "es": {"i", "u", "e", "o", "a"},
    "ru": {"i", "ɨ", "u", "e", "o", "ə", "a"},
}

IPA_VOWEL_SYMBOLS = set("iyeøuɛœoɔaɑəɨʉɯɪʊʏɤʌæɐɜɞɒɘɵɤ")

# Nasal prototypes are close to their oral counterparts, so formant-only
# classification cannot tell /o/ from /ɔ̃/.  The classifier therefore reports
# oral categories and nasality is judged on its own axis.
ORAL_PROTOTYPES = {
    symbol: centroid
    for symbol, centroid in VOWEL_PROTOTYPES.items()
    if "\u0303" not in symbol
}


class AudioDecodeError(Exception):
    """Raised when neither Praat nor ffmpeg can read the uploaded audio."""


@dataclass
class Frame:
    t: float
    f0: float
    intensity: float
    f1: float
    f2: float
    f3: float
    b1: float
    zcr: float
    centroid: float


@dataclass
class Nucleus:
    start: float
    end: float
    f1: float
    f2: float
    f3: float
    b1: float
    f0: float
    intensity: float
    frames: int

    @property
    def duration(self) -> float:
        return max(0.0, self.end - self.start)


# ---------------------------------------------------------------------------
# Audio loading
# ---------------------------------------------------------------------------


def _decode_with_ffmpeg(source: str, destination: str) -> None:
    ffmpeg = shutil.which("ffmpeg")
    if not ffmpeg:
        raise AudioDecodeError(
            "Impossible de décoder l'audio : installez ffmpeg ou envoyez un WAV PCM."
        )
    try:
        subprocess.run(
            [ffmpeg, "-y", "-i", source, "-ac", "1", "-ar", "16000", destination],
            check=True,
            capture_output=True,
            timeout=60,
        )
    except subprocess.SubprocessError as error:
        raise AudioDecodeError(
            "Fichier audio illisible : convertissez-le en WAV PCM mono 16 kHz."
        ) from error


def condition_audio(
    sound: parselmouth.Sound,
    *,
    apply_denoise: bool = True,
) -> tuple[parselmouth.Sound, dict[str, Any]]:
    """Apply transparent acoustic conditioning before Praat measurements.

    1. Measure raw peak & clipping ratio.
    2. Remove DC offset and apply a clean Hann band-pass (75–7800 Hz) to strip
       laptop fan hum, AC 50/60 Hz rumble, and desk bumps without altering
       human F0 (>= 80 Hz) or formants F1–F3.
    3. Estimate SNR (dB) from intensity percentiles (p90 - p15).
    4. Only when voice is present and room noise is noticeable (8 <= SNR < 18 dB),
       apply Praat's native gentle spectral subtraction.
    5. Apply gentle peak leveling for quiet laptop mics without boosting silence.
    """

    raw_values = sound.values[0] if sound.values.ndim > 1 else sound.values
    raw_peak = float(np.max(np.abs(raw_values))) if raw_values.size > 0 else 0.0
    clipping_ratio = (
        float(np.mean(np.abs(raw_values) >= 0.985)) if raw_values.size > 0 else 0.0
    )

    if raw_peak < 0.004 or sound.duration < 0.08:
        return sound, {
            "snrDb": 0.0,
            "clippingRatio": round(clipping_ratio, 4),
            "denoised": False,
            "filtered": False,
            "status": "silent",
            "label": "Signal trop faible",
        }

    conditioned = sound.copy()
    filtered_applied = False
    try:
        parselmouth.praat.call(conditioned, "Subtract mean")
        conditioned = parselmouth.praat.call(
            conditioned, "Filter (pass Hann band)", 75.0, 7800.0, 15.0
        )
        filtered_applied = True
    except Exception as error:
        logger.debug("Band-pass conditioning skipped: %s", error)
        conditioned = sound.copy()

    # Estimate SNR from frame intensities (p90 = speech peaks, p15 = noise floor)
    snr_db = 25.0
    try:
        inten = conditioned.to_intensity(minimum_pitch=75, time_step=0.01)
        ilevels = np.array(
            [
                float(inten.get_value(t))
                for t in inten.xs()
                if inten.get_value(t) is not None and not math.isnan(float(inten.get_value(t)))
            ],
            dtype=float,
        )
        ilevels = ilevels[ilevels > 0]
        if ilevels.size >= 10:
            snr_db = max(0.0, float(np.percentile(ilevels, 90) - np.percentile(ilevels, 15)))
    except Exception:
        snr_db = 22.0

    # Conditional gentle spectral subtraction only when background noise is real
    denoised = False
    if apply_denoise and 4.5 <= snr_db < 18.0 and conditioned.duration >= 0.35:
        try:
            cleaned = parselmouth.praat.call(
                conditioned,
                "Reduce noise",
                0.0,
                0.0,
                0.025,
                80.0,
                7800.0,
                40.0,
                -14.0,
                "spectral-subtraction",
            )
            cleaned_vals = cleaned.values[0] if cleaned.values.ndim > 1 else cleaned.values
            if cleaned_vals.size > 0 and float(np.max(np.abs(cleaned_vals))) >= 0.005:
                conditioned = cleaned
                denoised = True
        except Exception as error:
            logger.debug("Praat Reduce noise skipped: %s", error)

    # Gentle peak leveling for quiet microphones (never amplify pure silence)
    values = conditioned.values[0] if conditioned.values.ndim > 1 else conditioned.values
    peak = float(np.max(np.abs(values))) if values.size > 0 else 0.0
    if 0.008 <= peak < 0.78:
        conditioned.scale_peak(0.85)

    if clipping_ratio >= 0.015:
        status = "clipped"
        label = "Micro un peu saturé (éloignez-le légèrement)"
    elif snr_db < 13.0:
        status = "noisy"
        label = (
            "Bruit ambiant nettoyé automatiquement"
            if denoised
            else "Bruit de fond détecté"
        )
    elif snr_db < 20.0:
        status = "fair"
        label = "Audio nettoyé et prêt" if denoised else "Signal micro correct"
    else:
        status = "good"
        label = "Micro clair"

    return conditioned, {
        "snrDb": round(snr_db, 1),
        "clippingRatio": round(clipping_ratio, 4),
        "denoised": denoised,
        "filtered": filtered_applied,
        "status": status,
        "label": label,
    }


def load_sound(raw: bytes, filename: str = "upload.wav") -> parselmouth.Sound:
    """Decode uploaded bytes into a mono 16 kHz Praat Sound."""

    suffix = os.path.splitext(filename)[1].lower() or ".wav"
    with tempfile.TemporaryDirectory(prefix="ww-audio-") as tmp:
        source = os.path.join(tmp, f"source{suffix}")
        with open(source, "wb") as handle:
            handle.write(raw)

        try:
            sound = parselmouth.Sound(source)
        except Exception:
            converted = os.path.join(tmp, "converted.wav")
            _decode_with_ffmpeg(source, converted)
            try:
                sound = parselmouth.Sound(converted)
            except Exception as error:
                raise AudioDecodeError(
                    "Fichier audio illisible : convertissez-le en WAV PCM mono 16 kHz."
                ) from error

        mono = sound.convert_to_mono().resample(16000)
        # Normalisation douce du gain micro (sans amplifier le silence pur < 0.008)
        values = mono.values[0] if mono.values.ndim > 1 else mono.values
        peak = float(np.max(np.abs(values))) if values.size > 0 else 0.0
        if 0.008 <= peak < 0.75:
            mono.scale_peak(0.85)
        return mono


# ---------------------------------------------------------------------------
# Frame-level measurements
# ---------------------------------------------------------------------------


def _frame_spectral(values: np.ndarray, sample_rate: float, time: float) -> tuple[float, float]:
    half = max(32, int(sample_rate * 0.01))
    centre = int(time * sample_rate)
    frame = values[max(0, centre - half) : centre + half]
    if frame.size < 32:
        return 0.0, 0.0

    zcr = float(np.mean(np.abs(np.diff(np.signbit(frame).astype(np.int8)))))
    window = np.hanning(frame.size)
    spectrum = np.abs(np.fft.rfft(frame * window)) ** 2
    frequencies = np.fft.rfftfreq(frame.size, 1.0 / sample_rate)
    total = float(spectrum.sum())
    centroid = float((spectrum * frequencies).sum() / total) if total > 0 else 0.0
    return zcr, centroid


def extract_frames(sound: parselmouth.Sound) -> list[Frame]:
    pitch = sound.to_pitch(time_step=0.01, pitch_floor=75, pitch_ceiling=500)
    intensity = sound.to_intensity(minimum_pitch=75, time_step=0.01)
    formant = sound.to_formant_burg(
        time_step=0.01,
        max_number_of_formants=5,
        maximum_formant=5500,
        window_length=0.025,
    )

    values = sound.values[0] if sound.values.ndim > 1 else sound.values
    sample_rate = sound.sampling_frequency
    frames: list[Frame] = []

    for raw_time in formant.xs():
        time = float(raw_time)
        f0 = pitch.get_value_at_time(time)
        f0 = 0.0 if f0 is None or math.isnan(f0) else float(f0)
        level = intensity.get_value(time)
        level = 0.0 if level is None or math.isnan(level) else float(level)

        f1 = _formant_value(formant, 1, time)
        f2 = _formant_value(formant, 2, time)
        f3 = _formant_value(formant, 3, time)
        b1 = _bandwidth_value(formant, 1, time)
        zcr, centroid = _frame_spectral(values, sample_rate, time)
        frames.append(Frame(time, f0, level, f1, f2, f3, b1, zcr, centroid))

    return frames


def _formant_value(formant: parselmouth.Formant, index: int, time: float) -> float:
    try:
        value = formant.get_value_at_time(index, time)
    except Exception:
        return 0.0
    if value is None or math.isnan(value) or value <= 0:
        return 0.0
    return float(value)


def _bandwidth_value(formant: parselmouth.Formant, index: int, time: float) -> float:
    try:
        value = formant.get_bandwidth_at_time(index, time)
    except Exception:
        return 0.0
    if value is None or math.isnan(value) or value <= 0:
        return 0.0
    return float(value)


def valid_formants(frame: Frame) -> bool:
    return (
        120.0 < frame.f1 < 1200.0
        and 400.0 < frame.f2 < 3500.0
        and (frame.f3 == 0.0 or frame.f3 > frame.f2)
    )


# ---------------------------------------------------------------------------
# Speech activity and vowel nuclei
# ---------------------------------------------------------------------------


def speech_threshold(frames: list[Frame]) -> float:
    levels = np.array([frame.intensity for frame in frames if frame.intensity > 0])
    if levels.size == 0:
        return 35.0
    # Utiliser le 90e percentile (résistant aux clics de souris au début/fin de prise)
    return max(35.0, float(np.percentile(levels, 90)) - 24.0)


def speech_segments(frames: list[Frame], threshold: float) -> list[tuple[float, float]]:
    segments: list[tuple[float, float]] = []
    current: list[Frame] = []
    for frame in frames:
        if frame.intensity < threshold:
            continue
        if current and frame.t - current[-1].t > 0.06:
            if current[-1].t - current[0].t >= 0.06:
                segments.append((current[0].t, current[-1].t))
            current = []
        current.append(frame)
    if current and current[-1].t - current[0].t >= 0.06:
        segments.append((current[0].t, current[-1].t))
    return segments


def _split_long_voiced_group(group: list[Frame]) -> list[list[Frame]]:
    """Split a long continuously voiced group at syllabic intensity dips.

    In fluent French/German speech, voiced consonants (/l, ʁ, v, z, m, n, j, w/)
    keep F0 > 0 across several syllables.  Looking for local intensity minima
    at least 1.6 dB below surrounding syllabic peaks prevents merging 3–4 words
    into a single giant nucleus.
    """

    if len(group) < 26 or (group[-1].t - group[0].t) < 0.26:
        return [group]

    intensities = np.array([f.intensity for f in group], dtype=float)
    # Lissage léger sur 5 trames (~50 ms)
    kernel = np.ones(5) / 5.0
    smoothed = np.convolve(intensities, kernel, mode="same")

    cut_indices: list[int] = []
    last_cut = 0
    for idx in range(6, len(group) - 6):
        if idx - last_cut < 8:  # >= 80 ms par syllabe
            continue
        val = smoothed[idx]
        if val <= smoothed[idx - 1] and val <= smoothed[idx + 1]:
            left_peak = float(np.max(smoothed[max(last_cut, idx - 18) : idx]))
            right_peak = float(np.max(smoothed[idx + 1 : min(len(group), idx + 19)]))
            if left_peak - val >= 1.6 and right_peak - val >= 1.6:
                cut_indices.append(idx)
                last_cut = idx

    if not cut_indices:
        return [group]

    subgroups: list[list[Frame]] = []
    start_idx = 0
    for cut in cut_indices:
        chunk = group[start_idx:cut]
        if len(chunk) >= 3:
            subgroups.append(chunk)
        start_idx = cut
    tail = group[start_idx:]
    if len(tail) >= 3:
        subgroups.append(tail)
    return subgroups if subgroups else [group]


def vowel_nuclei(frames: list[Frame], threshold: float) -> list[Nucleus]:
    level_floor = threshold + 4.0
    candidates = [
        frame
        for frame in frames
        if frame.f0 > 0 and frame.intensity >= level_floor and valid_formants(frame)
    ]

    raw_groups: list[list[Frame]] = []
    current: list[Frame] = []
    for frame in candidates:
        if current and frame.t - current[-1].t > 0.045:
            raw_groups.append(current)
            current = []
        current.append(frame)
    if current:
        raw_groups.append(current)

    groups: list[list[Frame]] = []
    for raw in raw_groups:
        groups.extend(_split_long_voiced_group(raw))

    nuclei: list[Nucleus] = []
    for group in groups:
        if len(group) < 3:
            continue
        start, end = group[0].t, group[-1].t
        if end - start < 0.035:
            continue
        # Mesurer au cœur stable du noyau vocalique (60 % centraux) pour éviter la coarticulation
        if len(group) >= 5:
            margin = max(1, int(len(group) * 0.2))
            core = group[margin : len(group) - margin] or group
        else:
            core = group
        nuclei.append(
            Nucleus(
                start=start,
                end=end,
                f1=float(np.median([frame.f1 for frame in core])),
                f2=float(np.median([frame.f2 for frame in core])),
                f3=float(np.median([frame.f3 for frame in core if frame.f3 > 0]) or 0.0),
                b1=float(np.median([frame.b1 for frame in core if frame.b1 > 0]) or 0.0),
                f0=float(np.median([frame.f0 for frame in core])),
                intensity=float(np.mean([frame.intensity for frame in group])),
                frames=len(group),
            )
        )
    return nuclei


def primary_nucleus(nuclei: list[Nucleus]) -> Nucleus | None:
    if not nuclei:
        return None
    return max(nuclei, key=lambda nucleus: nucleus.duration * max(1.0, nucleus.intensity - 40.0))


def _word_position(text: str, word: str) -> float | None:
    """Relative position (0-1) of ``word`` inside ``text``.

    Used to pick the nucleus that most likely belongs to the focal word when
    the learner shadows a whole sentence.  This is a coarse ordinal heuristic,
    not a forced alignment: if the word is absent, the caller falls back to the
    most salient nucleus.
    """

    words = re.findall(r"[^\W\d_]+", _normalise_ipa(text).lower(), flags=re.UNICODE)
    target = re.findall(r"[^\W\d_]+", _normalise_ipa(word).lower(), flags=re.UNICODE)
    if not words or not target:
        return None
    needle = target[0]
    for index, candidate in enumerate(words):
        if candidate == needle or candidate.startswith(needle) or needle.startswith(candidate):
            return (index + 0.5) / len(words)
    return None


def _expected_nucleus_index(text: str, word: str, count: int) -> float | None:
    """Ordinal index of the focal word's vowel among ``count`` detected nuclei.

    Counting the syllables written before the focal word is far more robust
    than a time ratio: pauses, hesitations and a slow start shift time, not
    the order of the syllables.  The result is fractional (proportional
    mapping) because syllable detection never matches the text exactly.
    """

    if count <= 0:
        return None
    words = _normalise_words(text)
    target = _normalise_words(word)
    if not words or not target:
        return None
    needle = target[0]
    index = next(
        (
            i
            for i, candidate in enumerate(words)
            if candidate == needle or candidate.startswith(needle) or needle.startswith(candidate)
        ),
        None,
    )
    if index is None:
        return None
    per_word = [_count_syllables(w) for w in words]
    total = sum(per_word)
    if total <= 0:
        return None
    # Centre of the focal word, expressed in syllables.
    centre = sum(per_word[:index]) + (per_word[index] - 1) / 2.0
    return centre / total * count


def focal_nucleus(
    nuclei: list[Nucleus],
    speech_start: float,
    speech_end: float,
    target_text: str,
    target_word: str,
    *,
    targets: list[str] | None = None,
    vt_scale: float = 1.0,
) -> Nucleus | None:
    salient = primary_nucleus(nuclei)
    if not nuclei:
        return salient

    expected_index = _expected_nucleus_index(target_text, target_word, len(nuclei))
    if expected_index is not None:
        centre = int(round(expected_index))
        low, high = max(0, centre - 1), min(len(nuclei), centre + 2)
        window = nuclei[low:high] or [nuclei[min(len(nuclei) - 1, max(0, centre))]]
        if targets:
            # Within ±1 syllable of the expected position (alignment uncertainty),
            # keep the nucleus whose timbre is closest to the target vowel.  The
            # narrow window prevents borrowing a good vowel from another word.
            scale = max(0.85, vt_scale)

            def target_distance(nucleus: Nucleus) -> float:
                return min(
                    vowel_distance(nucleus.f1 / scale, nucleus.f2 / scale, item)
                    for item in targets
                )

            return min(window, key=target_distance)
        return min(window, key=lambda nucleus: abs(nuclei.index(nucleus) - expected_index))

    position = _word_position(target_text, target_word)
    if position is None or speech_end <= speech_start:
        return salient
    expected = speech_start + position * (speech_end - speech_start)
    return min(
        nuclei,
        key=lambda nucleus: abs((nucleus.start + nucleus.end) / 2.0 - expected),
    )


# ---------------------------------------------------------------------------
# Vowel description
# ---------------------------------------------------------------------------


def _normalise_ipa(text: str) -> str:
    return unicodedata.normalize("NFC", text or "")


def target_vowels(ipa: str) -> list[str]:
    text = _normalise_ipa(ipa)
    found: list[str] = []
    for index, symbol in enumerate(text):
        if symbol not in IPA_VOWEL_SYMBOLS:
            continue
        nasal = index + 1 < len(text) and text[index + 1] in {"\u0303", "~"}
        found.append(symbol + "\u0303" if nasal else symbol)
    return found


def base_vowel(symbol: str) -> str:
    return symbol.replace("\u0303", "").replace("~", "")


def _targets_per_nucleus(targets: list[str], count: int) -> list[str | None]:
    """Map target vowels onto detected nuclei in reading order.

    Comparing every nucleus with the closest of all targets would hide a
    missing vowel (an /o/ can look "close enough" to /a/ in another position).
    Proportional alignment is coarse but keeps the correspondence honest.
    """

    if count <= 0:
        return []
    if not targets:
        return [None] * count
    if len(targets) == 1:
        return targets * count

    mapped: list[str] = []
    for index in range(count):
        position = (
            0
            if count == 1
            else round(index * (len(targets) - 1) / (count - 1))
        )
        mapped.append(targets[min(len(targets) - 1, max(0, position))])
    return mapped


def vowel_distance(f1: float, f2: float, target: str) -> float:
    prototype = VOWEL_PROTOTYPES.get(_normalise_ipa(target)) or VOWEL_PROTOTYPES.get(
        base_vowel(target)
    )
    if prototype is None:
        return 99.0
    return math.sqrt(((f1 - prototype[0]) / 180.0) ** 2 + ((f2 - prototype[1]) / 340.0) ** 2)


def estimate_vocal_tract_scale(nuclei: list[Nucleus], f0_mean: float) -> float:
    """Estimate a speaker vocal-tract scale factor relative to the adult reference.

    Higher-pitched voices (shorter vocal tracts) shift F1/F2/F3 upward by ~12–18%.
    Combining median F3 (anchored around 2560 Hz) with F0 keeps single synthetic
    vowels stable while preventing systematic /y/ -> /i/ false errors on female
    voices.
    """

    if not nuclei:
        return 1.0

    f0_factor = (
        1.0 + 0.13 * max(-0.6, min(1.3, (f0_mean - 138.0) / 80.0))
        if f0_mean > 0
        else 1.0
    )
    f3_values = [n.f3 for n in nuclei if 1900.0 <= n.f3 <= 3600.0]
    if len(f3_values) >= 3:
        f3_factor = float(np.median(f3_values)) / 2560.0
        scale = 0.55 * f3_factor + 0.45 * f0_factor
    else:
        scale = f0_factor

    return max(0.88, min(1.22, scale))


def classify_vowel(
    f1: float,
    f2: float,
    language: str = "fr",
    extra_allowed: list[str] | None = None,
) -> tuple[str, float, float]:
    allowed = set(LANGUAGE_VOWEL_INVENTORIES.get(language, ORAL_PROTOTYPES.keys()))
    if extra_allowed:
        for item in extra_allowed:
            base = base_vowel(_normalise_ipa(item))
            if base in ORAL_PROTOTYPES:
                allowed.add(base)

    best_symbol = "?"
    best_distance = 99.0
    for symbol, (cf1, cf2) in ORAL_PROTOTYPES.items():
        if symbol not in allowed:
            continue
        distance = math.sqrt(((f1 - cf1) / 180.0) ** 2 + ((f2 - cf2) / 340.0) ** 2)
        if distance < best_distance:
            best_symbol, best_distance = symbol, distance
    confidence = max(0.0, min(1.0, 1.0 - best_distance / 2.2))
    return best_symbol, best_distance, confidence


def describe_nucleus(
    nucleus: Nucleus,
    targets: list[str],
    *,
    language: str = "fr",
    vt_scale: float = 1.0,
) -> dict[str, Any]:
    norm_f1 = nucleus.f1 / max(0.85, vt_scale)
    norm_f2 = nucleus.f2 / max(0.85, vt_scale)
    detected, category_distance, category_confidence = classify_vowel(
        norm_f1, norm_f2, language=language, extra_allowed=targets
    )

    target = None
    distance = None
    match = None
    confidence = category_confidence
    if targets:
        scored = [(vowel_distance(norm_f1, norm_f2, item), item) for item in targets]
        distance, target = min(scored, key=lambda item: item[0])
        # 1.15 keeps real contrasts apart (e.g. /y/ vs /ø/ = 1.67, /a/ vs /ɑ/
        # = 1.15) while tolerating the /e/-/ɛ/ and /o/-/u/ neighbourhoods.
        match = distance <= 1.15
        confidence = max(0.0, min(1.0, 1.0 - distance / 2.2))

    return {
        "start": round(nucleus.start, 3),
        "end": round(nucleus.end, 3),
        "duration": round(nucleus.duration, 3),
        "f1": round(nucleus.f1, 1),
        "f2": round(nucleus.f2, 1),
        "f3": round(nucleus.f3, 1),
        "normF1": round(norm_f1, 1),
        "normF2": round(norm_f2, 1),
        "f0": round(nucleus.f0, 1),
        "detected": detected,
        "categoryDistance": round(category_distance, 2),
        "target": target,
        "distance": round(distance, 2) if distance is not None else None,
        "match": match,
        "confidence": round(confidence, 2),
    }


# ---------------------------------------------------------------------------
# Nasality and /ʁ/ heuristics
# ---------------------------------------------------------------------------


def nasality_from_bandwidth(bandwidth: float | None) -> tuple[float, float | None]:
    """Approximate nasal coupling from Praat's F1 bandwidth estimate.

    Nasal coupling widens and detunes F1.  This is only reported as an
    indicator for nasal targets: back oral vowels such as /u/ also show a wide
    F1 bandwidth, so the value must never be interpreted out of context.
    """

    if not bandwidth or math.isnan(bandwidth):
        return 0.5, None
    index = max(0.0, min(1.0, (bandwidth - 90.0) / 180.0))
    return index, float(bandwidth)


def describe_nasality(
    index: float, bandwidth: float | None, targets: list[str]
) -> dict[str, Any]:
    target_nasal = any("\u0303" in vowel or "~" in vowel for vowel in targets)
    if bandwidth is None:
        verdict = "inconclusive"
        match = None
    elif not target_nasal:
        verdict = "not_applicable"
        match = None
    else:
        nasal_like = index >= 0.5
        verdict = "nasal_like" if nasal_like else "oral_like"
        match = nasal_like
    return {
        "index": round(index, 2),
        "bandwidthHz": round(bandwidth, 1) if bandwidth is not None else None,
        "verdict": verdict,
        "targetNasal": target_nasal,
        "match": match,
        "confidence": "low",
    }


def describe_r(
    frames: list[Frame],
    nuclei: list[Nucleus],
    threshold: float,
    target_ipa: str,
    *,
    focal: Nucleus | None = None,
    sentence: bool = False,
) -> dict[str, Any] | None:
    # Only the French uvular fricative is modelled here.  Spanish/Russian
    # trills and English approximants must not receive French /ʁ/ advice.
    if "ʁ" not in _normalise_ipa(target_ipa):
        return None

    # In a full sentence, every /s z f ʃ/ of the other words would be averaged
    # into the "/ʁ/" measurement and wrongly read as an alveolar R.  Only the
    # consonants surrounding the focal word's vowel are therefore examined.
    if sentence and focal is not None:
        window_start, window_end = focal.start - 0.22, focal.end + 0.22
        frames = [frame for frame in frames if window_start <= frame.t <= window_end]

    # Ne jamais diagnostiquer /ʁ/ sur du bruit de fond s'il n'y a aucune voyelle détectée
    if not nuclei:
        return {
            "inTarget": True,
            "verdict": "insufficient",
            "confidence": "low",
            "voicingRatio": None,
            "meanZcr": None,
            "spectralCentroid": None,
        }

    def inside_nucleus(frame: Frame) -> bool:
        return any(nucleus.start - 0.02 <= frame.t <= nucleus.end + 0.02 for nucleus in nuclei)

    consonants = [
        frame
        for frame in frames
        if frame.intensity >= threshold and not inside_nucleus(frame)
    ]
    if len(consonants) < 3:
        return {
            "inTarget": True,
            "verdict": "insufficient",
            "confidence": "low",
            "voicingRatio": None,
            "meanZcr": None,
            "spectralCentroid": None,
        }

    voicing = float(np.mean([1.0 if frame.f0 > 0 else 0.0 for frame in consonants]))
    mean_zcr = float(np.mean([frame.zcr for frame in consonants]))
    centroid = float(np.mean([frame.centroid for frame in consonants]))

    # French /ʁ/ is a dorso-uvular fricative/approximant.  After a voiceless
    # stop or at the end of a word it is regularly devoiced to [χ] (« croire »,
    # « quatre »), so voicing alone must not decide: a voiceless friction whose
    # energy stays below ~3.2 kHz is still uvular.  Only clearly fronted,
    # hissing friction (sibilant-like centroid or very dense zero crossings) is
    # reported as alveolar — the heuristic stays deliberately conservative.
    if (voicing >= 0.35 and centroid <= 2500.0) or (centroid <= 3200.0 and mean_zcr < 0.40):
        verdict = "uvular_like"
    elif centroid >= 3400.0 or mean_zcr >= 0.40:
        verdict = "alveolar_like"
    else:
        verdict = "unclear"

    return {
        "inTarget": True,
        "verdict": verdict,
        "confidence": "low",
        "voicingRatio": round(voicing, 2),
        "meanZcr": round(mean_zcr, 3),
        "spectralCentroid": round(centroid, 1),
    }


# ---------------------------------------------------------------------------
# DTW comparison with the reference
# ---------------------------------------------------------------------------


def _mfcc_features(
    sound: parselmouth.Sound,
    start: float,
    end: float,
    max_frames: int = 500,
) -> np.ndarray | None:
    # Mel filterbank kept strictly inside the 75–7800 Hz conditioned passband
    # (200 mel ≈ 140 Hz to 2600 mel ≈ 6700 Hz) so the Hann band-pass edges never
    # blow up c1 with -300 dB outer Mel bins.
    mfcc = sound.to_mfcc(12, 0.015, 0.005, 200.0, 100.0, 2600.0)
    matrix = mfcc.to_matrix()
    times = matrix.xs()
    mask = (times >= start) & (times <= end)
    c0 = matrix.values[0, mask]
    values = matrix.values[1:, mask]  # drop c0 (energy) to compare spectral shape
    if values.shape[1] < 8:
        return None

    if values.shape[1] > max_frames:
        indices = np.linspace(0, values.shape[1] - 1, max_frames).astype(int)
        c0 = c0[indices]
        values = values[:, indices]

    # Adaptive active-frame median CMS (without variance division) for
    # multi-syllable speech: cancels static microphone EQ and speaker vocal-tract
    # coloration without being corrupted by silent pause frames or distorting
    # steady sustained vowels.
    active = c0 >= (float(np.percentile(c0, 90)) - 180.0)
    if int(np.sum(active)) >= 40:
        active_vals = values[:, active]
        if float(np.median(np.std(active_vals, axis=1))) > 12.0:
            cms = np.median(active_vals, axis=1, keepdims=True)
            values = values - 0.80 * cms

    # Remove the per-frame mean and normalise the vector.  A temporal z-score
    # (the usual CMVN recipe) destroys sustained vowels: their coefficients are
    # almost constant, so dividing by a tiny standard deviation amplifies noise.
    values = values - values.mean(axis=0, keepdims=True)
    values = values / (np.linalg.norm(values, axis=0, keepdims=True) + 1e-6)
    return values.T


def calibrate_dtw_similarity(average_cost: float, *, multi_syllable: bool = True) -> float:
    """Map cosine DTW distance to an honest cross-speaker similarity in [0, 1].

    With passband-aligned Mel filterbanks and active-frame median CMS, two
    different voices + microphones saying the same sentence typically yield a
    cosine similarity around 0.65–0.85, whereas unrelated phrases sit around
    0.25–0.45.  A smooth monotonic sigmoid calibration rewards fluent native
    speech (~82–95 %) while keeping unrelated utterances clearly lower.
    """

    raw_sim = max(0.0, min(1.0, 1.0 - float(average_cost)))
    if not multi_syllable:
        return round(raw_sim ** 0.72, 3)
    if raw_sim >= 0.995:
        return 1.0
    if raw_sim <= 0.0:
        return 0.0
    k = 6.0
    mid = 0.48
    scaled = 1.0 / (1.0 + math.exp(-k * (raw_sim - mid)))
    lo = 1.0 / (1.0 + math.exp(-k * (0.0 - mid)))
    hi = 1.0 / (1.0 + math.exp(-k * (1.0 - mid)))
    return round(max(0.0, min(1.0, (scaled - lo) / (hi - lo))), 3)


def dtw_cosine(first: np.ndarray, second: np.ndarray) -> tuple[float, list[tuple[int, int]]] | None:
    """Banded DTW with a cosine distance. Returns the average distance and path."""

    first = first / (np.linalg.norm(first, axis=1, keepdims=True) + 1e-9)
    second = second / (np.linalg.norm(second, axis=1, keepdims=True) + 1e-9)
    cost = 1.0 - first @ second.T
    n, m = cost.shape
    band = max(15, abs(n - m) + int(0.20 * max(n, m)))

    accumulated = np.full((n + 1, m + 1), np.inf)
    backtrack = np.full((n + 1, m + 1), -1, dtype=np.int8)
    accumulated[0, 0] = 0.0

    for i in range(1, n + 1):
        for j in range(max(1, i - band), min(m, i + band) + 1):
            candidates = (
                accumulated[i - 1, j - 1],
                accumulated[i - 1, j],
                accumulated[i, j - 1],
            )
            direction = int(np.argmin(candidates))
            accumulated[i, j] = cost[i - 1, j - 1] + candidates[direction]
            backtrack[i, j] = direction

    if not np.isfinite(accumulated[n, m]):
        return None

    path: list[tuple[int, int]] = []
    i, j = n, m
    while i > 0 and j > 0:
        path.append((i - 1, j - 1))
        direction = backtrack[i, j]
        if direction == 0:
            i -= 1
            j -= 1
        elif direction == 1:
            i -= 1
        elif direction == 2:
            j -= 1
        else:
            break
    path.reverse()
    if not path:
        return None
    return float(accumulated[n, m] / len(path)), path


def tempo_profile(path: list[tuple[int, int]], parts: int = 3) -> list[float]:
    if len(path) < parts * 4:
        return []
    max_i = max(point[0] for point in path) + 1
    max_j = max(point[1] for point in path) + 1
    global_slope = max_i / max(1, max_j)
    profile: list[float] = []
    for index in range(parts):
        low = int(len(path) * index / parts)
        high = int(len(path) * (index + 1) / parts)
        chunk = path[low:high]
        if len(chunk) < 2:
            profile.append(1.0)
            continue
        delta_i = chunk[-1][0] - chunk[0][0]
        delta_j = chunk[-1][1] - chunk[0][1]
        slope = (delta_i + 0.5) / (delta_j + 0.5)
        profile.append(float(slope / max(1e-6, global_slope)))
    return [round(value, 2) for value in profile]


# ---------------------------------------------------------------------------
# Reference synthesis
# ---------------------------------------------------------------------------


MAX_TARGET_TEXT_CHARS = 600
MAX_AUDIO_SECONDS = 45.0


def synthesize_reference(text: str, language: str, destination: str) -> bool:
    text = (text or "").strip()[:MAX_TARGET_TEXT_CHARS]
    if not text:
        return False
    binary = os.environ.get("ESPEAK_BIN", "espeak-ng")
    if not shutil.which(binary):
        return False
    voice = ESPEAK_VOICES.get(language, "fr-fr")
    try:
        # The text goes through stdin, never argv: a sentence starting with
        # "-" (e.g. a dialogue dash) would otherwise be parsed as an option.
        subprocess.run(
            [binary, "-v", voice, "-s", "145", "-w", destination, "--stdin"],
            input=text.encode("utf-8"),
            check=True,
            capture_output=True,
            timeout=30,
        )
    except Exception:
        return False
    return os.path.exists(destination) and os.path.getsize(destination) > 44


# ---------------------------------------------------------------------------
# Optional lexical recognition (Vosk)
# ---------------------------------------------------------------------------

_VOSK_MODEL: Any | None = None


def _normalise_words(text: str) -> list[str]:
    lowered = _normalise_ipa(text).lower()
    return re.findall(r"[^\W\d_]+", lowered, flags=re.UNICODE)


def word_error_rate(reference: str, hypothesis: str) -> float:
    expected = _normalise_words(reference)
    observed = _normalise_words(hypothesis)
    if not expected:
        return 0.0
    previous = list(range(len(observed) + 1))
    for index, expected_word in enumerate(expected, start=1):
        current = [index]
        for column, observed_word in enumerate(observed, start=1):
            cost = 0 if expected_word == observed_word else 1
            current.append(
                min(
                    previous[column] + 1,
                    current[column - 1] + 1,
                    previous[column - 1] + cost,
                )
            )
        previous = current
    return previous[-1] / len(expected)


def compute_word_alignment(reference: str, hypothesis: str) -> list[dict[str, Any]]:
    """Align expected words against ASR hypothesis for clear word-by-word UI feedback."""

    raw_tokens = [tok for tok in (reference or "").strip().split() if tok]
    # Align on the same units as the hypothesis: « au-dessus » and « l'eau »
    # are two units each, then regrouped under the written token below.
    expected: list[tuple[int, str]] = []
    for index, tok in enumerate(raw_tokens):
        norm = _normalise_words(tok)
        if not norm:
            expected.append((index, ""))
        for sub in norm:
            expected.append((index, sub))

    observed = _normalise_words(hypothesis)
    n, m = len(expected), len(observed)
    if not raw_tokens:
        return []

    dp = [[0] * (m + 1) for _ in range(n + 1)]
    for i in range(n + 1):
        dp[i][0] = i
    for j in range(m + 1):
        dp[0][j] = j

    for i in range(1, n + 1):
        exp_norm = expected[i - 1][1]
        for j in range(1, m + 1):
            cost = 0 if (not exp_norm or exp_norm == observed[j - 1]) else 1
            dp[i][j] = min(
                dp[i - 1][j] + 1,
                dp[i][j - 1] + 1,
                dp[i - 1][j - 1] + cost,
            )

    units: list[tuple[int, str, str | None]] = []  # (token index, status, heard)
    i, j = n, m
    while i > 0:
        tok_index, exp_norm = expected[i - 1]
        if not exp_norm:
            units.append((tok_index, "matched", None))
            i -= 1
            continue
        if j > 0 and exp_norm == observed[j - 1] and dp[i][j] == dp[i - 1][j - 1]:
            units.append((tok_index, "matched", observed[j - 1]))
            i -= 1
            j -= 1
        elif j > 0 and dp[i][j] == dp[i - 1][j - 1] + 1:
            units.append((tok_index, "substituted", observed[j - 1]))
            i -= 1
            j -= 1
        elif dp[i][j] == dp[i - 1][j] + 1:
            units.append((tok_index, "missed", None))
            i -= 1
        else:
            j -= 1
    units.reverse()

    aligned: list[dict[str, Any]] = []
    for index, tok in enumerate(raw_tokens):
        parts = [unit for unit in units if unit[0] == index]
        statuses = {status for _, status, _ in parts}
        heard_parts = [heard for _, _, heard in parts if heard]
        if statuses <= {"matched"}:
            status = "matched"
        elif statuses == {"missed"}:
            status = "missed"
        else:
            status = "substituted"
        aligned.append(
            {
                "word": tok,
                "status": status,
                "heard": " ".join(heard_parts) if heard_parts else None,
            }
        )
    return aligned


_GEMINI_LANG_NAMES = {
    "fr": "français",
    "de": "allemand",
    "en": "anglais",
    "es": "espagnol",
    "ru": "russe",
}


def _sound_to_wav_bytes(sound: parselmouth.Sound) -> bytes:
    values = sound.values[0] if sound.values.ndim > 1 else sound.values
    pcm = (np.clip(values, -1.0, 1.0) * 32767.0).astype(np.int16).tobytes()
    buf = io.BytesIO()
    with wave.open(buf, "wb") as handle:
        handle.setnchannels(1)
        handle.setsampwidth(2)
        handle.setframerate(int(sound.sampling_frequency))
        handle.writeframes(pcm)
    return buf.getvalue()


def _gemini_models_to_try() -> list[str]:
    preferred = os.environ.get("GEMINI_ASR_MODEL", "").strip()
    if preferred.startswith("models/"):
        preferred = preferred[len("models/") :]
    # Les modèles 2.x sont fermés aux nouvelles clés (HTTP 404 « no longer
    # available to new users ») : une ancienne valeur du .env est ignorée.
    candidates = [
        preferred,
        "gemini-3.5-flash",
        "gemini-flash-latest",
        "gemini-3.5-flash-lite",
    ]
    seen: set[str] = set()
    ordered: list[str] = []
    for item in candidates:
        if item and not item.startswith("gemini-2.") and item not in seen:
            seen.add(item)
            ordered.append(item)
    return ordered


def _call_gemini_generate(
    api_key: str,
    contents: list[dict[str, Any]],
    *,
    temperature: float = 0.0,
    max_output_tokens: int = 512,
    response_mime_type: str | None = None,
    timeout: int = 16,
    budget_seconds: float = 25.0,
) -> tuple[str, str]:
    """Call Google AI Studio generateContent across current Flash models with clean fallback.

    The whole fallback chain shares one time budget: the Node proxy aborts the
    analysis after 90 s, and the ASR and coach calls run one after the other.
    """

    deadline = time.monotonic() + budget_seconds
    last_error = "service indisponible"
    for model in _gemini_models_to_try():
        if deadline - time.monotonic() < 3.0:
            last_error = f"{last_error} (délai dépassé)"
            break
        configs_to_try: list[dict[str, Any]] = []
        base_cfg: dict[str, Any] = {
            "temperature": temperature,
            "maxOutputTokens": max_output_tokens,
        }
        if response_mime_type:
            base_cfg["responseMimeType"] = response_mime_type

        # Reasoning tokens count against maxOutputTokens: left on, they can eat
        # the whole budget and return a cut JSON. 2.5 models take a budget,
        # newer "latest" aliases take a level; a 400 retries without it.
        with_thinking = dict(base_cfg)
        if "2.5" in model:
            with_thinking["thinkingConfig"] = {"thinkingBudget": 0}
        else:
            with_thinking["thinkingConfig"] = {"thinkingLevel": "low"}
        configs_to_try.append(with_thinking)
        configs_to_try.append(base_cfg)

        url = (
            f"https://generativelanguage.googleapis.com/v1beta/models/"
            f"{urllib.parse.quote(model, safe='')}:generateContent"
        )

        for cfg_idx, gen_config in enumerate(configs_to_try):
            remaining = deadline - time.monotonic()
            if remaining < 3.0:
                break
            body = json.dumps(
                {"contents": contents, "generationConfig": gen_config}
            ).encode("utf-8")
            req = urllib.request.Request(
                url,
                data=body,
                headers={"Content-Type": "application/json", "x-goog-api-key": api_key},
                method="POST",
            )
            try:
                with urllib.request.urlopen(req, timeout=min(float(timeout), remaining)) as resp:
                    payload = json.loads(resp.read().decode("utf-8"))
                candidate = (payload.get("candidates") or [{}])[0]
                parts = candidate.get("content", {}).get("parts", [])
                text = " ".join(
                    str(p.get("text", "")).strip()
                    for p in parts
                    if p.get("text") and not p.get("thought")
                ).strip()
                if candidate.get("finishReason") == "MAX_TOKENS" and response_mime_type:
                    # A cut JSON cannot be parsed: try the next model instead.
                    last_error = f"{model}: réponse tronquée"
                    logger.warning("Gemini (%s) truncated output (MAX_TOKENS)", model)
                    break
                if text:
                    return text, model
                last_error = f"{model}: réponse vide"
                break
            except urllib.error.HTTPError as err:
                err_snippet = ""
                try:
                    err_snippet = err.read().decode("utf-8", errors="ignore")[:180]
                except Exception:
                    pass
                last_error = f"HTTP {err.code} ({model})"
                logger.warning("Gemini (%s) HTTP %s: %s", model, err.code, err_snippet)
                # Si 400 sur thinkingConfig, retenter immédiatement le même modèle sans thinkingConfig
                if err.code == 400 and cfg_idx == 0 and len(configs_to_try) > 1:
                    continue
                break
            except Exception as err:
                last_error = str(err)
                logger.warning("Gemini (%s) failed: %s", model, err)
                break

    raise RuntimeError(last_error)


def _transcribe_with_gemini(
    sound: parselmouth.Sound,
    language: str,
    target_text: str,
) -> dict[str, Any] | None:
    api_key = os.environ.get("GEMINI_API_KEY", "").strip()
    if not api_key:
        return None

    # Si l'enregistrement est quasi silencieux, éviter un appel réseau inutile
    values = sound.values[0] if sound.values.ndim > 1 else sound.values
    peak = float(np.max(np.abs(values))) if values.size > 0 else 0.0
    if peak < 0.008:
        return {
            "available": True,
            "status": "empty",
            "score": 0.0,
            "text": "",
            "detail": "Signal audio trop faible : aucune parole détectée.",
        }

    lang_name = _GEMINI_LANG_NAMES.get(language, "français")
    wav_b64 = base64.b64encode(_sound_to_wav_bytes(sound)).decode("ascii")

    prompt = (
        f"Transcris fidèlement mot à mot cet enregistrement audio en {lang_name}. "
        "Utilise des chiffres pour les nombres (ex. 612). "
        "N'invente aucun mot absent et ne corrige pas les omissions. "
        "Renvoie uniquement la transcription brute, sans guillemets ni commentaire."
    )

    try:
        raw_text, model = _call_gemini_generate(
            api_key,
            [
                {
                    "role": "user",
                    "parts": [
                        {"text": prompt},
                        {"inlineData": {"mimeType": "audio/wav", "data": wav_b64}},
                    ],
                }
            ],
            temperature=0.0,
            max_output_tokens=1024,
            timeout=18,
            budget_seconds=26.0,
        )
        text = raw_text.strip("«»\"' ")
        if not text:
            return {
                "available": True,
                "status": "empty",
                "score": 0.0,
                "text": "",
                "detail": "Aucune parole compréhensible détectée dans l'enregistrement.",
            }

        score = None
        if target_text.strip():
            wer = word_error_rate(target_text, text)
            score = round(max(0.0, 1.0 - wer) * 100.0, 1)

        return {
            "available": True,
            "status": "ok",
            "score": score,
            "text": text,
            "detail": f"Transcription automatique ({model}) comparée à la phrase cible.",
        }
    except Exception as error:
        logger.warning("Gemini ASR unavailable across fallback chain: %s", error)
        return {
            "available": False,
            "status": "error",
            "score": None,
            "text": None,
            "detail": (
                "Reconnaissance vocale momentanément saturée : l'analyse acoustique Praat "
                "(voyelles, courbe F0 et rythme) reste pleinement active."
            ),
        }


def transcribe_with_vosk(
    sound: parselmouth.Sound,
    language: str,
    target_text: str,
) -> dict[str, Any]:
    global _VOSK_MODEL

    model_path = os.environ.get("VOSK_MODEL_PATH", "")
    model_language = os.environ.get("VOSK_MODEL_LANG", "fr")
    if not model_path or not os.path.isdir(model_path) or language != model_language:
        gemini_result = _transcribe_with_gemini(sound, language, target_text)
        if gemini_result is not None:
            return gemini_result
        return {
            "available": False,
            "status": "not_configured",
            "score": None,
            "text": None,
            "detail": "Reconnaissance lexicale (Vosk / Gemini ASR) non configurée sur ce serveur.",
        }

    try:
        from vosk import KaldiRecognizer, Model  # type: ignore
    except Exception:
        return {
            "available": False,
            "status": "not_installed",
            "score": None,
            "text": None,
            "detail": "Le paquet Python « vosk » n'est pas installé.",
        }

    try:
        if _VOSK_MODEL is None:
            _VOSK_MODEL = Model(model_path)
        values = sound.values[0] if sound.values.ndim > 1 else sound.values
        pcm = (np.clip(values, -1.0, 1.0) * 32767.0).astype(np.int16).tobytes()
        recogniser = KaldiRecognizer(_VOSK_MODEL, int(sound.sampling_frequency))
        recogniser.SetWords(True)
        recogniser.AcceptWaveform(pcm)
        payload = json.loads(recogniser.FinalResult())
        text = str(payload.get("text", "")).strip()
        score = None
        if target_text.strip():
            score = round(max(0.0, 1.0 - word_error_rate(target_text, text)) * 100.0, 1)
        return {
            "available": True,
            "status": "ok",
            "score": score,
            "text": text,
            "detail": "Transcription Vosk / Kaldi.",
        }
    except Exception as error:  # pragma: no cover - depends on an optional model
        return {
            "available": False,
            "status": "error",
            "score": None,
            "text": None,
            "detail": f"Échec de la reconnaissance Vosk : {error}",
        }


# ---------------------------------------------------------------------------
# Aggregation
# ---------------------------------------------------------------------------


def _count_syllables(text: str) -> int:
    words = re.findall(r"[^\W\d_]+", text, flags=re.UNICODE)
    total = 0
    for word in words:
        groups = re.findall(r"[aeiouyàâäéèêëîïôöùûüœæ]+", word.lower())
        total += max(1, len(groups))
    return total


def _count_ipa_syllables(ipa: str) -> int:
    """Count vowel groups in an IPA string (diacritics stay attached)."""

    if not ipa:
        return 0
    count = 0
    inside = False
    for symbol in unicodedata.normalize("NFD", ipa):
        if symbol in IPA_VOWEL_SYMBOLS:
            if not inside:
                count += 1
                inside = True
        elif symbol in {"\u0303", "~", "ː", "ˑ", "\u032f", "\u0329"}:
            continue
        else:
            inside = False
    return count


def _clamp(value: float, low: float = 0.0, high: float = 100.0) -> float:
    return max(low, min(high, value))


def _downsample(values: list[float], maximum: int = 120) -> list[float]:
    array = np.asarray(values, dtype=float)
    if array.size <= maximum:
        return [round(float(value), 2) for value in array]
    indices = np.linspace(0, array.size - 1, maximum).astype(int)
    return [round(float(value), 2) for value in array[indices]]


def _frames_track(
    frames: list[Frame], start: float, end: float
) -> dict[str, list[float | None]]:
    selected = [frame for frame in frames if start - 0.03 <= frame.t <= end + 0.03]
    if not selected:
        return {"times": [], "f0": [], "intensity": [], "f1": [], "f2": []}
    origin = selected[0].t
    times = [round(frame.t - origin, 3) for frame in selected]
    return {
        "times": _downsample(times),
        "f0": _downsample([frame.f0 if frame.f0 > 0 else 0.0 for frame in selected]),
        "intensity": _downsample([frame.intensity for frame in selected]),
        "f1": _downsample([frame.f1 for frame in selected]),
        "f2": _downsample([frame.f2 for frame in selected]),
    }


def _f0_range_st(frames: list[Frame], start: float, end: float) -> float:
    voiced = [f.f0 for f in frames if f.f0 > 0 and start - 0.05 <= f.t <= end + 0.05]
    if len(voiced) < 5:
        return 0.0
    low, high = float(np.percentile(voiced, 5)), float(np.percentile(voiced, 95))
    return 12.0 * math.log2(high / low) if low > 0 and high > low else 0.0


def final_contour(frames: list[Frame], start: float, end: float) -> str | None:
    """Direction of the melody on the last part of the utterance.

    Compares the median pitch of the end of the final stretch with its start,
    in semitones: 'montante', 'descendante' or 'plate'. None when the last
    stretch has too few voiced frames to judge.
    """

    span = end - start
    if span <= 0.4:
        return None
    window_start = end - max(0.35, span * 0.3)
    voiced = [f for f in frames if f.f0 > 0 and window_start <= f.t <= end]
    if len(voiced) < 6:
        return None
    third = max(2, len(voiced) // 3)
    head = float(np.median([f.f0 for f in voiced[:third]]))
    tail = float(np.median([f.f0 for f in voiced[-third:]]))
    if head <= 0 or tail <= 0:
        return None
    delta = 12.0 * math.log2(tail / head)
    if delta >= 1.5:
        return "montante"
    if delta <= -1.5:
        return "descendante"
    return "plate"


def pause_locations(
    pauses_at: list[tuple[float, float]], start: float, end: float, text: str
) -> list[str]:
    """Approximate word after which each long pause happens (time-proportional)."""

    words = re.findall(r"[\wÀ-ÿ'’-]+", text)
    span = end - start
    if not words or span <= 0:
        return []
    located: list[str] = []
    for pause_start, pause_end in pauses_at:
        fraction = ((pause_start + pause_end) / 2 - start) / span
        index = min(len(words) - 1, max(0, int(round(fraction * len(words))) - 1))
        located.append(f"vers « {words[index]} » ({round((pause_end - pause_start) * 1000)} ms)")
    return located


def _reference_track(sound: parselmouth.Sound, frames: list[Frame]) -> dict[str, Any]:
    threshold = speech_threshold(frames)
    segments = speech_segments(frames, threshold)
    start = segments[0][0] if segments else 0.0
    end = segments[-1][1] if segments else sound.duration
    return {
        "duration": round(sound.duration, 2),
        "speechDuration": round(sum(b - a for a, b in segments), 2),
        "track": _frames_track(frames, start, end),
    }


def analyze_shadowing(
    audio: bytes,
    filename: str,
    *,
    target_text: str = "",
    target_word: str = "",
    target_ipa: str = "",
    language: str = "fr",
    reference_audio: bytes | None = None,
    reference_filename: str = "reference.wav",
    reference_rate: float = 1.0,
    native_language: str = "",
) -> dict[str, Any]:
    language = language if language in SUPPORTED_LANGUAGES else "fr"
    native_language = (native_language or "").strip().lower()[:5]
    target_text = (target_text or "").strip()[:MAX_TARGET_TEXT_CHARS]
    requested_targets = target_vowels(target_ipa)
    # Tempo at which the learner listened to the model (0.75x / 1.0x / 1.25x).
    # The duration ratio is judged against that tempo, not against native speed.
    reference_rate = max(0.5, min(1.5, float(reference_rate or 1.0)))

    raw_sound = load_sound(audio, filename)
    if raw_sound.duration > MAX_AUDIO_SECONDS:
        raise AudioDecodeError(
            f"Enregistrement trop long ({raw_sound.duration:.0f} s) : {MAX_AUDIO_SECONDS:.0f} s maximum."
        )
    sound, audio_quality = condition_audio(raw_sound, apply_denoise=True)
    frames = extract_frames(sound)
    threshold = speech_threshold(frames)
    segments = speech_segments(frames, threshold)

    if segments:
        speech_start, speech_end = segments[0][0], segments[-1][1]
    else:
        speech_start, speech_end = 0.0, sound.duration

    voiced = [
        frame.f0
        for frame in frames
        if frame.f0 > 0 and speech_start - 0.05 <= frame.t <= speech_end + 0.05
    ]
    f0_mean = float(np.mean(voiced)) if voiced else 0.0
    f0_min = float(np.min(voiced)) if voiced else 0.0
    f0_max = float(np.max(voiced)) if voiced else 0.0
    f0_range = (
        12.0 * math.log2(f0_max / f0_min) if f0_min > 0 and f0_max > f0_min else 0.0
    )

    nuclei = vowel_nuclei(frames, threshold)
    vt_scale = estimate_vocal_tract_scale(nuclei, f0_mean)
    primary = focal_nucleus(
        nuclei,
        speech_start,
        speech_end,
        target_text,
        target_word,
        targets=requested_targets,
        vt_scale=vt_scale,
    )
    targets_per_nucleus = _targets_per_nucleus(requested_targets, len(nuclei))
    described_nuclei = [
        describe_nucleus(
            nucleus,
            [target] if target else [],
            language=language,
            vt_scale=vt_scale,
        )
        for nucleus, target in zip(nuclei, targets_per_nucleus)
    ]
    described_primary = (
        describe_nucleus(primary, requested_targets, language=language, vt_scale=vt_scale)
        if primary
        else None
    )

    nasality = None
    if primary:
        nasal_index, nasal_bandwidth = nasality_from_bandwidth(primary.b1)
        nasality = describe_nasality(nasal_index, nasal_bandwidth, requested_targets)

    r_analysis = describe_r(
        frames,
        nuclei,
        threshold,
        target_ipa,
        focal=primary,
        sentence=len(_normalise_words(target_text)) > 1,
    )

    levels = [
        frame.intensity
        for frame in frames
        if frame.intensity > 0 and speech_start - 0.05 <= frame.t <= speech_end + 0.05
    ]

    speech_duration = sum(end - start for start, end in segments)
    if speech_duration <= 0:
        speech_duration = max(0.1, speech_end - speech_start)

    # Speech rate must reflect what was actually produced — never invent target
    # text syllables when zero vowel nuclei were detected (silence / noise).
    if len(nuclei) == 0:
        syllables = 0
        articulation_rate = 0.0
    else:
        syllables = len(nuclei)
        articulation_rate = syllables / max(0.1, speech_duration)

    # En phonétique acoustique, les occlusives sourdes (/p, t, k/) créent des silences
    # naturels de 80–220 ms ; seules les coupures >= 250 ms comptent comme pauses d'hésitation.
    pause_spans = [
        (segments[index - 1][1], segments[index][0])
        for index in range(1, len(segments))
        if segments[index][0] - segments[index - 1][1] >= 0.25
    ]
    pauses = [end - start for start, end in pause_spans]
    learner_contour = final_contour(frames, speech_start, speech_end)
    reference_contour: str | None = None
    reference_f0_range = 0.0

    # Reference + DTW -----------------------------------------------------
    reference: dict[str, Any] = {
        "available": False,
        "source": None,
        "duration": None,
        "speechDuration": None,
        "durationRatio": None,
        "dtwSimilarity": None,
        "tempoProfile": [],
        "track": None,
        "rate": reference_rate,
    }

    reference_sound: parselmouth.Sound | None = None
    if reference_audio:
        try:
            reference_sound = load_sound(reference_audio, reference_filename)
            reference["source"] = "upload"
        except AudioDecodeError:
            reference_sound = None

    if reference_sound is None:
        with tempfile.TemporaryDirectory(prefix="ww-ref-") as tmp:
            destination = os.path.join(tmp, "reference.wav")
            if synthesize_reference(target_text, language, destination):
                try:
                    reference_sound = parselmouth.Sound(destination).convert_to_mono().resample(16000)
                    reference["source"] = "espeak-ng"
                except Exception:
                    reference_sound = None

    if reference_sound is not None:
        # Aligner la bande passante (75–7800 Hz) et le niveau de la référence
        # avec l'audio conditionné de l'apprenant (sans débruitage agressif).
        reference_sound, _ = condition_audio(reference_sound, apply_denoise=False)
        reference_frames = extract_frames(reference_sound)
        reference_data = _reference_track(reference_sound, reference_frames)
        reference.update(reference_data)
        reference["available"] = True

        reference_threshold = speech_threshold(reference_frames)
        reference_segments = speech_segments(reference_frames, reference_threshold)
        ref_start = reference_segments[0][0] if reference_segments else 0.0
        ref_end = reference_segments[-1][1] if reference_segments else reference_sound.duration
        reference["speechDuration"] = round(
            sum(end - start for start, end in reference_segments), 2
        )
        reference["rate"] = reference_rate
        reference_contour = final_contour(reference_frames, ref_start, ref_end)
        reference_f0_range = _f0_range_st(reference_frames, ref_start, ref_end)
        if reference["speechDuration"] and reference["speechDuration"] > 0:
            reference["durationRatio"] = round(
                speech_duration / (reference["speechDuration"] / reference_rate), 2
            )

        user_features = _mfcc_features(sound, speech_start, speech_end)
        ref_features = _mfcc_features(reference_sound, ref_start, ref_end)
        if user_features is not None and ref_features is not None:
            alignment = dtw_cosine(user_features, ref_features)
            if alignment is not None:
                average_cost, path = alignment
                is_multi_syllable = speech_duration >= 0.9 and len(nuclei) >= 2
                reference["dtwSimilarity"] = calibrate_dtw_similarity(
                    average_cost, multi_syllable=is_multi_syllable
                )
                reference["tempoProfile"] = tempo_profile(path)

    lexical = transcribe_with_vosk(sound, language, target_text)
    word_diff = (
        compute_word_alignment(target_text, str(lexical.get("text") or ""))
        if lexical.get("available") and lexical.get("text") is not None and target_text.strip()
        else []
    )
    lexical["words"] = word_diff

    # Scores (justes et pédagogiques, sans pénaliser excessivement un apprenant) ----
    no_voice_detected = described_primary is None
    articulation = 0.0 if no_voice_detected else 58.0
    if described_primary:
        distance = described_primary.get("distance")
        confidence = float(described_primary.get("confidence") or 0.0)
        if distance is None:
            articulation = 58.0 + 24.0 * confidence
        elif described_primary.get("match"):
            articulation = 76.0 + 22.0 * confidence
        else:
            articulation = _clamp(95.0 - float(distance) * 22.0, 28.0, 88.0)

        if r_analysis:
            if r_analysis["verdict"] == "alveolar_like":
                articulation -= 6.0  # low-confidence heuristic: a hint, not a verdict
            elif r_analysis["verdict"] == "uvular_like":
                articulation += 5.0

        if nasality and nasality["targetNasal"]:
            if nasality["verdict"] == "nasal_like":
                articulation += 4.0
            elif nasality["verdict"] == "oral_like":
                articulation -= 5.0

        # Sur une phrase complète (>= 4 mots), si l'ASR comprend très bien la phrase,
        # un décalage ordinal de focal_nucleus ne doit pas écraser la note d'articulation.
        if (
            lexical.get("available")
            and lexical.get("score") is not None
            and len(_normalise_words(target_text)) >= 4
            and float(lexical["score"]) >= 80.0
        ):
            articulation = max(
                articulation, 0.55 * articulation + 0.45 * float(lexical["score"])
            )

    articulation = _clamp(articulation)

    pause_penalty = min(12.0, sum(1 for pause in pauses if pause >= 0.30) * 3.0)
    rhythm_reliable = True
    # A single word or a very short clip cannot yield a meaningful rhythm, with
    # or without a reference: finishing a vowel early must not look like a
    # rhythm error, so the axis is reported as non-evaluated instead.
    short_clip = speech_duration < 0.9 or len(nuclei) <= 1
    if no_voice_detected:
        rhythm = 0.0
        rhythm_reliable = False
        short_clip = True
        reference["tempoProfile"] = []
        reference["durationRatio"] = None
        reference["dtwSimilarity"] = None
    elif short_clip:
        rhythm = 65.0
        rhythm_reliable = False
        reference["tempoProfile"] = []
    elif reference["dtwSimilarity"] is not None and reference["durationRatio"]:
        # Tolérance pédagogique de ±10 % sur la vitesse globale par rapport au natif
        ratio_gap = max(0.0, abs(math.log(max(0.2, reference["durationRatio"]))) - 0.10)
        duration_score = math.exp(-ratio_gap * 1.15)
        rhythm = (0.55 * duration_score + 0.45 * reference["dtwSimilarity"]) * 100.0
        rhythm -= pause_penalty
    else:
        baseline = SYLLABLE_RATE_BASELINE.get(language, 4.5)
        rhythm = math.exp(-abs(articulation_rate - baseline) / baseline * 1.5) * 100.0
        rhythm -= pause_penalty

    rhythm = _clamp(rhythm)

    if no_voice_detected:
        overall = (
            float(lexical["score"]) * 0.5
            if lexical.get("available") and lexical.get("score") is not None
            else 0.0
        )
    elif lexical.get("available") and lexical.get("score") is not None:
        lexical_score = float(lexical["score"])
        if rhythm_reliable:
            overall = lexical_score * 0.40 + articulation * 0.30 + rhythm * 0.30
        else:
            overall = articulation * 0.55 + lexical_score * 0.45
    else:
        if rhythm_reliable:
            overall = articulation * 0.55 + rhythm * 0.45
        else:
            overall = articulation

    advice = _build_advice(
        described_primary=described_primary,
        target_ipa=target_ipa,
        nasality=nasality,
        r_analysis=r_analysis,
        reference=reference,
        rhythm=rhythm,
        rhythm_reliable=rhythm_reliable,
        lexical=lexical,
        language=language,
        articulation_rate=articulation_rate,
        pauses=pauses,
    )

    coach = _build_coach_feedback(
        language=language,
        target_text=target_text,
        target_word=target_word,
        target_ipa=target_ipa,
        overall=round(_clamp(overall), 1),
        articulation_score=round(articulation, 1),
        rhythm_score=round(rhythm, 1),
        rhythm_reliable=rhythm_reliable,
        no_voice_detected=no_voice_detected,
        described_primary=described_primary,
        nasality=nasality,
        r_analysis=r_analysis,
        reference=reference,
        lexical=lexical,
        pauses=pauses,
        audio_quality=audio_quality,
        advice=advice,
        f0_range_st=f0_range,
        articulation_rate=articulation_rate,
        native_language=native_language,
        learner_contour=learner_contour,
        reference_contour=reference_contour,
        learner_f0_range_st=_f0_range_st(frames, speech_start, speech_end),
        reference_f0_range_st=reference_f0_range,
        pause_places=pause_locations(pause_spans, speech_start, speech_end, target_text),
    )

    return {
        "ok": True,
        "service": "wonderword-phonetics",
        "version": __version__,
        "language": language,
        "target": {
            "text": target_text,
            "word": target_word,
            "ipa": target_ipa,
            "vowels": requested_targets,
        },
        "duration": round(sound.duration, 2),
        "audioQuality": audio_quality,
        "speech": {
            "start": round(speech_start, 3),
            "end": round(speech_end, 3),
            "speechDuration": round(speech_duration, 3),
            "pauseCount": len(pauses),
            "longestPauseMs": round(max(pauses) * 1000.0) if pauses else 0,
        },
        "prosody": {
            "f0Mean": round(f0_mean, 1),
            "f0Min": round(f0_min, 1),
            "f0Max": round(f0_max, 1),
            "f0RangeSt": round(f0_range, 1),
            "intensityMean": round(float(np.mean(levels)), 1) if levels else 0.0,
            "syllables": syllables,
            "articulationRate": round(articulation_rate, 2),
        },
        "reference": reference,
        "vowels": described_nuclei,
        "vowel": described_primary,
        "consonant": {"r": r_analysis},
        "nasality": nasality,
        "axes": {
            "lexical": lexical,
            "articulation": {
                "score": round(articulation, 1),
                "detail": _articulation_detail(described_primary, r_analysis, nasality),
            },
            "rhythm": {
                "score": round(rhythm, 1),
                "reliable": rhythm_reliable,
                "detail": _rhythm_detail(
                    reference, articulation_rate, pauses, language, short_clip
                ),
            },
        },
        "overall": round(_clamp(overall), 1),
        "advice": advice,
        "coach": coach,
        "tracks": _frames_track(frames, speech_start, speech_end),
    }


def _articulation_detail(
    primary: dict[str, Any] | None,
    r_analysis: dict[str, Any] | None,
    nasality: dict[str, Any] | None,
) -> str:
    if not primary:
        return "Aucune voyelle stable détectée : rapprochez le micro et parlez un peu plus fort."
    target_base = base_vowel(primary["target"]) if primary.get("target") else None
    if primary.get("target") and primary.get("match"):
        if primary["detected"] == target_base:
            parts = [
                f"Voyelle mesurée : /{primary['detected']}/ (F1 {primary['f1']:.0f} Hz, "
                f"F2 {primary['f2']:.0f} Hz) — conforme à la cible /{primary['target']}/."
            ]
        else:
            parts = [
                f"Voyelle proche de la cible /{primary['target']}/ "
                f"(nuance /{primary['detected']}/, F1 {primary['f1']:.0f} Hz, F2 {primary['f2']:.0f} Hz)."
            ]
    else:
        parts = [
            f"Voyelle mesurée : /{primary['detected']}/ (F1 {primary['f1']:.0f} Hz, "
            f"F2 {primary['f2']:.0f} Hz)."
        ]
        if primary.get("target"):
            parts.append(f"La cible était /{primary['target']}/.")
    if r_analysis and r_analysis["verdict"] != "insufficient":
        verdict = {
            "uvular_like": "fricative uvulaire probable",
            "alveolar_like": "réalisation alvéolaire probable",
            "unclear": "réalisation ambiguë",
        }[r_analysis["verdict"]]
        parts.append(f"/ʁ/ : {verdict}.")
    if nasality and nasality["targetNasal"]:
        nasal_verdict = {
            "presente": "présente.",
            "insuffisante": "insuffisante.",
            "inconclusive": "non concluante (largeur de F1 indisponible).",
        }
        key = {
            "nasal_like": "presente",
            "oral_like": "insuffisante",
        }.get(nasality["verdict"], "inconclusive")
        parts.append(f"Nasalité {nasal_verdict[key]}")
    return " ".join(parts)


def _rhythm_detail(
    reference: dict[str, Any],
    articulation_rate: float,
    pauses: list[float],
    language: str,
    short_clip: bool = False,
) -> str:
    if articulation_rate <= 0:
        return (
            "Signal vocal insuffisant : aucune syllabe voisée n'a pu être alignée. "
            "Vérifiez votre microphone et parlez clairement."
        )
    if short_clip:
        base = (
            "Extrait trop court pour un débit fiable (moins de 0,9 s ou une seule "
            "syllabe) : le rythme n'est pas noté."
        )
    elif reference.get("available") and reference.get("durationRatio") is not None:
        ratio = float(reference["durationRatio"])
        rate = float(reference.get("rate") or 1.0)
        tempo_note = (
            f" (modèle écouté à {rate:g}×)".replace(".", ",") if abs(rate - 1.0) > 0.01 else ""
        )
        if abs(1.0 - ratio) < 0.04:
            base = f"Durée très proche de la référence{tempo_note} ({ratio:.2f}×)."
        else:
            comparison = "plus lent" if ratio > 1.0 else "plus rapide"
            base = (
                f"Durée {abs(1.0 - ratio) * 100:.0f}% {comparison} que la référence{tempo_note} "
                f"({ratio:.2f}×)."
            )
    else:
        baseline = SYLLABLE_RATE_BASELINE.get(language, 4.5)
        base = (
            f"Débit articulatoire {articulation_rate:.1f} syllabes/s "
            f"(repère {baseline:.1f})."
        )
    if pauses:
        base += f" {len(pauses)} pause(s), la plus longue {max(pauses) * 1000:.0f} ms."
    else:
        base += " Aucune pause longue détectée."
    return base


def _build_advice(
    *,
    described_primary: dict[str, Any] | None,
    target_ipa: str,
    nasality: dict[str, Any] | None,
    r_analysis: dict[str, Any] | None,
    reference: dict[str, Any],
    rhythm: float,
    rhythm_reliable: bool,
    lexical: dict[str, Any],
    language: str,
    articulation_rate: float,
    pauses: list[float],
) -> list[str]:
    advice: list[str] = []

    if described_primary and described_primary.get("target"):
        if described_primary.get("match"):
            advice.append(
                f"La voyelle cible /{described_primary['target']}/ est bien réalisée "
                f"(F2 = {described_primary['f2']:.0f} Hz)."
            )
        else:
            advice.append(
                f"La voyelle mesurée (/{described_primary['detected']}/, F2 = "
                f"{described_primary['f2']:.0f} Hz) s'éloigne de /{described_primary['target']}/. "
                "Travaillez la position de la langue et l'arrondissement des lèvres."
            )

    if r_analysis and r_analysis["verdict"] == "alveolar_like":
        advice.append(
            "La consonne /ʁ/ semble alvéolaire (comme la « r » espagnole). "
            "Cherchez une friction plus postérieure, au niveau de la luette."
        )
    elif r_analysis and r_analysis["verdict"] == "uvular_like":
        advice.append("La friction uvulaire de /ʁ/ est perceptible : gardez ce point d'articulation.")

    if nasality and nasality["targetNasal"] and nasality["verdict"] == "oral_like":
        advice.append(
            "Indice de nasalité faible (largeur de F1 étroite) : laissez passer l'air par le nez "
            "et abaissez légèrement le voile du palais."
        )

    if reference.get("tempoProfile"):
        profile = reference["tempoProfile"]
        slowest = max(range(len(profile)), key=lambda index: profile[index])
        if profile[slowest] >= 1.18:
            advice.append(
                f"Le rythme ralentit dans le {(slowest + 1)}e tiers de l'énoncé "
                f"({profile[slowest]:.2f}×). Enchaînez sans reprendre votre souffle."
            )
    if pauses:
        advice.append(
            f"Une pause de {max(pauses) * 1000:.0f} ms coupe la phrase : gardez un seul "
            "souffle pour les groupes de sens."
        )

    if described_primary is None:
        advice.append(
            "Signal vocal trop faible ou inaudible : vérifiez le microphone sélectionné "
            "dans votre navigateur et parlez à distance normale (15–25 cm)."
        )
        return advice

    if not lexical.get("available"):
        if lexical.get("status") == "not_configured":
            advice.append(
                "La reconnaissance lexicale automatique n'est pas configurée : "
                "l'évaluation porte sur le timbre vocalique et le rythme DTW."
            )
    elif lexical.get("score") is not None:
        if float(lexical["score"]) < 80:
            advice.append(
                f"La transcription automatique retrouve {lexical['score']:.0f}% des mots cibles. "
                "Articulez nettement chaque syllabe et les consonnes finales prononcées."
            )
        elif float(lexical["score"]) >= 92:
            advice.append(
                f"Excellente intelligibilité lexicale ({lexical['score']:.0f}% des mots reconnus)."
            )

    if rhythm < 55 and not pauses and rhythm_reliable:
        advice.append(
            "Le débit est éloigné du repère de la langue : essayez de caler votre phrase "
            "sur la durée de la référence."
        )

    if not advice:
        advice.append("Production stable : continuez à comparer votre courbe avec la référence.")

    return advice[:5]


def _describe_duration_ratio(ratio: Any, reliable: bool) -> str:
    if not reliable or not isinstance(ratio, (int, float)) or ratio <= 0:
        return "non évaluée"
    if ratio > 1.20:
        return f"plus lent que le modèle ({round((ratio - 1) * 100)} % de temps en plus)"
    if ratio < 0.80:
        return f"plus rapide que le modèle ({round((1 - ratio) * 100)} % de temps en moins)"
    return "proche du modèle"


def _describe_tempo_profile(profile: Any) -> list[str] | None:
    if not isinstance(profile, list) or len(profile) != 3:
        return None
    names = ["début", "milieu", "fin"]
    out: list[str] = []
    for name, value in zip(names, profile):
        if not isinstance(value, (int, float)):
            continue
        if value >= 1.18:
            out.append(f"{name} : ralenti")
        elif value <= 0.85:
            out.append(f"{name} : accéléré")
    return out or ["régulier du début à la fin"]


def _describe_pitch_range(learner: float, reference: float) -> str | None:
    if learner <= 0 or reference <= 0:
        return None
    if learner < reference * 0.6:
        return "mélodie nettement plus plate que le modèle"
    if learner > reference * 1.6:
        return "mélodie nettement plus ample que le modèle"
    return "relief mélodique comparable au modèle"


def _phoneme_physical_tip(target: str | None, detected: str | None) -> str | None:
    if not target:
        return None
    t = base_vowel(target)
    if "\u0303" in target or "~" in target:
        return (
            f"Pour la voyelle nasale /{target}/, laissez vibrer l'air dans le nez en gardant "
            "la bouche détendue, sans refermer la fin sur un « n » ou un « m »."
        )
    if t == "y":
        return (
            "Pour le son /y/ (« tu », « lune »), placez la langue en avant comme pour un « i », "
            "puis projetez et arrondissez franchement les lèvres vers l'avant."
        )
    if t in {"ø", "œ"}:
        return (
            f"Pour /{target}/ (« bleu », « schön »), gardez la langue vers l'avant comme sur « é / è » "
            "tout en arrondissant les lèvres sans reculer la mâchoire."
        )
    if t == "u":
        return (
            "Pour le son /u/ (« tout », « roue »), reculez bien la langue vers le fond du palais "
            "et resserrez les lèvres en petit cercle."
        )
    if t in {"e", "ɛ"} and detected and detected != t:
        return (
            "Pour distinguer /e/ (« fée ») de /ɛ/ (« fait »), contrôlez l'ouverture de la mâchoire : "
            "plus fermée et souriante sur /e/, plus ouverte sur /ɛ/."
        )
    return None


def _build_deterministic_coach(
    *,
    language: str,
    target_word: str,
    target_ipa: str,
    overall: float,
    articulation_score: float,
    rhythm_score: float,
    rhythm_reliable: bool,
    no_voice_detected: bool,
    described_primary: dict[str, Any] | None,
    r_analysis: dict[str, Any] | None,
    nasality: dict[str, Any] | None,
    reference: dict[str, Any],
    lexical: dict[str, Any],
    pauses: list[float],
    audio_quality: dict[str, Any],
    advice: list[str],
    f0_range_st: float = 0.0,
    learner_contour: str | None = None,
    reference_contour: str | None = None,
    pause_places: list[str] | None = None,
) -> dict[str, Any]:
    """Warm, concrete plain-language coaching built directly from Praat + ASR measurements."""

    if no_voice_detected:
        return {
            "available": True,
            "provider": "praat",
            "summary": (
                "Votre microphone n'a pas capté de voix exploitable sur cet essai. "
                "Vérifiez que le bon micro est sélectionné dans votre navigateur, rapprochez-vous "
                "légèrement (15 à 25 cm) et relancez l'enregistrement sur un ton naturel."
            ),
            "tips": advice[:3],
            "exercise": "Faites un essai court sur les 3 premiers mots de la phrase en vérifiant que la jauge verte bouge.",
        }

    parts: list[str] = []
    tips: list[str] = []
    lex_score = lexical.get("score")
    words_diff = lexical.get("words") or []
    missed = [w["word"] for w in words_diff if w.get("status") != "matched"]
    sim_pct = (
        round(float(reference["dtwSimilarity"]) * 100)
        if isinstance(reference.get("dtwSimilarity"), (int, float))
        else None
    )

    if overall >= 82:
        parts.append(
            "Très belle prise : votre prononciation est fluide, naturelle et immédiatement compréhensible."
        )
    elif overall >= 68:
        parts.append(
            "Bon essai : la phrase passe clairement et votre articulation générale tient bien la route."
        )
    else:
        parts.append(
            "Bon point de départ : on dispose maintenant de repères précis pour gagner rapidement en aisance."
        )

    if lexical.get("available") and lex_score is not None:
        if float(lex_score) >= 92:
            parts.append("Quasi tous les mots cibles ont été reconnus nettement.")
        elif missed:
            sample = ", ".join(f"« {w} »" for w in missed[:3])
            parts.append(
                f"Au prochain essai, concentrez-vous surtout sur la netteté de {sample}."
            )
            tips.append(
                f"Détachez clairement chaque syllabe sur {sample} avant d'enchaîner le reste de la phrase."
            )

    if described_primary and described_primary.get("target"):
        if described_primary.get("match"):
            parts.append(
                f"La voyelle clé /{described_primary['target']}/ est bien placée et stable."
            )
        else:
            parts.append(
                f"Sur le son /{described_primary['target']}/, votre timbre glisse légèrement vers "
                f"/{described_primary['detected']}/."
            )
            phys = _phoneme_physical_tip(
                described_primary.get("target"), described_primary.get("detected")
            )
            if phys:
                tips.append(phys)

    if r_analysis and r_analysis.get("verdict") == "alveolar_like":
        tips.append(
            "Pour le /ʁ/ français, gardez la pointe de la langue posée derrière les dents du bas "
            "et laissez passer un souffle doux au fond de la gorge, sans faire vibrer l'avant de la langue."
        )
    elif r_analysis and r_analysis.get("verdict") == "uvular_like":
        parts.append("Le /ʁ/ garde un placement postérieur naturel.")

    if nasality and nasality.get("targetNasal") and nasality.get("verdict") == "oral_like":
        tips.append(
            "Accentuez légèrement la résonance nasale sur la voyelle cible en gardant le souffle continu jusqu'au bout."
        )

    if rhythm_reliable and reference.get("durationRatio"):
        ratio = float(reference["durationRatio"])
        if ratio > 1.20:
            parts.append("Votre cadence est un peu plus lente que le modèle : enchaînez les groupes de mots d'un seul souffle.")
            tips.append(
                "Reliez les mots par groupes de 3 ou 4 sans couper entre l'article et le nom pour gagner en fluidité."
            )
        elif ratio < 0.80:
            parts.append("Vous allez légèrement plus vite que le modèle : prenez une fraction de seconde de plus sur chaque voyelle.")
            tips.append(
                "Posez légèrement les syllabes accentuées en fin de groupe de souffle pour éviter de manger les finales."
            )
        elif not pauses and (sim_pct is None or sim_pct >= 75):
            parts.append("Votre rythme et votre phrasé suivent fidèlement la voix de référence.")

    if pause_places:
        tips.append(
            f"Une coupure s'entend {pause_places[0]} : reliez ce mot au suivant d'un seul souffle."
        )
    elif pauses:
        tips.append(
            f"Une coupure d'environ {round(max(pauses) * 1000)} ms interrompt la phrase : essayez de la dire en un seul souffle fluide."
        )

    if (
        learner_contour
        and reference_contour
        and learner_contour != reference_contour
        and reference_contour in {"montante", "descendante"}
    ):
        direction = "monter" if reference_contour == "montante" else "descendre"
        tips.append(
            f"Sur la fin de la phrase, le modèle fait {direction} la voix alors que la vôtre est "
            f"{learner_contour} : imitez ce mouvement sur le dernier mot."
        )
    elif f0_range_st > 0 and f0_range_st < 3.2:
        tips.append(
            "Osez un peu plus de relief mélodique : montez légèrement en fin de membre de phrase et redescendez franchement sur le dernier mot."
        )

    if audio_quality.get("status") in {"noisy", "clipped"}:
        tips.append(f"Côté micro : {audio_quality['label'].lower()}.")

    if not tips:
        tips = [
            "Gardez cette aisance et cherchez à caler l'intonation montante/descendante exactement sur la courbe verte du modèle.",
            "Testez un essai supplémentaire en visant un score supérieur dans votre historique de progression.",
        ]

    lang_label = "en allemand" if language == "de" else "en français"
    if missed:
        exercise = (
            f"Prononcez lentement 2 fois la séquence contenant « {missed[0]} » en exagérant "
            "l'articulation, puis relancez la phrase entière à vitesse naturelle."
        )
    elif described_primary and described_primary.get("target") and not described_primary.get("match"):
        exercise = (
            f"Tenez 2 secondes la voyelle /{described_primary['target']}/ puis répétez 3 fois "
            f"« {target_word or 'le mot cible'} » avant de refaire toute la phrase {lang_label}."
        )
    elif target_word and target_ipa:
        exercise = (
            f"Réécoutez une fois le modèle, répétez « {target_word} » ({target_ipa}) deux fois à voix claire, "
            f"puis enchaînez la phrase complète {lang_label} d'un seul souffle."
        )
    else:
        exercise = "Réécoutez le modèle une fois à 0.75x puis relancez votre essai à 1.0x dans un seul souffle."

    return {
        "available": True,
        "provider": "praat",
        "summary": " ".join(parts),
        "tips": tips[:3],
        "exercise": exercise,
    }


def _build_coach_feedback(
    *,
    language: str,
    target_text: str,
    target_word: str,
    target_ipa: str,
    overall: float,
    articulation_score: float,
    rhythm_score: float,
    rhythm_reliable: bool,
    no_voice_detected: bool,
    described_primary: dict[str, Any] | None,
    nasality: dict[str, Any] | None,
    r_analysis: dict[str, Any] | None,
    reference: dict[str, Any],
    lexical: dict[str, Any],
    pauses: list[float],
    audio_quality: dict[str, Any],
    advice: list[str],
    f0_range_st: float = 0.0,
    articulation_rate: float = 0.0,
    native_language: str = "",
    learner_contour: str | None = None,
    reference_contour: str | None = None,
    learner_f0_range_st: float = 0.0,
    reference_f0_range_st: float = 0.0,
    pause_places: list[str] | None = None,
) -> dict[str, Any]:
    """Translate Praat & ASR measurements into encouraging, actionable coaching via Gemini."""

    fallback = _build_deterministic_coach(
        language=language,
        target_word=target_word,
        target_ipa=target_ipa,
        overall=overall,
        articulation_score=articulation_score,
        rhythm_score=rhythm_score,
        rhythm_reliable=rhythm_reliable,
        no_voice_detected=no_voice_detected,
        described_primary=described_primary,
        r_analysis=r_analysis,
        nasality=nasality,
        reference=reference,
        lexical=lexical,
        pauses=pauses,
        audio_quality=audio_quality,
        advice=advice,
        f0_range_st=f0_range_st,
        learner_contour=learner_contour,
        reference_contour=reference_contour,
        pause_places=pause_places or [],
    )

    api_key = os.environ.get("GEMINI_API_KEY", "").strip()
    if no_voice_detected or not api_key:
        return fallback

    words_diff = lexical.get("words") or []
    missed_words = [
        f"{w['word']} (entendu: {w['heard']})" if w.get("heard") else w["word"]
        for w in words_diff
        if w.get("status") != "matched"
    ][:6]

    facts = {
        "langue_etudiee": _GEMINI_LANG_NAMES.get(language, "français"),
        "phrase_cible": target_text,
        "mot_focal": target_word,
        "ipa_cible": target_ipa,
        "transcription_reconnue": lexical.get("text"),
        "score_lexical_sur_100": lexical.get("score"),
        "mots_manques_ou_differents": missed_words,
        "score_global_sur_100": overall,
        "score_articulation_sur_100": articulation_score,
        "score_rythme_sur_100": rhythm_score if rhythm_reliable else None,
        "similarite_acoustique_pct": (
            round(float(reference["dtwSimilarity"]) * 100)
            if isinstance(reference.get("dtwSimilarity"), (int, float))
            else None
        ),
        "voyelle_mesuree": (
            {
                "dans_le_mot": target_word or None,
                "detectee": described_primary.get("detected"),
                "cible": described_primary.get("target"),
                "conforme": described_primary.get("match"),
                "repere_articulatoire": _phoneme_physical_tip(
                    described_primary.get("target"), described_primary.get("detected")
                ),
            }
            if described_primary
            else None
        ),
        "r_francais": (
            {
                "uvular_like": "r du fond de la gorge, correct",
                "alveolar_like": "r probablement roulé avec la pointe de la langue (indice, pas certitude)",
            }.get(str(r_analysis.get("verdict")))
            if r_analysis
            else None
        ),
        "nasalite_voyelle_cible": (
            nasality.get("verdict")
            if nasality and nasality.get("targetNasal")
            else None
        ),
        "vitesse": _describe_duration_ratio(reference.get("durationRatio"), rhythm_reliable),
        "vitesse_par_tiers_de_phrase": _describe_tempo_profile(reference.get("tempoProfile")),
        "intonation_finale": {
            "apprenant": learner_contour,
            "modele": reference_contour,
        },
        "relief_melodique": _describe_pitch_range(learner_f0_range_st, reference_f0_range_st),
        "pauses_longues": pause_places or [],
        "qualite_micro": audio_quality.get("label"),
    }

    native_name = _GEMINI_LANG_NAMES.get(native_language)
    l1_rule = (
        f"6. La langue maternelle de l'apprenant est le {native_name} : quand une erreur mesurée "
        "correspond à une interférence typique de cette langue, nomme-la en une demi-phrase "
        "(ex. « comme en espagnol, le /y/ glisse vers /u/ ») et donne le geste qui la corrige.\n"
        if native_name and native_language != language
        else ""
    )

    prompt = (
        "Tu es un professeur de phonétique corrective. Ton retour doit permettre à l'apprenant de "
        "faire MIEUX dès l'essai suivant : il lit ton texte, puis il réenregistre la même phrase.\n"
        "Tu disposes uniquement des mesures ci-dessous (analyse acoustique et transcription "
        "automatique de ce qu'il a dit).\n\n"
        "Règles :\n"
        "1. Choisis UNE priorité : le défaut mesuré qui coûte le plus à la compréhension, dans cet "
        "ordre : mots manqués ou déformés > voyelle cible non conforme > r > nasale > pauses > "
        "vitesse > intonation. Le résumé l'annonce clairement.\n"
        "2. Chaque conseil s'appuie sur une mesure fournie et cite le mot concerné de la phrase "
        "entre « ». Interdit : conseils génériques (« entraînez-vous », « écoutez bien », "
        "« soyez confiant »), erreurs absentes des données, jargon (MFCC, DTW, Hz, formant, F0, "
        "Praat, score).\n"
        "3. Un conseil = un geste physique observable (langue, lèvres, mâchoire, souffle, "
        "enchaînement) ou un repère d'écoute précis. 30 mots maximum par conseil.\n"
        "4. Si une valeur est absente (null) ou si la vitesse est « non évaluée », n'en parle pas. "
        "Si la voyelle mesurée est conforme, n'en fais pas un conseil. Tu ne vois que cet essai : "
        "ne mentionne jamais d'essai précédent.\n"
        "5. Si la prise est déjà très bonne (score global >= 82 et aucun mot manqué), dis-le en une "
        "phrase et propose un seul raffinement (liaison, enchaînement, intonation finale).\n"
        f"{l1_rule}"
        "Réponds uniquement en JSON valide avec exactement ces 3 clés :\n"
        '{"summary": "2 ou 3 phrases : ce qui est réussi (concret), puis la priorité unique.", '
        '"tips": ["2 ou 3 conseils, le premier sur la priorité"], '
        '"exercise": "Un exercice de 10 à 15 secondes sur un mot ou un groupe de mots de cette '
        'phrase, en étapes numérotées (1. … 2. … 3. …)."}\n\n'
        f"Mesures :\n{json.dumps(facts, ensure_ascii=False)}"
    )

    try:
        raw_text, _ = _call_gemini_generate(
            api_key,
            [{"role": "user", "parts": [{"text": prompt}]}],
            temperature=0.3,
            max_output_tokens=1600,
            response_mime_type="application/json",
            timeout=14,
            budget_seconds=16.0,
        )
        # Tolerate code fences or a sentence around the JSON object.
        start, end = raw_text.find("{"), raw_text.rfind("}")
        if start < 0 or end <= start:
            raise ValueError("réponse sans objet JSON")
        parsed = json.loads(raw_text[start : end + 1])
        summary = str(parsed.get("summary") or "").strip()
        tips_raw = parsed.get("tips")
        tips = (
            [str(t).strip() for t in tips_raw if str(t).strip()][:3]
            if isinstance(tips_raw, list)
            else []
        )
        exercise = str(parsed.get("exercise") or "").strip()
        if summary:
            return {
                "available": True,
                "provider": "gemini",
                "summary": summary,
                "tips": tips or fallback["tips"],
                "exercise": exercise or fallback["exercise"],
            }
    except Exception as error:
        logger.warning("Gemini coach feedback failed (using Praat fallback): %s", error)
        # Short technical reason, kept out of the UI, to diagnose from the API.
        return {**fallback, "fallbackReason": str(error)[:160]}

    return fallback
