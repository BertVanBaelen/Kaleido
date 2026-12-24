import { ApiError, api, loadSession, storedSession } from './api';
import type { FullJournal } from './export';
import {
  defaultDate,
  localDate,
  streakLength,
  type Category,
  type DayChange,
  type Days,
  type Journal,
  type Log,
  type Reminder,
} from './journal';
import {
  exclusive,
  transact,
  type Feed,
  type FeedCategory,
  type Operation,
  type Part,
  type Queued,
  type StoredLog,
  type StoredNote,
  type Transaction,
} from './store';

// The journal on this device. Screens read the server's records with the unsent operations laid over
// them, so new server data never overwrites an unsent edit and dropping one brings the server's back.

export interface SyncStatus {
  // How the last round ended. It stays while a new one is busy.
  state: 'idle' | 'offline' | 'expired' | 'signedOut';
  busy: boolean;
  waiting: number;
  blocked: number;
}

let status: SyncStatus = { state: 'idle', busy: false, waiting: 0, blocked: 0 };
const statusListeners = new Set<() => void>();
const changeListeners = new Set<() => void>();

const subscribe = (listeners: Set<() => void>) => (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};
export const syncStatus = () => status;
export const onStatus = subscribe(statusListeners);
// Something the screens show is different, by a sync or a choice about a blocked change.
export const onChanged = subscribe(changeListeners);
const announce = () => {
  changeListeners.forEach((listener) => {
    listener();
  });
};

// Whether the server has Home AI set up, so that there is an Ask page. It comes with the sync, so a
// changed option also reaches an app that stays open.
let askable = false;
export const canAsk = () => askable;

async function report(state: SyncStatus['state'], busy = false) {
  const { queue, feed } = await transact('readonly', async (tx) => ({
    queue: await tx.outbox(),
    feed: await tx.meta('feed'),
  }));
  askable = feed?.canAsk === true;
  const blocked = queue.filter((operation) => operation.blocked).length;
  status = { state, busy, waiting: queue.length - blocked, blocked };
  statusListeners.forEach((listener) => {
    listener();
  });
}

// ---- Reading

const logAfter = ({ id, date, log }: Operation): StoredLog | undefined =>
  log?.value ? { ...log.value, categoryId: log.categoryId, date, version: id } : undefined;
const noteAfter = ({ id, date, dayNote }: Operation): StoredNote | undefined =>
  dayNote?.value ? { date, note: dayNote.value, version: id } : undefined;

function overlayLogs(stored: StoredLog[], queue: Operation[]): StoredLog[] {
  const logs = new Map(stored.map((log) => [`${log.categoryId} ${log.date}`, log]));
  for (const operation of queue) {
    if (!operation.log) continue;
    const key = `${operation.log.categoryId} ${operation.date}`;
    const log = logAfter(operation);
    if (log) logs.set(key, log);
    else logs.delete(key);
  }
  return [...logs.values()];
}

function overlayNotes(stored: StoredNote[], queue: Operation[]): StoredNote[] {
  const notes = new Map(stored.map((note) => [note.date, note]));
  for (const operation of queue) {
    if (!operation.dayNote) continue;
    const note = noteAfter(operation);
    if (note) notes.set(operation.date, note);
    else notes.delete(operation.date);
  }
  return [...notes.values()];
}

export function loadDays(from: string, to: string): Promise<Days> {
  return transact('readonly', async (tx) => {
    const queue = (await tx.outbox()).filter(({ date }) => date >= from && date <= to);
    return {
      logs: overlayLogs(await tx.logs(from, to), queue),
      dayNotes: overlayNotes(await tx.dayNotes(from, to), queue),
      unsent: queue.flatMap(({ date, log, dayNote, blocked }) => [
        ...(log ? [{ date, categoryId: log.categoryId, blocked: blocked !== undefined }] : []),
        ...(dayNote ? [{ date, blocked: blocked !== undefined }] : []),
      ]),
    };
  });
}

