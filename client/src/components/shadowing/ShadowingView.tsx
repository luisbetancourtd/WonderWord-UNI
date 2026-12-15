import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  Volume2,
  Mic,
  Play,
  Check,
  Activity,
  Sparkles,
  RotateCcw,
  Square,
  AlertCircle,
  CheckCircle2,
  Edit3,
  RefreshCw,
  Waves,
  TrendingUp,
  Trophy,
  Trash2,
} from 'lucide-react';
import { apiFetch } from '../../lib/api';
import {
  DEFAULT_GEMINI_VOICES,
  createUnlockedAudio,
  fetchNeuralTtsAudio,
  speakWithBrowserTts,
} from '../../lib/tts';
import {
  startRecording,
  maxRecordingMs,
  seriesPath,
  type RecordingHandle,
  type PhoneticsAnalysis,
  type ShadowingLanguage,
} from '../../lib/phonetics';
import { getSavedTtsVoice, saveTtsVoice } from '../../lib/preferences';

interface ShadowingTarget {
  word: string;
  ipa: string;
  sentence: string;
  language: ShadowingLanguage;
  bookTitle?: string;
}

interface ShadowingAttempt {
  id: string;
  timestamp: number;
  overall: number;
  lexical: number | null;
  articulation: number;
  rhythm: number | null;
  similarity: number | null;
  durationSec: number;
  tempo: '0.75x' | '1.0x' | '1.25x';
}

const SHADOWING_HISTORY_KEY = 'wonderword_shadowing_history';
const MAX_ATTEMPTS_PER_SENTENCE = 12;
const MAX_HISTORY_SENTENCES = 30;

function sentenceHistoryKey(target: ShadowingTarget): string {
  return `${target.language}::${target.sentence.trim().replace(/\s+/g, ' ').toLowerCase()}`;
}

function loadShadowingHistory(): Record<string, ShadowingAttempt[]> {
  try {
    const raw = localStorage.getItem(SHADOWING_HISTORY_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object') {
      return parsed as Record<string, ShadowingAttempt[]>;
    }
  } catch {
    // ignore storage errors
  }
  return {};
}

function persistShadowingHistory(data: Record<string, ShadowingAttempt[]>): void {
  try {
    const keys = Object.keys(data);
    const trimmed: Record<string, ShadowingAttempt[]> = {};
    // Conserver les phrases les plus récemment travaillées
    keys
      .sort((a, b) => {
        const lastA = data[a]?.[data[a].length - 1]?.timestamp || 0;
        const lastB = data[b]?.[data[b].length - 1]?.timestamp || 0;
        return lastB - lastA;
      })
      .slice(0, MAX_HISTORY_SENTENCES)
      .forEach((k) => {
        if (Array.isArray(data[k]) && data[k].length > 0) {
          trimmed[k] = data[k].slice(-MAX_ATTEMPTS_PER_SENTENCE);
        }
      });
    localStorage.setItem(SHADOWING_HISTORY_KEY, JSON.stringify(trimmed));
  } catch {
    // ignore storage quota errors
  }
}

