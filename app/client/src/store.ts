import type { Session } from './api';
import type { Category, DayNote, Log, Reminder } from './journal';

// What the device keeps in IndexedDB: the records the server confirmed, and the operations it does not
// have yet. A version is the ID of the operation that last wrote a record.
export type StoredLog = Log & { version: string };
export type StoredNote = DayNote & { version: string };
export type FeedCategory = Category & { reminder: Reminder | null };
export type Part = 'log' | 'dayNote';

// The server's journal apart from the days, as of `cursor`.
export interface Feed {
  cursor: string;
  timeZone: string | null;
  smartReminders: boolean;
  categories: FeedCategory[];
  // The server has Home AI set up.
  canAsk?: boolean;
}

// One save of one day, sent and accepted as a whole. `base` is the version it was made on: the server's,
// or the ID of an earlier operation that is still waiting. A null value removes.
export interface Operation {
  id: string;
  date: string;
  log?: {
    categoryId: string;
    base: string | null;
    value: Pick<Log, 'id' | 'statusId' | 'statusName' | 'score' | 'note'> | null;
  };
  dayNote?: { base: string | null; value: string | null };
  // Why the server refused it, until the owner decides.
  blocked?: { error: string; parts: Part[] };
}

// The outbox orders operations by this key.
export type Queued = Operation & { seq: number };

interface Meta {
  feed: Feed;
  session: Session;
  // Whose unsent operations these are; both outlive the session.
  user: number;
  email: string;
}

const stores = ['logs', 'dayNotes', 'outbox', 'meta'];
let opened: Promise<IDBDatabase> | undefined;

const result = <T>(request: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    request.onsuccess = () => {
      resolve(request.result);
    };
    request.onerror = () => {
      reject(request.error ?? new Error('IndexedDB'));
    };
  });

function open(): Promise<IDBDatabase> {
  const request = indexedDB.open('kaleido', 1);
  request.onupgradeneeded = () => {
    const db = request.result;
    db.createObjectStore('logs', { keyPath: ['categoryId', 'date'] }).createIndex('date', 'date');
    db.createObjectStore('dayNotes', { keyPath: 'date' });
    db.createObjectStore('outbox', { keyPath: 'seq', autoIncrement: true });
    db.createObjectStore('meta');
  };
  return result(request).then((db) => {
    db.onclose = () => {
      opened = undefined;
    };
    db.onversionchange = () => {
      db.close();
      opened = undefined;
    };
    return db;
  });
}

export class Transaction {
  constructor(private readonly tx: IDBTransaction) {}

  meta<K extends keyof Meta>(name: K): Promise<Meta[K] | undefined> {
    return result(this.tx.objectStore('meta').get(name) as IDBRequest<Meta[K] | undefined>);
  }
  setMeta<K extends keyof Meta>(name: K, value: Meta[K]) {
    return result(this.tx.objectStore('meta').put(value, name));
  }
  deleteMeta(name: keyof Meta) {
    return result(this.tx.objectStore('meta').delete(name));
  }

  logs(from?: string, to?: string): Promise<StoredLog[]> {
    const range = from === undefined ? undefined : IDBKeyRange.bound(from, to);
    return result(
      this.tx.objectStore('logs').index('date').getAll(range) as IDBRequest<StoredLog[]>,
    );
  }
  log(categoryId: string, date: string): Promise<StoredLog | undefined> {
    return result(
      this.tx.objectStore('logs').get([categoryId, date]) as IDBRequest<StoredLog | undefined>,
    );
  }
  putLog(log: StoredLog) {
    return result(this.tx.objectStore('logs').put(log));
  }
  deleteLog(categoryId: string, date: string) {
    return result(this.tx.objectStore('logs').delete([categoryId, date]));
  }

  dayNotes(from?: string, to?: string): Promise<StoredNote[]> {
    const range = from === undefined ? undefined : IDBKeyRange.bound(from, to);
    return result(this.tx.objectStore('dayNotes').getAll(range) as IDBRequest<StoredNote[]>);
  }
  dayNote(date: string): Promise<StoredNote | undefined> {
    return result(this.tx.objectStore('dayNotes').get(date) as IDBRequest<StoredNote | undefined>);
  }
  putDayNote(note: StoredNote) {
    return result(this.tx.objectStore('dayNotes').put(note));
  }
  deleteDayNote(date: string) {
    return result(this.tx.objectStore('dayNotes').delete(date));
  }

  outbox(): Promise<Queued[]> {
    return result(this.tx.objectStore('outbox').getAll() as IDBRequest<Queued[]>);
  }
  // Without a seq the operation joins the end of the queue.
  putOperation(operation: Operation | Queued) {
    return result(this.tx.objectStore('outbox').put(operation));
  }
  deleteOperation(seq: number) {
    return result(this.tx.objectStore('outbox').delete(seq));
  }

  async clearRecords() {
    await result(this.tx.objectStore('logs').clear());
    await result(this.tx.objectStore('dayNotes').clear());
  }
  clearOutbox() {
    return result(this.tx.objectStore('outbox').clear());
  }
}

async function begin(mode: IDBTransactionMode): Promise<IDBTransaction> {
  opened ??= open();
  try {
    return (await opened).transaction(stores, mode);
  } catch {
    // iOS drops the connection of an app that was in the background for a while.
    opened = open();
    return (await opened).transaction(stores, mode);
  }
}

// One tab and one sync round at a time. Not reentrant.
export const exclusive = <T>(work: () => Promise<T>) =>
  navigator.locks.request('kaleido-sync', work) as Promise<T>;

// The signed-in user, for opening without a connection. Another user's journal is wiped first; the
// result tells whether that was needed. Only while holding the lock.
export const rememberSession = (session: Session) =>
  transact('readwrite', async (tx) => {
    const user = await tx.meta('user');
    const switched = user !== undefined && user !== session.id;
    if (switched) {
      await tx.clearRecords();
      await tx.clearOutbox();
      await tx.deleteMeta('feed');
    }
    await tx.setMeta('session', session);
    await tx.setMeta('user', session.id);
    await tx.setMeta('email', session.email);
    return switched;
  });

// Everything `work` does is stored together or not at all. It may only wait for the transaction itself.
export async function transact<T>(
  mode: IDBTransactionMode,
  work: (tx: Transaction) => Promise<T>,
): Promise<T> {
  const tx = await begin(mode);
  const done = new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => {
      resolve();
    };
    tx.onabort = () => {
      reject(tx.error ?? new Error('IndexedDB'));
    };
  });
  try {
    const value = await work(new Transaction(tx));
    await done;
    return value;
  } catch (error) {
    done.catch(() => undefined);
    try {
      tx.abort();
    } catch {
      // Already ended.
    }
    throw error;
  }
}
