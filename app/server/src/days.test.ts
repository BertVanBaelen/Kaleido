import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { signedInApp } from './testApp.js';

// Monday 14 December 2026, 10:00 in Brussels.
const now = Date.UTC(2026, 11, 14, 9, 0);

async function setup() {
  const app = signedInApp(now);
  await app.request('PUT', '/api/time-zone', { timeZone: 'Europe/Brussels' });
  const sleep = randomUUID();
  const [good, bad, worse] = [randomUUID(), randomUUID(), randomUUID()];
  const statuses = [
    { id: good, name: 'Good', score: 0, retired: false },
    { id: bad, name: 'Bad', score: 80, retired: false },
    { id: worse, name: 'Worse', score: 90, retired: false },
  ];
  const body = {
    name: 'Sleep',
    prompt: '',
    attribution: 'yesterday',
    archived: false,
    statuses,
  };
  await app.request('PUT', `/api/categories/${sleep}`, body);
  const saveCategory = (changes: object) =>
    app.request('PUT', `/api/categories/${sleep}`, { ...body, ...changes });
  const save = (date: string, payload: object) => app.request('PUT', `/api/days/${date}`, payload);
  const log = (statusId: string, note: string | null = null) => ({
    log: { id: randomUUID(), categoryId: sleep, statusId, note },
  });
  const read = async (date: string) =>
    (await app.request('GET', `/api/days?from=${date}&to=${date}`)).json<{
      logs: { statusName: string; score: number; note: string | null }[];
      dayNotes: { date: string; note: string }[];
    }>();
  return { ...app, sleep, good, bad, worse, statuses, saveCategory, save, log, read };
}

describe('days', () => {
  it('attributes a yesterday category and refuses future dates', async () => {
    const { save, log, good, read } = await setup();
    expect((await save('2026-12-13', log(good))).statusCode).toBe(204);
    const future = await save('2026-12-14', log(good));
    expect(future.statusCode).toBe(400);
    expect(future.json()).toEqual({ error: 'future' });
    expect((await save('2020-01-01', log(good))).statusCode).toBe(204);
    expect((await read('2026-12-13')).logs).toMatchObject([{ statusName: 'Good', score: 0 }]);
  });

  it('keeps score snapshots unless another status is chosen', async () => {
    const { save, log, bad, good, statuses, saveCategory, read } = await setup();
    await save('2026-12-10', log(bad));
    await saveCategory({
      statuses: statuses.map((s) => (s.id === bad ? { ...s, name: 'Poor', score: 60 } : s)),
    });
    await save('2026-12-10', log(bad, 'Only a note'));
    expect((await read('2026-12-10')).logs).toMatchObject([
      { statusName: 'Bad', score: 80, note: 'Only a note' },
    ]);
    await save('2026-12-10', log(good));
    await save('2026-12-10', log(bad));
    expect((await read('2026-12-10')).logs).toMatchObject([{ statusName: 'Poor', score: 60 }]);
  });

  it('lets a retired status stay but not be chosen again', async () => {
    const { save, log, worse, good, statuses, saveCategory } = await setup();
    await save('2026-12-10', log(worse));
    await saveCategory({
      statuses: statuses.map((s) => (s.id === worse ? { ...s, retired: true } : s)),
    });
    expect((await save('2026-12-10', log(worse, 'note'))).statusCode).toBe(204);
    await save('2026-12-11', log(good));
    const response = await save('2026-12-11', log(worse));
    expect(response.json()).toEqual({ error: 'status_invalid' });
  });

  it('stores day notes on their own and removes empty ones', async () => {
    const { save, read } = await setup();
    expect((await save('2026-12-14', { dayNote: 'A long day' })).statusCode).toBe(204);
    expect(await read('2026-12-14')).toEqual({
      logs: [],
      dayNotes: [{ date: '2026-12-14', note: 'A long day' }],
    });
    await save('2026-12-14', { dayNote: '  ' });
    expect((await read('2026-12-14')).dayNotes).toEqual([]);
    expect((await save('2026-12-15', { dayNote: 'Tomorrow' })).json()).toEqual({
      error: 'future',
    });
  });

  it('deletes a log but keeps the day note', async () => {
    const { save, log, good, sleep, request, read } = await setup();
    await save('2026-12-12', { ...log(good, 'tired'), dayNote: 'Party' });
    const deleted = await request('DELETE', `/api/days/2026-12-12/logs/${sleep}`);
    expect(deleted.statusCode).toBe(204);
    expect(await read('2026-12-12')).toEqual({
      logs: [],
      dayNotes: [{ date: '2026-12-12', note: 'Party' }],
    });
  });

  it('refuses archived categories', async () => {
    const { save, log, good, saveCategory } = await setup();
    await saveCategory({ archived: true });
    const response = await save('2026-12-12', log(good));
    expect(response.statusCode).toBe(409);
    expect(response.json()).toEqual({ error: 'archived' });
  });

  it('saves neither part when the log is invalid', async () => {
    const { save, log, good, read } = await setup();
    const response = await save('2026-12-14', { ...log(good), dayNote: 'Kept?' });
    expect(response.statusCode).toBe(400);
    expect((await read('2026-12-14')).dayNotes).toEqual([]);
  });

  it('limits the requested range', async () => {
    const { request } = await setup();
    const response = await request('GET', '/api/days?from=2026-01-01&to=2026-12-31');
    expect(response.statusCode).toBe(400);
  });

  it('keeps logs and day notes private to their user', async () => {
    const { save, log, good, sleep, otherUser, read } = await setup();
    await save('2026-12-12', { ...log(good), dayNote: 'Mine' });
    const other = otherUser();
    const seen = (await other('GET', '/api/days?from=2026-12-12&to=2026-12-12')).json<unknown>();
    expect(seen).toEqual({ logs: [], dayNotes: [] });
    const write = await other('PUT', '/api/days/2026-12-12', log(good));
    expect(write.statusCode).toBe(404);
    expect((await other('DELETE', `/api/days/2026-12-12/logs/${sleep}`)).statusCode).toBe(404);
    await other('PUT', '/api/days/2026-12-12', { dayNote: 'Theirs' });
    expect(await read('2026-12-12')).toMatchObject({
      logs: [{ statusName: 'Good' }],
      dayNotes: [{ note: 'Mine' }],
    });
  });
});
