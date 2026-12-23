import type { DatabaseSync } from 'node:sqlite';
import {
  type AuthenticationResponseJSON,
  type RegistrationResponseJSON,
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
} from '@simplewebauthn/server';
import type { FastifyInstance, preHandlerAsyncHookHandler } from 'fastify';
import { createSession, sessionCookie, sessionCookieOptions } from './session.js';

const challengeLifetime = 5 * 60 * 1000;
const maxOpenChallenges = 10_000;

// Challenges that wait for an answer, oldest first. They are in memory: a restart only means trying
// again. Someone who signs in has no user yet.
function openChallenges(now: () => number) {
  const open = new Map<string, { userId: number | undefined; expires: number }>();
  return {
    add(challenge: string, userId?: number) {
      for (const [oldest, { expires }] of open) {
        if (expires > now() && open.size < maxOpenChallenges) break;
        open.delete(oldest);
      }
      open.set(challenge, { userId, expires: now() + challengeLifetime });
    },
    // Each works once, for whom it was made.
    take(challenge: string, userId?: number) {
      const found = open.get(challenge);
      open.delete(challenge);
      return found !== undefined && found.userId === userId && found.expires > now();
    },
  };
}

const credential = {
  type: 'object',
  required: ['id', 'rawId', 'type', 'response'],
  properties: { id: { type: 'string', maxLength: 1400 }, response: { type: 'object' } },
} as const;

// Registered inside the sign-in routes, for their rate limit.
export function passkeyRoutes(
  app: FastifyInstance,
  {
    db,
    publicUrl,
    now,
    requireSession,
  }: {
    db: DatabaseSync;
    publicUrl: URL;
    now: () => number;
    requireSession: preHandlerAsyncHookHandler;
  },
  done: () => void,
): void {
  const { hostname: rpID, origin: expectedOrigin } = publicUrl;
  const challenges = openChallenges(now);
  const rateLimit = { max: 30, timeWindow: 15 * 60 * 1000 };

  app.post('/passkeys/challenge', { config: { rateLimit } }, async (_request, reply) => {
    const options = await generateAuthenticationOptions({ rpID, userVerification: 'required' });
    challenges.add(options.challenge);
    return reply.send(options);
  });

  app.post<{ Body: { credential: AuthenticationResponseJSON } }>(
    '/passkeys/sign-in',
    {
      config: { rateLimit },
      schema: { body: { type: 'object', required: ['credential'], properties: { credential } } },
    },
    async (request, reply) => {
      const response = request.body.credential;
      const passkey = db
        .prepare(
          `SELECT user_id, public_key, counter FROM passkey JOIN users ON users.id = user_id
           WHERE passkey.id = ? AND allowed`,
        )
        .get(response.id) as
        { user_id: number; public_key: Uint8Array<ArrayBuffer>; counter: number } | undefined;
      if (passkey === undefined) {
        return reply.code(400).send({ error: 'passkey_unknown' });
      }
      const result = await verifyAuthenticationResponse({
        response,
        expectedChallenge: (challenge) => challenges.take(challenge),
        expectedOrigin,
        expectedRPID: rpID,
        credential: { id: response.id, publicKey: passkey.public_key, counter: passkey.counter },
        requireUserVerification: true,
      }).catch(() => undefined);
      if (!result?.verified) {
        return reply.code(400).send({ error: 'passkey_invalid' });
      }
      db.prepare('UPDATE passkey SET counter = ? WHERE id = ?').run(
        result.authenticationInfo.newCounter,
        response.id,
      );
      reply.setCookie(
        sessionCookie,
        createSession(db, now(), passkey.user_id),
        sessionCookieOptions,
      );
      return reply.code(204).send();
    },
  );

  app.get('/passkeys', { preHandler: requireSession }, async (request, reply) =>
    reply.send(
      db
        .prepare(
          'SELECT id, name, created_at AS createdAt FROM passkey WHERE user_id = ? ORDER BY created_at',
        )
        .all(request.userId),
    ),
  );

  app.post('/passkeys/options', { preHandler: requireSession }, async (request, reply) => {
    const { userId } = request;
    const { email } = db.prepare('SELECT email FROM users WHERE id = ?').get(userId) as {
      email: string;
    };
    const options = await generateRegistrationOptions({
      rpName: 'Kaleido',
      rpID,
      userName: email,
      // The app reads it back to see whose passkey was chosen.
      userID: new TextEncoder().encode(String(userId)),
      excludeCredentials: db.prepare('SELECT id FROM passkey WHERE user_id = ?').all(userId) as {
        id: string;
      }[],
      // A passkey replaces the email code, so it must be found without an address and prove who holds it.
      authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
    });
    challenges.add(options.challenge, userId);
    return reply.send(options);
  });

  app.post<{ Body: { credential: RegistrationResponseJSON; name: string } }>(
    '/passkeys',
    {
      preHandler: requireSession,
      schema: {
        body: {
          type: 'object',
          required: ['credential', 'name'],
          properties: { credential, name: { type: 'string', minLength: 1, maxLength: 60 } },
        },
      },
    },
    async (request, reply) => {
      const { userId } = request;
      const result = await verifyRegistrationResponse({
        response: request.body.credential,
        expectedChallenge: (challenge) => challenges.take(challenge, userId),
        expectedOrigin,
        expectedRPID: rpID,
        requireUserVerification: true,
      }).catch(() => undefined);
      if (!result?.verified) {
        return reply.code(400).send({ error: 'passkey_invalid' });
      }
      const { id, publicKey, counter } = result.registrationInfo.credential;
      const { changes } = db
        .prepare(
          `INSERT INTO passkey (id, user_id, public_key, counter, name, created_at)
           VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT (id) DO NOTHING`,
        )
        .run(id, userId, publicKey, counter, request.body.name, now());
      return changes === 0
        ? reply.code(400).send({ error: 'passkey_invalid' })
        : reply.code(204).send();
    },
  );

  app.delete<{ Params: { id: string } }>(
    '/passkeys/:id',
    { preHandler: requireSession },
    async (request, reply) => {
      db.prepare('DELETE FROM passkey WHERE id = ? AND user_id = ?').run(
        request.params.id,
        request.userId,
      );
      return reply.code(204).send();
    },
  );
  done();
}