function formatAttemptTime(ts: number): string {
  try {
    return new Date(ts).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}

interface LabHealth {
  status: string;
  praat?: boolean;
  espeak?: boolean;
  vosk?: boolean;
  asr?: boolean;
  asrProvider?: 'vosk' | 'gemini' | null;
  version?: string;
}

const SHADOWING_PRESETS: { id: string; label: string; target: ShadowingTarget }[] = [
  {
    id: 'petit-prince',
    label: 'Le Petit Prince · /ʁ/',
    target: {
      word: 'croire',
      ipa: '/kʁwaʁ/',
      sentence:
        "J'ai de sérieuses raisons de croire que la planète d'où venait le petit prince est l'astéroïde B 612.",
      language: 'fr',
      bookTitle: 'Le Petit Prince · Chap. IV',
    },
  },
  {
    id: 'baudelaire',
    label: 'Baudelaire · Liaison /z/',
    target: {
      word: 'hommes',
      ipa: '/ɔm/',
      sentence:
        "Souvent, pour s'amuser, les hommes d'équipage prennent des albatros, vastes oiseaux des mers.",
      language: 'fr',
      bookTitle: "Les Fleurs du Mal · Liaison « les‿hommes » /le.z‿ɔm/",
    },
  },
  {
    id: 'voyelles-y',
    label: 'Voyelles /y/ & /ø/',
    target: {
      word: 'lune',
      ipa: '/lyn/',
      sentence: 'Tu veux voir la lune pure au-dessus des rues bleues.',
      language: 'fr',
      bookTitle: 'Atelier Articulatoire · Voyelles antérieures arrondies',
    },
  },
  {
    id: 'nasales',
    label: 'Nasales /ɑ̃ ɔ̃ ɛ̃/',
    target: {
      word: 'vent',
      ipa: '/vɑ̃/',
      sentence: 'Un bon vin blanc dans le vent profond du matin.',
      language: 'fr',
      bookTitle: 'Atelier Articulatoire · Voyelles nasales',
    },
  },
  {
    id: 'deutsch',
    label: 'Deutsch · /øː yː/',
    target: {
      word: 'schöne',
      ipa: '/ˈʃøːnə/',
      sentence: 'Ich möchte schöne Bücher über Musik und Literatur lesen.',
      language: 'de',
      bookTitle: 'Atelier Deutsch · Umlaute & Prosodie',
    },
  },
];

interface HvptPair {
  id: string;
  title: string;
  language: ShadowingLanguage;
  a: { word: string; ipa: string; hint: string };
  b: { word: string; ipa: string; hint: string };
  explanation: string;
}

const HVPT_PAIRS: HvptPair[] = [
  {
    id: 'tu-tout',
    title: 'Contraste /y/ (u) vs /u/ (ou)',
    language: 'fr',
    a: { word: 'tu', ipa: '/ty/', hint: 'Voyelle antérieure fermée arrondie (F2 élevé)' },
    b: { word: 'tout', ipa: '/tu/', hint: 'Voyelle postérieure fermée arrondie (F2 bas)' },
    explanation:
      'Pour [y] (« tu »), la langue est avancée comme pour [i] (F2 ≈ 1900 Hz) avec les lèvres projetées. Pour [u] (« tout »), la langue recule (F2 ≈ 800 Hz).',
  },
  {
    id: 'rue-roue',
    title: 'Contraste /y/ vs /u/ après /ʁ/',
    language: 'fr',
    a: { word: 'rue', ipa: '/ʁy/', hint: 'Antérieure arrondie [y]' },
    b: { word: 'roue', ipa: '/ʁu/', hint: 'Postérieure arrondie [u]' },
    explanation:
      'Après la consonne uvulaire /ʁ/, maintenir la langue vers l’avant distingue « rue » /ʁy/ de « roue » /ʁu/.',
  },
  {
    id: 'pu-pou',
    title: 'Contraste /y/ vs /u/ après bilabiale',
    language: 'fr',
    a: { word: 'pu', ipa: '/py/', hint: 'Antérieure arrondie [y]' },
    b: { word: 'pou', ipa: '/pu/', hint: 'Postérieure arrondie [u]' },
    explanation:
      'La différence acoustique repose sur le deuxième formant F2 : nettement plus aigu pour /py/ que pour /pu/.',
  },
  {
    id: 'bon-banc',
    title: 'Contraste nasal /ɔ̃/ vs /ɑ̃/',
    language: 'fr',
    a: { word: 'bon', ipa: '/bɔ̃/', hint: 'Voyelle nasale arrondie fermée [ɔ̃]' },
    b: { word: 'banc', ipa: '/bɑ̃/', hint: 'Voyelle nasale ouverte [ɑ̃]' },
    explanation:
      '« bon » /bɔ̃/ demande des lèvres arrondies et une mâchoire plus fermée (F1 plus bas) que « banc » /bɑ̃/.',
  },
  {
    id: 'fee-fait',
    title: 'Contraste mi-fermé /e/ vs mi-ouvert /ɛ/',
    language: 'fr',
    a: { word: 'fée', ipa: '/fe/', hint: 'Mi-fermée [e] (F1 bas)' },
    b: { word: 'fait', ipa: '/fɛ/', hint: 'Mi-ouverte [ɛ] (F1 plus haut)' },
    explanation:
      'L’ouverture de la mâchoire augmente la fréquence du premier formant F1 pour /ɛ/ (« fait ») par rapport à /e/ (« fée »).',
  },
  {
    id: 'schoen-schon',
    title: 'Deutsch · Contraste /øː/ vs /oː/',
    language: 'de',
    a: { word: 'schön', ipa: '/ʃøːn/', hint: 'Antérieure arrondie longue [øː]' },
    b: { word: 'schon', ipa: '/ʃoːn/', hint: 'Postérieure arrondie longue [oː]' },
    explanation:
      'En allemand, « schön » /ʃøːn/ avance la langue (F2 élevé) avec les lèvres arrondies, contrairement à « schon » /ʃoːn/.',
  },
];

// Prototypes vocaliques de référence pour le mini-trapèze F1/F2 (Hz)
const VOWEL_CHART_ANCHORS: { ipa: string; f1: number; f2: number }[] = [
  { ipa: 'i', f1: 290, f2: 2300 },
  { ipa: 'y', f1: 300, f2: 1850 },
  { ipa: 'u', f1: 310, f2: 820 },
  { ipa: 'e', f1: 420, f2: 2100 },
  { ipa: 'ø', f1: 430, f2: 1550 },
  { ipa: 'o', f1: 440, f2: 900 },
  { ipa: 'ɛ', f1: 580, f2: 1850 },
  { ipa: 'ɔ', f1: 580, f2: 1050 },
  { ipa: 'a', f1: 760, f2: 1350 },
];

function normalizeLang(lang?: string): ShadowingLanguage {
  const low = (lang || 'fr').toLowerCase();
  if (low === 'de' || low === 'en' || low === 'es' || low === 'ru') return low;
  return 'fr';
}

function scoreColorClass(score: number): string {
  if (score >= 72) return 'text-sauge';
  if (score >= 50) return 'text-soleil-ink';
  return 'text-terre-ink';
}

function scoreBadgeClass(score: number): string {
  if (score >= 72) return 'bg-sauge-wash text-sauge border-sauge';
  if (score >= 50) return 'bg-soleil-wash text-soleil-ink border-soleil';
  return 'bg-terre-wash text-terre-ink border-terre';
}

export const ShadowingView: React.FC = () => {
  // Cible active (vide par défaut tant que l'utilisateur n'a pas envoyé ou choisi un extrait)
  const [target, setTarget] = useState<ShadowingTarget | null>(null);
  const [showCustomEditor, setShowCustomEditor] = useState(false);
  const [draftSentence, setDraftSentence] = useState('');
  const [draftWord, setDraftWord] = useState('');
  const [draftIpa, setDraftIpa] = useState('');
  const [draftLang, setDraftLang] = useState<ShadowingLanguage>('fr');

  // État du laboratoire Praat
  const [labHealth, setLabHealth] = useState<LabHealth | null>(null);

  // Audio Natif HD (Gemini)
  const [selectedTempo, setSelectedTempo] = useState<'0.75x' | '1.0x' | '1.25x'>('1.0x');
  const [selectedVoice, setSelectedVoice] = useState<string>(() => getSavedTtsVoice('Kore'));
  const [isNativeLoading, setIsNativeLoading] = useState(false);
  const [nativeProvider, setNativeProvider] = useState<'gemini' | 'browser' | null>(null);
  const [baseNativeDurationSec, setBaseNativeDurationSec] = useState<number | null>(null);
  const [nativeDurationSec, setNativeDurationSec] = useState<number | null>(null);
  const nativeAudioRef = useRef<HTMLAudioElement | null>(null);
  const userAudioRef = useRef<HTMLAudioElement | null>(null);
  const referenceWavRef = useRef<{ key: string; blob: Blob } | null>(null);

  // Capture Micro 16 kHz & Analyse Praat
  const [isRecording, setIsRecording] = useState(false);
  const [micLevel, setMicLevel] = useState(0);
  const [recordingElapsedSec, setRecordingElapsedSec] = useState(0);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [isPlayingUser, setIsPlayingUser] = useState(false);
  const [analysisError, setAnalysisError] = useState<string | null>(null);
  const [analysis, setAnalysis] = useState<PhoneticsAnalysis | null>(null);
  const [recordedAudioUrl, setRecordedAudioUrl] = useState<string | null>(null);
  const [recordedDurationSec, setRecordedDurationSec] = useState<number | null>(null);
  const [chartMetric, setChartMetric] = useState<'f0' | 'intensity'>('f0');
  const [historyBySentence, setHistoryBySentence] = useState<Record<string, ShadowingAttempt[]>>(
    () => loadShadowingHistory()
  );

  const recordingHandleRef = useRef<RecordingHandle | null>(null);
  const recordedUrlRef = useRef<string | null>(null);
  const recordingTimerRef = useRef<number | null>(null);
  const recordingAutoStopRef = useRef<number | null>(null);

  // Gymnase HVPT 2AFC interactif
  const [hvptIndex, setHvptIndex] = useState(0);
  const [hvptSecret, setHvptSecret] = useState<'a' | 'b'>(() =>
    Math.random() < 0.5 ? 'a' : 'b'
  );
  const [hvptChoice, setHvptChoice] = useState<'a' | 'b' | null>(null);
  // Le choix s'active dès que l'audio a démarré (et un clic avant écoute lance automatiquement l'audio).
  const [hvptHeard, setHvptHeard] = useState(false);
  const [hvptLoading, setHvptLoading] = useState(false);
  const [hvptPlaying, setHvptPlaying] = useState(false);
  const [hvptNotice, setHvptNotice] = useState<string | null>(null);
  const [hvptScore, setHvptScore] = useState({ correct: 0, total: 0 });

  const currentHvptPair = HVPT_PAIRS[hvptIndex % HVPT_PAIRS.length];

  // Charger une cible envoyée depuis l'Atelier de Lecture ou le Paquet FSRS + vérifier santé Praat
  useEffect(() => {
    try {
      const saved = localStorage.getItem('wonderword_shadowing_target');
      if (saved) {
        const parsed = JSON.parse(saved) as Partial<ShadowingTarget>;
        if (parsed && parsed.sentence) {
          setTarget({
            word: parsed.word || '',
            ipa: parsed.ipa || '',
            sentence: parsed.sentence,
            language: normalizeLang(parsed.language),
            bookTitle: parsed.bookTitle || 'Atelier de Lecture',
          });
        }
      }
    } catch {
      // ignore
    }

    apiFetch<LabHealth>('/phonetics/health')
      .then((h) => setLabHealth(h))
      .catch(() => setLabHealth({ status: 'unavailable', praat: false }));

    return () => {
      if (nativeAudioRef.current) {
        nativeAudioRef.current.pause();
        nativeAudioRef.current = null;
      }
      if (userAudioRef.current) {
        userAudioRef.current.pause();
        userAudioRef.current = null;
      }
      if ('speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
      if (recordingTimerRef.current) window.clearInterval(recordingTimerRef.current);
      if (recordingAutoStopRef.current) window.clearTimeout(recordingAutoStopRef.current);
      recordingHandleRef.current?.cancel();
      if (recordedUrlRef.current) URL.revokeObjectURL(recordedUrlRef.current);
    };
  }, []);

  const tempoToNumber = (t: '0.75x' | '1.0x' | '1.25x') =>
    t === '0.75x' ? 0.75 : t === '1.25x' ? 1.25 : 1.0;

  const stopAllPlayback = () => {
    if (nativeAudioRef.current) {
      nativeAudioRef.current.pause();
      nativeAudioRef.current.currentTime = 0;
    }
    if (userAudioRef.current) {
      userAudioRef.current.pause();
      userAudioRef.current.currentTime = 0;
      setIsPlayingUser(false);
    }
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  };

  const selectPreset = (presetTarget: ShadowingTarget) => {
    stopAllPlayback();
    localStorage.removeItem('wonderword_shadowing_target');
    setTarget(presetTarget);
    setAnalysis(null);
    setAnalysisError(null);
    setBaseNativeDurationSec(null);
    setNativeDurationSec(null);
    setRecordedDurationSec(null);
  };

  const applyCustomTarget = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draftSentence.trim()) return;
    stopAllPlayback();
    setTarget({
      sentence: draftSentence.trim(),
      word: draftWord.trim(),
      ipa: draftIpa.trim(),
      language: draftLang,
      bookTitle: 'Phrase personnalisée · Studio',
    });
    setShowCustomEditor(false);
    setAnalysis(null);
    setAnalysisError(null);
    setBaseNativeDurationSec(null);
    setNativeDurationSec(null);
  };

  const clearTarget = () => {
    stopAllPlayback();
    localStorage.removeItem('wonderword_shadowing_target');
    setTarget(null);
    setAnalysis(null);
    setAnalysisError(null);
    setBaseNativeDurationSec(null);
    setNativeDurationSec(null);
    setRecordedDurationSec(null);
  };

  const playNativeHighQuality = async (
    text: string,
    langCode: ShadowingLanguage = target?.language || 'fr',
    saveAsReference = true
  ) => {
    if (isNativeLoading) return;
    stopAllPlayback();

    const rate = tempoToNumber(selectedTempo);
    const unlockedAudio = createUnlockedAudio();
    setIsNativeLoading(true);
    const neural = await fetchNeuralTtsAudio({
      text,
      language: langCode,
      voiceName: selectedVoice,
      mode: 'shadowing',
    });
    setIsNativeLoading(false);

    if (neural) {
      if (saveAsReference) {
        referenceWavRef.current = {
          key: `${langCode}:${text.trim()}`,
          blob: neural.blob,
        };
      }
      const audio = unlockedAudio;
      audio.src = neural.audioUrl;
      audio.playbackRate = rate;
      audio.onloadedmetadata = () => {
        if (audio.duration && Number.isFinite(audio.duration) && saveAsReference) {
          setBaseNativeDurationSec(audio.duration);
          setNativeDurationSec(Math.round((audio.duration / rate) * 10) / 10);
        }
      };
      nativeAudioRef.current = audio;
      setNativeProvider('gemini');
      try {
        await audio.play();
        return;
      } catch {
        // Repli voix navigateur si iOS Safari bloque la lecture différée
      }
    }

    setNativeProvider('browser');
    speakWithBrowserTts(text, langCode, rate);
  };

  const stopAndAnalyzeRecording = async () => {
    if (recordingTimerRef.current) {
      window.clearInterval(recordingTimerRef.current);
      recordingTimerRef.current = null;
    }
    if (recordingAutoStopRef.current) {
      window.clearTimeout(recordingAutoStopRef.current);
      recordingAutoStopRef.current = null;
    }

    const handle = recordingHandleRef.current;
    recordingHandleRef.current = null;
    setIsRecording(false);
    setMicLevel(0);

    if (!handle) return;

    try {
      setIsAnalyzing(true);
      setAnalysisError(null);

      const recorded = await handle.stop();
      // Réf. plutôt qu'état : l'arrêt automatique (30 s) s'exécute avec une closure ancienne.
      if (recordedUrlRef.current) {
        URL.revokeObjectURL(recordedUrlRef.current);
      }
      recordedUrlRef.current = recorded.playbackUrl;
      setRecordedAudioUrl(recorded.playbackUrl);
      setRecordedDurationSec(Math.round(recorded.duration * 10) / 10);

      if (recorded.duration < 0.35) {
        setAnalysisError(
          "Enregistrement trop court (moins de 0,4 s). Maintenez l'enregistrement pendant toute la phrase."
        );
        return;
      }

      if (recorded.peak < 0.008) {
        setAnalysisError(
          "Aucun signal vocal détecté (microphone muet ou trop éloigné). Vérifiez le périphérique d'entrée dans votre navigateur et réessayez."
        );
        return;
      }

      if (!target) return;
      const form = new FormData();
      form.append('audio', recorded.wav, 'recording.wav');
      form.append('target_text', target.sentence);
      form.append('target_word', target.word);
      form.append('target_ipa', target.ipa);
      form.append('language', target.language);
      // Tempo d'écoute choisi : le ratio de durée est jugé par rapport à ce tempo.
      form.append('reference_rate', String(tempoToNumber(selectedTempo)));

      // Si on dispose déjà du WAV Gemini HD pour cette phrase et que le total reste < 3 Mo,
      // l'envoyer comme référence audio réelle pour le DTW Praat (sinon espeak-ng prend le relais serveur).
      const expectedRefKey = `${target.language}:${target.sentence.trim()}`;
      if (
        referenceWavRef.current &&
        referenceWavRef.current.key === expectedRefKey &&
        recorded.wav.size + referenceWavRef.current.blob.size <= 3_000_000
      ) {
        form.append('reference_audio', referenceWavRef.current.blob, 'reference-gemini.wav');
      }

      const result = await apiFetch<PhoneticsAnalysis>('/phonetics/analyze', {
        method: 'POST',
        body: form,
      });

      setAnalysis(result);
      if (result.reference?.duration) {
        setNativeDurationSec(Math.round(result.reference.duration * 10) / 10);
      }
      if (result.duration) {
        setRecordedDurationSec(Math.round(result.duration * 10) / 10);
      }

      // Enregistrer l'essai dans l'historique local de cette phrase (hors silence total)
      if (result.overall > 0 || result.prosody.syllables > 0) {
        const key = sentenceHistoryKey(target);
        const attempt: ShadowingAttempt = {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          timestamp: Date.now(),
          overall: Math.round(result.overall),
          lexical:
            result.axes.lexical.available && result.axes.lexical.score !== null
              ? Math.round(result.axes.lexical.score)
              : null,
          articulation: Math.round(result.axes.articulation.score),
          rhythm:
            result.axes.rhythm.reliable !== false ? Math.round(result.axes.rhythm.score) : null,
          similarity:
            result.axes.rhythm.reliable !== false &&
            typeof result.reference.dtwSimilarity === 'number'
              ? Math.round(result.reference.dtwSimilarity * 100)
              : null,
          durationSec: Math.round((result.duration || recorded.duration) * 10) / 10,
          tempo: selectedTempo,
        };
        setHistoryBySentence((prev) => {
          const existing = prev[key] || [];
          const next = {
            ...prev,
            [key]: [...existing, attempt].slice(-MAX_ATTEMPTS_PER_SENTENCE),
          };
          persistShadowingHistory(next);
          return next;
        });
      }

      setLabHealth((prev) => ({ ...(prev || {}), status: 'ok', praat: true }));
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : "Impossible d'analyser votre enregistrement pour le moment.";
      setAnalysisError(msg);
    } finally {
      setIsAnalyzing(false);
    }
  };

  const toggleRecording = async () => {
    if (isAnalyzing) return;

    if (isRecording) {
      await stopAndAnalyzeRecording();
      return;
    }

    try {
      setAnalysisError(null);
      stopAllPlayback();

      const handle = await startRecording({
        onLevel: (lvl) => setMicLevel(lvl),
      });
      recordingHandleRef.current = handle;
      setIsRecording(true);
      setRecordingElapsedSec(0);

      const started = Date.now();
      recordingTimerRef.current = window.setInterval(() => {
        setRecordingElapsedSec(Math.round(((Date.now() - started) / 1000) * 10) / 10);
      }, 100);

      recordingAutoStopRef.current = window.setTimeout(() => {
        void stopAndAnalyzeRecording();
      }, maxRecordingMs());
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : "Impossible d'accéder au microphone. Vérifiez les permissions du navigateur.";
      setAnalysisError(msg);
      setIsRecording(false);
      setMicLevel(0);
    }
  };

  const handlePlayUserRecording = () => {
    if (!recordedAudioUrl) return;
    if (isPlayingUser && userAudioRef.current) {
      userAudioRef.current.pause();
      userAudioRef.current.currentTime = 0;
      setIsPlayingUser(false);
      return;
    }
    stopAllPlayback();
    const audio = new Audio(recordedAudioUrl);
    userAudioRef.current = audio;
    setIsPlayingUser(true);
    audio.onended = () => setIsPlayingUser(false);
    audio.onerror = () => setIsPlayingUser(false);
    audio.play().catch(() => setIsPlayingUser(false));
  };

  // Courbes SVG réelles issues de Praat (F0 Hz sans pics à zéro ou Intensité dB)
  const chartData = useMemo(() => {
    if (!analysis) return null;
    const isPitch = chartMetric === 'f0';
    const learnerSeries = isPitch ? analysis.tracks.f0 : analysis.tracks.intensity;
    const refSeries =
      analysis.reference.track &&
      (isPitch ? analysis.reference.track.f0 : analysis.reference.track.intensity);

    const validValues = [
      ...learnerSeries.filter((v) => Number.isFinite(v) && v > 0),
      ...(refSeries ? refSeries.filter((v) => Number.isFinite(v) && v > 0) : []),
    ];

    const min = validValues.length > 0 ? Math.min(...validValues) : 0;
    const max = validValues.length > 0 ? Math.max(...validValues) : 100;
    const pad = Math.max(5, (max - min) * 0.14);
    const domain: [number, number] = [Math.max(0, min - pad), max + pad];

    const learnerPath = seriesPath(learnerSeries, 800, 120, {
      domain,
      top: 10,
      bottom: 10,
      skipZeros: isPitch,
    });
    const refPath = refSeries
      ? seriesPath(refSeries, 800, 120, {
          domain,
          top: 10,
          bottom: 10,
          skipZeros: isPitch,
        })
      : '';

    return { learnerPath, refPath, domain };
  }, [analysis, chartMetric]);

  const currentSentenceAttempts = useMemo(() => {
    if (!target) return [] as ShadowingAttempt[];
    return historyBySentence[sentenceHistoryKey(target)] || [];
  }, [target, historyBySentence]);

  const clearCurrentSentenceHistory = () => {
    if (!target) return;
    const key = sentenceHistoryKey(target);
    setHistoryBySentence((prev) => {
      const next = { ...prev };
      delete next[key];
      persistShadowingHistory(next);
      return next;
    });
  };

  // HVPT 2AFC handlers — phrase porteuse pour éviter la coupure des monosyllabes (Bluetooth / TTS)
  const playHvptWord = async (word: string, langCode: ShadowingLanguage, markAsHeard = true) => {
    if (hvptLoading) return;
    stopAllPlayback();
    setHvptNotice(null);
    setHvptLoading(true);
    setHvptPlaying(false);

    const carrier = langCode === 'de' ? `Das Wort: ${word}.` : `Le mot : ${word}.`;
    const unlockedAudio = createUnlockedAudio();

    try {
      const neural = await fetchNeuralTtsAudio({
        text: carrier,
        language: langCode,
        voiceName: selectedVoice,
        mode: 'shadowing',
      });
      setHvptLoading(false);

      if (neural) {
        const audio = unlockedAudio;
        audio.src = neural.audioUrl;
        nativeAudioRef.current = audio;
        setNativeProvider('gemini');
        audio.onplay = () => {
          setHvptPlaying(true);
          if (markAsHeard) setHvptHeard(true);
        };
        audio.onended = () => setHvptPlaying(false);
        audio.onerror = () => {
          setHvptPlaying(false);
          if (markAsHeard) setHvptHeard(true);
        };
        try {
          await audio.play();
          return;
        } catch {
          // Si le navigateur bloque audio.play() après l'await, repli immédiat sur la voix navigateur
          setHvptPlaying(false);
        }
      }

      setNativeProvider('browser');
      if (markAsHeard) setHvptHeard(true);
      setHvptPlaying(true);
      speakWithBrowserTts(carrier, langCode, 0.92, {
        onEnd: () => setHvptPlaying(false),
        onError: () => setHvptPlaying(false),
      });
    } catch {
      setHvptLoading(false);
      setHvptPlaying(false);
      if (markAsHeard) setHvptHeard(true);
      speakWithBrowserTts(carrier, langCode, 0.92);
    }
  };

  const handleHvptAnswer = (choice: 'a' | 'b') => {
    if (hvptChoice !== null) return;
    if (!hvptHeard) {
      setHvptNotice('Écoutez d’abord le mot prononcé, puis cliquez sur la carte correspondante.');
      void playHvptWord(currentHvptPair[hvptSecret].word, currentHvptPair.language, true);
      return;
    }
    setHvptNotice(null);
    setHvptChoice(choice);
    const isCorrect = choice === hvptSecret;
    setHvptScore((prev) => ({
      correct: prev.correct + (isCorrect ? 1 : 0),
      total: prev.total + 1,
    }));
  };

  const handleNextHvptTrial = () => {
    stopAllPlayback();
    setHvptPlaying(false);
    setHvptNotice(null);
    setHvptIndex((prev) => (prev + 1) % HVPT_PAIRS.length);
    setHvptSecret(Math.random() < 0.5 ? 'a' : 'b');
    setHvptChoice(null);
    setHvptHeard(false);
  };

  // Conversion F1/F2 en coordonnées SVG pour le Trapèze Vocalique (F2 inversé en X, F1 en Y)
  const mapVowelPoint = (f1: number, f2: number) => {
    const x = ((2550 - Math.max(600, Math.min(2550, f2))) / (2550 - 600)) * 220 + 20;
    const y = ((Math.max(220, Math.min(920, f1)) - 220) / (920 - 220)) * 125 + 16;
    return { x, y };
  };

  return (
    <div className="max-w-[1240px] mx-auto w-full px-4 sm:px-8 md:px-12 py-6 sm:py-10 space-y-6 sm:space-y-9">
      {/* ======================================================================
          EN-TÊTE : STUDIO PHONÉTIQUE PRAAT / PARSELMOUTH + VOIX HD GEMINI
         ====================================================================== */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-5 pb-5 border-b border-rule">
        <div>
          <div className="flex items-center gap-2.5 mb-2 flex-wrap">
            <span
              className={`w-2 h-2 rounded-full ${
                labHealth?.praat ? 'bg-sauge' : 'bg-terre'
              }`}
            />
            <p className="text-[9.5px] uppercase tracking-[0.24em] font-bold text-terre-ink m-0">
              Atelier d’écoute et de prononciation · Voix HD
            </p>
            <span
              className={`text-[10px] font-extrabold px-2.5 py-0.5 rounded-full border ${
                labHealth?.praat
                  ? 'bg-sauge-wash text-sauge border-sauge'
                  : 'bg-paper-warm text-ink-3 border-rule'
              }`}
            >
              {labHealth?.praat
                ? `Praat actif${labHealth.espeak ? ' · DTW' : ''}${
                    labHealth.asr
                      ? labHealth.asrProvider === 'vosk'
                        ? ' · ASR Vosk'
                        : ' · ASR Gemini'
                      : ''
                  }`
                : labHealth === null
                ? 'Vérification labo…'
                : 'Labo en attente'}
            </span>
          </div>
          <h1 className="font-serif text-[30px] sm:text-[38px] md:text-[42px] font-normal leading-tight text-ink m-0">
            Phonétique &amp; Shadowing
          </h1>
        </div>

        {/* Sélecteur de voix HD et de tempo */}
        <div className="flex items-center gap-3 flex-wrap self-start lg:self-auto">
          <select
            value={selectedVoice}
            onChange={(e) => {
              setSelectedVoice(e.target.value);
              saveTtsVoice(e.target.value);
            }}
            className="bg-paper border border-rule rounded-full px-3.5 py-2.5 sm:py-1.5 text-xs font-bold text-ink outline-none cursor-pointer shadow-sm max-w-full"
            title="Voix neuronale Gemini HD pour l'écoute native"
          >
            {DEFAULT_GEMINI_VOICES.map((v) => (
              <option key={v.id} value={v.id}>
                Gemini HD · {v.label} ({v.gender})
              </option>
            ))}
          </select>

          <div className="flex items-center gap-1 bg-black/[0.05] p-1 rounded-full text-xs font-bold border border-rule-soft">
            <span className="text-ink-3 px-2 text-[10.5px] uppercase tracking-wider">Tempo</span>
            {(['0.75x', '1.0x', '1.25x'] as const).map((tempo) => (
              <button
                key={tempo}
                type="button"
                onClick={() => {
                  const nextRate = tempoToNumber(tempo);
                  setSelectedTempo(tempo);
                  if (nativeAudioRef.current) {
                    nativeAudioRef.current.playbackRate = nextRate;
                  }
                  if (baseNativeDurationSec) {
                    setNativeDurationSec(Math.round((baseNativeDurationSec / nextRate) * 10) / 10);
                  }
                }}
                aria-pressed={selectedTempo === tempo}
                className={`px-3 py-2 sm:px-2.5 sm:py-1 rounded-full transition-all cursor-pointer ${
                  selectedTempo === tempo
                    ? 'bg-paper text-sauge shadow font-extrabold'
                    : 'text-ink-2 hover:text-ink font-medium'
                }`}
              >
                {tempo}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* BARRE DE PRESETS PHONÉTIQUES + ÉDITEUR DE PHRASE LIBRE */}
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-2 flex-nowrap sm:flex-wrap overflow-x-auto no-scrollbar -mx-4 px-4 sm:mx-0 sm:px-0 w-[calc(100%+2rem)] sm:w-auto">
          <span className="text-[10px] uppercase tracking-wider font-extrabold text-ink-3 mr-1 flex-shrink-0">
            Phrases d’exemple (FR / DE) :
          </span>
          {SHADOWING_PRESETS.map((preset) => {
            const isSelected = target?.sentence === preset.target.sentence;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => selectPreset(preset.target)}
                aria-pressed={isSelected}
                className={`text-[11px] font-bold px-3.5 py-2 sm:px-3 sm:py-1 rounded-full border transition-colors cursor-pointer whitespace-nowrap flex-shrink-0 ${
                  isSelected
                    ? 'bg-sauge text-white border-sauge shadow-sm'
                    : 'bg-paper text-ink-2 border-rule hover:border-sauge hover:text-sauge'
                }`}
              >
                {preset.label}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => {
            setDraftSentence(target?.sentence || '');
            setDraftWord(target?.word || '');
            setDraftIpa(target?.ipa || '');
            setDraftLang(target?.language || 'fr');
            setShowCustomEditor((prev) => !prev);
          }}
          className="inline-flex items-center gap-1.5 text-[11px] font-bold px-3.5 py-2.5 sm:py-1.5 rounded-full bg-paper-warm border border-rule text-ink-2 hover:text-prune hover:border-prune transition-colors cursor-pointer"
        >
          <Edit3 size={12} />
          <span>{showCustomEditor ? 'Fermer l’éditeur' : 'Phrase libre'}</span>
        </button>
      </div>

      {showCustomEditor && (
        <form
          onSubmit={applyCustomTarget}
          className="bg-paper border border-prune rounded-2xl p-5 shadow-sm space-y-3 animate-in fade-in"
        >
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
            <div className="md:col-span-3">
              <label className="block text-[10px] uppercase tracking-wider font-bold text-ink-3 mb-1">
                Phrase à pratiquer *
              </label>
              <input
                type="text"
                required
                value={draftSentence}
                onChange={(e) => setDraftSentence(e.target.value)}
                placeholder="Saisissez une phrase en français ou en allemand…"
                className="w-full bg-paper-warm border border-rule rounded-xl px-3.5 py-2 text-sm text-ink outline-none focus:border-prune"
              />
            </div>
            <div>
              <label className="block text-[10px] uppercase tracking-wider font-bold text-ink-3 mb-1">
                Langue
              </label>
              <select
                value={draftLang}
                onChange={(e) => setDraftLang(e.target.value as ShadowingLanguage)}
                className="w-full bg-paper-warm border border-rule rounded-xl px-3 py-2 text-sm font-semibold text-ink outline-none cursor-pointer"
              >
                <optgroup label="Langues principales">
                  <option value="fr">🇫🇷 Français</option>
                  <option value="de">🇩🇪 Deutsch</option>
                </optgroup>
                <optgroup label="Autres langues">
                  <option value="en">English</option>
                  <option value="es">Español</option>
                  <option value="ru">Русский</option>
                </optgroup>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              type="text"
              value={draftWord}
              onChange={(e) => setDraftWord(e.target.value)}
              placeholder="Mot focal (optionnel, ex. croire)"
              className="bg-paper-warm border border-rule rounded-xl px-3.5 py-2 text-xs text-ink outline-none focus:border-prune"
            />
            <input
              type="text"
              value={draftIpa}
              onChange={(e) => setDraftIpa(e.target.value)}
              placeholder="Cible API (optionnel, ex. /kʁwaʁ/)"
              className="bg-paper-warm border border-rule rounded-xl px-3.5 py-2 text-xs font-ipa text-sauge outline-none focus:border-prune"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowCustomEditor(false)}
              className="px-4 py-1.5 rounded-full border border-rule text-xs font-semibold text-ink-2 cursor-pointer"
            >
              Annuler
            </button>
            <button
              type="submit"
              className="px-5 py-1.5 rounded-full bg-prune hover:bg-prune-2 text-white text-xs font-bold cursor-pointer"
            >
              Appliquer cette phrase
            </button>
          </div>
        </form>
      )}

      {/* ======================================================================
          HERO CARD DE SHADOWING : ÉTAT VIDE OU PHRASE ACTIVE + COURBE PRAAT RÉELLE
         ====================================================================== */}
      {!target ? (
        <div className="bg-paper rounded-2xl sm:rounded-3xl p-6 sm:p-10 md:p-12 border border-rule shadow-sm text-center space-y-5">
          <Waves size={40} className="text-sauge mx-auto" />
          <div className="space-y-2 max-w-xl mx-auto">
            <h2 className="font-serif text-2xl sm:text-3xl font-normal text-ink m-0">
              Choisissez une phrase pour commencer
            </h2>
            <p className="text-xs text-ink-2 leading-relaxed m-0">
              Envoyez une phrase depuis votre <strong>lecture</strong> ou vos{' '}
              <strong>cartes de vocabulaire</strong>, écrivez une <strong>phrase libre</strong>, ou
              sélectionnez un exemple en français ou en allemand ci-dessus pour écouter le modèle et
              tester votre prononciation.
            </p>
          </div>
          <div className="flex items-center justify-center gap-2.5 flex-wrap pt-1">
            {SHADOWING_PRESETS.slice(0, 3).map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => selectPreset(preset.target)}
                className="bg-sauge-wash hover:bg-sauge text-sauge hover:text-white border border-sauge text-xs font-bold px-4 py-2 rounded-full transition-colors cursor-pointer"
              >
                Charger : {preset.label}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setShowCustomEditor(true)}
              className="bg-paper-warm hover:bg-paper-2 border border-rule text-ink text-xs font-bold px-4 py-2 rounded-full transition-colors cursor-pointer"
            >
              Saisir ma propre phrase
            </button>
          </div>
        </div>
      ) : (
      <div className="bg-paper rounded-2xl sm:rounded-3xl p-4 sm:p-8 md:p-10 border border-rule shadow-md relative overflow-hidden space-y-5 sm:space-y-7">
        {/* Détail d'extrait */}
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-2.5 flex-wrap">
            <span className="text-[10px] uppercase tracking-widest font-extrabold text-sauge bg-sauge-wash border border-sauge rounded-full px-3 py-1">
              {target.language.toUpperCase()}
              {target.word ? ` · Focus : « ${target.word} »` : ''}
            </span>
            <span className="text-[10px] uppercase tracking-wider font-extrabold text-prune bg-prune-wash rounded-full px-2.5 py-1">
              {nativeProvider === 'browser'
                ? 'Voix Navigateur (Secours)'
                : `Voix Studio HD · ${selectedVoice}`}
            </span>
            {target.bookTitle && (
              <span className="text-[12.5px] text-ink-2">
                <em>{target.bookTitle}</em>
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={clearTarget}
            className="inline-flex items-center gap-1.5 text-[11px] font-bold text-ink-3 hover:text-ink px-3 py-2 sm:py-1 rounded-full border border-rule bg-paper-warm transition-colors cursor-pointer"
          >
            <RotateCcw size={12} /> Changer d’extrait
          </button>
        </div>

        {/* Phrase Cible avec Ruby Phonétique sur le mot focal */}
        <div className="text-center py-2 space-y-2.5">
          <h2 className="font-serif text-[22px] sm:text-[28px] md:text-[34px] leading-[1.9] text-ink font-normal m-0">
            {target.sentence.split(/\s+/).map((tok, idx) => {
              const cleanTok = tok.replace(/[.,;!?«»"()—–]/g, '');
              const isTarget =
                Boolean(target.word) &&
                cleanTok.toLowerCase() === target.word.toLowerCase();
              return (
                <React.Fragment key={idx}>
                  {isTarget ? (
                    <ruby className="px-1.5 bg-soleil-wash rounded-md">
                      {tok}
                      {target.ipa && (
                        <rt className="font-ipa text-terre-ink font-bold underline">
                          {target.ipa}
                        </rt>
                      )}
                    </ruby>
                  ) : (
                    <span>{tok}</span>
                  )}{' '}
                </React.Fragment>
              );
            })}
          </h2>
          {target.word && target.ipa && (
            <p className="text-[13.5px] text-ink-2 italic m-0">
              Mot travaillé : <strong className="text-ink">{target.word}</strong>{' '}
              <span className="font-ipa text-sauge font-bold">{target.ipa}</span>
            </p>
          )}
        </div>

        {/* BOUTONS D'ACTION PRINCIPAUX */}
        <div className="grid grid-cols-2 sm:flex justify-center items-center gap-2.5 sm:gap-4 sm:flex-wrap">
          <button
            type="button"
            disabled={isNativeLoading || isRecording}
            onClick={() => playNativeHighQuality(target.sentence, target.language, true)}
            className="order-2 sm:order-none inline-flex items-center justify-center gap-2 px-4 sm:px-6 py-3 rounded-full bg-paper-warm border border-rule text-xs font-bold text-ink hover:border-sauge transition-all shadow-sm cursor-pointer disabled:opacity-60"
          >
            {isNativeLoading ? (
              <span className="w-4 h-4 border-2 border-sauge border-t-transparent rounded-full animate-spin" />
            ) : (
              <Volume2 size={16} className="text-sauge" />
            )}
            <span>{isNativeLoading ? 'Voix HD…' : 'Écouter le modèle'}</span>
          </button>

          <button
            type="button"
            disabled={isAnalyzing}
            onClick={toggleRecording}
            aria-pressed={isRecording}
            className={`order-1 sm:order-none col-span-2 inline-flex items-center justify-center gap-2.5 px-8 py-4 sm:py-3.5 rounded-full text-white text-xs font-extrabold uppercase tracking-widest transition-all shadow-lg cursor-pointer disabled:opacity-70 ${
              isRecording
                ? 'bg-terre animate-pulse scale-105'
                : 'bg-prune hover:bg-prune-2 hover:-translate-y-0.5'
            }`}
          >
            {isAnalyzing ? (
              <>
                <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                <span>Analyse de la voix…</span>
              </>
            ) : isRecording ? (
              <>
                <Square size={15} />
                <span>Arrêter ({recordingElapsedSec.toFixed(1)}s)</span>
              </>
            ) : (
              <>
                <Mic size={17} />
                <span>Enregistrer &amp; analyser</span>
              </>
            )}
          </button>

          <button
            type="button"
            disabled={!recordedAudioUrl || isRecording}
            onClick={handlePlayUserRecording}
            className="order-3 sm:order-none inline-flex items-center justify-center gap-2 px-4 sm:px-6 py-3 rounded-full bg-paper-warm border border-rule text-xs font-bold text-ink hover:border-terre transition-all shadow-sm cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
          >
            {isPlayingUser ? (
              <Square size={14} className="text-terre" />
            ) : (
              <Play size={15} className="text-terre" />
            )}
            <span>{isPlayingUser ? 'Arrêter' : 'Ma voix'}</span>
          </button>
        </div>

        {/* Annonce vocale de l'état (lecteurs d'écran) */}
        <p className="sr-only" aria-live="polite">
          {isRecording
            ? 'Enregistrement en cours'
            : isAnalyzing
            ? 'Analyse de votre voix en cours'
            : analysis
            ? `Analyse terminée : score global ${Math.round(analysis.overall)} sur 100`
            : ''}
        </p>

        {/* VU-mètre de niveau micro en direct pendant l'enregistrement */}
        {isRecording && (
          <div className="max-w-md mx-auto bg-paper-warm border border-rule rounded-2xl px-4 py-2.5 flex items-center gap-3 animate-in fade-in">
            <span className="text-[10.5px] uppercase tracking-wider font-extrabold text-terre-ink whitespace-nowrap">
              Niveau micro
            </span>
            <div className="flex-1 h-2 bg-paper-2 rounded-full overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-75 ${
                  micLevel >= 18 ? 'bg-sauge' : 'bg-soleil'
                }`}
                style={{ width: `${Math.max(4, micLevel)}%` }}
              />
            </div>
            <span className="text-[10.5px] font-mono text-ink-3 w-9 text-right">
              {micLevel}%
            </span>
          </div>
        )}

        {analysisError && (
          <div
            role="alert"
            className="bg-terre-wash border border-terre rounded-2xl p-4 flex items-start gap-3 text-xs text-terre-ink"
          >
            <AlertCircle size={16} className="flex-shrink-0 mt-0.5" />
            <div>
              <strong className="block mb-0.5">Essai non analysé</strong>
              <span>{analysisError}</span>
            </div>
          </div>
        )}

        {/* COURBE MÉLODIQUE F0 & PROSODIE (DTW RÉEL PRAAT) */}
        <div className="bg-paper-warm border border-rule rounded-2xl p-3.5 sm:p-6 space-y-4">
          <div className="flex justify-between items-center gap-3 flex-wrap">
            <div className="flex items-center gap-2.5 flex-wrap">
              <span className="w-6 h-6 rounded-full bg-sauge-wash flex items-center justify-center text-sauge">
                <Activity size={14} />
              </span>
              <span className="text-[11px] font-extrabold uppercase tracking-widest text-sauge">
                Mélodie et rythme de votre voix
              </span>

              {analysis && (
                <div className="inline-flex bg-paper border border-rule rounded-full p-0.5 text-[10.5px] font-bold">
                  <button
                    type="button"
                    onClick={() => setChartMetric('f0')}
                    className={`px-3 py-1.5 sm:px-2.5 sm:py-0.5 rounded-full cursor-pointer transition-colors ${
                      chartMetric === 'f0' ? 'bg-sauge text-white' : 'text-ink-2 hover:text-ink'
                    }`}
                  >
                    Intonation F0 (Hz)
                  </button>
                  <button
                    type="button"
                    onClick={() => setChartMetric('intensity')}
                    className={`px-3 py-1.5 sm:px-2.5 sm:py-0.5 rounded-full cursor-pointer transition-colors ${
                      chartMetric === 'intensity'
                        ? 'bg-sauge text-white'
                        : 'text-ink-2 hover:text-ink'
                    }`}
                  >
                    Intensité (dB)
                  </button>
                </div>
              )}
            </div>

            <div className="flex gap-4 text-xs font-semibold text-ink-2 flex-wrap">
              <span>
                Référence :{' '}
                <strong className="text-sauge">
                  {nativeDurationSec !== null ? `${nativeDurationSec.toFixed(1)}s` : '—'}
                </strong>
                {analysis?.reference.source && (
                  <span className="text-[10px] text-ink-3 ml-1">
                    ({analysis.reference.source === 'upload' ? 'Gemini HD' : 'espeak-ng'})
                  </span>
                )}
              </span>
              <span>
                Votre essai :{' '}
                <strong className="text-terre">
                  {recordedDurationSec !== null ? `${recordedDurationSec.toFixed(1)}s` : '—'}
                </strong>
              </span>
              {analysis &&
                analysis.axes.rhythm.reliable !== false &&
                typeof analysis.reference.dtwSimilarity === 'number' && (
                  <span title="Ressemblance du déroulé sonore avec le modèle (alignement DTW)">
                    Similarité :{' '}
                    <strong className="text-prune">
                      {Math.round(analysis.reference.dtwSimilarity * 100)} %
                    </strong>
                  </span>
                )}
            </div>
          </div>

          {!analysis || !chartData ? (
            <div className="py-10 text-center space-y-2 border border-dashed border-rule rounded-xl bg-paper">
              <Waves size={28} className="text-sauge mx-auto opacity-70" />
              <p className="text-xs text-ink-2 m-0 max-w-md mx-auto">
                Écoutez d’abord le modèle en voix HD, puis cliquez sur{' '}
                <strong>« 2. Enregistrer &amp; Analyser »</strong> pour comparer votre mélodie, vos
                voyelles et votre rythme.
              </p>
            </div>
          ) : (
            <>
              <div className="w-full overflow-hidden bg-paper rounded-xl border border-rule-soft p-3">
                <svg
                  viewBox="0 0 800 120"
                  preserveAspectRatio="none"
                  className="w-full h-28 sm:h-32 block overflow-visible"
                  role="img"
                  aria-label={
                    chartMetric === 'f0'
                      ? 'Courbe d’intonation : référence et votre voix'
                      : 'Courbe d’intensité : référence et votre voix'
                  }
                >
                  <line
                    x1="0"
                    y1="60"
                    x2="800"
                    y2="60"
                    stroke="rgba(36,29,36,0.08)"
                    strokeDasharray="4 4"
                  />
                  {chartData.refPath && (
                    <path
                      d={chartData.refPath}
                      fill="none"
                      stroke="var(--sauge)"
                      strokeWidth="3"
                      vectorEffect="non-scaling-stroke"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  )}
                  {chartData.learnerPath && (
                    <path
                      d={chartData.learnerPath}
                      fill="none"
                      stroke="var(--terre)"
                      strokeWidth="3"
                      vectorEffect="non-scaling-stroke"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeDasharray="6 3"
                    />
                  )}
                </svg>
              </div>

              <div className="flex items-center justify-between gap-4 flex-wrap text-xs">
                <div className="flex items-center gap-6 font-semibold">
                  {chartData.refPath && (
                    <span className="flex items-center gap-2 text-ink-2">
                      <span className="w-4 h-1 bg-sauge rounded-full" />
                      Référence native ({analysis.reference.source === 'upload' ? 'Gemini HD' : 'espeak-ng'})
                    </span>
                  )}
                  <span className="flex items-center gap-2 text-ink-2">
                    <span className="w-4 h-1 bg-terre rounded-full" />
                    Votre enregistrement ({chartMetric === 'f0' ? 'F0 Hz' : 'Intensité dB'})
                  </span>
                </div>

                <div className="flex items-center gap-3 text-[11px] font-mono text-ink-3 flex-wrap">
                  <span>F0 moy : {Math.round(analysis.prosody.f0Mean)} Hz</span>
                  <span>·</span>
                  <span>Étendue : {analysis.prosody.f0RangeSt.toFixed(1)} st</span>
                  <span>·</span>
                  <span>Débit : {analysis.prosody.articulationRate.toFixed(1)} syll./s</span>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
      )}

      {/* ======================================================================
          RETOUR PERSONNALISÉ DU COACH (PRAAT + IA) + 3 AXES DÉTAILLÉS
         ====================================================================== */}
      {analysis && (
        <div className="space-y-5 animate-in fade-in">
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <div className="flex items-center gap-3 flex-1 min-w-[200px]">
              <span className="text-[10px] uppercase tracking-[0.22em] font-extrabold text-ink-3">
                Bilan de votre prononciation
              </span>
              <span className="flex-1 h-px bg-rule" />
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              {analysis.audioQuality && (
                <span
                  title={`Rapport signal/bruit estimé : ${analysis.audioQuality.snrDb} dB${
                    analysis.audioQuality.denoised ? ' · Débruitage doux Praat appliqué' : ''
                  }`}
                  className={`text-[11px] font-bold px-3 py-1 rounded-full border ${
                    analysis.audioQuality.status === 'good' || analysis.audioQuality.status === 'fair'
                      ? 'bg-paper-warm text-ink-2 border-rule'
                      : 'bg-soleil-wash text-soleil-ink border-soleil'
                  }`}
                >
                  {analysis.audioQuality.label}
                </span>
              )}
              <span
                className={`text-xs font-extrabold px-4 py-1.5 rounded-full border ${scoreBadgeClass(
                  analysis.overall
                )}`}
              >
                Score global : {Math.round(analysis.overall)} / 100
              </span>
            </div>
          </div>

          {/* CARTE COACH : RETOUR CLAIR ET PERSONNALISÉ (PRAAT + GEMINI) */}
          {analysis.coach && analysis.coach.summary && (
            <div className="bg-paper border border-prune rounded-2xl sm:rounded-3xl p-4 sm:p-6 md:p-7 shadow-sm space-y-4">
              <div className="flex items-center justify-between gap-3 flex-wrap">
                <div className="flex items-center gap-2">
                  <span className="w-7 h-7 rounded-full bg-prune-wash text-prune flex items-center justify-center">
                    <Sparkles size={15} />
                  </span>
                  <span className="text-[11px] font-extrabold uppercase tracking-widest text-prune">
                    Retour du coach vocal
                  </span>
                </div>
                <span className="text-[10.5px] font-bold px-2.5 py-0.5 rounded-full bg-paper-warm border border-rule text-ink-3">
                  {analysis.coach.provider === 'gemini'
                    ? 'Mesures Praat + synthèse IA'
                    : 'Synthèse acoustique Praat'}
                </span>
              </div>

              <p className="text-[15px] leading-relaxed text-ink m-0 font-normal">
                {analysis.coach.summary}
              </p>

              {analysis.coach.tips && analysis.coach.tips.length > 0 && (
                <ul className="space-y-1.5 m-0 pl-5 text-[13px] text-ink-2 leading-relaxed">
                  {analysis.coach.tips.map((tip, idx) => (
                    <li key={idx}>{tip}</li>
                  ))}
                </ul>
              )}

              {analysis.coach.exercise && (
                <div className="bg-sauge-wash border border-sauge rounded-2xl px-4 py-3 flex items-start gap-2.5 text-xs text-ink">
                  <CheckCircle2 size={15} className="text-sauge flex-shrink-0 mt-0.5" />
                  <div>
                    <strong className="text-sauge uppercase tracking-wider text-[10px] block mb-0.5">
                      Prochain essai (10 secondes)
                    </strong>
                    <span>{analysis.coach.exercise}</span>
                  </div>
                </div>
              )}
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            {/* AXE 1 : PAROLE & RECONNAISSANCE LEXICALE */}
            <div className="bg-paper rounded-2xl p-4 sm:p-6 border border-rule shadow-sm border-l-4 border-l-sauge flex flex-col justify-between gap-4">
              <div className="space-y-3">
                <div className="flex justify-between items-center gap-2">
                  <span className="text-[10px] uppercase tracking-wider font-extrabold text-sauge">
                    1. Mots reconnus &amp; débit
                  </span>
                  {analysis.axes.lexical.available && analysis.axes.lexical.score !== null ? (
                    <span
                      className={`text-[11px] font-extrabold px-2.5 py-0.5 rounded-full border ${scoreBadgeClass(
                        analysis.axes.lexical.score
                      )}`}
                    >
                      {Math.round(analysis.axes.lexical.score)} / 100
                    </span>
                  ) : (
                    <span className="text-[11px] bg-sauge-wash text-sauge px-2.5 py-0.5 rounded-full font-bold">
                      {analysis.prosody.syllables} syllabes
                    </span>
                  )}
                </div>

                {analysis.axes.lexical.available &&
                analysis.axes.lexical.words &&
                analysis.axes.lexical.words.length > 0 ? (
                  <div className="bg-paper-warm rounded-xl p-3 border border-rule-soft space-y-2">
                    <span className="text-[9.5px] uppercase tracking-wider font-extrabold text-ink-3 block">
                      Suivi mot à mot
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {analysis.axes.lexical.words.map((item, idx) => (
                        <span
                          key={idx}
                          title={
                            item.status === 'matched'
                              ? 'Mot reconnu clairement'
                              : item.heard
                              ? `Entendu : « ${item.heard} »`
                              : 'Mot non entendu'
                          }
                          className={`text-xs px-2 py-0.5 rounded-md font-medium ${
                            item.status === 'matched'
                              ? 'bg-sauge-wash text-sauge'
                              : 'bg-terre-wash text-terre-ink underline decoration-dotted'
                          }`}
                        >
                          {item.word}
                        </span>
                      ))}
                    </div>
                    {analysis.axes.lexical.text && (
                      <p className="font-serif italic text-[12px] text-ink-2 m-0 pt-1 border-t border-rule-soft">
                        Entendu : « {analysis.axes.lexical.text} »
                      </p>
                    )}
                  </div>
                ) : analysis.axes.lexical.available && analysis.axes.lexical.text ? (
                  <div className="bg-paper-warm rounded-xl p-3 border border-rule-soft space-y-1">
                    <span className="text-[9.5px] uppercase tracking-wider font-extrabold text-ink-3 block">
                      Transcription détectée
                    </span>
                    <p className="font-serif italic text-[15px] text-ink m-0 leading-snug">
                      « {analysis.axes.lexical.text} »
                    </p>
                    <p className="text-[11px] text-ink-2 m-0 pt-1">
                      {analysis.axes.lexical.detail}
                    </p>
                  </div>
                ) : (
                  <p className="text-xs text-ink-2 leading-relaxed m-0">
                    {analysis.axes.lexical.detail}
                  </p>
                )}

                <div className="grid grid-cols-2 gap-2 pt-1 text-[11px]">
                  <div className="bg-paper-warm rounded-xl p-2.5 border border-rule-soft">
                    <div className="text-ink-3">Parole active</div>
                    <div className="font-bold text-ink">
                      {analysis.speech.speechDuration.toFixed(2)} s · {analysis.prosody.syllables}{' '}
                      syll.
                    </div>
                  </div>
                  <div className="bg-paper-warm rounded-xl p-2.5 border border-rule-soft">
                    <div className="text-ink-3">Pauses détectées</div>
                    <div className="font-bold text-ink">
                      {analysis.speech.pauseCount}
                      {analysis.speech.longestPauseMs > 0
                        ? ` (max ${Math.round(analysis.speech.longestPauseMs)} ms)`
                        : ''}
                    </div>
                  </div>
                </div>
              </div>

              <div className="pt-3 border-t border-rule-soft text-[11px] text-ink-3">
                Moteur : {analysis.service} v{analysis.version}
              </div>
            </div>

            {/* AXE 2 : TIMBRE, FORMANTS F1/F2, NASALITÉ & /ʁ/ */}
            <div className="bg-paper rounded-2xl p-4 sm:p-6 border border-rule shadow-sm border-l-4 border-l-soleil flex flex-col justify-between gap-4">
              <div className="space-y-3">
                <div className="flex justify-between items-center gap-2">
                  <span className="text-[10px] uppercase tracking-wider font-extrabold text-soleil-ink">
                    2. Clarté des voyelles
                  </span>
                  <span
                    className={`text-[11px] font-extrabold px-2.5 py-0.5 rounded-full border ${scoreBadgeClass(
                      analysis.axes.articulation.score
                    )}`}
                  >
                    {Math.round(analysis.axes.articulation.score)} / 100
                  </span>
                </div>

                <p className="text-xs text-ink-2 leading-relaxed m-0">
                  {analysis.axes.articulation.detail}
                </p>

                {analysis.vowel && (
                  <div className="bg-paper-warm rounded-xl p-3 border border-rule-soft flex items-center justify-between gap-2 text-xs">
                    <div>
                      <span className="text-ink-3 block text-[10px] uppercase font-bold">
                        Voyelle focale mesurée
                      </span>
                      <span className="font-ipa text-base font-bold text-ink">
                        [{analysis.vowel.detected}]
                      </span>
                      {analysis.vowel.target && (
                        <span className="text-ink-3 ml-1.5">
                          (cible <strong className="font-ipa text-sauge">/{analysis.vowel.target}/</strong>)
                        </span>
                      )}
                    </div>
                    <div className="text-right font-mono text-[10.5px] text-ink-2">
                      <div>F1 : {Math.round(analysis.vowel.f1)} Hz</div>
                      <div>F2 : {Math.round(analysis.vowel.f2)} Hz</div>
                    </div>
                  </div>
                )}

                {/* Mini Trapèze Vocalique F1/F2 */}
                {analysis.vowels.length > 0 && (
                  <div className="bg-paper-warm rounded-xl p-2 border border-rule-soft">
                    <svg viewBox="0 0 260 155" className="w-full h-36 block">
                      <text x="8" y="11" fontSize="8.5" fill="var(--ink-3)">
                        F2 élevé (ant.)
                      </text>
                      <text x="192" y="11" fontSize="8.5" fill="var(--ink-3)">
                        F2 bas (post.)
                      </text>
                      {/* Prototypes vocaliques */}
                      {VOWEL_CHART_ANCHORS.map((a) => {
                        const pt = mapVowelPoint(a.f1, a.f2);
                        return (
                          <g key={a.ipa}>
                            <circle cx={pt.x} cy={pt.y} r="2.2" fill="rgba(36,29,36,0.22)" />
                            <text
                              x={pt.x + 4}
                              y={pt.y + 3}
                              fontSize="9.5"
                              fill="var(--ink-3)"
                              fontFamily="monospace"
                            >
                              {a.ipa}
                            </text>
                          </g>
                        );
                      })}
                      {/* Voyelles détectées chez l'utilisateur (coordonnées normalisées conduit vocal) */}
                      {analysis.vowels.slice(0, 12).map((v, i) => {
                        const pt = mapVowelPoint(v.normF1 ?? v.f1, v.normF2 ?? v.f2);
                        const isFocal = analysis.vowel && v.start === analysis.vowel.start;
                        return (
                          <circle
                            key={i}
                            cx={pt.x}
                            cy={pt.y}
                            r={isFocal ? 5.5 : 3.5}
                            fill={
                              v.match === true
                                ? 'var(--sauge)'
                                : isFocal
                                ? 'var(--terre)'
                                : 'var(--prune)'
                            }
                            stroke="var(--paper)"
                            strokeWidth="1.2"
                          >
                            <title>{`[${v.detected}] F1=${Math.round(v.f1)}Hz F2=${Math.round(
                              v.f2
                            )}Hz`}</title>
                          </circle>
                        );
                      })}
                    </svg>
                  </div>
                )}
              </div>

              {/* Badges Nasalité & /ʁ/ */}
              <div className="pt-3 border-t border-rule-soft flex flex-wrap gap-2 text-[10.5px] font-bold">
                {analysis.nasality && analysis.nasality.verdict !== 'not_applicable' && (
                  <span className="px-2.5 py-0.5 rounded-full bg-prune-wash text-prune">
                    Nasalité :{' '}
                    {analysis.nasality.verdict === 'nasal_like'
                      ? 'Indice nasal détecté'
                      : analysis.nasality.verdict === 'oral_like'
                      ? 'Plutôt orale'
                      : 'Non concluant'}
                  </span>
                )}
                {analysis.consonant.r && analysis.consonant.r.inTarget && (
                  <span className="px-2.5 py-0.5 rounded-full bg-soleil-wash text-soleil-ink">
                    /ʁ/ :{' '}
                    {analysis.consonant.r.verdict === 'uvular_like'
                      ? 'Friction uvulaire'
                      : analysis.consonant.r.verdict === 'alveolar_like'
                      ? 'Tendance alvéolaire'
                      : 'À préciser'}
                  </span>
                )}
              </div>
            </div>

            {/* AXE 3 : PROSODIE, RYTHME & PROFIL DE TEMPO */}
            <div className="bg-paper rounded-2xl p-4 sm:p-6 border border-rule shadow-sm border-l-4 border-l-terre flex flex-col justify-between gap-4">
              <div className="space-y-3">
                <div className="flex justify-between items-center gap-2">
                  <span className="text-[10px] uppercase tracking-wider font-extrabold text-terre-ink">
                    3. Rythme &amp; fluidité
                  </span>
                  <span
                    className={`text-[11px] font-extrabold px-2.5 py-0.5 rounded-full border ${
                      analysis.axes.rhythm.reliable === false
                        ? 'bg-paper-warm text-ink-3 border-rule'
                        : scoreBadgeClass(analysis.axes.rhythm.score)
                    }`}
                  >
                    {analysis.axes.rhythm.reliable === false
                      ? 'Non noté'
                      : `${Math.round(analysis.axes.rhythm.score)} / 100`}
                  </span>
                </div>

                <p className="text-xs text-ink-2 leading-relaxed m-0">
                  {analysis.axes.rhythm.detail}
                </p>

                {/* Profil de tempo sur 3 tiers */}
                {analysis.reference.tempoProfile && analysis.reference.tempoProfile.length >= 3 && (
                  <div className="bg-paper-warm rounded-xl p-3 border border-rule-soft space-y-2">
                    <div className="text-[10px] uppercase tracking-wider font-bold text-ink-3">
                      Profil de tempo (vs référence)
                    </div>
                    <div className="grid grid-cols-3 gap-2 text-center">
                      {['Attaque', 'Milieu', 'Finale'].map((lbl, idx) => {
                        const val = analysis.reference.tempoProfile[idx] || 1;
                        const pct = Math.round((val - 1) * 100);
                        return (
                          <div key={lbl} className="bg-paper rounded-lg p-2 border border-rule-soft">
                            <div className="text-[10px] text-ink-3">{lbl}</div>
                            <div
                              className={`text-xs font-extrabold ${
                                Math.abs(pct) <= 15 ? 'text-sauge' : 'text-terre-ink'
                              }`}
                            >
                              {pct >= 0 ? `+${pct}%` : `${pct}%`}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              <div className="pt-3 border-t border-rule-soft text-[11px] font-semibold text-ink-2">
                Ratio durée :{' '}
                <strong className={scoreColorClass(analysis.axes.rhythm.score)}>
                  {analysis.reference.durationRatio !== null
                    ? `${analysis.reference.durationRatio.toFixed(2)}×`
                    : '—'}
                </strong>
              </div>
            </div>
          </div>

          {/* CONSEILS TECHNIQUES PRAAT (affiché en secours uniquement si le bloc Coach n'est pas présent) */}
          {!analysis.coach?.summary && analysis.advice && analysis.advice.length > 0 && (
            <div className="bg-paper border border-rule rounded-2xl p-6 shadow-sm space-y-3">
              <div className="flex items-center gap-2 text-[10.5px] uppercase tracking-widest font-extrabold text-prune">
                <CheckCircle2 size={14} />
                <span>Conseils pratiques pour progresser</span>
              </div>
              <ul className="space-y-2 m-0 pl-5 text-xs text-ink leading-relaxed">
                {analysis.advice.map((tip, idx) => (
                  <li key={idx}>{tip}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {/* ======================================================================
          HISTORIQUE DES ESSAIS & PROGRESSION SUR LA PHRASE ACTIVE
         ====================================================================== */}
      {target && currentSentenceAttempts.length > 0 && (() => {
        const bestScore = Math.max(...currentSentenceAttempts.map((a) => a.overall));
        const firstScore = currentSentenceAttempts[0].overall;
        const latestScore = currentSentenceAttempts[currentSentenceAttempts.length - 1].overall;
        const totalDelta = latestScore - firstScore;
        const reversed = [...currentSentenceAttempts].reverse();

        return (
          <section className="bg-paper rounded-2xl sm:rounded-3xl p-4 sm:p-7 border border-rule shadow-sm space-y-5">
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <div className="flex items-center gap-2.5 flex-wrap">
                <span className="w-7 h-7 rounded-full bg-sauge-wash text-sauge flex items-center justify-center">
                  <TrendingUp size={15} />
                </span>
                <div>
                  <h3 className="font-serif text-lg sm:text-xl font-normal text-ink m-0">
                    Progression sur cette phrase
                  </h3>
                  <p className="text-[11px] text-ink-2 m-0">
                    Suivi automatique de vos derniers essais (jusqu’à {MAX_ATTEMPTS_PER_SENTENCE}{' '}
                    tentatives conservées)
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-[11px] font-bold px-2.5 py-1 rounded-full bg-paper-warm border border-rule text-ink-2">
                  {currentSentenceAttempts.length}{' '}
                  {currentSentenceAttempts.length > 1 ? 'essais' : 'essai'}
                </span>
                <span className="inline-flex items-center gap-1 text-[11px] font-extrabold px-2.5 py-1 rounded-full bg-soleil-wash text-soleil-ink border border-soleil">
                  <Trophy size={12} />
                  Record : {bestScore} / 100
                </span>
                {currentSentenceAttempts.length >= 2 && (
                  <span
                    className={`text-[11px] font-extrabold px-2.5 py-1 rounded-full border ${
                      totalDelta > 0
                        ? 'bg-sauge-wash text-sauge border-sauge'
                        : totalDelta < 0
                          ? 'bg-terre-wash text-terre-ink border-terre'
                          : 'bg-paper-warm text-ink-2 border-rule'
                    }`}
                  >
                    {totalDelta > 0 ? `+${totalDelta} pts` : `${totalDelta} pt${Math.abs(totalDelta) > 1 ? 's' : ''}`} depuis le 1er essai
                  </span>
                )}
                <button
                  type="button"
                  onClick={clearCurrentSentenceHistory}
                  title="Effacer l'historique de cette phrase"
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-ink-3 hover:text-terre-ink px-2.5 py-1 rounded-full border border-rule bg-paper-warm transition-colors cursor-pointer"
                >
                  <Trash2 size={12} />
                  <span>Effacer</span>
                </button>
              </div>
            </div>

            {/* Mini graphique de progression par essai */}
            <div className="bg-paper-warm border border-rule-soft rounded-2xl px-3 sm:px-5 py-4">
              <div className="flex items-end gap-2 sm:gap-3 h-28">
                {currentSentenceAttempts.map((att, idx) => {
                  const isLatest = idx === currentSentenceAttempts.length - 1;
                  const isBest = att.overall === bestScore;
                  const barHeightPct = Math.max(12, Math.min(100, att.overall));
                  const barColor =
                    att.overall >= 72
                      ? 'bg-sauge'
                      : att.overall >= 50
                        ? 'bg-soleil'
                        : 'bg-terre';
                  return (
                    <div
                      key={att.id}
                      className="flex-1 min-w-[26px] max-w-[72px] h-full flex flex-col items-center justify-end gap-1"
                      title={`Essai #${idx + 1} (${formatAttemptTime(att.timestamp)}) · Score ${att.overall}/100${
                        att.similarity !== null ? ` · Similarité ${att.similarity}%` : ''
                      }`}
                    >
                      <span
                        className={`text-[10px] font-mono font-extrabold leading-none ${
                          isLatest ? 'text-prune' : 'text-ink-2'
                        }`}
                      >
                        {att.overall}
                      </span>
                      <div className="w-full flex-1 flex items-end">
                        <div
                          className={`w-full rounded-t-lg transition-all duration-300 ${barColor} ${
                            isLatest ? 'ring-2 ring-prune ring-offset-1' : 'opacity-80'
                          }`}
                          style={{ height: `${barHeightPct}%` }}
                        />
                      </div>
                      <span className="text-[10px] font-bold text-ink-3 leading-none">
                        #{idx + 1}
                        {isBest && currentSentenceAttempts.length > 1 ? '★' : ''}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Liste détaillée des tentatives (du plus récent au plus ancien) */}
            <div className="space-y-2">
              {reversed.map((att, revIdx) => {
                const attemptNum = currentSentenceAttempts.length - revIdx;
                const prevAtt =
                  attemptNum >= 2 ? currentSentenceAttempts[attemptNum - 2] : null;
                const stepDelta = prevAtt ? att.overall - prevAtt.overall : null;
                const isLatest = revIdx === 0;
                const isBest = att.overall === bestScore && currentSentenceAttempts.length > 1;

                return (
                  <div
                    key={att.id}
                    className={`rounded-xl px-3.5 py-2.5 border flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs ${
                      isLatest
                        ? 'bg-prune-wash border-prune'
                        : 'bg-paper-warm border-rule-soft'
                    }`}
                  >
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono text-[11px] font-extrabold text-ink">
                        Essai #{attemptNum}
                      </span>
                      <span className="text-[10.5px] text-ink-3">
                        {formatAttemptTime(att.timestamp)} · {att.durationSec.toFixed(1)}s ({att.tempo})
                      </span>
                      {isLatest && (
                        <span className="text-[9.5px] uppercase tracking-wider font-extrabold px-2 py-0.5 rounded-full bg-prune text-white">
                          Dernier
                        </span>
                      )}
                      {isBest && (
                        <span className="text-[9.5px] uppercase tracking-wider font-extrabold px-2 py-0.5 rounded-full bg-soleil text-soleil-ink">
                          Record
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-2.5 sm:gap-3.5 flex-wrap text-[11px]">
                      {att.lexical !== null && (
                        <span className="text-ink-2">
                          Mots <strong className="text-ink">{att.lexical}%</strong>
                        </span>
                      )}
                      <span className="text-ink-2">
                        Artic. <strong className="text-ink">{att.articulation}%</strong>
                      </span>
                      {att.rhythm !== null && (
                        <span className="text-ink-2">
                          Rythme <strong className="text-ink">{att.rhythm}%</strong>
                        </span>
                      )}
                      {att.similarity !== null && (
                        <span className="text-ink-2">
                          Simil. <strong className="text-prune">{att.similarity}%</strong>
                        </span>
                      )}
                      <span
                        className={`font-mono font-extrabold px-2.5 py-0.5 rounded-full border ${scoreBadgeClass(
                          att.overall
                        )}`}
                      >
                        {att.overall}/100
                      </span>
                      {stepDelta !== null && (
                        <span
                          className={`font-mono text-[10.5px] font-extrabold min-w-[44px] text-right ${
                            stepDelta > 0
                              ? 'text-sauge'
                              : stepDelta < 0
                                ? 'text-terre-ink'
                                : 'text-ink-3'
                          }`}
                        >
                          {stepDelta > 0 ? `+${stepDelta}` : stepDelta === 0 ? '=' : stepDelta}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        );
      })()}

      {/* ======================================================================
          ENTRAÎNEMENT DE L'OREILLE (PAIRES PROCHES EN VOIX HD)
         ====================================================================== */}
      <div className="bg-paper rounded-2xl sm:rounded-3xl p-4 sm:p-8 border border-rule shadow-sm space-y-5 sm:space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2.5 mb-1 flex-wrap">
              <Sparkles size={14} className="text-bleuet-ink" />
              <span className="text-[10px] uppercase tracking-widest font-extrabold text-bleuet-ink">
                Entraînement de l’oreille · Paires proches ({hvptIndex + 1}/{HVPT_PAIRS.length})
              </span>
              {hvptScore.total > 0 && (
                <span className="text-[10.5px] font-bold bg-sauge-wash text-sauge px-2.5 py-0.5 rounded-full">
                  Score : {hvptScore.correct} / {hvptScore.total} (
                  {Math.round((hvptScore.correct / hvptScore.total) * 100)}%)
                </span>
              )}
            </div>
            <h3 className="font-serif text-[20px] sm:text-[24px] font-normal text-ink m-0">
              {currentHvptPair.title}
            </h3>
            <p className="text-[13px] text-ink-2 mt-1 m-0">
              {hvptHeard || hvptChoice !== null
                ? 'Quel mot avez-vous entendu ? Touchez la bonne carte.'
                : 'Écoutez d’abord le mot en voix HD, puis choisissez ce que vous avez entendu.'}
            </p>
          </div>

          <div className="flex items-center gap-2 flex-wrap self-start sm:self-auto">
            <button
              type="button"
              disabled={hvptLoading}
              onClick={() =>
                void playHvptWord(
                  currentHvptPair[hvptSecret].word,
                  currentHvptPair.language,
                  true
                )
              }
              className="bg-sauge hover:bg-sauge-2 text-white font-bold text-[11.5px] px-5 py-2.5 rounded-full flex items-center gap-2 transition-colors shadow cursor-pointer disabled:opacity-60"
            >
              {hvptLoading ? (
                <span className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
              ) : (
                <Volume2 size={15} className={hvptPlaying ? 'animate-pulse' : ''} />
              )}
              <span>
                {hvptLoading
                  ? 'Chargement audio…'
                  : hvptPlaying
                    ? 'Écoute en cours…'
                    : hvptHeard
                      ? 'Réécouter le mot'
                      : 'Écouter le mot (HD)'}
              </span>
            </button>

            <button
              type="button"
              onClick={handleNextHvptTrial}
              className="bg-paper-warm hover:bg-paper-2 border border-rule text-ink font-bold text-[11.5px] px-4 py-2.5 rounded-full flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <RefreshCw size={13} />
              <span>Paire suivante</span>
            </button>
          </div>
        </div>

        {hvptNotice && (
          <p
            role="status"
            className="text-xs font-semibold text-sauge bg-sauge-wash border border-sauge rounded-xl px-3.5 py-2 m-0"
          >
            {hvptNotice}
          </p>
        )}

        {/* Cartes de choix A / B */}
        <div className="grid grid-cols-2 gap-3 sm:gap-5">
          {(['a', 'b'] as const).map((side) => {
            const option = currentHvptPair[side];
            const isChosen = hvptChoice === side;
            const isCorrectTarget = hvptSecret === side;
            const revealed = hvptChoice !== null;

            let borderClass = hvptHeard
              ? 'border-rule hover:border-sauge'
              : 'border-dashed border-rule hover:border-sauge';
            if (revealed && isCorrectTarget) borderClass = 'border-sauge bg-sauge-wash';
            else if (revealed && isChosen && !isCorrectTarget)
              borderClass = 'border-terre bg-terre-wash';

            return (
              <button
                key={side}
                type="button"
                aria-pressed={isChosen}
                onClick={() => handleHvptAnswer(side)}
                className={`bg-paper-warm border-2 p-4 sm:p-6 rounded-2xl flex flex-col items-center gap-1 sm:gap-1.5 transition-all cursor-pointer shadow-sm ${borderClass}`}
              >
                <span className="font-serif text-[30px] sm:text-[36px] text-ink">{option.word}</span>
                <span className="font-ipa text-[17px] text-sauge font-bold">{option.ipa}</span>
                <span className="text-[11.5px] text-ink-3 text-center">{option.hint}</span>
              </button>
            );
          })}
        </div>

        {hvptChoice !== null && (
          <div
            className={`border-l-4 p-4 rounded-r-xl text-[13px] text-ink flex flex-col sm:flex-row sm:items-center justify-between gap-3 animate-in fade-in ${
              hvptChoice === hvptSecret
                ? 'bg-sauge-wash border-sauge'
                : 'bg-terre-wash border-terre'
            }`}
          >
            <div>
              <strong className="block mb-0.5 flex items-center gap-1.5">
                {hvptChoice === hvptSecret ? (
                  <>
                    <Check size={14} className="text-sauge" /> Exact ! Le mot prononcé était bien «{' '}
                    {currentHvptPair[hvptSecret].word} » ({currentHvptPair[hvptSecret].ipa}).
                  </>
                ) : (
                  <>
                    Attention : la voix a prononcé « {currentHvptPair[hvptSecret].word} » (
                    {currentHvptPair[hvptSecret].ipa}).
                  </>
                )}
              </strong>
              <span>{currentHvptPair.explanation}</span>
              <div className="flex items-center gap-2 mt-2 flex-wrap">
                <button
                  type="button"
                  disabled={hvptLoading}
                  onClick={() =>
                    void playHvptWord(currentHvptPair.a.word, currentHvptPair.language, false)
                  }
                  className="inline-flex items-center gap-1 text-[11px] font-bold px-3 py-2 sm:py-1 rounded-full bg-paper border border-rule hover:border-sauge text-ink cursor-pointer disabled:opacity-60"
                >
                  <Volume2 size={12} className="text-sauge" />
                  <span>Écouter « {currentHvptPair.a.word} »</span>
                </button>
                <button
                  type="button"
                  disabled={hvptLoading}
                  onClick={() =>
                    void playHvptWord(currentHvptPair.b.word, currentHvptPair.language, false)
                  }
                  className="inline-flex items-center gap-1 text-[11px] font-bold px-3 py-2 sm:py-1 rounded-full bg-paper border border-rule hover:border-prune text-ink cursor-pointer disabled:opacity-60"
                >
                  <Volume2 size={12} className="text-prune" />
                  <span>Écouter « {currentHvptPair.b.word} »</span>
                </button>
              </div>
            </div>
            <button
              type="button"
              onClick={handleNextHvptTrial}
              className="self-start sm:self-center flex-shrink-0 bg-paper border border-rule hover:border-prune text-xs font-bold text-prune px-4 py-2 rounded-full cursor-pointer"
            >
              Essai suivant →
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
