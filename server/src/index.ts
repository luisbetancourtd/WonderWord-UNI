import Fastify from 'fastify';
import cors from '@fastify/cors';
import jwt from '@fastify/jwt';
import multipart from '@fastify/multipart';
import { config } from './config.js';
import prismaPlugin from './plugins/prisma.js';
import authRoutes from './routes/auth.js';
import bookRoutes from './routes/books.js';
import ttsRoutes from './routes/tts.js';
import phoneticsRoutes from './routes/phonetics.js';

const server = Fastify({ logger: true });

async function main() {
  await server.register(cors, {
    origin: true,
    credentials: true,
  });

  await server.register(jwt, {
    secret: config.jwtSecret,
    sign: {
      expiresIn: '7d',
    },
  });

  await server.register(multipart, {
    limits: {
      fileSize: 15 * 1024 * 1024,
      files: 2,
      fields: 8,
      parts: 12,
    },
  });

  await server.register(prismaPlugin);

  await server.register(authRoutes, { prefix: '/api/auth' });
  await server.register(bookRoutes, { prefix: '/api/books' });
  await server.register(ttsRoutes, { prefix: '/api/tts' });
  await server.register(phoneticsRoutes, { prefix: '/api/phonetics' });

  server.get('/api/health', async () => {
    return { status: 'ok', timestamp: new Date() };
  });

  try {
    await server.listen({ port: config.port, host: config.host });
    server.log.info(`🚀 Serveur WonderWord démarré sur http://${config.host}:${config.port}`);
  } catch (err) {
    server.log.error(err);
    process.exit(1);
  }
}

main();
