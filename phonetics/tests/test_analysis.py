"""Offline regression tests for the acoustic pipeline.

Run from the repository root:

    .venv-phonetics/Scripts/python.exe -m unittest discover -s phonetics/tests -v

The signals are synthetic vowel-like resonators, so the tests verify the
pipeline's internal coherence (classification, DTW ordering, short-clip guard)
rather than absolute phonetic accuracy.
"""

from __future__ import annotations

import io
import math
import os
import shutil
import sys
import tempfile
import unittest
import wave
from pathlib import Path

import numpy as np

# Offline and deterministic: never call Gemini (ASR / coach) from the test suite,
# even inside a container where GEMINI_API_KEY is configured.
os.environ.pop("GEMINI_API_KEY", None)

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.analysis import (  # noqa: E402
    AudioDecodeError,
    Frame,
    Nucleus,
    _count_ipa_syllables,
    _expected_nucleus_index,
    analyze_shadowing,
    compute_word_alignment,
    describe_nasality,
    describe_r,
    dtw_cosine,
    extract_frames,
    load_sound,
    speech_segments,
    speech_threshold,
    synthesize_reference,
    word_error_rate,
)

SAMPLE_RATE = 16000


def resonator(source: np.ndarray, frequency: float, bandwidth: float) -> np.ndarray:
    radius = math.exp(-math.pi * bandwidth / SAMPLE_RATE)
    theta = 2 * math.pi * frequency / SAMPLE_RATE
    a1, a2 = 2 * radius * math.cos(theta), -radius * radius
    output = np.zeros_like(source)
    for index in range(2, source.size):
        output[index] = source[index] + a1 * output[index - 1] + a2 * output[index - 2]
    return output


def vowel(
    f1: float,
    f2: float,
    f3: float = 2500.0,
    *,
    duration: float = 0.55,
    f0: float = 125.0,
    bandwidth1: float = 90.0,
) -> np.ndarray:
    total = int(SAMPLE_RATE * (0.12 + duration + 0.18))
    source = np.zeros(total)
    source[:: int(SAMPLE_RATE / f0)] = 1.0
    source += 0.02 * np.random.default_rng(7).standard_normal(total)
    signal = (
        resonator(source, f1, bandwidth1)
        + 0.7 * resonator(source, f2, 120)
        + 0.35 * resonator(source, f3, 160)
    )
    envelope = np.zeros(total)
    start = int(SAMPLE_RATE * 0.12)
    end = int(SAMPLE_RATE * (0.12 + duration))
    ramp = int(SAMPLE_RATE * 0.03)
    envelope[start : start + ramp] = np.linspace(0, 1, ramp)
    envelope[start + ramp : end - ramp] = 1.0
    envelope[end - ramp : end] = np.linspace(1, 0, ramp)
    signal *= envelope
    return 0.7 * signal / (np.max(np.abs(signal)) or 1.0)


def wav_bytes(signal: np.ndarray) -> bytes:
    pcm = (np.clip(signal, -1, 1) * 32767).astype(np.int16)
    buffer = io.BytesIO()
    with wave.open(buffer, "wb") as handle:
        handle.setnchannels(1)
        handle.setsampwidth(2)
        handle.setframerate(SAMPLE_RATE)
        handle.writeframes(pcm.tobytes())
    return buffer.getvalue()


def features(signal: np.ndarray) -> np.ndarray:
    from app.analysis import _mfcc_features

    sound = load_sound(wav_bytes(signal), "test.wav")
    frames = extract_frames(sound)
    threshold = speech_threshold(frames)
    segments = speech_segments(frames, threshold)
    matrix = _mfcc_features(sound, segments[0][0], segments[-1][1])
    assert matrix is not None
    return matrix


