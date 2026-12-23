import { createHash, randomBytes } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import type { CookieSerializeOptions } from '@fastify/cookie';
import type { FastifyInstance, preHandlerAsyncHookHandler } from 'fastify';

export const sessionCookie = 'kaleido_session';
export const sessionMaxAge = 30 * 24 * 60 * 60;
export const sessionCookieOptions: CookieSerializeOptions = {
  httpOnly: true,
  secure: true,
  sameSite: 'strict',
  path: '/',
  maxAge: sessionMaxAge,
};
const day = 24 * 60 * 60 * 1000;

declare module 'fastify' {
  interface FastifyRequest {
    sessionHash: string;
    userId: number;
  }
}

export function hashSecret(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

export function createSession(db: DatabaseSync, now: number, userId: number): string {
  const token = randomBytes(32).toString('base64url');
  db.prepare(
    'INSERT INTO session (token_hash, created_at, expires_at, user_id) VALUES (?, ?, ?, ?)',
  ).run(hashSecret(token), now, now + sessionMaxAge * 1000, userId);
  return token;
}

// Without sign-in configured every session is rejected, so a removed owner keeps no access.
export function sessionGuard(
  db: DatabaseSync,
  now: () => number,
  enabled: boolean,
): preHandlerAsyncHookHandler {
  return async (request, reply) => {
    const token = request.cookies[sessionCookie];
    const time = now();
    const hash = token === undefined ? '' : hashSecret(token);
    const session = db
      .prepare(
        'SELECT expires_at, user_id, revoked_at FROM session WHERE token_hash = ? AND user_id IS NOT NULL',
      )
      .get(hash) as { expires_at: number; user_id: number; revoked_at: number | null } | undefined;
    // Signed out on purpose, unlike an expired session: the device then drops its copy of the journal.
    if (enabled && session !== undefined && session.revoked_at !== null) {
      return reply.code(401).send({ error: 'revoked' });
    }
    if (!enabled || token === undefined || session === undefined || session.expires_at <= time) {
      return reply.code(401).send({ error: 'unauthenticated' });
    }
    // Someone else signed in on this device while it still held this user's unsent changes.
    const expected = request.headers['x-kaleido-user'];
    if (expected !== undefined && expected !== String(session.user_id)) {
      return reply.code(401).send({ error: 'other_user' });
    }
    // Refreshing at most once a day keeps writes cheap.
    if (session.expires_at - time < sessionMaxAge * 1000 - day) {
      db.prepare('UPDATE session SET expires_at = ? WHERE token_hash = ?').run(
        time + sessionMaxAge * 1000,
        hash,
      );
      reply.setCookie(sessionCookie, token, sessionCookieOptions);
    }
    request.sessionHash = hash;
    request.userId = session.user_id;
  };
}

export function sessionRoutes(
  app: FastifyInstance,
  { db, requireSession }: { db: DatabaseSync; requireSession: preHandlerAsyncHookHandler },
  done: () => void,
): void {
  app.addHook('preHandler', requireSession);

  app.get('/session', async (request, reply) => {
    const owner = db
      .prepare(`SELECT id, email, language, time_zone AS timeZone FROM users WHERE id = ?`)
      .get(request.userId);
    if (owner === undefined) {
      return reply.code(401).send({ error: 'unauthenticated' });
    }
    return reply.send(owner);
  });

  app.put<{ Body: { language: 'nl' | 'en' } }>(
    '/preferences',
    {
      schema: {
        body: {
          type: 'object',
          required: ['language'],
          // Fastify drops unknown properties, so an older client's theme and palette are ignored.
          additionalProperties: false,
          properties: { language: { enum: ['nl', 'en'] } },
        },
      },
    },
    async (request, reply) => {
      db.prepare('UPDATE users SET language = ? WHERE id = ?').run(
        request.body.language,
        request.userId,
      );
      return reply.code(204).send();
    },
  );
  done();
}
