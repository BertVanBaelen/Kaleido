import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { signedInApp } from './testApp.js';

const now = Date.UTC(2026, 11, 13, 23, 30);

const status = (name: string, score: number, retired = false) => ({
  id: randomUUID(),
  name,
  score,
  retired,
});
const category = (overrides: object = {}) => ({
  name: 'Sleep',
  prompt: 'How did you sleep?',
  attribution: 'yesterday',
  archived: false,
  statuses: [status('Bad', 90), status('Good', 0)],
  ...overrides,
});

interface Journal {
  timeZone: string | null;
  categories: {
    id: string;
    name: string;
    archived: boolean;
    statuses: { name: string; score: number; retired: boolean }[];
  }[];
}

describe('journal', () => {
  it('stores a category and returns its statuses ordered by score', async () => {
    const { request } = signedInApp(now);
    const id = randomUUID();
    expect((await request('PUT', `/api/categories/${id}`, category())).statusCode).toBe(204);
    const journal = (await request('GET', '/api/sync')).json<Journal>();
    expect(journal.categories).toHaveLength(1);
    expect(journal.categories[0]?.id).toBe(id);
    expect(journal.categories[0]?.statuses.map((s) => s.name)).toEqual(['Good', 'Bad']);
  });

  it('refuses to drop an existing status', async () => {
    const { request } = signedInApp(now);
    const id = randomUUID();
    const body = category();
    await request('PUT', `/api/categories/${id}`, body);
    const response = await request('PUT', `/api/categories/${id}`, {
      ...body,
      statuses: body.statuses.slice(1),
    });
    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({ error: 'status_removed' });
  });

  it('needs an active status unless archived', async () => {
    const { request } = signedInApp(now);
    const retired = category({ statuses: [status('Good', 0, true)] });
    const response = await request('PUT', `/api/categories/${randomUUID()}`, retired);
    expect(response.json()).toEqual({ error: 'no_active_status' });
    const archived = { ...retired, archived: true };
    expect((await request('PUT', `/api/categories/${randomUUID()}`, archived)).statusCode).toBe(
      204,
    );
  });

  it('rejects equivalent status labels', async () => {
    const { request } = signedInApp(now);
    const response = await request(
      'PUT',
      `/api/categories/${randomUUID()}`,
      category({ statuses: [status('Goed', 0), status(' goed ', 10)] }),
    );
    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({ error: 'duplicate_status' });
  });

  it('creates templates in one go and reorders categories', async () => {
    const { request } = signedInApp(now);
    const [a, b] = [randomUUID(), randomUUID()];
    const created = await request('POST', '/api/templates', {
      categories: [
        { id: a, ...category({ name: 'Sleep' }) },
        { id: b, ...category({ name: 'Food' }) },
      ],
    });
    expect(created.statusCode).toBe(204);
    const names = async () =>
      (await request('GET', '/api/sync')).json<Journal>().categories.map((c) => c.name);
    expect(await names()).toEqual(['Sleep', 'Food']);
    await request('PUT', '/api/categories/order', { ids: [b, a] });
    expect(await names()).toEqual(['Food', 'Sleep']);
  });

  it('rolls back all templates when one is invalid', async () => {
    const { request } = signedInApp(now);
    const response = await request('POST', '/api/templates', {
      categories: [
        { id: randomUUID(), ...category() },
        { id: randomUUID(), ...category({ statuses: [] }) },
      ],
    });
    expect(response.statusCode).toBe(400);
    expect((await request('GET', '/api/sync')).json<Journal>().categories).toEqual([]);
  });

  it('uses UTC until a time zone is stored', async () => {
    const { request } = signedInApp(now);
    // Already the 14th in Brussels, still the 13th in UTC.
    const noteToday = () =>
      request('PUT', '/api/days/2026-12-14', {
        id: randomUUID(),
        dayNote: { base: null, value: 'Today' },
      });
    expect((await noteToday()).json()).toEqual({ error: 'future', parts: ['dayNote'] });
    expect(
      (await request('PUT', '/api/time-zone', { timeZone: 'Europe/Brussels' })).statusCode,
    ).toBe(204);
    expect((await noteToday()).statusCode).toBe(204);
    expect((await request('GET', '/api/session')).json()).toMatchObject({
      timeZone: 'Europe/Brussels',
    });
    const invalid = await request('PUT', '/api/time-zone', { timeZone: 'Mars/Olympus' });
    expect(invalid.json()).toEqual({ error: 'time_zone' });
  });

  it('keeps categories private to their user', async () => {
    const { request, otherUser } = signedInApp(now);
    const id = randomUUID();
    await request('PUT', `/api/categories/${id}`, category());
    const other = otherUser();
    expect((await other('GET', '/api/sync')).json<Journal>().categories).toEqual([]);
    const takeover = await other('PUT', `/api/categories/${id}`, category({ name: 'Mine' }));
    expect(takeover.statusCode).toBe(404);
    await other('PUT', '/api/categories/order', { ids: [id] });
    await other('PUT', '/api/time-zone', { timeZone: 'Asia/Tokyo' });
    const journal = (await request('GET', '/api/sync')).json<Journal>();
    expect(journal.categories.map((c) => c.name)).toEqual(['Sleep']);
    expect(journal.timeZone).toBeNull();
  });

  it('erases one journal after an email code, and signs its user out everywhere', async () => {
    const { db, codes, request, otherUser } = signedInApp(now);
    const ann = otherUser();
    for (const [index, user] of [request, ann].entries()) {
      const id = randomUUID();
      const body = category();
      await user('PUT', `/api/categories/${id}`, body);
      await user('PUT', '/api/days/2026-12-12', {
        id: randomUUID(),
        log: {
          categoryId: id,
          base: null,
          value: { id: randomUUID(), statusId: body.statuses[0]?.id, note: 'Private' },
        },
        dayNote: { base: null, value: 'Private' },
      });
      db.prepare("INSERT INTO reminder VALUES (?, '20:00', '1111111', 1, 0)").run(id);
      db.prepare('INSERT INTO reminder_dispatch VALUES (?, ?, ?, 0)').run(id, 'today', 'phone');
      db.prepare(
        `INSERT INTO push_subscription
         SELECT ?, user_id, token_hash, '', '', 0 FROM session WHERE user_id = ?`,
      ).run(`phone ${String(index)}`, index + 1);
    }
    const count = () =>
      [
        'category',
        'status',
        'log',
        'day_note',
        'reminder',
        'reminder_dispatch',
        'push_subscription',
      ]
        .map((table) => db.prepare(`SELECT count(*) AS count FROM ${table}`).get()?.count)
        .join(' ');
    expect(count()).toBe('2 4 2 2 2 2 2');

    // The latest change is Ann's, so that is also where the owner's devices are.
    const { cursor } = (await request('GET', '/api/sync')).json<{ cursor: string }>();

    const code = await request('POST', '/api/auth/code', { email: 'owner@example.com' });
    const { challengeId } = code.json<{ challengeId: string }>();
    const erase = (entered = '') =>
      request('POST', '/api/auth/erase', { challengeId, code: entered });
    const wrong = codes[0] === '000000' ? '000001' : '000000';
    expect((await erase(wrong)).json()).toEqual({ error: 'invalid_code' });
    expect(count()).toBe('2 4 2 2 2 2 2');

    expect((await erase(codes[0])).statusCode).toBe(204);
    expect(count()).toBe('1 2 1 1 1 1 1');
    expect((await request('GET', '/api/sync')).json()).toEqual({ error: 'revoked' });
    expect((await ann('GET', '/api/sync')).json<Journal>().categories).toHaveLength(1);

    // A device that was not told, because its cookie had expired, starts over once it signs in again.
    db.exec('UPDATE session SET revoked_at = NULL');
    const again = await request('GET', `/api/sync?cursor=${cursor}`);
    expect(again.json()).toMatchObject({ full: true, logs: [], categories: [] });
    const { cursor: next } = again.json<{ cursor: string }>();
    expect((await request('GET', `/api/sync?cursor=${next}`)).json()).toMatchObject({
      full: false,
    });
    expect((await ann('GET', `/api/sync?cursor=${cursor}`)).json()).toMatchObject({ full: false });
  });
});
