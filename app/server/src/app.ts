import { fileURLToPath } from 'node:url';
import fastifyStatic from '@fastify/static';
import Fastify, { type FastifyInstance } from 'fastify';

export function createApp({
  clientRoot = fileURLToPath(new URL('../../client/dist/', import.meta.url)),
}: { clientRoot?: string } = {}): FastifyInstance {
  const app = Fastify({ bodyLimit: 32 * 1024 });

  app.get('/health', (_request, reply) => {
    return reply.header('cache-control', 'no-store').send({ status: 'ok' });
  });
  app.register(fastifyStatic, { root: clientRoot, index: false });
  app.get('/', (_request, reply) =>
    reply.header('cache-control', 'no-cache').sendFile('index.html'),
  );
  return app;
}