class VowelClassificationTests(unittest.TestCase):
    def analyse(self, signal: np.ndarray, ipa: str) -> dict:
        return analyze_shadowing(
            wav_bytes(signal),
            "test.wav",
            target_text="test",
            target_word="test",
            target_ipa=ipa,
            language="fr",
        )

    def test_front_rounded_vowel_matches(self) -> None:
        result = self.analyse(vowel(290, 1900), "ty")
        self.assertEqual(result["vowel"]["detected"], "y")
        self.assertTrue(result["vowel"]["match"])
        self.assertGreater(result["axes"]["articulation"]["score"], 80)

    def test_back_vowel_does_not_match_front_target(self) -> None:
        result = self.analyse(vowel(330, 800), "ty")
        self.assertEqual(result["vowel"]["target"], "y")
        self.assertFalse(result["vowel"]["match"])
        self.assertLess(result["axes"]["articulation"]["score"], 90)

    def test_single_vowel_rhythm_is_not_scored(self) -> None:
        result = self.analyse(vowel(290, 1900), "ty")
        self.assertFalse(result["axes"]["rhythm"]["reliable"])
        self.assertNotIn("débit", " ".join(result["advice"]).lower())
        self.assertEqual(result["overall"], result["axes"]["articulation"]["score"])

    def test_nasal_target_is_reported_separately(self) -> None:
        result = self.analyse(vowel(700, 1200, bandwidth1=280), "tɑ̃")
        self.assertTrue(result["nasality"]["targetNasal"])
        self.assertIn(result["nasality"]["verdict"], {"nasal_like", "oral_like"})
        self.assertNotIn("\u0303", result["vowel"]["detected"])

    def test_english_lax_vowel_has_a_prototype(self) -> None:
        result = analyze_shadowing(
            wav_bytes(vowel(390, 1950)),
            "test.wav",
            target_text="sit",
            target_word="sit",
            target_ipa="sɪt",
            language="en",
        )
        self.assertEqual(result["vowel"]["detected"], "ɪ")
        self.assertTrue(result["vowel"]["match"])

    def test_focal_word_selects_expected_nucleus(self) -> None:
        sentence = np.concatenate([vowel(290, 1900), vowel(750, 1450)])
        result = analyze_shadowing(
            wav_bytes(sentence),
            "test.wav",
            target_text="tu la",
            target_word="la",
            target_ipa="la",
            language="fr",
        )
        self.assertGreaterEqual(len(result["vowels"]), 2)
        self.assertEqual(result["vowel"]["detected"], "a")
        self.assertTrue(result["vowel"]["match"])

    def test_french_inventory_excludes_non_french_vowels(self) -> None:
        # Un formant proche de /ɪ/ anglais (390, 1950) en français doit être classé dans l'inventaire FR (/e/ ou /y/)
        result = analyze_shadowing(
            wav_bytes(vowel(390, 1950)),
            "test.wav",
            target_text="les",
            target_word="les",
            target_ipa="le",
            language="fr",
        )
        self.assertNotIn(result["vowel"]["detected"], {"ɪ", "ɨ", "ʊ", "ʌ", "æ"})

    def test_high_pitched_female_voice_normalizes_formants(self) -> None:
        # Voix féminine (F0=210 Hz, conduit vocal plus court -> formants +13%) sur /y/
        sig = np.concatenate([
            vowel(325, 2140, f3=2890, f0=210.0),
            vowel(470, 1800, f3=2890, f0=205.0),
            vowel(330, 2160, f3=2910, f0=212.0),
        ])
        result = analyze_shadowing(
            wav_bytes(sig),
            "fem.wav",
            target_text="tu veux rue",
            target_word="rue",
            target_ipa="ʁy",
            language="fr",
        )
        self.assertTrue(result["vowel"]["match"])


class ReferenceTests(unittest.TestCase):
    def test_dtw_ranks_identity_above_other_vowel(self) -> None:
        front = features(vowel(290, 1900))
        noisy = features(vowel(290, 1900) + 0.01 * np.random.default_rng(3).standard_normal(vowel(290, 1900).size))
        back = features(vowel(330, 800))
        same = dtw_cosine(front, front)
        close = dtw_cosine(front, noisy)
        different = dtw_cosine(front, back)
        assert same and close and different
        self.assertGreater(1 - same[0], 1 - close[0])
        self.assertGreater(1 - close[0], 1 - different[0])

    def test_reference_enables_rhythm_axis(self) -> None:
        # Two syllables (> 0.9 s of speech): rhythm becomes measurable.  A single
        # vowel is covered by test_short_clip_rhythm_is_not_scored_even_with_a_reference.
        signal = np.concatenate([vowel(290, 1900, duration=0.6), vowel(700, 1300, duration=0.6)])
        stretched = np.interp(
            np.linspace(0, 1, int(signal.size * 1.4)),
            np.linspace(0, 1, signal.size),
            signal,
        )
        result = analyze_shadowing(
            wav_bytes(signal),
            "test.wav",
            target_text="tu as",
            target_word="tu",
            target_ipa="ty",
            language="fr",
            reference_audio=wav_bytes(stretched),
            reference_filename="reference.wav",
        )
        self.assertTrue(result["reference"]["available"])
        self.assertIsNotNone(result["reference"]["dtwSimilarity"])
        self.assertTrue(result["axes"]["rhythm"]["reliable"])
        self.assertGreater(result["reference"]["durationRatio"], 0)