// Only a device that never had the journal waits for the server.
export async function loadJournal(): Promise<Journal> {
  if (!(await transact('readonly', (tx) => tx.meta('feed')))) await sync();
  return transact('readonly', async (tx) => {
    const feed = await tx.meta('feed');
    if (!feed) throw failure ?? new Error('There is no journal on this device.');
    const logs = overlayLogs(await tx.logs(), await tx.outbox());
    const timeZone = feed.timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
    const today = localDate(timeZone, Date.now());
    return {
      today,
      timeZone,
      smartReminders: feed.smartReminders,
      categories: feed.categories.map((category) => {
        const from = defaultDate(category.attribution, today);
        const logged = logs.filter((log) => log.categoryId === category.id);
        const streak = streakLength(new Set(logged.map((log) => log.date)), from);
        return { ...category, defaultDate: from, streak };
      }),
    };
  });
}

// The whole journal as this device knows it, the unsent changes included.
export async function loadEverything(): Promise<FullJournal> {
  const { timeZone, smartReminders, categories } = await loadJournal();
  return transact('readonly', async (tx) => {
    const queue = await tx.outbox();
    return {
      timeZone,
      smartReminders,
      categories: categories.map(
        ({ id, name, prompt, attribution, archived, reminder, statuses }) => ({
          id,
          name,
          prompt,
          attribution,
          archived,
          reminder,
          statuses,
        }),
      ),
      logs: overlayLogs(await tx.logs(), queue).map(
        ({ id, categoryId, date, statusId, statusName, score, note }) => ({
          id,
          categoryId,
          date,
          statusId,
          statusName,
          score,
          note,
        }),
      ),
      dayNotes: overlayNotes(await tx.dayNotes(), queue).map(({ date, note }) => ({ date, note })),
    };
  });
}

// ---- Changing days, online or not

// Takes parts out of an operation, and out of the later ones on the same record that build on it. What
// is left of the operation is tried again.
async function drop(tx: Transaction, from: Queued, parts: Part[]) {
  for (const operation of await tx.outbox()) {
    if (operation.seq < from.seq || operation.date !== from.date) continue;
    const rest = { ...operation };
    if (operation.seq === from.seq) delete rest.blocked;
    if (parts.includes('dayNote')) delete rest.dayNote;
    if (parts.includes('log') && rest.log?.categoryId === from.log?.categoryId) delete rest.log;
    if (rest.log || rest.dayNote) await tx.putOperation(rest);
    else await tx.deleteOperation(operation.seq);
  }
}

type Seen = Pick<Days, 'logs' | 'dayNotes'>;

interface Entered {
  log?: { categoryId: string; value: Pick<Log, 'id' | 'statusId' | 'note'> | null };
  dayNote?: string | null;
}

// `seen` is what the change was made on. The device may have received something newer since; then the
// server finds a conflict, instead of the newer version being lost without a word.
async function enqueue(date: string, { log, dayNote }: Entered, seen: Seen): Promise<void> {
  await transact('readwrite', async (tx) => {
    const sameLog = (operation: Operation) =>
      log !== undefined && operation.date === date && operation.log?.categoryId === log.categoryId;
    const sameNote = (operation: Operation) =>
      dayNote !== undefined && operation.date === date && operation.dayNote !== undefined;

    // What the server refused is replaced by what is entered now. A conflict waits for its own answer.
    const before = await tx.outbox();
    for (const operation of before) {
      const refused = operation.blocked?.error === 'conflict' ? [] : operation.blocked?.parts;
      const replaced = refused?.filter((part) =>
        part === 'log' ? sameLog(operation) : sameNote(operation),
      );
      if (replaced?.length) await drop(tx, operation, replaced);
    }

    const queue = await tx.outbox();
    // An operation that was just replaced never reached the server, so look further back.
    const baseOf = (version: string | undefined, part: Part): string | null => {
      const replaced = before.find(({ id }) => id === version);
      if (!version || !replaced || queue.some((left) => left.id === version && left[part])) {
        return version ?? null;
      }
      return baseOf(replaced[part]?.base ?? undefined, part);
    };
    const operation: Operation = { id: crypto.randomUUID(), date };
    if (log) {
      const { categoryId, value } = log;
      const earlier = queue.findLast(sameLog);
      const stored = await tx.log(categoryId, date);
      const current = earlier ? earlier.log?.value : stored;
      // The same status keeps the name and score it was logged with, as on the server.
      const status =
        value === null
          ? undefined
          : current?.statusId === value.statusId
            ? { name: current.statusName, score: current.score }
            : (await tx.meta('feed'))?.categories
                .find((category) => category.id === categoryId)
                ?.statuses.find((candidate) => candidate.id === value.statusId);
      if (value !== null && !status) throw new Error('This status is not on this device.');
      operation.log = {
        categoryId,
        base: baseOf(
          seen.logs.find((candidate) => candidate.categoryId === categoryId)?.version ??
            before.findLast((other) => sameLog(other) && other.log?.value === null)?.id,
          'log',
        ),
        value: value && status ? { ...value, statusName: status.name, score: status.score } : null,
      };
    }
    if (dayNote !== undefined) {
      const version =
        seen.dayNotes.find((note) => note.date === date)?.version ??
        before.findLast((other) => sameNote(other) && other.dayNote?.value === null)?.id;
      operation.dayNote = { base: baseOf(version, 'dayNote'), value: dayNote };
    }
    await tx.putOperation(operation);
  });
  void sync();
}

