import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { signedInApp } from './testApp.js';

// Monday 14 December 2026, 10:00 in Brussels.
const now = Date.UTC(2026, 11, 14, 9, 0);

interface Feed {
  cursor: string;
  full: boolean;
  logs: {
    id: string;
    date: string;
    statusName: string;
    score: number;
    note: string | null;
    version: string;
    deleted: boolean;
  }[];
  dayNotes: { date: string; note: string; version: string }[];
}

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
  const feed = async (cursor?: string) =>
    (await app.request('GET', `/api/sync${cursor ? `?cursor=${cursor}` : ''}`)).json<Feed>();
  const read = async (date: string) => {
    const { logs, dayNotes } = await feed();
    return {
      log: logs.find((log) => log.date === date),
      dayNote: dayNotes.find((note) => note.date === date),
    };
  };
  const send = (date: string, payload: object) => app.request('PUT', `/api/days/${date}`, payload);
  const log = (
    statusId: string | null,
    base: string | null = null,
    note: string | null = null,
  ) => ({
    log: {
      categoryId: sleep,
      base,
      value: statusId === null ? null : { id: randomUUID(), statusId, note },
    },
  });
  const dayNote = (value: string | null, base: string | null = null) => ({
    dayNote: { base, value },
  });
  // As a device that is up to date does it.
  const save = async (date: string, statusId: string | null, note: string | null = null) =>
    send(date, {
      id: randomUUID(),
      ...log(statusId, (await read(date)).log?.version ?? null, note),
    });
  return {
    ...app,
    sleep,
    good,
    bad,
    worse,
    statuses,
    saveCategory,
    feed,
    read,
    send,
    log,
    dayNote,
    save,
  };
}

const conflict = (part: string) => ({ error: 'conflict', parts: [part] });

describe('saving a day', () => {
  it('attributes a yesterday category and refuses future dates', async () => {
    const { save, good, read } = await setup();
    expect((await save('2026-12-13', good)).statusCode).toBe(204);
    const future = await save('2026-12-14', good);
    expect(future.statusCode).toBe(400);
    expect(future.json()).toEqual({ error: 'future', parts: ['log'] });
    expect((await save('2020-01-01', good)).statusCode).toBe(204);
    expect((await read('2026-12-13')).log).toMatchObject({ statusName: 'Good', score: 0 });
  });

  it('keeps score snapshots unless another status is chosen', async () => {
    const { save, bad, good, statuses, saveCategory, read } = await setup();
    await save('2026-12-10', bad);
    await saveCategory({
      statuses: statuses.map((s) => (s.id === bad ? { ...s, name: 'Poor', score: 60 } : s)),
    });
    await save('2026-12-10', bad, 'Only a note');
    expect((await read('2026-12-10')).log).toMatchObject({
      statusName: 'Bad',
      score: 80,
      note: 'Only a note',
    });
    await save('2026-12-10', good);
    await save('2026-12-10', bad);
    expect((await read('2026-12-10')).log).toMatchObject({ statusName: 'Poor', score: 60 });
  });

  it('accepts the same log ID again for another status', async () => {
    const { send, log, good, bad, read } = await setup();
    const first = { id: randomUUID(), ...log(good) };
    await send('2026-12-10', first);
    const second = { id: randomUUID(), ...log(bad, first.id) };
    if (first.log.value && second.log.value) second.log.value.id = first.log.value.id;
    expect((await send('2026-12-10', second)).statusCode).toBe(204);
    expect((await read('2026-12-10')).log).toMatchObject({ statusName: 'Bad' });
  });

  it('lets a retired status stay but not be chosen again', async () => {
    const { save, worse, good, statuses, saveCategory } = await setup();
    await save('2026-12-10', worse);
    await saveCategory({
      statuses: statuses.map((s) => (s.id === worse ? { ...s, retired: true } : s)),
    });
    expect((await save('2026-12-10', worse, 'note')).statusCode).toBe(204);
    await save('2026-12-11', good);
    const response = await save('2026-12-11', worse);
    expect(response.json()).toEqual({ error: 'status_invalid', parts: ['log'] });
  });

  it('refuses archived categories', async () => {
    const { save, good, saveCategory } = await setup();
    await saveCategory({ archived: true });
    const response = await save('2026-12-12', good);
    expect(response.statusCode).toBe(409);
    expect(response.json()).toEqual({ error: 'archived', parts: ['log'] });
  });

  it('saves neither part when the log is invalid', async () => {
    const { send, log, dayNote, good, feed } = await setup();
    const { cursor } = await feed();
    const id = randomUUID();
    const refused = await send('2026-12-14', { id, ...log(good), ...dayNote('Kept?') });
    expect(refused.statusCode).toBe(400);
    expect(await feed(cursor)).toMatchObject({ cursor, logs: [], dayNotes: [] });
    // The refused mutation was not used up.
    expect((await send('2026-12-14', { id, ...dayNote('Kept') })).statusCode).toBe(204);
  });

  it('keeps logs and day notes private to their user', async () => {
    const { send, log, dayNote, good, otherUser, read } = await setup();
    const mine = { id: randomUUID(), ...log(good), ...dayNote('Mine') };
    await send('2026-12-12', mine);
    const other = otherUser();
    expect((await other('GET', '/api/sync')).json()).toMatchObject({
      logs: [],
      dayNotes: [],
      categories: [],
    });
    const url = '/api/days/2026-12-12';
    expect((await other('PUT', url, { id: randomUUID(), ...log(good) })).statusCode).toBe(404);
    expect((await other('PUT', url, { id: randomUUID(), ...log(null) })).statusCode).toBe(404);
    // Another user's mutation ID does not pass for their own.
    expect((await other('PUT', url, mine)).statusCode).toBe(404);
    await other('PUT', url, { id: randomUUID(), ...dayNote('Theirs') });
    expect(await read('2026-12-12')).toMatchObject({
      log: { statusName: 'Good' },
      dayNote: { note: 'Mine' },
    });
  });
});

