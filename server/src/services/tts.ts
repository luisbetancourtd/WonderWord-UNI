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

function buildDirectorPrompt(text: string, language: string, mode: 'reading' | 'shadowing'): string {
  const cleanText = text.replace(/\s+/g, ' ').trim();
  const wordCount = cleanText.split(/\s+/).filter(Boolean).length;
  if (mode === 'shadowing' && wordCount <= 4) {
    const shortMap: Record<string, string> = {
      fr: 'Prononce distinctement et calmement en français standard exactement ce qui suit, sans rien ajouter avant ni après :',
      de: 'Sprich deutlich und ruhig auf Hochdeutsch genau das Folgende aus, ohne etwas hinzuzufügen:',
      en: 'Pronounce clearly and calmly in standard English exactly the following, adding nothing before or after:',
      es: 'Pronuncia con claridad y calma en español exactamente lo siguiente, sin añadir nada antes ni después:',
      ru: 'Произнеси чётко и спокойно по-русски точно следующее, ничего не добавляя:',
    };
    return `${shortMap[language] || shortMap.fr}\n\n${cleanText}`;
  }

  const langInstructionMap: Record<string, string> = {
    fr:
      mode === 'shadowing'
        ? 'Lis à voix haute exactement le texte français suivant avec un accent français standard très naturel, une articulation nette des voyelles et des liaisons obligatoires, sans rien ajouter avant ni après :'
        : 'Lis à voix haute exactement le passage littéraire français suivant d’une voix posée, expressive et naturelle comme un livre audio professionnel, sans rien ajouter avant ni après :',
    de:
      mode === 'shadowing'
        ? 'Lies genau den folgenden deutschen Text laut vor, mit sehr natürlicher Hochdeutsch-Aussprache und klarer Artikulation, ohne etwas hinzuzufügen:'
        : 'Lies genau den folgenden deutschen Literaturauszug laut vor, ruhig, ausdrucksstark und natürlich wie ein professionelles Hörbuch, ohne etwas hinzuzufügen:',
    en:
      mode === 'shadowing'
        ? 'Read aloud the exact following English text with clear, natural native pronunciation and steady cadence, adding nothing before or after:'
        : 'Read aloud the exact following English literary passage in a calm, expressive audiobook voice, adding nothing before or after:',
    es:
      mode === 'shadowing'
        ? 'Lee en voz alta exactamente el siguiente texto en español con pronunciación nativa clara y natural, sin añadir nada antes ni después:'
        : 'Lee en voz alta exactamente el siguiente fragmento literario en español con voz natural de audiolibro, sin añadir nada antes ni después:',
    ru:
      mode === 'shadowing'
        ? 'Прочитай вслух точно следующий текст на русском языке с чётким естественным произношением, ничего не добавляя:'
        : 'Прочитай вслух точно следующий литературный отрывок на русском языке выразительным голосом аудиокниги, ничего не добавляя:',
  };

  const prefix = langInstructionMap[language] || langInstructionMap.fr;
  return `${prefix}\n\n${cleanText}`;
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
    .update(`gemini:${config.geminiTtsModel}:${voiceName}:${language}:${mode}:${cleanText}`)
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

  // 3. Appeler Google AI Studio REST API (gemini-2.5-flash-preview-tts)
  const model = config.geminiTtsModel || 'gemini-2.5-flash-preview-tts';
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const promptText = buildDirectorPrompt(cleanText, language, mode);
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 28000);

  try {
    const resp = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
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
