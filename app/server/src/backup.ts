import { copyFileSync, existsSync, mkdirSync, readdirSync, renameSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { localDate } from './dates.js';
import { migrations } from './db.js';

const kept = 14;
const { timeZone } = Intl.DateTimeFormat().resolvedOptions();

// Makes the copy of today, unless it is already there.
export function backUpDaily(db: DatabaseSync, directory: string, now: number): void {
  const path = join(directory, `kaleido-${localDate(timeZone, now)}.db`);
  if (existsSync(path)) return;
  mkdirSync(directory, { recursive: true });
  // Under another name until it is finished, so a copy that was cut short never looks whole.
  const partial = join(directory, 'kaleido.partial');
  rmSync(partial, { force: true });
  db.prepare('VACUUM INTO ?').run(partial);
  renameSync(partial, path);
  const copies = readdirSync(directory).filter((name) =>
    /^kaleido-\d{4}-\d\d-\d\d\.db$/.test(name),
  );
  for (const name of copies.sort().slice(0, -kept)) {
    rmSync(join(directory, name));
  }
}

function prepareCopy(path: string): void {
  const copy = new DatabaseSync(path);
  try {
    const { integrity_check: integrity } = copy.prepare('PRAGMA integrity_check').get() as {
      integrity_check: string;
    };
    const { user_version: version } = copy.prepare('PRAGMA user_version').get() as {
      user_version: number;
    };
    if (integrity !== 'ok' || version < 1) {
      throw new Error('restore.db is damaged or not a Kaleido database.');
    }
    if (version > migrations.length) {
      throw new Error(
        'restore.db was made by a newer version of Kaleido. Update the add-on first.',
      );
    }
    // Someone who was signed out since must not get back in. Expired rather than revoked, because
    // devices then keep what they could not send yet. An expired session still gets reminders, so
    // those stop too; signing in turns them on again.
    copy.exec('UPDATE session SET expires_at = 0; DELETE FROM push_subscription;');
  } finally {
    copy.close();
  }
}

// Goes back to the copy that was put in the folder as restore.db. Runs before the database is opened.
// Returns whether there was one; throws, with the current journal untouched, when it is unusable.
export function restoreCopy(directory: string, databasePath: string, now: number): boolean {
  const request = join(directory, 'restore.db');
  if (!existsSync(request)) return false;
  const stamp = new Date(now).toISOString().slice(0, 19).replaceAll(':', '');
  // First of all, so the next start never restores it again over newer logs.
  const source = join(directory, `restore-${stamp}.db`);
  renameSync(request, source);

  const incoming = `${databasePath}.restoring`;
  try {
    copyFileSync(source, incoming);
    prepareCopy(incoming);
    if (existsSync(databasePath)) {
      const current = new DatabaseSync(databasePath);
      try {
        current.exec('PRAGMA wal_checkpoint(TRUNCATE)');
      } catch {
        // A damaged database is a reason to restore. Its files are kept below as they are.
      } finally {
        current.close();
      }
      for (const suffix of ['', '-wal']) {
        if (existsSync(databasePath + suffix)) {
          copyFileSync(
            databasePath + suffix,
            join(directory, `before-restore-${stamp}.db${suffix}`),
          );
        }
      }
    }
    // SQLite would apply a leftover log of the old database to the restored one.
    rmSync(`${databasePath}-wal`, { force: true });
    rmSync(`${databasePath}-shm`, { force: true });
    renameSync(incoming, databasePath);
  } finally {
    rmSync(incoming, { force: true });
  }
  return true;
}
