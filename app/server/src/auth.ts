import { randomInt, randomUUID, timingSafeEqual } from 'node:crypto';
import { isIP } from 'node:net';
import type { DatabaseSync } from 'node:sqlite';
import rateLimit from '@fastify/rate-limit';
import type { FastifyInstance, preHandlerAsyncHookHandler } from 'fastify';
import { transaction } from './db.js';
import { eraseJournal } from './journal.js';
import type { SendCode } from './mailer.js';
import { passkeyRoutes } from './passkeys.js';
import { createSession, hashSecret, sessionCookie, sessionCookieOptions } from './session.js';

const codeLifetime = 10 * 60 * 1000;
const limitWindow = 15 * 60 * 1000;
const maxChallenges = 3;
const maxAttempts = 5;

export interface AuthOptions {
  db: DatabaseSync;
  publicUrl: URL | undefined;
  mailer: SendCode | undefined;
  now: () => number;
  requireSession: preHandlerAsyncHookHandler;
}

interface EnteredCode {
  challengeId: string;
  code: string;
}

// Whose code it is, if it is right. Every try counts, and a code works once.
function redeemCode(
  db: DatabaseSync,
  time: number,
  { challengeId, code }: EnteredCode,
): number | undefined {
  const challenge = db
    .prepare(
      `UPDATE email_challenge SET attempts = attempts + 1 WHERE id = ?
       RETURNING code_hash, expires_at, attempts, used_at, user_id`,
    )
    .get(challengeId) as
    | {
        code_hash: string;
        expires_at: number;
        attempts: number;
        used_at: number | null;
        user_id: number;
      }
    | undefined;
  const matches =
    challenge !== undefined &&
    timingSafeEqual(Buffer.from(hashSecret(challengeId + code)), Buffer.from(challenge.code_hash));
  if (
    !matches ||
    challenge.attempts > maxAttempts ||
    challenge.used_at !== null ||
    challenge.expires_at <= time
  ) {
    return undefined;
  }
  db.prepare('UPDATE email_challenge SET used_at = ? WHERE id = ?').run(time, challengeId);
  return challenge.user_id;
}

export async function authRoutes(
  app: FastifyInstance,
  { db, publicUrl, mailer, now, requireSession }: AuthOptions,
): Promise<void> {
  if (mailer === undefined) {
    app.addHook('onRequest', async (_request, reply) =>
      reply.code(503).send({ error: 'sign_in_unavailable' }),
    );
  }
  await app.register(rateLimit, {
    global: false,
    // Behind the tunnel every visitor has the tunnel's address; Cloudflare names the real one. Someone
    // who reaches the port directly can make it up, but the limits per user still hold.
    keyGenerator: ({ headers, socket }) => {
      const visitor = String(headers['cf-connecting-ip']);
      return isIP(visitor) ? visitor : (socket.remoteAddress ?? 'unknown');
    },
  });

  app.post<{ Body: { email: string; language?: 'nl' | 'en' } }>(
    '/code',
    {
      config: { rateLimit: { max: 10, timeWindow: limitWindow } },
      schema: {
        body: {
          type: 'object',
          required: ['email'],
          properties: {
            email: { type: 'string', maxLength: 320 },
            language: { enum: ['nl', 'en'] },
          },
        },
      },
    },
    async (request, reply) => {
      const challengeId = randomUUID();
      const time = now();
      const email = request.body.email.trim().toLowerCase();
      const user = db
        .prepare(
          `SELECT id, (SELECT count(*) FROM email_challenge WHERE user_id = users.id AND created_at > ?)
             AS recent
           FROM users WHERE email = ? AND allowed`,
        )
        .get(time - limitWindow, email) as { id: number; recent: number } | undefined;
      if (mailer !== undefined && user !== undefined && user.recent < maxChallenges) {
        const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
        db.prepare(
          `INSERT INTO email_challenge (id, code_hash, created_at, expires_at, user_id)
           VALUES (?, ?, ?, ?, ?)`,
        ).run(challengeId, hashSecret(challengeId + code), time, time + codeLifetime, user.id);
        // Not awaited, so known and unknown addresses answer equally fast.
        mailer(email, code, request.body.language ?? 'en').catch((error: unknown) => {
          console.error(
            'Could not send the sign-in code:',
            error instanceof Error ? error.message : 'unknown error',
          );
        });
      }
      return reply.code(202).send({ challengeId });
    },
  );

  if (publicUrl) app.register(passkeyRoutes, { db, publicUrl, now, requireSession });

  const codeRoute = {
    config: { rateLimit: { max: 30, timeWindow: limitWindow } },
    schema: {
      body: {
        type: 'object',
        required: ['challengeId', 'code'],
        properties: {
          challengeId: { type: 'string', maxLength: 64 },
          code: { type: 'string', pattern: '^[0-9]{6}$' },
        },
      },
    },
  };

  app.post<{ Body: EnteredCode }>('/verify', codeRoute, async (request, reply) => {
    const time = now();
    const userId = redeemCode(db, time, request.body);
    if (userId === undefined) {
      return reply.code(400).send({ error: 'invalid_code' });
    }
    reply.setCookie(sessionCookie, createSession(db, time, userId), sessionCookieOptions);
    return reply.code(204).send();
  });

  // The code proves it is the user, not someone who found an unlocked phone. Every device is signed
  // out, so each drops its copy.
  app.post<{ Body: EnteredCode }>(
    '/erase',
    { ...codeRoute, preHandler: requireSession },
    async (request, reply) => {
      const { body, userId } = request;
      if (redeemCode(db, now(), body) !== userId) {
        return reply.code(400).send({ error: 'invalid_code' });
      }
      transaction(db, () => {
        eraseJournal(db, userId, now());
        signOutEverywhere(userId);
      });
      reply.clearCookie(sessionCookie, sessionCookieOptions);
      return reply.code(204).send();
    },
  );

  const signOutEverywhere = (userId: number) =>
    db
      .prepare('UPDATE session SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL')
      .run(now(), userId);

  app.post('/sign-out', { preHandler: requireSession }, async (request, reply) => {
    db.prepare('UPDATE session SET revoked_at = ? WHERE token_hash = ?').run(
      now(),
      request.sessionHash,
    );
    reply.clearCookie(sessionCookie, sessionCookieOptions);
    return reply.code(204).send();
  });

  app.post('/sign-out-all', { preHandler: requireSession }, async (request, reply) => {
    signOutEverywhere(request.userId);
    reply.clearCookie(sessionCookie, sessionCookieOptions);
    return reply.code(204).send();
  });
}
