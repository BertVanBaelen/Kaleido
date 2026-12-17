import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { createApp } from './app.js';

describe('add-on server', () => {
  const clientRoot = mkdtempSync(join(tmpdir(), 'kaleido-client-'));
  writeFileSync(join(clientRoot, 'index.html'), '<!doctype html><title>Kaleido</title>');
  writeFileSync(join(clientRoot, 'manifest.webmanifest'), '{"display":"standalone"}');
  const server = createApp({ clientRoot });

  afterAll(async () => {
    await server.close();
    rmSync(clientRoot, { recursive: true });
  });

  it('reports healthy without caching', async () => {
    const response = await server.inject('/health');
    expect(response.statusCode).toBe(200);
    expect(response.headers['cache-control']).toBe('no-store');
    expect(response.json()).toEqual({ status: 'ok' });
  });

  it('returns 404 for unknown routes', async () => {
    const response = await server.inject('/anything');
    expect(response.statusCode).toBe(404);
  });

  it.each(['/', '/device-test'])('serves the same preview shell from %s', async (path) => {
    const response = await server.inject(path);
    expect(response.statusCode).toBe(200);
    expect(response.headers['content-type']).toContain('text/html');
    expect(response.body).toContain('<title>Kaleido</title>');
  });

  it('serves the manifest from the same origin', async () => {
    const response = await server.inject('/manifest.webmanifest');
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ display: 'standalone' });
  });

  it('leaves device probes unavailable without add-on configuration', async () => {
    const response = await server.inject({ method: 'POST', url: '/api/device-test/push-key' });
    expect(response.statusCode).toBe(404);
  });
});
