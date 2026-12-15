import { FastifyInstance } from 'fastify';
import { config } from '../config.js';

const MAX_AUDIO_BYTES = 15 * 1024 * 1024;
// Champs texte relayés au microservice, avec leur longueur maximale.
const TEXT_FIELDS: Record<string, number> = {
  target_text: 600,
  target_word: 80,
  target_ipa: 120,
  language: 5,
  reference_rate: 6,
};

// Chaque analyse coûte plusieurs secondes de CPU Praat et jusqu'à 3 appels Gemini
// (ASR + coach) : limite glissante par utilisateur, en mémoire (instance unique).
const ANALYSES_PER_WINDOW = 12;
const WINDOW_MS = 60_000;
const recentAnalyses = new Map<string, number[]>();

function takeAnalysisSlot(userId: string): number {
  const now = Date.now();
  const recent = (recentAnalyses.get(userId) || []).filter((t) => now - t < WINDOW_MS);
  if (recent.length >= ANALYSES_PER_WINDOW) {
    recentAnalyses.set(userId, recent);
    return Math.ceil((WINDOW_MS - (now - recent[0])) / 1000);
  }
  recent.push(now);
  recentAnalyses.set(userId, recent);
  if (recentAnalyses.size > 5_000) {
    for (const [key, times] of recentAnalyses) {
      if (times.every((t) => now - t >= WINDOW_MS)) recentAnalyses.delete(key);
    }
  }
  return 0;
}

/**
 * Proxy authentifié vers le microservice Python/Praat.
 *
 * Le navigateur envoie un WAV PCM mono 16 kHz (encodé côté client) ; le
 * microservice se charge de l'analyse formantique et du DTW.  Le service
 * phonétique n'est jamais exposé directement : seul le backend Node y accède,
 * ce qui permet de garder l'authentification JWT et les limites de taille.
 */
export default async function phoneticsRoutes(server: FastifyInstance) {
  server.get('/health', async (_request, reply) => {
    try {
      const response = await fetch(`${config.phoneticsServiceUrl}/health`, {
        signal: AbortSignal.timeout(4_000),
      });
      if (!response.ok) {
        return reply.status(503).send({ status: 'unavailable', praat: false });
      }
      const data = await response.json();
      return data;
    } catch {
      return reply.status(503).send({ status: 'unavailable', praat: false });
    }
  });

  server.post('/analyze', async (request, reply) => {
    let userId: string;
    try {
      const payload = await request.jwtVerify<{ userId?: string; id?: string; sub?: string }>();
      userId = String(payload.userId || payload.id || payload.sub || request.ip);
    } catch {
      return reply.status(401).send({ message: 'Non autorisé' });
    }

    const retryAfter = takeAnalysisSlot(userId);
    if (retryAfter > 0) {
      reply.header('Retry-After', String(retryAfter));
      return reply.status(429).send({
        message: `Beaucoup d’analyses en peu de temps : patientez ${retryAfter} s avant le prochain essai.`,
      });
    }

    const form = new FormData();
    let hasAudio = false;

    try {
      for await (const part of request.parts()) {
        if (part.type === 'file') {
          const buffer = await part.toBuffer();

          if (part.fieldname !== 'audio' && part.fieldname !== 'reference_audio') {
            continue;
          }
          if (buffer.length === 0) {
            continue;
          }
          if (buffer.length > MAX_AUDIO_BYTES) {
            return reply.status(413).send({
              message: 'Fichier audio trop volumineux (15 Mo maximum).',
            });
          }

          form.append(
            part.fieldname,
            new Blob([new Uint8Array(buffer)], {
              type: part.mimetype || 'application/octet-stream',
            }),
            part.filename || `${part.fieldname}.wav`
          );
          if (part.fieldname === 'audio') {
            hasAudio = true;
          }
          continue;
        }

        const maxLength = TEXT_FIELDS[part.fieldname];
        if (maxLength) {
          form.append(part.fieldname, String(part.value ?? '').slice(0, maxLength));
        }
      }
    } catch (error) {
      const code = (error as { code?: string })?.code;
      if (code === 'FST_REQ_FILE_TOO_LARGE') {
        return reply.status(413).send({
          message: 'Fichier audio trop volumineux (15 Mo maximum).',
        });
      }
      request.log.error(error);
      return reply.status(400).send({ message: 'Formulaire multipart invalide.' });
    }

    if (!hasAudio) {
      return reply.status(400).send({ message: 'Enregistrement audio manquant.' });
    }

    // Langue maternelle de l'apprenant : le coach adapte ses conseils aux
    // interférences typiques (ex. hispanophone : /y/ prononcé /u/).
    try {
      const learner = await server.prisma.user.findUnique({
        where: { id: userId },
        select: { nativeLang: true },
      });
      if (learner?.nativeLang) {
        form.append('native_language', learner.nativeLang.slice(0, 5));
      }
    } catch {
      // Le profil est facultatif pour l'analyse.
    }

    try {
      const response = await fetch(`${config.phoneticsServiceUrl}/analyze`, {
        method: 'POST',
        body: form,
        signal: AbortSignal.timeout(90_000),
      });

      const payload = await response
        .json()
        .catch(() => ({ message: 'Réponse invalide du laboratoire phonétique.' }));

      return reply.status(response.status).send(payload);
    } catch (error) {
      request.log.error(error);
      return reply.status(503).send({
        message:
          'Le laboratoire phonétique est indisponible pour le moment. Réessayez dans quelques instants.',
      });
    }
  });
}
