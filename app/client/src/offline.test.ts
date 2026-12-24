import { IDBFactory, IDBKeyRange } from 'fake-indexeddb';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Category } from './journal';

vi.mock('./preferences', () => ({ applyPreferences: vi.fn() }));

interface Answer {
  statusCode: number;
  body: string;
}
interface TestApp {
  db: { exec: (sql: string) => void };
  request: (
    method: string,
    url: string,
    payload?: object,
    headers?: Record<string, string>,
  ) => Promise<Answer>;
  otherUser: () => TestApp['request'];
}
// Through a variable, because the server is a TypeScript project of its own.
const serverModule = '../../server/src/testApp.ts';
const { signedInApp } = (await import(serverModule)) as {
  signedInApp: (now: number, extra?: object) => TestApp;
};

const today = '2026-12-14';
const sleep = 'aaaaaaaa-0000-4000-8000-000000000001';
const [good, bad] = [
  'aaaaaaaa-0000-4000-8000-000000000002',
  'aaaaaaaa-0000-4000-8000-000000000003',
];
const category: Category = {
  id: sleep,
  name: 'Sleep',
  prompt: '',
  attribution: 'today',
  archived: false,
  statuses: [
    { id: good, name: 'Good', score: 0, retired: false },
    { id: bad, name: 'Bad', score: 80, retired: false },
  ],
};

