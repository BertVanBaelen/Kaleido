import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp } from './app.js';
import type { Options } from './config.js';
import { openDatabase, provisionUsers } from './db.js';
import type { SendCode } from './mailer.js';

const owner = 'owner@example.com';
const other = 'ann@example.com';
const options: Options = {
  publicUrl: new URL('https://journal.example.com'),
  ownerEmail: owner,
  smtp: { host: 'smtp.example.com', port: 587, security: 'starttls', from: 'kaleido@example.com' },
};

function setup(appOptions: Options = options) {
  const db = openDatabase(':memory:');
  provisionUsers(db, owner, [other]);
  const sent: { to: string; code: string; language: 'nl' | 'en' }[] = [];
  let mailerError: Error | undefined;
  const mailer: SendCode = (to, code, language) => {
    sent.push({ to, code, language });
    return mailerError ? Promise.reject(mailerError) : Promise.resolve();
  };
  const clock = { now: 1_800_000_000_000 };
  const server = createApp({ db, options: appOptions, now: () => clock.now, mailer });
  const requestCode = (email: string, language?: 'nl' | 'en', visitor?: string) =>
    server.inject({
      method: 'POST',
      url: '/api/auth/code',
      headers: {
        origin: 'https://journal.example.com',
        ...(visitor && { 'cf-connecting-ip': visitor }),
      },
      payload: { email, language },
    });
  const verify = (challengeId: string, code: string) =>
    server.inject({
      method: 'POST',
      url: '/api/auth/verify',
      headers: { origin: 'https://journal.example.com' },
      payload: { challengeId, code },
    });
  const failMail = (error: Error) => {
    mailerError = error;
  };
  return { db, server, sent, clock, requestCode, verify, failMail };
}

let current: ReturnType<typeof setup> | undefined;
function start(appOptions?: Options) {
  current = setup(appOptions);
  return current;
}

afterEach(async () => {
  vi.restoreAllMocks();
  await current?.server.close();
  current?.db.close();
  current = undefined;
});

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

