import { afterEach, describe, expect, it } from 'vitest';
import { createApp } from './app.js';
import type { Options } from './config.js';
import { openDatabase, provisionUsers } from './db.js';
import type { SendCode } from './mailer.js';

const owner = 'owner@example.com';
const origin = 'https://journal.example.com';
const day = 24 * 60 * 60 * 1000;
const options: Options = {
  publicUrl: new URL(origin),
  ownerEmail: owner,
  smtp: { host: 'smtp.example.com', port: 587, security: 'starttls', from: 'kaleido@example.com' },
};

function setup(appOptions: Options = options) {
  const db = openDatabase(':memory:');
  provisionUsers(db, owner);
  const sent: string[] = [];
  const mailer: SendCode = (_to, code) => {
    sent.push(code);
    return Promise.resolve();
  };
  const clock = { now: 1_800_000_000_000 };
  const server = createApp({ db, options: appOptions, now: () => clock.now, mailer });
  const signIn = async (): Promise<string> => {
    const headers = { origin };
    const code = await server.inject({
      method: 'POST',
      url: '/api/auth/code',
      headers,
      payload: { email: owner },
    });
    const { challengeId } = code.json<{ challengeId: string }>();
    const verify = await server.inject({
      method: 'POST',
      url: '/api/auth/verify',
      headers,
      payload: { challengeId, code: sent.at(-1) },
    });
    const token = /^kaleido_session=([^;]+);/.exec(String(verify.headers['set-cookie']))?.[1];
    if (token === undefined) {
      throw new Error('Sign-in failed.');
    }
    return token;
  };
  const getSession = (token: string) =>
    server.inject({ method: 'GET', url: '/api/session', cookies: { kaleido_session: token } });
  const post = (url: string, token: string, headers: Record<string, string> = { origin }) =>
    server.inject({ method: 'POST', url, headers, cookies: { kaleido_session: token } });
  const putPreferences = (token: string, payload: Record<string, string>) =>
    server.inject({
      method: 'PUT',
      url: '/api/preferences',
      headers: { origin },
      cookies: { kaleido_session: token },
      payload,
    });
  const expiries = () =>
    db
      .prepare('SELECT expires_at FROM session')
      .all()
      .map((row) => row.expires_at);
  return { db, server, clock, signIn, getSession, post, putPreferences, expiries };
}

let current: ReturnType<typeof setup> | undefined;
function start(appOptions?: Options) {
  current = setup(appOptions);
  return current;
}

afterEach(async () => {
  await current?.server.close();
  current?.db.close();
  current = undefined;
});

describe('sessions', () => {
  it('rejects a POST without the public origin', async () => {
    const { signIn, post, getSession } = start();
    const token = await signIn();
    for (const headers of [{}, { origin: 'https://evil.example' }]) {
      const response = await post('/api/auth/sign-out', token, headers);
      expect(response.statusCode).toBe(403);
      expect(response.json()).toEqual({ error: 'origin' });
    }
    expect((await getSession(token)).statusCode).toBe(200);
  });

  it('returns the session after verify', async () => {
    const { signIn, getSession } = start();
    const response = await getSession(await signIn());
    expect(response.statusCode).toBe(200);
    expect(response.headers['cache-control']).toBe('no-store');
    expect(response.json()).toEqual({
      id: 1,
      email: owner,
      language: null,
      timeZone: null,
    });
    expect((await getSession('unknown')).statusCode).toBe(401);
  });

  it('slides the expiry on use', async () => {
    const { signIn, getSession, clock, expiries } = start();
    const token = await signIn();
    clock.now += 2 * day;
    const response = await getSession(token);
    expect(response.statusCode).toBe(200);
    expect(expiries()).toEqual([clock.now + 30 * day]);
    const cookie = String(response.headers['set-cookie']);
    expect(cookie).toContain(`kaleido_session=${token};`);
    expect(cookie).toContain('Max-Age=2592000');
    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain('Secure');
    expect(cookie).toContain('SameSite=Strict');

    clock.now += day / 2;
    const unchanged = await getSession(token);
    expect(unchanged.statusCode).toBe(200);
    expect(unchanged.headers['set-cookie']).toBeUndefined();
  });

  it('rejects an expired session', async () => {
    const { signIn, getSession, clock } = start();
    const token = await signIn();
    clock.now += 30 * day + 1;
    const response = await getSession(token);
    expect(response.statusCode).toBe(401);
    expect(response.json()).toEqual({ error: 'unauthenticated' });
  });

  it('rejects every session when sign-in is not configured', async () => {
    const { signIn, db, clock } = start();
    const token = await signIn();
    const withoutOwner: Options = { ...options };
    delete withoutOwner.ownerEmail;
    const unconfigured = createApp({ db, options: withoutOwner, now: () => clock.now });
    const response = await unconfigured.inject({
      method: 'GET',
      url: '/api/session',
      cookies: { kaleido_session: token },
    });
    expect(response.statusCode).toBe(401);
    await unconfigured.close();
  });

  it('sign-out revokes only this session', async () => {
    const { signIn, post, getSession } = start();
    const first = await signIn();
    const second = await signIn();
    const response = await post('/api/auth/sign-out', first);
    expect(response.statusCode).toBe(204);
    const cookie = String(response.headers['set-cookie']);
    expect(cookie).toMatch(/^kaleido_session=;/);
    expect(cookie).toContain('Path=/');
    expect((await getSession(first)).statusCode).toBe(401);
    expect((await getSession(second)).statusCode).toBe(200);
    expect((await post('/api/auth/sign-out', first)).statusCode).toBe(401);
  });

  it('sign-out-all revokes every session', async () => {
    const { signIn, post, getSession } = start();
    const first = await signIn();
    const second = await signIn();
    expect((await post('/api/auth/sign-out-all', first)).statusCode).toBe(204);
    expect((await getSession(first)).statusCode).toBe(401);
    // Tells the other device to drop its copy of the journal, which an expired session does not.
    expect((await getSession(second)).json()).toEqual({ error: 'revoked' });
  });

  it('saves preferences', async () => {
    const { signIn, putPreferences, getSession } = start();
    const token = await signIn();
    const preferences = { language: 'nl' };
    expect((await putPreferences(token, preferences)).statusCode).toBe(204);
    expect((await getSession(token)).json()).toEqual({
      id: 1,
      email: owner,
      ...preferences,
      timeZone: null,
    });
    expect((await putPreferences('unknown', preferences)).statusCode).toBe(401);
  });

  it('ignores the theme and palette an older client sends', async () => {
    const { signIn, putPreferences, getSession } = start();
    const token = await signIn();
    const response = await putPreferences(token, {
      language: 'en',
      theme: 'dark',
      palette: 'neon',
    });
    expect(response.statusCode).toBe(204);
    expect((await getSession(token)).json()).toEqual({
      id: 1,
      email: owner,
      language: 'en',
      timeZone: null,
    });
  });

  it('rejects an unknown language', async () => {
    const { signIn, putPreferences, getSession } = start();
    const token = await signIn();
    expect((await putPreferences(token, { language: 'fr' })).statusCode).toBe(400);
    expect((await putPreferences(token, {})).statusCode).toBe(400);
    expect((await getSession(token)).json()).toMatchObject({ language: null });
  });
});
