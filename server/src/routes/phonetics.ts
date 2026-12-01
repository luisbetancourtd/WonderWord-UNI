import { FastifyInstance } from 'fastify';
import { config } from '../config.js';

const MAX_AUDIO_BYTES = 15 * 1024 * 1024;
const TEXT_FIELDS = new Set(['target_text', 'target_word', 'target_ipa', 'language']);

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
    try {
      await request.jwtVerify();
    } catch {
      return reply.status(401).send({ message: 'Non autorisé' });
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

        if (TEXT_FIELDS.has(part.fieldname)) {
          form.append(part.fieldname, String(part.value));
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
