import type { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import fastifyCookie from '@fastify/cookie';
import fastifyStatic from '@fastify/static';
import Fastify, { type FastifyInstance } from 'fastify';
import { authRoutes } from './auth.js';
import type { Options } from './config.js';
import { createMailer, type SendCode } from './mailer.js';

export function createApp({
  db,
  options,
  clientRoot = fileURLToPath(new URL('../../client/dist/', import.meta.url)),
  now = Date.now,
  mailer,
}: {
  db: DatabaseSync;
  options: Options;
  clientRoot?: string;
  now?: () => number;
  mailer?: SendCode;
}): FastifyInstance {
  const app = Fastify({ bodyLimit: 32 * 1024 });
  const { publicUrl, ownerEmail, smtp } = options;
  const signIn =
    publicUrl && ownerEmail && smtp
      ? { ownerEmail, mailer: mailer ?? createMailer(smtp, publicUrl) }
      : { ownerEmail: undefined, mailer: undefined };

  app.addHook('onSend', async (request, reply) => {
    if (/^\/api(?:[/?]|$)/.test(request.url)) {
      reply.header('cache-control', 'no-store');
    }
  });
  app.register(fastifyCookie);
  app.register(authRoutes, { prefix: '/api/auth', db, now, ...signIn });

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