class HelperTests(unittest.TestCase):
    def test_ipa_syllable_count(self) -> None:
        self.assertEqual(_count_ipa_syllables("kʁwaʁ"), 1)
        self.assertEqual(_count_ipa_syllables("sɪt"), 1)
        self.assertEqual(_count_ipa_syllables("sɛʁjøz"), 2)
        self.assertEqual(_count_ipa_syllables("ʃɑ̃"), 1)
        self.assertEqual(_count_ipa_syllables(""), 0)

    def test_word_error_rate(self) -> None:
        self.assertAlmostEqual(word_error_rate("tu la voir", "tu la voir"), 0.0)
        self.assertAlmostEqual(word_error_rate("tu la voir", "tu voir"), 1 / 3)
        self.assertAlmostEqual(word_error_rate("tu", "tu la voir"), 2.0)

    def test_nasality_reports_not_applicable_for_oral_target(self) -> None:
        report = describe_nasality(0.2, 120.0, ["y"])
        self.assertEqual(report["verdict"], "not_applicable")
        self.assertIsNone(report["match"])

    def test_invalid_audio_is_rejected(self) -> None:
        from app.analysis import AudioDecodeError

        with self.assertRaises(AudioDecodeError):
            analyze_shadowing(b"not audio", "broken.wav")

    def test_silence_does_not_hallucinate_syllables_or_r_verdict(self) -> None:
        silence = np.zeros(SAMPLE_RATE * 2, dtype=np.float64)
        result = analyze_shadowing(
            wav_bytes(silence),
            "silence.wav",
            target_text="J'ai de sérieuses raisons de croire que la planète est belle",
            target_word="croire",
            target_ipa="kʁwaʁ",
            language="fr",
        )
        self.assertEqual(result["prosody"]["syllables"], 0)
        self.assertEqual(result["axes"]["articulation"]["score"], 0.0)
        self.assertEqual(result["overall"], 0.0)
        self.assertEqual(result["consonant"]["r"]["verdict"], "insufficient")
        self.assertEqual(result["audioQuality"]["status"], "silent")

    def test_audio_conditioning_strips_50hz_hum_and_preserves_vowel(self) -> None:
        clean = vowel(290, 1900)
        t = np.arange(clean.size) / SAMPLE_RATE
        hummed = 0.75 * clean + 0.22 * np.sin(2 * math.pi * 50.0 * t)
        result = analyze_shadowing(
            wav_bytes(hummed),
            "hummed.wav",
            target_text="tu",
            target_word="tu",
            target_ipa="ty",
            language="fr",
        )
        self.assertTrue(result["audioQuality"]["filtered"])
        self.assertEqual(result["vowel"]["detected"], "y")
        self.assertTrue(result["vowel"]["match"])

    def test_word_alignment_marks_matched_missed_and_substituted(self) -> None:
        aligned = compute_word_alignment("Les hommes de la mer", "les dames de mer")
        statuses = [item["status"] for item in aligned]
        self.assertEqual(statuses, ["matched", "substituted", "matched", "missed", "matched"])
        self.assertEqual(aligned[1]["heard"], "dames")

    def test_coach_feedback_returns_readable_summary_offline(self) -> None:
        result = analyze_shadowing(
            wav_bytes(vowel(290, 1900)),
            "test.wav",
            target_text="tu",
            target_word="tu",
            target_ipa="ty",
            language="fr",
        )
        coach = result["coach"]
        self.assertTrue(coach["available"])
        self.assertTrue(len(coach["summary"]) > 20)
        self.assertTrue(len(coach["exercise"]) > 10)