describe('email-code sign-in', () => {
  it('sends a code to a listed address only', async () => {
    const { requestCode, sent } = start();
    const response = await requestCode(' Owner@Example.com ', 'nl');
    expect(response.statusCode).toBe(202);
    expect(response.json()).toEqual({ challengeId: expect.stringMatching(uuid) as string });
    expect(sent).toEqual([
      { to: owner, code: expect.stringMatching(/^\d{6}$/) as string, language: 'nl' },
    ]);

    await requestCode('stranger@example.com');
    expect(sent).toHaveLength(1);
  });

  it('signs in each user as themselves', async () => {
    const { server, requestCode, verify, sent, db } = start();
    for (const [index, email] of [owner, other].entries()) {
      const { challengeId } = (await requestCode(email)).json<{ challengeId: string }>();
      expect(sent[index]?.to).toBe(email);
      const response = await verify(challengeId, sent[index]?.code ?? '');
      const session = await server.inject({
        url: '/api/session',
        headers: { cookie: String(response.headers['set-cookie']).split(';')[0] },
      });
      expect(session.json()).toMatchObject({ id: index + 1, email });
    }

    // No longer listed: the address is as unknown as any other.
    provisionUsers(db, owner);
    await requestCode(other);
    expect(sent).toHaveLength(2);
  });

  it('returns the same shape for unknown emails', async () => {
    const { requestCode, db } = start();
    const known = await requestCode(owner);
    const unknown = await requestCode('stranger@example.com');
    expect(unknown.statusCode).toBe(known.statusCode);
    expect(Object.keys(unknown.json())).toEqual(Object.keys(known.json()));
    expect(unknown.json()).toEqual({ challengeId: expect.stringMatching(uuid) as string });
    expect(db.prepare('SELECT count(*) AS count FROM email_challenge').get()).toEqual({
      count: 1,
    });
  });

  it('accepts the correct code once', async () => {
    const { requestCode, verify, sent, db } = start();
    const { challengeId } = (await requestCode(owner)).json<{ challengeId: string }>();
    const code = sent[0]?.code ?? '';

    const response = await verify(challengeId, code);
    expect(response.statusCode).toBe(204);
    const cookie = String(response.headers['set-cookie']);
    expect(cookie).toMatch(/^kaleido_session=[^;]+;/);
    expect(cookie).toContain('Max-Age=2592000');
    expect(cookie).toContain('Path=/');
    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain('Secure');
    expect(cookie).toContain('SameSite=Strict');
    expect(db.prepare('SELECT count(*) AS count FROM session').get()).toEqual({ count: 1 });

    const again = await verify(challengeId, code);
    expect(again.statusCode).toBe(400);
    expect(again.json()).toEqual({ error: 'invalid_code' });
  });

  it('stores only hashes of codes and session tokens', async () => {
    const { requestCode, verify, sent, db } = start();
    const { challengeId } = (await requestCode(owner)).json<{ challengeId: string }>();
    const code = sent[0]?.code ?? '';
    const response = await verify(challengeId, code);
    const token = /^kaleido_session=([^;]+);/.exec(String(response.headers['set-cookie']))?.[1];
    const rows = JSON.stringify([
      db.prepare('SELECT * FROM email_challenge').all(),
      db.prepare('SELECT * FROM session').all(),
    ]);
    expect(rows).not.toContain(`"${code}"`);
    expect(token).toBeDefined();
    expect(rows).not.toContain(token);
  });

  it('rejects an expired code', async () => {
    const { requestCode, verify, sent, clock } = start();
    const { challengeId } = (await requestCode(owner)).json<{ challengeId: string }>();
    clock.now += 10 * 60 * 1000 + 1;
    const response = await verify(challengeId, sent[0]?.code ?? '');
    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({ error: 'invalid_code' });
  });

  it('locks after five wrong attempts', async () => {
    const { requestCode, verify, sent } = start();
    const { challengeId } = (await requestCode(owner)).json<{ challengeId: string }>();
    const code = sent[0]?.code ?? '';
    const wrong = code === '000000' ? '000001' : '000000';
    for (let attempt = 0; attempt < 5; attempt++) {
      expect((await verify(challengeId, wrong)).statusCode).toBe(400);
    }
    const response = await verify(challengeId, code);
    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({ error: 'invalid_code' });
  });

  it('rejects an unknown challenge', async () => {
    const { requestCode, verify } = start();
    const { challengeId } = (await requestCode('stranger@example.com')).json<{
      challengeId: string;
    }>();
    const response = await verify(challengeId, '123456');
    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({ error: 'invalid_code' });
  });

  it('stops sending after three requests in 15 minutes', async () => {
    const { requestCode, sent, clock } = start();
    for (let request = 0; request < 4; request++) {
      const response = await requestCode(owner);
      expect(response.statusCode).toBe(202);
      expect(response.json()).toEqual({ challengeId: expect.stringMatching(uuid) as string });
    }
    expect(sent).toHaveLength(3);
    // Somebody else's codes are not used up.
    await requestCode(other);
    expect(sent).toHaveLength(4);

    clock.now += 15 * 60 * 1000 + 1;
    await requestCode(owner);
    expect(sent).toHaveLength(5);
  });

  it('still answers 202 when sending fails, without logging the code', async () => {
    const { requestCode, sent, failMail } = start();
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    failMail(new Error('connection refused'));
    const response = await requestCode(owner);
    expect(response.statusCode).toBe(202);
    await vi.waitFor(() => {
      expect(log).toHaveBeenCalled();
    });
    expect(JSON.stringify(log.mock.calls)).not.toContain(sent[0]?.code);
  });

  it('rate-limits code requests per peer', async () => {
    const { requestCode } = start();
    for (let request = 0; request < 10; request++) {
      expect((await requestCode('stranger@example.com')).statusCode).toBe(202);
    }
    expect((await requestCode('stranger@example.com')).statusCode).toBe(429);
    expect((await requestCode(owner, 'nl', 'not an address')).statusCode).toBe(429);
  });

  it('does not let one visitor behind the tunnel block another', async () => {
    const { requestCode } = start();
    for (let request = 0; request < 11; request++) {
      await requestCode('stranger@example.com', 'nl', '203.0.113.7');
    }
    expect((await requestCode(owner, 'nl', '203.0.113.7')).statusCode).toBe(429);
    expect((await requestCode(owner, 'nl', '2001:db8::1')).statusCode).toBe(202);
  });

  it('rate-limits verification per peer', async () => {
    const { verify } = start();
    for (let request = 0; request < 30; request++) {
      expect((await verify(crypto.randomUUID(), '123456')).statusCode).toBe(400);
    }
    expect((await verify(crypto.randomUUID(), '123456')).statusCode).toBe(429);
  });

  it('sends no-store on every /api response', async () => {
    const { requestCode, verify, server } = start();
    for (const response of [
      await requestCode(owner),
      await verify(crypto.randomUUID(), '123456'),
      await server.inject('/api/unknown'),
    ]) {
      expect(response.headers['cache-control']).toBe('no-store');
    }
  });

  it('requires the public origin on sign-in routes', async () => {
    const { server, sent } = start();
    for (const url of ['/api/auth/code', '/api/auth/verify']) {
      const response = await server.inject({ method: 'POST', url, payload: { email: owner } });
      expect(response.statusCode).toBe(403);
      expect(response.json()).toEqual({ error: 'origin' });
    }
    expect(sent).toHaveLength(0);
  });

  it('requires the public origin on percent-encoded API paths', async () => {
    const { server } = start();
    const response = await server.inject({ method: 'POST', url: '/%61pi/auth/sign-out-all' });
    expect(response.statusCode).toBe(403);
    expect(response.json()).toEqual({ error: 'origin' });
    expect(response.headers['cache-control']).toBe('no-store');
  });

  it('returns 503 when sign-in is not configured', async () => {
    for (const missing of ['publicUrl', 'ownerEmail', 'smtp'] as const) {
      const partial = Object.fromEntries(
        Object.entries(options).filter(([key]) => key !== missing),
      ) as Options;
      const { requestCode, verify, sent } = start(partial);
      expect((await requestCode(owner)).statusCode).toBe(503);
      const response = await verify(crypto.randomUUID(), '123456');
      expect(response.statusCode).toBe(503);
      expect(response.headers['cache-control']).toBe('no-store');
      expect(sent).toHaveLength(0);
      await current?.server.close();
      current?.db.close();
      current = undefined;
    }
  });
});
