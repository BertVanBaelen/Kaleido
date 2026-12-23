import { createHash, generateKeyPairSync, randomBytes, sign } from 'node:crypto';
import { isoCBOR } from '@simplewebauthn/server/helpers';
import { describe, expect, it } from 'vitest';
import { adminId, provisionUsers } from './db.js';
import { signedInApp } from './testApp.js';

const site = 'https://journal.example.com';
const sha256 = (data: string | Buffer) => createHash('sha256').update(data).digest();

// A phone that keeps one passkey. `verified` is whether it checked a face, finger or PIN.
function phone({ origin = site, verified = true } = {}) {
  const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const { x = '', y = '' } = publicKey.export({ format: 'jwk' });
  const id = randomBytes(16);
  const base = { id: id.toString('base64url'), rawId: id.toString('base64url') };
  const clientData = (type: string, challenge: string) =>
    Buffer.from(JSON.stringify({ type, challenge, origin }));
  const authenticatorData = (attested: Buffer[]) => {
    const flags = 0x01 | (verified ? 0x04 : 0) | (attested.length ? 0x40 : 0);
    const host = sha256(new URL(site).hostname);
    return Buffer.concat([host, Buffer.from([flags, 0, 0, 0, 0]), ...attested]);
  };
  return {
    id: base.id,
    create(challenge: string) {
      const key = isoCBOR.encode(
        new Map<number, number | Uint8Array<ArrayBuffer>>([
          [1, 2],
          [3, -7],
          [-1, 1],
          [-2, Uint8Array.from(Buffer.from(x, 'base64url'))],
          [-3, Uint8Array.from(Buffer.from(y, 'base64url'))],
        ]),
      );
      const authData = authenticatorData([
        Buffer.alloc(16),
        Buffer.from([0, 16]),
        id,
        Buffer.from(key),
      ]);
      const attestation = new Map<string, string | Map<string, never> | Uint8Array<ArrayBuffer>>([
        ['fmt', 'none'],
        ['attStmt', new Map<string, never>()],
        ['authData', Uint8Array.from(authData)],
      ]);
      return {
        ...base,
        type: 'public-key',
        clientExtensionResults: {},
        response: {
          clientDataJSON: clientData('webauthn.create', challenge).toString('base64url'),
          attestationObject: Buffer.from(isoCBOR.encode(attestation)).toString('base64url'),
        },
      };
    },
    get(challenge: string) {
      const client = clientData('webauthn.get', challenge);
      const data = authenticatorData([]);
      const signature = sign('sha256', Buffer.concat([data, sha256(client)]), privateKey);
      return {
        ...base,
        type: 'public-key',
        clientExtensionResults: {},
        response: {
          clientDataJSON: client.toString('base64url'),
          authenticatorData: data.toString('base64url'),
          signature: signature.toString('base64url'),
        },
      };
    },
  };
}

type App = ReturnType<typeof signedInApp>;

const challengeOf = async (response: ReturnType<App['request']>) =>
  (await response).json<{ challenge: string }>().challenge;

async function add(request: App['request'], device: ReturnType<typeof phone>) {
  const challenge = await challengeOf(request('POST', '/api/auth/passkeys/options', {}));
  return request('POST', '/api/auth/passkeys', {
    credential: device.create(challenge),
    name: 'iPhone',
  });
}
async function signIn({ request }: App, device: ReturnType<typeof phone>) {
  const challenge = await challengeOf(request('POST', '/api/auth/passkeys/challenge', {}));
  return request('POST', '/api/auth/passkeys/sign-in', { credential: device.get(challenge) });
}

const now = Date.UTC(2026, 11, 14, 12);

describe('passkeys', () => {
  it('signs in as the user who added the passkey', async () => {
    const app = signedInApp(now);
    const device = phone();
    const ann = app.otherUser();
    app.db.exec('UPDATE users SET allowed = 1');
    expect((await add(ann, device)).statusCode).toBe(204);
    expect((await ann('GET', '/api/auth/passkeys')).json()).toEqual([
      { id: device.id, name: 'iPhone', createdAt: now },
    ]);

    const response = await signIn(app, device);
    expect(response.statusCode).toBe(204);
    expect(String(response.headers['set-cookie'])).toMatch(/kaleido_session=.+HttpOnly/);
    expect(
      app.db.prepare('SELECT user_id FROM session ORDER BY rowid DESC LIMIT 1').get(),
    ).not.toEqual({ user_id: adminId });
  });

  it('accepts a challenge once, in time and only for whom it was made', async () => {
    const app = signedInApp(now);
    const { request, clock } = app;
    const device = phone();
    await add(request, device);
    const newChallenge = () => challengeOf(request('POST', '/api/auth/passkeys/challenge', {}));
    const answer = async (challenge: string) =>
      (await request('POST', '/api/auth/passkeys/sign-in', { credential: device.get(challenge) }))
        .statusCode;

    const used = await newChallenge();
    expect(await answer(used)).toBe(204);
    expect(await answer(used)).toBe(400);
    const late = await newChallenge();
    clock.now += 5 * 60 * 1000;
    expect(await answer(late)).toBe(400);
    expect(await answer('AAAA')).toBe(400);

    const forOwner = await challengeOf(request('POST', '/api/auth/passkeys/options', {}));
    const stolen = await app.otherUser()('POST', '/api/auth/passkeys', {
      credential: phone().create(forOwner),
      name: 'iPhone',
    });
    expect(stolen.statusCode).toBe(400);
  });

  it('refuses another site, a missing check of the person and another key', async () => {
    const app = signedInApp(now);
    expect((await add(app.request, phone({ origin: 'https://evil.example.com' }))).statusCode).toBe(
      400,
    );
    expect((await add(app.request, phone({ verified: false }))).statusCode).toBe(400);

    const device = phone();
    await add(app.request, device);
    expect((await signIn(app, { ...phone(), id: device.id })).json()).toEqual({
      error: 'passkey_unknown',
    });
    const impostor = phone();
    const forged = {
      ...impostor,
      get: (challenge: string) => ({
        ...impostor.get(challenge),
        id: device.id,
        rawId: device.id,
      }),
    };
    expect((await signIn(app, forged)).json()).toEqual({ error: 'passkey_invalid' });
  });

  it('lets a user remove only their own', async () => {
    const app = signedInApp(now);
    const device = phone();
    await add(app.request, device);
    await app.otherUser()('DELETE', `/api/auth/passkeys/${device.id}`);
    expect((await signIn(app, device)).statusCode).toBe(204);
    await app.request('DELETE', `/api/auth/passkeys/${device.id}`);
    expect((await signIn(app, device)).json()).toEqual({ error: 'passkey_unknown' });
  });

  it('stops working when the address may no longer sign in', async () => {
    const app = signedInApp(now);
    const device = phone();
    await add(app.request, device);
    app.db.exec('UPDATE users SET allowed = 0');
    expect((await signIn(app, device)).json()).toEqual({ error: 'passkey_unknown' });
    provisionUsers(app.db, 'new-owner@example.com');
    expect(app.db.prepare('SELECT id FROM passkey').all()).toEqual([]);
  });
});
