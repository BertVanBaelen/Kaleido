import type { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import fastifyCookie from '@fastify/cookie';
import fastifyStatic from '@fastify/static';
import Fastify, { type FastifyInstance, type FastifyReply } from 'fastify';
import { authRoutes } from './auth.js';
import { dayRoutes } from './days.js';
import { journalRoutes } from './journal.js';
import type { Options } from './config.js';
import { createMailer, type SendCode } from './mailer.js';
import { reminderRoutes } from './reminders.js';
import { sessionGuard, sessionRoutes } from './session.js';
import { syncRoutes } from './sync.js';

const isApi = (url: string) => /^\/api(?:[/?]|$)/.test(url);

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
  mailer?: SendCode | undefined;
}): FastifyInstance {
  const app = Fastify({ bodyLimit: 32 * 1024 });
  const { publicUrl, ownerEmail, smtp } = options;
  const signIn =
    publicUrl && ownerEmail && smtp
      ? { ownerEmail, mailer: mailer ?? createMailer(smtp, publicUrl) }
      : { ownerEmail: undefined, mailer: undefined };

  const requireSession = sessionGuard(db, now, signIn.ownerEmail !== undefined);

  app.addHook('onSend', async (request, reply) => {
    if (request.routeOptions.url?.startsWith('/api') || isApi(request.url)) {
      reply.header('cache-control', 'no-store');
    }
  });
  // Applies to /api/auth too. Without public_url sign-in answers 503 and no session is valid.
  app.addHook('onRequest', async (request, reply) => {
    if (
      publicUrl !== undefined &&
      request.method !== 'GET' &&
      (request.routeOptions.url?.startsWith('/api') || isApi(request.url)) &&
      request.headers.origin !== publicUrl.origin
    ) {
      return reply.code(403).send({ error: 'origin' });
    }
  });
  app.decorateRequest('sessionHash', '');
  app.decorateRequest('userId', 0);
  app.register(fastifyCookie);
  app.register(authRoutes, { prefix: '/api/auth', db, now, requireSession, ...signIn });
  app.register(sessionRoutes, { prefix: '/api', db, requireSession });
  app.register(journalRoutes, { prefix: '/api', db, now, requireSession });
  app.register(dayRoutes, { prefix: '/api', db, now, requireSession });
  app.register(syncRoutes, { prefix: '/api', db, requireSession });
  app.register(reminderRoutes, { prefix: '/api', db, now, requireSession });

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
  const shell = (reply: FastifyReply) =>
    reply.header('cache-control', 'no-cache').sendFile('index.html');
  app.get('/', (_request, reply) => shell(reply));
  // Client routes such as /settings load the app shell; unknown API paths stay JSON 404s.
  app.setNotFoundHandler((request, reply) => {
    if (request.method !== 'GET' || isApi(request.url)) {
      return reply.code(404).send({ error: 'not_found' });
    }
    return shell(reply);
  });
  return app;
}
