import type { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import fastifyStatic from '@fastify/static';
import Fastify, { type FastifyInstance } from 'fastify';
import type { Options } from './config.js';

export function createApp({
  db,
  clientRoot = fileURLToPath(new URL('../../client/dist/', import.meta.url)),
}: {
  db: DatabaseSync;
  options: Options;
  clientRoot?: string;
  now?: () => number;
}): FastifyInstance {
  const app = Fastify({ bodyLimit: 32 * 1024 });

  app.get('/health', (_request, reply) => {
    reply.header('cache-control', 'no-store');
    try {
      db.prepare('SELECT 1').get();
    } catch {
      return reply.code(503).send({ status: 'unavailable' });
    }
    return reply.send({ status: 'ok' });
  });
  app.register(fastifyStatic, { root: clientRoot, index: false });
  app.get('/', (_request, reply) =>
    reply.header('cache-control', 'no-cache').sendFile('index.html'),
  );
  return app;
}
