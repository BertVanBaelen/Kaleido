import { randomInt, randomUUID, timingSafeEqual } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import rateLimit from '@fastify/rate-limit';
import type { FastifyInstance, preHandlerAsyncHookHandler } from 'fastify';
import { adminId } from './db.js';
import type { SendCode } from './mailer.js';
import { createSession, hashSecret, sessionCookie, sessionCookieOptions } from './session.js';

const codeLifetime = 10 * 60 * 1000;
const ownerWindow = 15 * 60 * 1000;
const ownerMaxChallenges = 3;
const maxAttempts = 5;

export interface AuthOptions {
  db: DatabaseSync;
  ownerEmail: string | undefined;
  mailer: SendCode | undefined;
  now: () => number;
  requireSession: preHandlerAsyncHookHandler;
}

export async function authRoutes(
  app: FastifyInstance,
  { db, ownerEmail, mailer, now, requireSession }: AuthOptions,
): Promise<void> {
  if (ownerEmail === undefined || mailer === undefined) {
    app.addHook('onRequest', async (_request, reply) =>
      reply.code(503).send({ error: 'sign_in_unavailable' }),
    );
  }
  await app.register(rateLimit, {
    global: false,
    keyGenerator: (request) => request.socket.remoteAddress ?? 'unknown',
  });

  app.post<{ Body: { email: string; language?: 'nl' | 'en' } }>(
    '/code',
    {
      config: { rateLimit: { max: 10, timeWindow: ownerWindow } },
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
      const recent = db
        .prepare('SELECT count(*) AS count FROM email_challenge WHERE created_at > ?')
        .get(time - ownerWindow) as { count: number };
      if (
        mailer !== undefined &&
        request.body.email.trim().toLowerCase() === ownerEmail &&
        recent.count < ownerMaxChallenges
      ) {
        const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
        db.prepare(
          'INSERT INTO email_challenge (id, code_hash, created_at, expires_at) VALUES (?, ?, ?, ?)',
        ).run(challengeId, hashSecret(challengeId + code), time, time + codeLifetime);
        // Not awaited, so the owner and unknown addresses answer equally fast.
        mailer(ownerEmail, code, request.body.language ?? 'en').catch((error: unknown) => {
          console.error(
            'Could not send the sign-in code:',
            error instanceof Error ? error.message : 'unknown error',
          );
        });
      }
      return reply.code(202).send({ challengeId });
    },
  );

  app.post<{ Body: { challengeId: string; code: string } }>(
    '/verify',
    {
      config: { rateLimit: { max: 30, timeWindow: ownerWindow } },
      schema: {
        body: {
          type: 'object',
          required: ['challengeId', 'code'],
          properties: {
            challengeId: { type: 'string', maxLength: 64 },
            code: { type: 'string', maxLength: 16 },
          },
        },
      },
    },
    async (request, reply) => {
      const { challengeId, code } = request.body;
      const time = now();
      const challenge = db
        .prepare(
          `UPDATE email_challenge SET attempts = attempts + 1 WHERE id = ?
           RETURNING code_hash, expires_at, attempts, used_at`,
        )
        .get(challengeId) as
        | { code_hash: string; expires_at: number; attempts: number; used_at: number | null }
        | undefined;
      const matches =
        challenge !== undefined &&
        timingSafeEqual(
          Buffer.from(challenge.code_hash, 'hex'),
          Buffer.from(hashSecret(challengeId + code), 'hex'),
        );
      if (
        !matches ||
        challenge.attempts > maxAttempts ||
        time > challenge.expires_at ||
        challenge.used_at !== null
      ) {
        return reply.code(400).send({ error: 'invalid_code' });
      }
      db.prepare('UPDATE email_challenge SET used_at = ? WHERE id = ?').run(time, challengeId);
      reply.setCookie(sessionCookie, createSession(db, time, adminId), sessionCookieOptions);
      return reply.code(204).send();
    },
  );

  app.post('/sign-out', { preHandler: requireSession }, async (request, reply) => {
    db.prepare('UPDATE session SET revoked_at = ? WHERE token_hash = ?').run(
      now(),
      request.sessionHash,
    );
    reply.clearCookie(sessionCookie, sessionCookieOptions);
    return reply.code(204).send();
  });

  app.post('/sign-out-all', { preHandler: requireSession }, async (request, reply) => {
    db.prepare('UPDATE session SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL').run(
      now(),
      request.userId,
    );
    reply.clearCookie(sessionCookie, sessionCookieOptions);
    return reply.code(204).send();
  });
}
