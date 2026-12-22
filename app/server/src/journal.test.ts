import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { localDate } from './dates.js';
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
  today: string;
  categories: {
    id: string;
    name: string;
    defaultDate: string;
    streak: number;
    archived: boolean;
    statuses: { name: string; score: number; retired: boolean }[];
  }[];
}

describe('journal', () => {
  it('stores a category and returns its statuses ordered by score', async () => {
    const { request } = signedInApp(now);
    const id = randomUUID();
    expect((await request('PUT', `/api/categories/${id}`, category())).statusCode).toBe(204);
    const journal = (await request('GET', '/api/journal')).json<Journal>();
    expect(journal.categories).toHaveLength(1);
    expect(journal.categories[0]?.id).toBe(id);
    expect(journal.categories[0]?.statuses.map((s) => s.name)).toEqual(['Good', 'Bad']);
    expect(journal.categories[0]?.defaultDate).toBe('2026-12-12');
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
      (await request('GET', '/api/journal')).json<Journal>().categories.map((c) => c.name);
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
    expect((await request('GET', '/api/journal')).json<Journal>().categories).toEqual([]);
  });

  it('uses UTC until a time zone is stored', async () => {
    const { request } = signedInApp(now);
    expect((await request('GET', '/api/journal')).json<Journal>().today).toBe(
      localDate('UTC', now),
    );
    expect(
      (await request('PUT', '/api/time-zone', { timeZone: 'Europe/Brussels' })).statusCode,
    ).toBe(204);
    expect((await request('GET', '/api/journal')).json<Journal>().today).toBe('2026-12-14');
    expect((await request('GET', '/api/session')).json()).toMatchObject({
      timeZone: 'Europe/Brussels',
    });
    const invalid = await request('PUT', '/api/time-zone', { timeZone: 'Mars/Olympus' });
    expect(invalid.json()).toEqual({ error: 'time_zone' });
  });

  it('returns a streak per category, counted from its default date', async () => {
    const { request, db, otherUser } = signedInApp(now);
    const create = async (as: typeof request, overrides: object = {}) => {
      const id = randomUUID();
      const good = status('Good', 0);
      await as('PUT', `/api/categories/${id}`, category({ statuses: [good], ...overrides }));
      const log = (date: string) =>
        as('PUT', `/api/days/${date}`, {
          log: { id: randomUUID(), categoryId: id, statusId: good.id, note: null },
        });
      return { id, good, log };
    };
    const streaks = async (as: typeof request) =>
      (await as('GET', '/api/journal')).json<Journal>().categories.map((c) => c.streak);

    // Today is 2026-12-13: a 'yesterday' category defaults to the 12th, a 'today' one to the 13th.
    const lastNight = await create(request);
    await lastNight.log('2026-12-11');
    const today = await create(request, { name: 'Food', attribution: 'today' });
    await today.log('2026-12-11');
    const archived = await create(request, { name: 'Old', attribution: 'today' });
    await archived.log('2026-12-13');
    await archived.log('2026-12-12');
    await request(
      'PUT',
      `/api/categories/${archived.id}`,
      category({ name: 'Old', attribution: 'today', archived: true, statuses: [archived.good] }),
    );
    await create(request, { name: 'Empty' });
    expect(await streaks(request)).toEqual([1, 0, 2, 0]);

    // Another user's rows never count, even for the same category id.
    const other = otherUser();
    const theirs = await create(other);
    await theirs.log('2026-12-12');
    const { user_id: otherId } = db
      .prepare('SELECT user_id FROM category WHERE id = ?')
      .get(theirs.id) as { user_id: number };
    db.prepare(
      `INSERT INTO log (id, user_id, category_id, date, status_id, status_name, score, created_at, updated_at)
       VALUES (?, ?, ?, '2026-12-12', ?, 'Good', 0, 0, 0)`,
    ).run(randomUUID(), otherId, lastNight.id, lastNight.good.id);
    expect(await streaks(request)).toEqual([1, 0, 2, 0]);
    expect(await streaks(other)).toEqual([1]);
  });

  it('keeps categories private to their user', async () => {
    const { request, otherUser } = signedInApp(now);
    const id = randomUUID();
    await request('PUT', `/api/categories/${id}`, category());
    const other = otherUser();
    expect((await other('GET', '/api/journal')).json<Journal>().categories).toEqual([]);
    const takeover = await other('PUT', `/api/categories/${id}`, category({ name: 'Mine' }));
    expect(takeover.statusCode).toBe(404);
    await other('PUT', '/api/categories/order', { ids: [id] });
    await other('PUT', '/api/time-zone', { timeZone: 'Asia/Tokyo' });
    const journal = (await request('GET', '/api/journal')).json<Journal>();
    expect(journal.categories.map((c) => c.name)).toEqual(['Sleep']);
    expect(journal.today).toBe(localDate('UTC', now));
  });
});