class SentenceRobustnessTests(unittest.TestCase):
    SENTENCE = (
        "J'ai de sérieuses raisons de croire que la planète d'où venait "
        "le petit prince est l'astéroïde B 612."
    )

    def test_focal_word_is_located_by_syllable_order(self) -> None:
        # « croire » is preceded by 9 written vowel groups out of ~30: with 25
        # detected nuclei the focal vowel sits around index 7, not at the start
        # and not at the most salient nucleus.
        index = _expected_nucleus_index(self.SENTENCE, "croire", 25)
        self.assertIsNotNone(index)
        self.assertGreater(index, 5.5)
        self.assertLess(index, 9.5)
        self.assertIsNone(_expected_nucleus_index(self.SENTENCE, "absent", 25))

    def test_r_in_a_sentence_ignores_fricatives_of_other_words(self) -> None:
        def frame(t: float, voiced: bool, centroid: float) -> Frame:
            return Frame(t, 120.0 if voiced else 0.0, 60.0, 0, 0, 0, 0, 0.05, centroid)

        focal = Nucleus(1.00, 1.12, 700, 1300, 2500, 90, 120, 65, 12)
        # Hissing /s z/ elsewhere in the sentence, voiced low-centroid /ʁ/ around the focal vowel.
        far = [frame(0.2 + 0.01 * i, False, 5200.0) for i in range(30)]
        near = [frame(0.83 + 0.01 * i, True, 1500.0) for i in range(12)]
        nuclei = [Nucleus(0.5, 0.6, 500, 1500, 2500, 90, 120, 65, 10), focal]

        sentence = describe_r(far + near, nuclei, 40.0, "kʁwaʁ", focal=focal, sentence=True)
        whole = describe_r(far + near, nuclei, 40.0, "kʁwaʁ", focal=focal, sentence=False)
        self.assertEqual(sentence["verdict"], "uvular_like")
        self.assertEqual(whole["verdict"], "alveolar_like")

    def test_devoiced_uvular_r_after_k_is_not_called_alveolar(self) -> None:
        # « croire » : /ʁ/ after /k/ is a voiceless [χ] around 2.7 kHz in native speech.
        focal = Nucleus(1.00, 1.12, 750, 1250, 2500, 90, 120, 65, 12)
        frames = [
            Frame(0.85 + 0.01 * i, 0.0, 60.0, 0, 0, 0, 0, 0.30, 2700.0) for i in range(12)
        ]
        result = describe_r(frames, [focal], 40.0, "kʁwaʁ", focal=focal, sentence=False)
        self.assertEqual(result["verdict"], "uvular_like")

    def test_short_clip_rhythm_is_not_scored_even_with_a_reference(self) -> None:
        signal = vowel(290, 1900)
        result = analyze_shadowing(
            wav_bytes(signal),
            "test.wav",
            target_text="tu",
            target_word="tu",
            target_ipa="ty",
            language="fr",
            reference_audio=wav_bytes(signal),
        )
        self.assertTrue(result["reference"]["available"])
        self.assertFalse(result["axes"]["rhythm"]["reliable"])
        self.assertEqual(result["reference"]["tempoProfile"], [])
        self.assertIn("pas noté", result["axes"]["rhythm"]["detail"])

    def test_duration_ratio_follows_the_listening_tempo(self) -> None:
        signal = vowel(290, 1900)
        common = dict(
            target_text="tu",
            target_word="tu",
            target_ipa="ty",
            language="fr",
            reference_audio=wav_bytes(signal),
        )
        native = analyze_shadowing(wav_bytes(signal), "a.wav", **common)
        slowed = analyze_shadowing(wav_bytes(signal), "b.wav", reference_rate=0.75, **common)
        self.assertAlmostEqual(native["reference"]["durationRatio"], 1.0, delta=0.05)
        # Same production, model heard at 0.75x: the learner is now 25 % faster than the model.
        self.assertAlmostEqual(slowed["reference"]["durationRatio"], 0.75, delta=0.05)
        self.assertEqual(slowed["reference"]["rate"], 0.75)

    def test_overlong_recording_is_rejected(self) -> None:
        silence = np.zeros(16000 * 46)
        with self.assertRaises(AudioDecodeError):
            analyze_shadowing(wav_bytes(silence), "long.wav", target_text="tu", language="fr")

    @unittest.skipUnless(shutil.which("espeak-ng"), "espeak-ng not installed")
    def test_reference_text_starting_with_a_dash_is_synthesized(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            destination = os.path.join(tmp, "ref.wav")
            self.assertTrue(synthesize_reference("--help — Bonjour", "fr", destination))
            self.assertGreater(os.path.getsize(destination), 8000)

    def test_calibrate_dtw_similarity_fair_cross_speaker_range(self) -> None:
        from app.analysis import calibrate_dtw_similarity

        self.assertEqual(calibrate_dtw_similarity(0.0, multi_syllable=True), 1.0)
        self.assertEqual(calibrate_dtw_similarity(1.0, multi_syllable=True), 0.0)
        # Native speaker vs studio TTS (typical passband-CMS distance ~0.25–0.30) -> >= 82 %
        native_like = calibrate_dtw_similarity(0.28, multi_syllable=True)
        unrelated = calibrate_dtw_similarity(0.68, multi_syllable=True)
        self.assertGreaterEqual(native_like, 0.82)
        self.assertLessEqual(unrelated, 0.32)
        self.assertGreater(native_like - unrelated, 0.50)

    def test_word_alignment_handles_hyphens_and_elisions(self) -> None:
        from app.analysis import compute_word_alignment

        aligned = compute_word_alignment(
            "La lune brille au-dessus de l'eau tranquille.",
            "La lombrilla au-dessus de l'eau tranquille",
        )
        by_word = {item["word"]: item for item in aligned}
        self.assertEqual(by_word["au-dessus"]["status"], "matched")
        self.assertEqual(by_word["l'eau"]["status"], "matched")
        self.assertEqual(by_word["tranquille."]["status"], "matched")
        self.assertNotEqual(by_word["lune"]["status"], "matched")
        self.assertEqual(len(aligned), 7)

    def test_final_contour_and_pause_location_for_the_coach(self) -> None:
        from app.analysis import Frame, final_contour, pause_locations

        def frames(f0_start: float, f0_end: float) -> list[Frame]:
            # Flat melody, then the final syllable (last 300 ms) moves to f0_end.
            out = []
            for i in range(100):
                t = i * 0.01
                progress = max(0.0, (i - 70) / 29)
                f0 = f0_start + (f0_end - f0_start) * progress
                out.append(Frame(t, f0, 70.0, 500.0, 1500.0, 2500.0, 80.0, 0.05, 1500.0))
            return out

        self.assertEqual(final_contour(frames(120.0, 170.0), 0.0, 0.99), "montante")
        self.assertEqual(final_contour(frames(170.0, 110.0), 0.0, 0.99), "descendante")
        self.assertEqual(final_contour(frames(140.0, 141.0), 0.0, 0.99), "plate")
        self.assertIsNone(final_contour(frames(140.0, 141.0), 0.0, 0.3))

        places = pause_locations([(1.0, 1.4)], 0.0, 4.0, "Le petit chat dort sur la chaise")
        self.assertEqual(len(places), 1)
        self.assertIn("petit", places[0])
        self.assertIn("400 ms", places[0])

    def test_cross_speaker_phrase_outscores_different_phrase(self) -> None:
        def make_phrase(seq: list[tuple[float, float]], f0: float, scale: float) -> np.ndarray:
            parts = []
            for f1, f2 in seq:
                parts.append(vowel(f1 * scale, f2 * scale, f0=f0, duration=0.35))
                parts.append(np.zeros(int(0.05 * 16000)))
            return np.concatenate(parts)

        seq_a = [(300, 2200), (740, 1300), (300, 1850), (430, 900)]
        seq_b = [(310, 820), (440, 900), (760, 1350), (290, 2300)]

        ref = make_phrase(seq_a, f0=125.0, scale=1.0)
        same_female = make_phrase(seq_a, f0=210.0, scale=1.15)
        diff_female = make_phrase(seq_b, f0=210.0, scale=1.15)

        same_res = analyze_shadowing(
            wav_bytes(same_female),
            "same.wav",
            target_text="la lune pure",
            target_word="lune",
            target_ipa="lyn",
            language="fr",
            reference_audio=wav_bytes(ref),
        )
        diff_res = analyze_shadowing(
            wav_bytes(diff_female),
            "diff.wav",
            target_text="la lune pure",
            target_word="lune",
            target_ipa="lyn",
            language="fr",
            reference_audio=wav_bytes(ref),
        )

        same_sim = same_res["reference"]["dtwSimilarity"]
        diff_sim = diff_res["reference"]["dtwSimilarity"]
        self.assertIsNotNone(same_sim)
        self.assertIsNotNone(diff_sim)
        self.assertGreaterEqual(same_sim, 0.80)
        self.assertGreater(same_sim, diff_sim + 0.15)


if __name__ == "__main__":
    unittest.main()
