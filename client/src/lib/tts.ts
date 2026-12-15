export interface TtsVoiceItem {
  id: string;
  label: string;
  description: string;
  gender: 'F' | 'M';
}

export const DEFAULT_GEMINI_VOICES: TtsVoiceItem[] = [
  { id: 'Aoede', label: 'Aoede', description: 'Chaleureuse & littéraire', gender: 'F' },
  { id: 'Kore', label: 'Kore', description: 'Claire & précise', gender: 'F' },
  { id: 'Charon', label: 'Charon', description: 'Grave & narrative', gender: 'M' },
  { id: 'Puck', label: 'Puck', description: 'Vive & expressive', gender: 'M' },
  { id: 'Leda', label: 'Leda', description: 'Douce & posée', gender: 'F' },
  { id: 'Orus', label: 'Orus', description: 'Calme & académique', gender: 'M' },
];

// Cache côté navigateur des URLs Blob WAV pour lecture instantanée sans rappel réseau
const clientAudioBlobCache = new Map<string, { url: string; blob: Blob }>();

const LOCALE_MAP: Record<string, string> = {
  fr: 'fr-FR',
  de: 'de-DE',
  en: 'en-US',
  es: 'es-ES',
  ru: 'ru-RU',
};

/**
 * Sélectionne la meilleure voix disponible du navigateur (en priorisant les voix Natural/Neural/Google)
 */
export function pickBestBrowserVoice(lang: string): SpeechSynthesisVoice | undefined {
  if (!('speechSynthesis' in window)) return undefined;
  const voices = window.speechSynthesis.getVoices();
  const candidates = voices.filter((v) => v.lang.toLowerCase().startsWith(lang.toLowerCase()));
  if (candidates.length === 0) return undefined;

  return (
    candidates.find((v) => /natural|neural|online|google|premium|enhanced/i.test(v.name)) ||
    candidates.find((v) => !v.localService) ||
    candidates[0]
  );
}

/**
 * Synthèse vocale rapide navigateur (idéale pour les mots isolés au clic : 0 ms, 0 quota)
 */
export function speakWithBrowserTts(
  text: string,
  lang = 'fr',
  rate = 1.0,
  callbacks?: {
    onStart?: () => void;
    onProgress?: (pct: number) => void;
    onEnd?: () => void;
    onError?: () => void;
  }
): SpeechSynthesisUtterance | null {
  if (!('speechSynthesis' in window)) {
    callbacks?.onError?.();
    return null;
  }
  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = LOCALE_MAP[lang] || 'fr-FR';
  utterance.rate = rate;

  const bestVoice = pickBestBrowserVoice(lang);
  if (bestVoice) utterance.voice = bestVoice;

  utterance.onstart = () => callbacks?.onStart?.();
  utterance.onboundary = (event) => {
    if (text.length > 0 && typeof event.charIndex === 'number') {
      callbacks?.onProgress?.(Math.min(100, Math.round((event.charIndex / text.length) * 100)));
    }
  };
  utterance.onend = () => {
    callbacks?.onProgress?.(100);
    callbacks?.onEnd?.();
  };
  utterance.onerror = () => callbacks?.onError?.();

  window.speechSynthesis.speak(utterance);
  return utterance;
}

export interface NeuralAudioResult {
  audioUrl: string;
  blob: Blob;
  provider: 'gemini';
  voiceName: string;
  cached: boolean;
}

/**
 * Crée un élément HTMLAudioElement pendant le geste synchrone de l'utilisateur
 * afin qu'iOS Safari autorise `.play()` même après un `await fetch(...)`.
 */
export function createUnlockedAudio(): HTMLAudioElement {
  const audio = new Audio();
  audio.preload = 'auto';
  try {
    audio.load();
  } catch {
    // Ignorer sur les environnements sans média
  }
  return audio;
}

/**
 * Appelle le backend /api/tts/speak (Google AI Studio Gemini 3.8 Flash TTS + cache WAV)
 * Retourne un objectURL et son Blob WAV prêt pour HTMLAudioElement ou référence Praat, ou null si indisponible.
 */
export async function fetchNeuralTtsAudio(params: {
  text: string;
  language: string;
  voiceName?: string;
  mode?: 'reading' | 'shadowing';
}): Promise<NeuralAudioResult | null> {
  const cleanText = params.text.replace(/\s+/g, ' ').trim();
  if (!cleanText) return null;

  const voice = params.voiceName || (params.mode === 'shadowing' ? 'Kore' : 'Aoede');
  const cacheKey = `${params.mode || 'reading'}:${params.language}:${voice}:${cleanText}`;
  const cachedEntry = clientAudioBlobCache.get(cacheKey);
  if (cachedEntry) {
    return {
      audioUrl: cachedEntry.url,
      blob: cachedEntry.blob,
      provider: 'gemini',
      voiceName: voice,
      cached: true,
    };
  }

  try {
    const token = localStorage.getItem('wonderword_token');
    const resp = await fetch('/api/tts/speak', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({
        text: cleanText,
        language: params.language,
        voiceName: voice,
        mode: params.mode || 'reading',
      }),
    });

    if (!resp.ok) {
      return null;
    }

    const blob = await resp.blob();
    if (!blob || blob.size < 64) {
      return null;
    }

    const objectUrl = URL.createObjectURL(blob);
    clientAudioBlobCache.set(cacheKey, { url: objectUrl, blob });

    return {
      audioUrl: objectUrl,
      blob,
      provider: 'gemini',
      voiceName: resp.headers.get('X-TTS-Voice') || voice,
      cached: resp.headers.get('X-TTS-Cache') === 'HIT',
    };
  } catch {
    return null;
  }
}
