import type { InjectOptions } from 'fastify';
import { afterAll, describe, expect, it, vi } from 'vitest';
import * as webPush from 'web-push';
import { createApp } from './app.js';

vi.mock('web-push', async (importOriginal) => ({
  ...(await importOriginal<typeof webPush>()),
  sendNotification: vi.fn<typeof webPush.sendNotification>(),
}));

describe('temporary device test', () => {
  const origin = 'https://journal.example.test';
  const token = 'a'.repeat(43);
  const headers = { origin, authorization: `Bearer ${token}` };
  const server = createApp({ publicUrl: new URL(origin), deviceTestToken: token });

  function post(path: string, overrides: Partial<InjectOptions> = {}) {
    return server.inject({
      method: 'POST',
      url: `/api/device-test/${path}`,
      headers,
      ...overrides,
    });
  }

  afterAll(async () => {
    await server.close();
  });

  it.each([
    { origin },
    { origin, authorization: `Bearer ${'b'.repeat(43)}` },
    { authorization: headers.authorization },
    { origin: 'https://other.example.test', authorization: headers.authorization },
  ])('does not reveal the push key to an unauthorized request', async (override) => {
    const response = await post('push-key', { headers: override });
    expect(response.statusCode).toBe(403);
    expect(response.headers['cache-control']).toBe('no-store');
  });

  it('exposes only the public VAPID key to the authorized device', async () => {
    const response = await post('push-key');
    expect(response.statusCode).toBe(200);
    const result = response.json<{ publicKey: string }>();
    expect(Object.keys(result)).toEqual(['publicKey']);
    expect(result.publicKey).toMatch(/^[\w-]{87}$/);
    expect(response.headers['cache-control']).toBe('no-store');
  });

  it.each([
    'http://fcm.googleapis.com/fcm/send/test',
    'https://other.example.test',
    'https://fcm.googleapis.com.other.example.test',
    'https://web.push.apple.com:8443/test',
  ])('refuses a push subscription with an unsafe endpoint', async (endpoint) => {
    const response = await post('push', {
      payload: { endpoint, keys: { auth: 'a'.repeat(22), p256dh: 'a'.repeat(87) } },
    });
    expect(response.statusCode).toBe(400);
  });

  it('dispatches a test message to an allowed subscription', async () => {
    const subscription = {
      endpoint: 'https://fcm.googleapis.com/fcm/send/test',
      keys: { auth: 'a'.repeat(22), p256dh: 'a'.repeat(87) },
    };
    const send = vi
      .mocked(webPush.sendNotification)
      .mockResolvedValue({ statusCode: 201, body: '', headers: {} });
    try {
      expect((await post('push', { payload: subscription })).statusCode).toBe(204);
      expect(send).toHaveBeenCalledExactlyOnceWith(
        subscription,
        'device-test',
        expect.objectContaining({ TTL: 60 }),
      );
    } finally {
      send.mockRestore();
    }
  });

  it('rejects registration without a challenge and consumes failed attempts', async () => {
    expect((await post('register', { payload: {} })).statusCode).toBe(409);

    const options = await post('register-options');
    expect(options.statusCode).toBe(200);
    expect(options.json()).toMatchObject({ rp: { id: 'journal.example.test' } });
    expect((await post('register', { payload: {} })).statusCode).toBe(400);
    expect((await post('register', { payload: {} })).statusCode).toBe(409);
  });

  it('accepts only the preview attestation format', async () => {
    const attestationObject = Buffer.from('a163666d74667061636b6564', 'hex').toString('base64url');
    expect((await post('register-options')).statusCode).toBe(200);
    const response = await post('register', { payload: { response: { attestationObject } } });
    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({
      error: 'Preview passkeys only accept anonymous attestation.',
    });
  });

  it('rejects an expired challenge', async () => {
    const now = Date.now();
    try {
      vi.setSystemTime(now);
      expect((await post('register-options')).statusCode).toBe(200);
      vi.setSystemTime(now + 121_000);
      expect((await post('register', { payload: {} })).statusCode).toBe(409);
    } finally {
      vi.useRealTimers();
    }
  });

  it('requires enrollment before it issues a sign-in challenge', async () => {
    expect((await post('login-options')).statusCode).toBe(409);
  });

  it('rate-limits preview requests by connection peer, not forwarded headers', async () => {
    const peer = '192.0.2.10';
    for (let request = 0; request < 30; request++) {
      expect((await post('push-key', { remoteAddress: peer })).statusCode).toBe(200);
    }
    const limited = await post('register-options', {
      remoteAddress: peer,
      headers: { ...headers, 'x-forwarded-for': '192.0.2.11' },
    });
    expect(limited.statusCode).toBe(429);
    expect(limited.headers['retry-after']).toBeDefined();
    expect((await post('push-key', { remoteAddress: '192.0.2.11' })).statusCode).toBe(200);
  });
});