describe('versions', () => {
  it('gives a record the version of the mutation that wrote it', async () => {
    const { send, log, dayNote, good, bad, read } = await setup();
    const first = randomUUID();
    await send('2026-12-12', { id: first, ...log(good), ...dayNote('Party') });
    const second = randomUUID();
    expect((await send('2026-12-12', { id: second, ...log(bad, first) })).statusCode).toBe(204);
    expect(await read('2026-12-12')).toMatchObject({
      log: { version: second, statusName: 'Bad' },
      dayNote: { version: first },
    });
  });

  it('answers a repeated mutation without doing it again', async () => {
    const { send, log, good, bad, read } = await setup();
    const first = { id: randomUUID(), ...log(good) };
    await send('2026-12-12', first);
    const second = randomUUID();
    await send('2026-12-12', { id: second, ...log(bad, first.id) });
    expect((await send('2026-12-12', first)).statusCode).toBe(204);
    expect((await read('2026-12-12')).log).toMatchObject({ statusName: 'Bad', version: second });
  });

  it('refuses a change made on an older version', async () => {
    const { send, log, dayNote, good, bad, worse, read } = await setup();
    const first = randomUUID();
    await send('2026-12-12', { id: first, ...log(good), ...dayNote('One') });
    await send('2026-12-12', { id: randomUUID(), ...log(bad, first), ...dayNote('Two', first) });
    for (const base of [first, null]) {
      const change = await send('2026-12-12', { id: randomUUID(), ...log(worse, base) });
      expect(change.statusCode).toBe(409);
      expect(change.json()).toEqual(conflict('log'));
      const removal = await send('2026-12-12', { id: randomUUID(), ...log(null, base) });
      expect(removal.json()).toEqual(conflict('log'));
      const note = await send('2026-12-12', { id: randomUUID(), ...dayNote('Three', base) });
      expect(note.json()).toEqual(conflict('dayNote'));
    }
    expect(await read('2026-12-12')).toMatchObject({
      log: { statusName: 'Bad' },
      dayNote: { note: 'Two' },
    });
  });

  it('accepts the same content from two devices', async () => {
    const { send, log, dayNote, good, read } = await setup();
    const change = () => ({ id: randomUUID(), ...log(good), ...dayNote('Same') });
    expect((await send('2026-12-12', change())).statusCode).toBe(204);
    expect((await send('2026-12-12', change())).statusCode).toBe(204);
    // Both removed it, each on the version it knew.
    const removal = (base: string) => ({
      id: randomUUID(),
      ...log(null, base),
      ...dayNote(null, base),
    });
    const { log: stored } = await read('2026-12-12');
    expect((await send('2026-12-12', removal(stored?.version ?? ''))).statusCode).toBe(204);
    expect((await send('2026-12-12', removal(stored?.version ?? ''))).statusCode).toBe(204);
  });

  it('compares a removal with a later change', async () => {
    const { send, log, dayNote, good, bad, read } = await setup();
    const first = randomUUID();
    await send('2026-12-12', { id: first, ...log(good), ...dayNote('Party') });
    await send('2026-12-12', { id: randomUUID(), ...log(null, first), ...dayNote(null, first) });
    expect(await read('2026-12-12')).toEqual({ log: undefined, dayNote: undefined });
    // Another device changed what was removed.
    const change = await send('2026-12-12', { id: randomUUID(), ...log(bad, first) });
    expect(change.json()).toEqual(conflict('log'));
    const note = await send('2026-12-12', { id: randomUUID(), ...dayNote('Late', first) });
    expect(note.json()).toEqual(conflict('dayNote'));
    // A device that never had it, or knows it is gone, starts anew.
    const anew = await send('2026-12-12', { id: randomUUID(), ...log(bad), ...dayNote('New') });
    expect(anew.statusCode).toBe(204);
    expect(await read('2026-12-12')).toMatchObject({
      log: { statusName: 'Bad' },
      dayNote: { note: 'New' },
    });
  });
});

describe('the feed', () => {
  it('sends only what changed since the cursor, removals included', async () => {
    const { send, save, log, dayNote, good, bad, feed } = await setup();
    await save('2026-12-10', good);
    const first = randomUUID();
    await send('2026-12-11', { id: first, ...log(good, null, 'Private'), ...dayNote('Party') });
    const { cursor, full, logs } = await feed();
    expect(full).toBe(true);
    expect(logs).toHaveLength(2);

    await save('2026-12-12', bad);
    await send('2026-12-11', { id: randomUUID(), ...log(null, first), ...dayNote('', first) });
    const changes = await feed(cursor);
    expect(changes).toMatchObject({
      full: false,
      logs: [
        { date: '2026-12-12', statusName: 'Bad', deleted: false },
        { date: '2026-12-11', note: null, deleted: true },
      ],
      dayNotes: [{ date: '2026-12-11', note: '' }],
    });
    expect(await feed(changes.cursor)).toMatchObject({ full: false, logs: [], dayNotes: [] });
    // A new device hears nothing of what is gone.
    const fresh = await feed();
    expect(fresh.logs.map(({ date }) => date)).toEqual(['2026-12-10', '2026-12-12']);
    expect(fresh.dayNotes).toEqual([]);
  });

  it('starts over for a cursor it does not know, as after restoring a backup', async () => {
    const { save, good, feed } = await setup();
    await save('2026-12-10', good);
    const { full, logs } = await feed(randomUUID());
    expect(full).toBe(true);
    expect(logs).toHaveLength(1);
  });
});
