import { fileURLToPath } from 'node:url';
import fastifyStatic from '@fastify/static';
import Fastify, { type FastifyInstance } from 'fastify';
import type { PreviewOptions } from './config.js';
import { registerDeviceTest } from './device-test.js';

export function createApp({
  clientRoot = fileURLToPath(new URL('../../client/dist/', import.meta.url)),
  publicUrl,
  deviceTestToken,
}: PreviewOptions & { clientRoot?: string } = {}): FastifyInstance {
  const app = Fastify({ bodyLimit: 32 * 1024 });

  app.get('/health', (_request, reply) => {
    return reply.header('cache-control', 'no-store').send({ status: 'ok' });
  });
  app.register(fastifyStatic, { root: clientRoot, index: false });
  for (const path of ['/', '/device-test']) {
    app.get(path, (_request, reply) =>
      reply.header('cache-control', 'no-cache').sendFile('index.html'),
    );
  }
  if (publicUrl && deviceTestToken) {
    app.register(
      (preview, _options, done) => {
        registerDeviceTest(preview, { publicUrl, deviceTestToken });
        done();
      },
      { prefix: '/api/device-test' },
    );
  }
  return app;
}
