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
  }
}

export function hashSecret(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

export function createSession(db: DatabaseSync, now: number): string {
  const token = randomBytes(32).toString('base64url');
  db.prepare('INSERT INTO session (token_hash, created_at, expires_at) VALUES (?, ?, ?)').run(
    hashSecret(token),
    now,
    now + sessionMaxAge * 1000,
  );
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
      .prepare('SELECT expires_at FROM session WHERE token_hash = ? AND revoked_at IS NULL')
      .get(hash) as { expires_at: number } | undefined;
    if (!enabled || token === undefined || session === undefined || session.expires_at <= time) {
      return reply.code(401).send({ error: 'unauthenticated' });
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
  };
}

export function sessionRoutes(
  app: FastifyInstance,
  { db, requireSession }: { db: DatabaseSync; requireSession: preHandlerAsyncHookHandler },
  done: () => void,
): void {
  app.addHook('preHandler', requireSession);

  app.get('/session', async (_request, reply) => {
    const owner = db
      .prepare(
        `SELECT email, language, theme, palette, time_zone AS timeZone FROM owner WHERE id = 1`,
      )
      .get();
    if (owner === undefined) {
      return reply.code(401).send({ error: 'unauthenticated' });
    }
    return reply.send(owner);
  });

  app.put<{ Body: { language: 'nl' | 'en'; theme: string; palette: string } }>(
    '/preferences',
    {
      schema: {
        body: {
          type: 'object',
          required: ['language', 'theme', 'palette'],
          additionalProperties: false,
          properties: {
            language: { enum: ['nl', 'en'] },
            theme: { enum: ['system', 'light', 'dark'] },
            palette: { enum: ['lavender', 'forest', 'sunset', 'rose'] },
          },
        },
      },
    },
    async (request, reply) => {
      const { language, theme, palette } = request.body;
      db.prepare('UPDATE owner SET language = ?, theme = ?, palette = ? WHERE id = 1').run(
        language,
        theme,
        palette,
      );
      return reply.code(204).send();
    },
  );
  done();
}