export const saveDay = (date: string, { log, dayNote }: DayChange, seen: Seen) =>
  enqueue(
    date,
    {
      ...(log && {
        log: {
          categoryId: log.categoryId,
          value: { id: log.id, statusId: log.statusId, note: log.note },
        },
      }),
      ...(dayNote !== undefined && { dayNote }),
    },
    seen,
  );

export const deleteLog = (date: string, categoryId: string, seen: Seen) =>
  enqueue(date, { log: { categoryId, value: null } }, seen);

// ---- Changes the server did not accept

export interface BlockedChange {
  operation: Queued;
  category: FeedCategory | undefined;
  mine: { log: Log | undefined; dayNote: string | undefined };
  theirs: { log: Log | undefined; dayNote: string | undefined };
}

export function loadBlocked(): Promise<BlockedChange[]> {
  return transact('readonly', async (tx) => {
    const queue = await tx.outbox();
    const categories = (await tx.meta('feed'))?.categories;
    const changes: BlockedChange[] = [];
    for (const operation of queue) {
      if (!operation.blocked) continue;
      const { date, log } = operation;
      const sameDay = queue.filter((other) => other.date === date);
      const logs = await tx.logs(date, date);
      const notes = await tx.dayNotes(date, date);
      const side = (logs: Log[], [note]: StoredNote[]) => ({
        log: logs.find(({ categoryId }) => categoryId === log?.categoryId),
        dayNote: note?.note,
      });
      changes.push({
        operation,
        category: categories?.find(({ id }) => id === log?.categoryId),
        mine: side(overlayLogs(logs, sameDay), overlayNotes(notes, sameDay)),
        theirs: side(logs, notes),
      });
    }
    return changes;
  });
}

async function decide(seq: number, work: (tx: Transaction, operation: Queued) => Promise<unknown>) {
  await transact('readwrite', async (tx) => {
    const operation = (await tx.outbox()).find((candidate) => candidate.seq === seq);
    if (operation?.blocked) await work(tx, operation);
  });
  announce();
  await sync();
}

// Sends it again. After a conflict that is on top of what the server has, which the owner was shown.
export const resubmit = (seq: number) =>
  decide(seq, async (tx, { blocked, log, dayNote, ...operation }) => {
    const { date } = operation;
    const parts = blocked?.error === 'conflict' ? blocked.parts : [];
    await tx.putOperation({
      ...operation,
      ...(log && {
        log: parts.includes('log')
          ? { ...log, base: (await tx.log(log.categoryId, date))?.version ?? null }
          : log,
      }),
      ...(dayNote && {
        dayNote: parts.includes('dayNote')
          ? { ...dayNote, base: (await tx.dayNote(date))?.version ?? null }
          : dayNote,
      }),
    });
  });

export const discard = (seq: number) =>
  decide(seq, (tx, operation) => drop(tx, operation, operation.blocked?.parts ?? []));

// ---- Syncing

type FeedAnswer = Feed & {
  full: boolean;
  logs: (StoredLog & { deleted: boolean })[];
  dayNotes: StoredNote[];
};

const shares = (a: Operation, b: Operation, part: Part) =>
  a.date === b.date &&
  a[part] !== undefined &&
  b[part] !== undefined &&
  (part === 'dayNote' || a.log?.categoryId === b.log?.categoryId);

// The first operation that is not blocked and does not build on one that has to wait.
export function nextOperation(queue: Queued[]): Queued | undefined {
  const held: Queued[] = [];
  return queue.find((operation) => {
    if (
      !operation.blocked &&
      !held.some(
        (earlier) => shares(earlier, operation, 'log') || shares(earlier, operation, 'dayNote'),
      )
    )
      return true;
    held.push(operation);
    return false;
  });
}

