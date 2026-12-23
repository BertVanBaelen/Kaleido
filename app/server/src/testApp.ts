import { randomUUID } from 'node:crypto';
import type { InjectOptions } from 'fastify';
import { createApp } from './app.js';
import type { Options } from './config.js';
import { adminId, openDatabase, provisionUsers } from './db.js';
import { createSession } from './session.js';

const origin = 'https://journal.example.com';
const options: Options = {
  publicUrl: new URL(origin),
  ownerEmail: 'owner@example.com',
  smtp: { host: 'smtp.example.com', port: 587, security: 'starttls', from: 'kaleido@example.com' },
};

// A signed-in app with a controllable clock, for journal route tests.
export function signedInApp(now: number) {
  const db = openDatabase(':memory:');
  provisionUsers(db, options.ownerEmail);
  const clock = { now };
  const codes: string[] = [];
  const mailer = (_to: string, code: string) => {
    codes.push(code);
    return Promise.resolve();
  };
  const server = createApp({ db, options, now: () => clock.now, mailer });
  const requestAs =
    (token: string) =>
    (
      method: 'GET' | 'PUT' | 'POST' | 'DELETE',
      url: string,
      payload?: object,
      headers?: Record<string, string>,
    ) => {
      const injection: InjectOptions = {
        method,
        url,
        headers: { origin, ...headers },
        cookies: { kaleido_session: token },
        ...(payload === undefined ? {} : { payload }),
      };
      return server.inject(injection);
    };
  // Another user with an own session, to prove journal data stays private.
  const otherUser = () => {
    const { lastInsertRowid } = db
      .prepare('INSERT INTO users (email) VALUES (?)')
      .run(`${randomUUID()}@example.com`);
    return requestAs(createSession(db, now, Number(lastInsertRowid)));
  };
  return { db, clock, codes, request: requestAs(createSession(db, now, adminId)), otherUser };
}