// Devices with a database of their own, against the real server.
async function setup() {
  vi.useFakeTimers({ now: Date.parse(`${today}T12:00:00Z`), toFake: ['Date'] });
  const network = {
    down: false,
    dropAnswers: false,
    signedInAs: undefined as TestApp['request'] | undefined,
  };
  const connect = () => signedInApp(Date.now());
  let server = connect();
  const requests: string[] = [];
  vi.stubGlobal('IDBKeyRange', IDBKeyRange);
  vi.stubGlobal('fetch', async (path: string, init: RequestInit = {}) => {
    if (network.down) throw new TypeError('Failed to fetch');
    const { method = 'GET', body } = init;
    requests.push(`${method} ${path}`);
    const payload = typeof body === 'string' ? (JSON.parse(body) as object) : undefined;
    const headers = Object.fromEntries(new Headers(init.headers));
    const request = network.signedInAs ?? server.request;
    const answer = await request(method, path, payload, headers);
    if (network.dropAnswers) throw new TypeError('Failed to fetch');
    return new Response(answer.statusCode === 204 ? null : answer.body, {
      status: answer.statusCode,
    });
  });
  const device = async () => {
    vi.stubGlobal('indexedDB', new IDBFactory());
    vi.resetModules();
    const offline = await import('./offline');
    const { rememberSession } = await import('./store');
    await offline.loadJournal().catch(() => undefined);
    const day = async (date = today) => {
      const { logs, dayNotes, unsent } = await offline.loadDays(date, date);
      return { status: logs[0]?.statusName, note: dayNotes[0]?.note, unsent: unsent.length };
    };
    // Saved, and sent when there is a connection.
    const log = async (statusId: string, note: string | null = null, date = today) => {
      const id = crypto.randomUUID();
      const seen = await offline.loadDays(date, date);
      await offline.saveDay(date, { log: { id, categoryId: sleep, statusId, note } }, seen);
      await offline.sync();
    };
    const dayNote = async (value: string | null) => {
      await offline.saveDay(today, { dayNote: value }, await offline.loadDays(today, today));
      await offline.sync();
    };
    const blocked = async () => (await offline.loadBlocked())[0];
    return { ...offline, rememberSession, day, log, dayNote, blocked };
  };
  const first = await device();
  await first.saveCategory(category);
  const restoreEmptyBackup = async () => {
    server = connect();
    await first.saveCategory(category).catch(() => undefined);
  };
  return {
    network,
    requests,
    first,
    second: await device(),
    device,
    restoreEmptyBackup,
    server: () => server,
  };
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('the Ask page', () => {
  it('appears and goes with a sync, and stays without a connection', async () => {
    const { network, first } = await setup();
    expect(first.canAsk()).toBe(false);
    const ai = { url: new URL('http://home-ai:8099'), secret: 's' };
    network.signedInAs = signedInApp(Date.now(), { ai }).request;
    await first.sync();
    expect(first.canAsk()).toBe(true);
    network.down = true;
    await first.sync();
    expect(first.canAsk()).toBe(true);
    network.down = false;
    network.signedInAs = undefined;
    await first.sync();
    expect(first.canAsk()).toBe(false);
  });
});

describe('logging without a connection', () => {
  it('shows the change at once and sends it later', async () => {
    const { network, first, second } = await setup();
    network.down = true;
    await first.log(good, 'Slept');
    await first.dayNote('Party');
    expect(await first.day()).toEqual({ status: 'Good', note: 'Party', unsent: 2 });
    expect(first.syncStatus()).toMatchObject({ state: 'offline', waiting: 2 });
    expect((await first.loadJournal()).categories[0]?.streak).toBe(1);

    network.down = false;
    await first.sync();
    expect(first.syncStatus()).toEqual({ state: 'idle', busy: false, waiting: 0, blocked: 0 });
    expect(await first.day()).toEqual({ status: 'Good', note: 'Party', unsent: 0 });
    await second.sync();
    expect(await second.day()).toEqual({ status: 'Good', note: 'Party', unsent: 0 });
  });

  it('sends several changes to one day in order', async () => {
    const { network, first, second } = await setup();
    await first.log(good);
    network.down = true;
    await first.log(bad);
    await first.deleteLog(today, sleep, await first.loadDays(today, today));
    expect((await first.day()).status).toBeUndefined();
    await first.log(bad, 'Again');
    network.down = false;
    await first.sync();
    await second.sync();
    expect(await second.day()).toMatchObject({ status: 'Bad' });
    expect(first.syncStatus()).toMatchObject({ waiting: 0, blocked: 0 });
  });

  it('does not save twice when only the answer got lost', async () => {
    const { network, first, second } = await setup();
    network.dropAnswers = true;
    await first.log(good);
    expect(first.syncStatus()).toMatchObject({ state: 'offline', waiting: 1 });
    network.dropAnswers = false;
    await second.sync();
    await second.log(bad);
    await first.sync();
    expect(first.syncStatus()).toMatchObject({ state: 'idle', waiting: 0, blocked: 0 });
    expect((await first.day()).status).toBe('Bad');
  });
});

describe('conflicts', () => {
  const both = async () => {
    const setting = await setup();
    const { network, first, second } = setting;
    network.down = true;
    await first.log(good, 'Mine');
    await first.dayNote('My note');
    network.down = false;
    await second.log(bad, 'Theirs');
    await first.sync();
    return setting;
  };

  it('keeps both versions until the owner chooses, and sends the rest', async () => {
    const { first, second } = await both();
    expect(first.syncStatus()).toMatchObject({ state: 'idle', waiting: 0, blocked: 1 });
    expect(await first.blocked()).toMatchObject({
      operation: { blocked: { error: 'conflict', parts: ['log'] } },
      mine: { log: { statusName: 'Good', note: 'Mine' } },
      theirs: { log: { statusName: 'Bad', note: 'Theirs' } },
    });
    expect(await first.day()).toEqual({ status: 'Good', note: 'My note', unsent: 1 });
    await second.sync();
    expect(await second.day()).toMatchObject({ status: 'Bad', note: 'My note' });
  });

  it('puts mine on top, with what was entered after it', async () => {
    const { first, second } = await both();
    await first.log(good, 'Mine, later');
    expect(first.syncStatus()).toMatchObject({ waiting: 1, blocked: 1 });
    await first.resubmit((await first.blocked())?.operation.seq ?? 0);
    expect(first.syncStatus()).toMatchObject({ waiting: 0, blocked: 0 });
    await second.sync();
    expect((await second.loadDays(today, today)).logs).toMatchObject([
      { statusName: 'Good', note: 'Mine, later' },
    ]);
  });

  it('drops mine, with what was entered after it', async () => {
    const { first } = await both();
    await first.log(good, 'Mine, later');
    await first.discard((await first.blocked())?.operation.seq ?? 0);
    expect(first.syncStatus()).toMatchObject({ waiting: 0, blocked: 0 });
    expect(await first.day()).toEqual({ status: 'Bad', note: 'My note', unsent: 0 });
  });

  it('notices a change that arrived while the form was open', async () => {
    const { first, second } = await setup();
    await second.log(good);
    await first.sync();
    const seen = await first.loadDays(today, today);
    await second.sync();
    await second.log(bad, 'Theirs');
    await first.sync();
    const log = { id: crypto.randomUUID(), categoryId: sleep, statusId: good, note: 'Typed' };
    await first.saveDay(today, { log }, seen);
    await first.sync();
    expect(await first.blocked()).toMatchObject({
      mine: { log: { note: 'Typed' } },
      theirs: { log: { note: 'Theirs' } },
    });
  });

  it('keeps the part of a save that did not conflict', async () => {
    const { network, first, second } = await setup();
    network.down = true;
    const log = { id: crypto.randomUUID(), categoryId: sleep, statusId: good, note: null };
    await first.saveDay(today, { log, dayNote: 'Together' }, { logs: [], dayNotes: [] });
    await first.sync();
    network.down = false;
    await second.log(bad);
    await first.sync();
    await first.discard((await first.blocked())?.operation.seq ?? 0);
    expect(await first.day()).toEqual({ status: 'Bad', note: 'Together', unsent: 0 });
  });
});

describe('refused changes', () => {
  it('waits for the owner and gives way to a new save', async () => {
    const { network, first, second } = await setup();
    network.down = true;
    await first.log(bad);
    network.down = false;
    const [kept, retired] = category.statuses as [Category['statuses'][0], Category['statuses'][0]];
    await second.saveCategory({
      ...category,
      statuses: [kept, { ...retired, retired: true }],
    });
    await first.sync();
    expect(await first.blocked()).toMatchObject({
      operation: { blocked: { error: 'status_invalid', parts: ['log'] } },
      theirs: { log: undefined },
    });
    // Another try with the same outcome, on top of the refused one.
    await first.log(bad, 'Really');
    expect(first.syncStatus()).toMatchObject({ waiting: 0, blocked: 1 });
    await first.log(good);
    expect(first.syncStatus()).toMatchObject({ waiting: 0, blocked: 0 });
    expect(await first.day()).toEqual({ status: 'Good', note: undefined, unsent: 0 });
  });

  const retire = (statusId: string): Category => ({
    ...category,
    statuses: category.statuses.map((s) => ({ ...s, retired: s.id === statusId })),
  });

  it('gives way to a correction that was already waiting', async () => {
    const { network, first, second } = await setup();
    network.down = true;
    await first.log(bad);
    await first.dayNote('Kept');
    await first.log(good, 'Corrected');
    network.down = false;
    await second.saveCategory(retire(bad));
    await first.sync();
    expect(first.syncStatus()).toMatchObject({ state: 'idle', waiting: 0, blocked: 0 });
    await second.sync();
    expect(await second.day()).toEqual({ status: 'Good', note: 'Kept', unsent: 0 });
  });

  it('still notices another version when it is tried again', async () => {
    const { network, first, second } = await setup();
    network.down = true;
    await first.log(good);
    network.down = false;
    await second.log(bad);
    await second.saveCategory({ ...category, archived: true });
    await first.sync();
    expect((await first.blocked())?.operation.blocked?.error).toBe('archived');
    await second.saveCategory(category);
    await first.resubmit((await first.blocked())?.operation.seq ?? 0);
    expect(await first.blocked()).toMatchObject({
      operation: { blocked: { error: 'conflict' } },
      theirs: { log: { statusName: 'Bad' } },
    });
  });

  it('logs again after a removal that was refused', async () => {
    const { network, first, second } = await setup();
    await first.log(good);
    network.down = true;
    await first.deleteLog(today, sleep, await first.loadDays(today, today));
    network.down = false;
    await second.saveCategory({ ...category, archived: true });
    await first.sync();
    await second.saveCategory(category);
    await first.log(bad);
    expect(first.syncStatus()).toMatchObject({ waiting: 0, blocked: 0 });
    expect((await first.day()).status).toBe('Bad');
  });
});

describe('a session that ends', () => {
  it('keeps working on the device when it expired', async () => {
    const { first, server } = await setup();
    await first.log(good);
    server().db.exec('UPDATE session SET expires_at = 0');
    await first.dayNote('Still here');
    expect(first.syncStatus()).toMatchObject({ state: 'expired', waiting: 1 });
    expect(await first.day()).toEqual({ status: 'Good', note: 'Still here', unsent: 1 });
    server().db.exec('UPDATE session SET expires_at = 9e15');
    await first.sync();
    expect(first.syncStatus()).toMatchObject({ state: 'idle', waiting: 0 });
  });

  it('drops the journal when it was signed out elsewhere, not what was never sent', async () => {
    const { first, server } = await setup();
    await first.log(good, null, '2026-12-13');
    server().db.exec('UPDATE session SET revoked_at = 1');
    await first.dayNote('Unsent');
    expect(first.syncStatus()).toMatchObject({ state: 'signedOut', waiting: 1 });
    expect(await first.unsentChanges()).toMatchObject({ count: 1, email: 'owner@example.com' });
    expect((await first.day('2026-12-13')).status).toBeUndefined();
    server().db.exec('UPDATE session SET revoked_at = NULL');
    await first.sync();
    expect(await first.day()).toEqual({ status: undefined, note: 'Unsent', unsent: 0 });
    expect((await first.day('2026-12-13')).status).toBe('Good');
  });

  it('exports what every device sent and what this one still has to send', async () => {
    const { network, first, second } = await setup();
    await second.log(good);
    await first.sync();
    network.down = true;
    await first.dayNote('Unsent');
    const { categories, logs, dayNotes } = await first.loadEverything();
    expect(categories.map(({ name }) => name)).toEqual(['Sleep']);
    expect(logs).toMatchObject([{ date: today, categoryId: sleep, statusName: 'Good' }]);
    expect(dayNotes).toEqual([{ date: today, note: 'Unsent' }]);
  });

  it('never sends changes to the journal of someone else who signed in', async () => {
    const { network, first, second, server } = await setup();
    await first.log(good);
    network.down = true;
    await first.dayNote('Private');
    network.down = false;
    // Signed in as another user, but the app closed before it could store that.
    const ann = server().otherUser();
    network.signedInAs = ann;
    await first.sync();
    expect(first.syncStatus()).toMatchObject({ state: 'idle', waiting: 0 });
    expect(await first.day()).toEqual({ status: undefined, note: undefined, unsent: 0 });
    expect((await first.loadJournal()).categories).toEqual([]);
    expect(JSON.parse((await ann('GET', '/api/sync')).body)).toMatchObject({
      logs: [],
      dayNotes: [],
    });

    network.signedInAs = undefined;
    await second.sync();
    expect((await second.day()).status).toBe('Good');
  });

  it('wipes everything for another user, and after signing out', async () => {
    const { network, first } = await setup();
    await first.log(good);
    network.down = true;
    await first.dayNote('Unsent');
    const session = { email: 'owner@example.com', language: 'nl' as const, timeZone: null };
    await first.rememberSession({ id: 1, ...session });
    expect(await first.day()).toEqual({ status: 'Good', note: 'Unsent', unsent: 1 });
    await first.rememberSession({ id: 2, ...session });
    expect(await first.day()).toEqual({ status: undefined, note: undefined, unsent: 0 });

    await first.dayNote('Unsent');
    await first.forgetJournal();
    expect(await first.day()).toEqual({ status: undefined, note: undefined, unsent: 0 });
    expect(first.syncStatus()).toMatchObject({ waiting: 0 });
  });
});

describe('a restored backup', () => {
  it('replaces the device copy but keeps unsent changes', async () => {
    const { network, first, restoreEmptyBackup } = await setup();
    await first.log(good, null, '2026-12-13');
    network.down = true;
    await first.log(bad);
    network.down = false;
    await restoreEmptyBackup();
    await first.sync();
    expect((await first.day('2026-12-13')).status).toBeUndefined();
    expect(await first.day()).toMatchObject({ status: 'Bad', unsent: 0 });
  });
});

describe('nextOperation', () => {
  it('lets a change wait behind a blocked one on the same record only', async () => {
    const { nextOperation } = await import('./offline');
    const log = (seq: number, date: string, blocked = false) => ({
      seq,
      id: String(seq),
      date,
      log: { categoryId: sleep, base: null, value: null },
      ...(blocked && { blocked: { error: 'conflict', parts: ['log' as const] } }),
    });
    const queue = [log(1, today, true), log(2, today), log(3, '2026-12-13')];
    expect(nextOperation(queue)?.seq).toBe(3);
    expect(nextOperation(queue.slice(0, 2))).toBeUndefined();
  });
});