// The server refuses when the session is someone else's, so nobody's changes end up in another journal.
const as = (user: number) => ({ 'x-kaleido-user': String(user) });

const send = (user: number, { id, date, log, dayNote }: Operation) =>
  api<undefined>(`/api/days/${date}`, {
    method: 'PUT',
    headers: as(user),
    body: JSON.stringify({
      id,
      log: log && {
        ...log,
        value: log.value && {
          id: log.value.id,
          statusId: log.value.statusId,
          note: log.value.note,
        },
      },
      dayNote,
    }),
  });

const confirm = (operation: Queued) =>
  transact('readwrite', async (tx) => {
    const { date, log, dayNote, seq } = operation;
    if (log) {
      const stored = logAfter(operation);
      await (stored ? tx.putLog(stored) : tx.deleteLog(log.categoryId, date));
    }
    if (dayNote) {
      const stored = noteAfter(operation);
      await (stored ? tx.putDayNote(stored) : tx.deleteDayNote(date));
    }
    await tx.deleteOperation(seq);
  });

// Trying again later would get the same answer, unlike with these.
const passing = [401, 403, 408, 429];
const refused = (error: unknown): error is ApiError =>
  error instanceof ApiError &&
  error.status >= 400 &&
  error.status < 500 &&
  !passing.includes(error.status);

// Sets it apart for the owner. Only a refusal (not a conflict) gives way to what was entered later for
// the same record, which then builds on the version that the refused one was made on.
const block = (operation: Queued, { code, parts }: ApiError) =>
  transact('readwrite', async (tx) => {
    const error = code ?? 'unknown';
    const later = (await tx.outbox()).filter(({ seq }) => seq > operation.seq);
    const { log, dayNote, ...rest } = operation;
    const left: Pick<Operation, Part> = { ...(log && { log }), ...(dayNote && { dayNote }) };
    const blocked = (parts ?? (Object.keys(left) as Part[])).filter((part) => {
      const next =
        error === 'conflict' ? undefined : later.find((other) => shares(operation, other, part));
      if (!next) return true;
      if (part === 'log' && next.log) next.log.base = log?.base ?? null;
      if (part === 'dayNote' && next.dayNote) next.dayNote.base = dayNote?.base ?? null;
      void tx.putOperation(next);
      if (part === 'log') delete left.log;
      else delete left.dayNote;
      return false;
    });
    if (!left.log && !left.dayNote) await tx.deleteOperation(operation.seq);
    else {
      await tx.putOperation({
        ...rest,
        ...left,
        ...(blocked.length > 0 && { blocked: { error, parts: blocked } }),
      });
    }
  });

// Whether anything is different from before.
async function pull(user: number): Promise<boolean> {
  const before = await transact('readonly', (tx) => tx.meta('feed'));
  const query = before ? `?cursor=${encodeURIComponent(before.cursor)}` : '';
  const { full, logs, dayNotes, ...feed } = await api<FeedAnswer>(`/api/sync${query}`, {
    headers: as(user),
  });
  await transact('readwrite', async (tx) => {
    if (full) await tx.clearRecords();
    await Promise.all([
      ...logs.map(({ deleted, ...log }) =>
        deleted ? tx.deleteLog(log.categoryId, log.date) : tx.putLog(log),
      ),
      ...dayNotes.map((note) =>
        note.note === '' ? tx.deleteDayNote(note.date) : tx.putDayNote(note),
      ),
      tx.setMeta('feed', feed),
    ]);
  });
  const settings = (value: Feed | undefined) => JSON.stringify({ ...value, cursor: '' });
  return full || logs.length + dayNotes.length > 0 || settings(before) !== settings(feed);
}

async function round(touched: () => void) {
  // A device without a stored session may still have a valid cookie, or was signed out.
  const { id: user } = (await storedSession()) ?? (await loadSession((work) => work()));
  for (;;) {
    const operation = nextOperation(await transact('readonly', (tx) => tx.outbox()));
    if (!operation) break;
    try {
      await send(user, operation);
      await confirm(operation);
    } catch (error) {
      if (!refused(error)) throw error;
      await block(operation, error);
    }
    touched();
  }
  if (await pull(user)) touched();
}

