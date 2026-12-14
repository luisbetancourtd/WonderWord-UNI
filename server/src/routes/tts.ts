import { FastifyInstance } from 'fastify';
import { config } from '../config.js';
import { GEMINI_TTS_VOICES, synthesizeWithGeminiTts } from '../services/tts.js';

export default async function ttsRoutes(server: FastifyInstance) {
  // 1. Statut du moteur TTS HD et liste des voix disponibles
  server.get('/status', async () => {
    const configured = Boolean(config.geminiApiKey && config.geminiApiKey.trim().length > 10);
    return {
      configured,
      provider: configured ? 'gemini' : 'browser',
      model: configured ? config.geminiTtsModel : 'Web Speech API',
      voices: GEMINI_TTS_VOICES,
    };
  });

  // 2. Synthèse vocale haute définition (Gemini 2.5 Flash TTS + cache disque WAV)
  server.post('/speak', async (request, reply) => {
    // Réservé aux sessions connectées : évite que n'importe qui consomme le quota Gemini
    try {
      await request.jwtVerify();
    } catch {
      return reply.status(401).send({ message: 'Non autorisé' });
    }

    const { text, language, voiceName, mode } = (request.body || {}) as {
      text?: string;
      language?: string;
      voiceName?: string;
      mode?: 'reading' | 'shadowing';
    };

    if (!text || !text.trim()) {
      return reply.status(400).send({ message: 'Le champ « text » est requis.' });
    }

    try {
      const result = await synthesizeWithGeminiTts({
        text,
        language,
        voiceName,
        mode,
      });

      reply
        .header('Content-Type', result.mimeType)
        .header('Content-Length', String(result.buffer.length))
        .header('Cache-Control', 'public, max-age=86400')
        .header('X-TTS-Provider', result.provider)
        .header('X-TTS-Voice', result.voiceName)
        .header('X-TTS-Cache', result.cached ? 'HIT' : 'MISS');

      return reply.send(result.buffer);
    } catch (err: any) {
      const status = typeof err?.statusCode === 'number' ? err.statusCode : 503;
      server.log.warn({ err }, 'Gemini TTS indisponible, bascule vers voix navigateur recommandée');
      return reply.status(status).send({
        fallback: true,
        code: err?.code || 'TTS_UNAVAILABLE',
        message: err?.message || 'Service TTS HD indisponible.',
      });
    }
  });
}
