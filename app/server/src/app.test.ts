import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { createApp } from './app.js';
import { openDatabase } from './db.js';

describe('add-on server', () => {
  const clientRoot = mkdtempSync(join(tmpdir(), 'kaleido-client-'));
  writeFileSync(join(clientRoot, 'index.html'), '<!doctype html><title>Kaleido</title>');
  writeFileSync(join(clientRoot, 'manifest.webmanifest'), '{"display":"standalone"}');
  const db = openDatabase(':memory:');
  const server = createApp({ db, options: {}, clientRoot });

  afterAll(async () => {
    await server.close();
    db.close();
    rmSync(clientRoot, { recursive: true });
  });

  it('reports healthy without caching', async () => {
    const response = await server.inject('/health');
    expect(response.statusCode).toBe(200);
    expect(response.headers['cache-control']).toBe('no-store');
    expect(response.headers['content-security-policy']).toContain("frame-ancestors 'none'");
    expect(response.json()).toEqual({ status: 'ok' });
  });

  it('reports unhealthy when the database fails', async () => {
    const closedDb = openDatabase(':memory:');
    closedDb.close();
    const unhealthy = createApp({ db: closedDb, options: {}, clientRoot });
    const response = await unhealthy.inject('/health');
    expect(response.statusCode).toBe(503);
    expect(response.headers['cache-control']).toBe('no-store');
    expect(response.json()).toEqual({ status: 'unavailable' });
    await unhealthy.close();
  });

  it('serves the app shell for client routes and JSON 404s for unknown API paths', async () => {
    const page = await server.inject('/settings');
    expect(page.statusCode).toBe(200);
    expect(page.headers['content-type']).toContain('text/html');
    const api = await server.inject('/api/nope');
    expect(api.statusCode).toBe(404);
    expect(api.json()).toEqual({ error: 'not_found' });
  });

  it('serves the app shell from /', async () => {
    const response = await server.inject('/');
    expect(response.statusCode).toBe(200);
    expect(response.headers['content-type']).toContain('text/html');
    expect(response.body).toContain('<title>Kaleido</title>');
  });

  it('serves the manifest from the same origin', async () => {
    const response = await server.inject('/manifest.webmanifest');
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ display: 'standalone' });
  });
});
