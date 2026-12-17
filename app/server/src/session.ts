import { createHash, randomBytes } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';

export const sessionCookie = 'kaleido_session';
export const sessionMaxAge = 30 * 24 * 60 * 60;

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
