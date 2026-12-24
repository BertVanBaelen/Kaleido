import { randomUUID } from 'node:crypto';
import type { InjectOptions } from 'fastify';
import { createApp } from './app.js';
import type { Options } from './config.js';
import { adminId, openDatabase, provisionUsers } from './db.js';
import type { Questions } from './mcp.js';
import { createSession } from './session.js';

const origin = 'https://journal.example.com';
const options: Options = {
  publicUrl: new URL(origin),
  ownerEmail: 'owner@example.com',
  smtp: { host: 'smtp.example.com', port: 587, security: 'starttls', from: 'kaleido@example.com' },
};

// A signed-in app with a controllable clock, for journal route tests.
export function signedInApp(now: number, extra: Partial<Options> = {}, questions?: Questions) {
  const db = openDatabase(':memory:');
  provisionUsers(db, options.ownerEmail);
  const clock = { now };
  const codes: string[] = [];
  const mailer = (_to: string, code: string) => {
    codes.push(code);
    return Promise.resolve();
  };
  const server = createApp({
    db,
    options: { ...options, ...extra },
    now: () => clock.now,
    mailer,
    ...(questions && { questions }),
  });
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
  return {
    db,
    server,
    clock,
    codes,
    request: requestAs(createSession(db, now, adminId)),
    otherUser,
  };
}

type Request = ReturnType<typeof signedInApp>['request'];

// A category with a status per score, and a way to log it.
export async function seedCategory(
  request: Request,
  name: string,
  attribution: 'today' | 'yesterday',
  statuses: Record<string, number>,
) {
  const id = randomUUID();
  const list = Object.entries(statuses).map(([status, score]) => ({
    id: randomUUID(),
    name: status,
    score,
    retired: false,
  }));
  await request('PUT', `/api/categories/${id}`, {
    name,
    prompt: '',
    attribution,
    archived: false,
    statuses: list,
  });
  return async (date: string, status: string, note: string | null = null) => {
    const response = await request('PUT', `/api/days/${date}`, {
      id: randomUUID(),
      log: {
        categoryId: id,
        base: null,
        value: {
          id: randomUUID(),
          statusId: list.find((one) => one.name === status)?.id,
          note,
        },
      },
    });
    if (response.statusCode !== 204) throw new Error(response.body);
  };
}