// The session was ended elsewhere on purpose. What the server never got stays for the next sign-in.
const dropRecords = () =>
  transact('readwrite', async (tx) => {
    await tx.clearRecords();
    await tx.deleteMeta('feed');
    await tx.deleteMeta('session');
  });

// What is lost when someone else signs in on this device, also after the session was ended elsewhere.
export const unsentChanges = () =>
  transact('readonly', async (tx) => ({
    count: (await tx.outbox()).length,
    user: await tx.meta('user'),
    email: await tx.meta('email'),
  }));

// After signing out on this device.
export async function forgetJournal() {
  await exclusive(() =>
    transact('readwrite', async (tx) => {
      await tx.clearRecords();
      await tx.clearOutbox();
      await tx.deleteMeta('feed');
      await tx.deleteMeta('session');
      await tx.deleteMeta('user');
      await tx.deleteMeta('email');
    }),
  );
  await report('idle');
}

let running: Promise<void> | undefined;
let asked = 0;
let failure: Error | undefined;
let failures = 0;
let retry: ReturnType<typeof setTimeout> | undefined;

async function attempt(): Promise<void> {
  clearTimeout(retry);
  let state: SyncStatus['state'] = 'idle';
  let changes = 0;
  try {
    await report(status.state, true);
    const touched = () => {
      changes++;
    };
    await exclusive(() => round(touched)).catch(async (error: unknown) => {
      if (!(error instanceof ApiError) || error.code !== 'other_user') throw error;
      // Someone else signed in here, but the device did not get to store that: start over as them.
      await loadSession();
      touched();
      await exclusive(() => round(touched));
    });
    failure = undefined;
    failures = 0;
  } catch (error) {
    failure = error instanceof Error ? error : new Error(String(error));
    state = 'offline';
    if (error instanceof ApiError && error.status === 401) {
      state = error.code !== 'revoked' && (await storedSession()) ? 'expired' : 'signedOut';
      if (state === 'signedOut') await dropRecords();
    }
  }
  await report(state);
  if (changes > 0) announce();
  if (state === 'offline' && status.waiting > 0) {
    retry = setTimeout(() => void sync(), Math.min(5000 * 2 ** failures++, 300_000));
  }
}

async function run() {
  let answered: number;
  do {
    answered = asked;
    await attempt();
    // Asked while busy: something may have missed its turn, or the connection is back since.
  } while (asked !== answered);
  running = undefined;
}

// Sends what is waiting and fetches what is new. Never rejects; see syncStatus.
export function sync(): Promise<void> {
  asked++;
  running ??= run().catch(() => {
    running = undefined;
  });
  return running;
}

// Returns how to stop.
export function startSync() {
  const online = () => void sync();
  const returned = () => {
    if (document.visibilityState !== 'visible') return;
    // It may be another day by now.
    announce();
    void sync();
  };
  window.addEventListener('online', online);
  document.addEventListener('visibilitychange', returned);
  // Asks the browser not to clear unsent changes when the phone runs out of space.
  void navigator.storage.persist().catch(() => false);
  void sync();
  return () => {
    window.removeEventListener('online', online);
    document.removeEventListener('visibilitychange', returned);
  };
}

// ---- Changes that need a connection. Resolved, the device has them too.

async function change(method: 'PUT' | 'POST', path: string, body: unknown): Promise<void> {
  await api<undefined>(path, { method, body: JSON.stringify(body) });
  await sync();
}

const categoryBody = ({ name, prompt, attribution, archived, statuses }: Category) => ({
  name,
  prompt,
  attribution,
  archived,
  statuses: statuses.map(({ id, name, score, retired }) => ({ id, name, score, retired })),
});

export const saveCategory = (category: Category) =>
  change('PUT', `/api/categories/${category.id}`, categoryBody(category));

export const saveTemplates = (categories: Category[]) =>
  change('POST', '/api/templates', {
    categories: categories.map((category) => ({ id: category.id, ...categoryBody(category) })),
  });

export const saveOrder = (ids: string[]) => change('PUT', '/api/categories/order', { ids });

export const saveReminder = (categoryId: string, reminder: Reminder) =>
  change('PUT', `/api/categories/${categoryId}/reminder`, reminder);

export const saveSmartReminders = (enabled: boolean) =>
  change('PUT', '/api/smart-reminders', { enabled });
