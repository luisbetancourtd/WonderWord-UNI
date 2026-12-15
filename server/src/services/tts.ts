import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { config } from '../config.js';

export interface TtsVoiceOption {
  id: string;
  label: string;
  description: string;
  gender: 'F' | 'M';
}

export const GEMINI_TTS_VOICES: TtsVoiceOption[] = [
  { id: 'Aoede', label: 'Aoede', description: 'Chaleureuse & littéraire (Prose)', gender: 'F' },
  { id: 'Kore', label: 'Kore', description: 'Claire & précise (Shadowing)', gender: 'F' },
  { id: 'Charon', label: 'Charon', description: 'Grave & narrative (Classiques)', gender: 'M' },
  { id: 'Puck', label: 'Puck', description: 'Vive & expressive (Dialogues)', gender: 'M' },
  { id: 'Leda', label: 'Leda', description: 'Douce & posée (Poésie)', gender: 'F' },
  { id: 'Orus', label: 'Orus', description: 'Calme & académique', gender: 'M' },
];

const ALLOWED_VOICES = new Set(GEMINI_TTS_VOICES.map((v) => v.id));

// Cache mémoire léger (LRU simple de 60 extraits max) + cache disque persistant
const memoryCache = new Map<string, { buffer: Buffer; mimeType: string }>();
const MAX_MEMORY_CACHE_ENTRIES = 60;

/**
 * Encapsule un flux audio PCM linéaire 16 bits mono (sortie native de Gemini TTS)
 * dans un conteneur WAV standard lisible par tous les navigateurs (<audio>).
 */
function wrapPcm16AsWav(pcmBuffer: Buffer, sampleRate = 24000, numChannels = 1): Buffer {
  const bitsPerSample = 16;
  const byteRate = (sampleRate * numChannels * bitsPerSample) / 8;
  const blockAlign = (numChannels * bitsPerSample) / 8;
  const dataSize = pcmBuffer.length;
  const header = Buffer.alloc(44);

  header.write('RIFF', 0);
  header.writeUInt32LE(36 + dataSize, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16); // Subchunk1Size (PCM)
  header.writeUInt16LE(1, 20); // AudioFormat = 1 (PCM)
  header.writeUInt16LE(numChannels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bitsPerSample, 34);
  header.write('data', 36);
  header.writeUInt32LE(dataSize, 40);

  return Buffer.concat([header, pcmBuffer]);
}

// The 3.x TTS models read any instruction placed before the text aloud
// ("Lis à voix haute…" ended up in the reference audio and in the DTW).
// Plain text gives a natural standard reading and an exact Shadowing model;
// language and mode stay in the cache key only.
function buildDirectorPrompt(text: string, _language: string, _mode: 'reading' | 'shadowing'): string {
  return text.replace(/\s+/g, ' ').trim();
}

async function ensureCacheDir(): Promise<string> {
  const dir = config.ttsCacheDir || path.join(process.cwd(), 'tts-cache');
  try {
    await fs.mkdir(dir, { recursive: true });
    return dir;
  } catch {
    const fallbackDir = path.join('/tmp', 'wonderword-tts-cache');
    await fs.mkdir(fallbackDir, { recursive: true }).catch(() => {});
    return fallbackDir;
  }
}

export interface SynthesizeSpeechResult {
  buffer: Buffer;
  mimeType: string;
  cached: boolean;
  provider: 'gemini';
  voiceName: string;
}

export async function synthesizeWithGeminiTts(params: {
  text: string;
  language?: string;
  voiceName?: string;
  mode?: 'reading' | 'shadowing';
}): Promise<SynthesizeSpeechResult> {
  const apiKey = config.geminiApiKey?.trim();
  if (!apiKey) {
    const err = new Error('GEMINI_API_KEY non configurée sur le serveur.');
    (err as any).statusCode = 503;
    (err as any).code = 'TTS_NOT_CONFIGURED';
    throw err;
  }

  const language = ['fr', 'de', 'en', 'es', 'ru'].includes((params.language || '').toLowerCase())
    ? (params.language || 'fr').toLowerCase()
    : 'fr';
  const mode: 'reading' | 'shadowing' = params.mode === 'shadowing' ? 'shadowing' : 'reading';
  const defaultVoice = mode === 'shadowing' ? 'Kore' : 'Aoede';
  const voiceName =
    params.voiceName && ALLOWED_VOICES.has(params.voiceName) ? params.voiceName : defaultVoice;

  // Limiter la longueur pour garantir une réponse rapide et préserver le quota gratuit AI Studio
  const cleanText = params.text.replace(/\s+/g, ' ').trim().slice(0, 2600);
  if (!cleanText) {
    const err = new Error('Texte vide pour la synthèse vocale.');
    (err as any).statusCode = 400;
    throw err;
  }

  const cacheKey = crypto
    .createHash('sha256')
    // "plain-v2": audio generated before the plain-text request must not be reused.
    .update(`gemini:plain-v2:${config.geminiTtsModel}:${voiceName}:${language}:${mode}:${cleanText}`)
    .digest('hex');

  // 1. Vérifier le cache mémoire
  const memHit = memoryCache.get(cacheKey);
  if (memHit) {
    return {
      buffer: memHit.buffer,
      mimeType: memHit.mimeType,
      cached: true,
      provider: 'gemini',
      voiceName,
    };
  }

  // 2. Vérifier le cache disque persistant (survit aux redémarrages de conteneur)
  const cacheDir = await ensureCacheDir();
  const diskPath = path.join(cacheDir, `${cacheKey}.wav`);
  try {
    const diskBuf = await fs.readFile(diskPath);
    if (diskBuf.length > 44) {
      memoryCache.set(cacheKey, { buffer: diskBuf, mimeType: 'audio/wav' });
      return {
        buffer: diskBuf,
        mimeType: 'audio/wav',
        cached: true,
        provider: 'gemini',
        voiceName,
      };
    }
  } catch {
    // Cache miss
  }

  // 3. Appeler Google AI Studio REST API (clé dans l'en-tête, jamais dans l'URL)
  const model = config.geminiTtsModel;
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;

  const promptText = buildDirectorPrompt(cleanText, language, mode);
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 28000);

  try {
    const resp = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
      body: JSON.stringify({
        contents: [
          {
            parts: [{ text: promptText }],
          },
        ],
        generationConfig: {
          responseModalities: ['AUDIO'],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: {
                voiceName,
              },
            },
          },
        },
      }),
      signal: controller.signal,
    });
    clearTimeout(timeoutId);

    if (!resp.ok) {
      const errorBody = await resp.text().catch(() => '');
      const err = new Error(
        resp.status === 429
          ? 'Quota temporaire Google AI Studio atteint (429).'
          : `Erreur API Gemini TTS (${resp.status}): ${errorBody.slice(0, 180)}`
      );
      (err as any).statusCode = resp.status === 429 ? 429 : 502;
      (err as any).code = resp.status === 429 ? 'TTS_RATE_LIMITED' : 'TTS_UPSTREAM_ERROR';
      throw err;
    }

    const json = (await resp.json()) as any;
    const inlineData = json?.candidates?.[0]?.content?.parts?.find((p: any) => p?.inlineData?.data)?.inlineData;

    if (!inlineData?.data) {
      const err = new Error('Réponse Gemini TTS sans flux audio.');
      (err as any).statusCode = 502;
      throw err;
    }

    const rawBytes = Buffer.from(inlineData.data, 'base64');
    const rawMime: string = inlineData.mimeType || 'audio/L16;codec=pcm;rate=24000';

    let finalBuffer: Buffer;
    let finalMime = 'audio/wav';

    if (/audio\/(?:wav|mpeg|mp3|ogg|webm)/i.test(rawMime)) {
      finalBuffer = rawBytes;
      finalMime = rawMime;
    } else {
      const rateMatch = rawMime.match(/rate=(\d+)/i);
      const sampleRate = rateMatch ? parseInt(rateMatch[1], 10) : 24000;
      finalBuffer = wrapPcm16AsWav(rawBytes, sampleRate, 1);
      finalMime = 'audio/wav';
    }

    // Stocker en mémoire et sur disque
    if (memoryCache.size >= MAX_MEMORY_CACHE_ENTRIES) {
      const oldestKey = memoryCache.keys().next().value;
      if (oldestKey) memoryCache.delete(oldestKey);
    }
    memoryCache.set(cacheKey, { buffer: finalBuffer, mimeType: finalMime });
    fs.writeFile(diskPath, finalBuffer).catch(() => {});

    return {
      buffer: finalBuffer,
      mimeType: finalMime,
      cached: false,
      provider: 'gemini',
      voiceName,
    };
  } catch (err: any) {
    clearTimeout(timeoutId);
    if (err?.name === 'AbortError') {
      const timeoutErr = new Error('Délai dépassé lors de la génération audio Gemini TTS.');
      (timeoutErr as any).statusCode = 504;
      throw timeoutErr;
    }
    throw err;
  }
}
