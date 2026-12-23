import { copyFileSync, mkdtempSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { backUpDaily, restoreCopy } from './backup.js';
import { openDatabase, provisionUsers } from './db.js';
import { createSession } from './session.js';

const day = 24 * 60 * 60 * 1000;
const noon = Date.parse('2026-12-01T12:00:00Z');
let root: string;
let folder: string;
let path: string;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'kaleido-backup-'));
  folder = join(root, 'copies');
  path = join(root, 'kaleido.db');
});
afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

const open = () => {
  const db = openDatabase(path);
  provisionUsers(db, 'owner@example.com');
  return db;
};
const note = (db: ReturnType<typeof openDatabase>, date: string) =>
  db
    .prepare('INSERT INTO day_note (user_id, date, note, updated_at, rev) VALUES (1, ?, ?, 1, 1)')
    .run(date, 'x');
const notes = (db: ReturnType<typeof openDatabase>) =>
  db
    .prepare('SELECT date FROM day_note ORDER BY date')
    .all()
    .map((row) => row.date);

describe('daily copies', () => {
  it('makes one a day, keeps fourteen and leaves other files alone', () => {
    const db = open();
    backUpDaily(db, folder, noon);
    writeFileSync(join(folder, 'before-restore-x.db'), 'mine');
    // An interrupted copy must not stand in the way of the next one.
    writeFileSync(join(folder, 'kaleido.partial'), 'cut short');
    for (let index = 0; index < 16; index++) {
      backUpDaily(db, folder, noon + index * day);
      backUpDaily(db, folder, noon + index * day + 60_000);
    }
    db.close();
    const files = readdirSync(folder).sort();
    expect(files).toHaveLength(15);
    expect(files[0]).toBe('before-restore-x.db');
    expect(files[1]).toBe('kaleido-2026-12-03.db');
    expect(files.at(-1)).toBe('kaleido-2026-12-16.db');
  });
});

describe('going back to a copy', () => {
  it('restores it once, signs everyone out and keeps what was there', () => {
    const db = open();
    createSession(db, noon, 1);
    db.exec(`INSERT INTO push_subscription (endpoint, user_id, session_hash, p256dh, auth, created_at)
             SELECT 'https://push.example.com/1', 1, token_hash, 'x', 'x', 1 FROM session`);
    note(db, '2026-11-30');
    backUpDaily(db, folder, noon);
    note(db, '2026-12-01');
    expect(restoreCopy(folder, path, noon)).toBe(false);
    // After a crash the latest changes are only in the write-ahead log.
    for (const suffix of ['', '-wal']) copyFileSync(path + suffix, `${path}.crashed${suffix}`);
    db.close();
    for (const suffix of ['', '-wal']) renameSync(`${path}.crashed${suffix}`, path + suffix);
    copyFileSync(join(folder, 'kaleido-2026-12-01.db'), join(folder, 'restore.db'));

    expect(restoreCopy(folder, path, noon)).toBe(true);
    const restored = open();
    expect(notes(restored)).toEqual(['2026-11-30']);
    expect(restored.prepare('SELECT expires_at, revoked_at FROM session').all()).toEqual([
      { expires_at: 0, revoked_at: null },
    ]);
    expect(restored.prepare('SELECT * FROM push_subscription').all()).toEqual([]);
    restored.close();

    expect(restoreCopy(folder, path, noon + day)).toBe(false);
    expect(readdirSync(folder).sort()).toEqual([
      'before-restore-2026-12-01T120000.db',
      'kaleido-2026-12-01.db',
      'restore-2026-12-01T120000.db',
    ]);
    const before = openDatabase(join(folder, 'before-restore-2026-12-01T120000.db'));
    expect(notes(before)).toEqual(['2026-11-30', '2026-12-01']);
    before.close();
  });

  it('replaces a damaged database', () => {
    const db = open();
    note(db, '2026-11-30');
    backUpDaily(db, folder, noon);
    db.close();
    writeFileSync(path, 'damaged');
    copyFileSync(join(folder, 'kaleido-2026-12-01.db'), join(folder, 'restore.db'));
    expect(restoreCopy(folder, path, noon)).toBe(true);
    const restored = open();
    expect(notes(restored)).toEqual(['2026-11-30']);
    restored.close();
  });

  it('refuses a file it cannot use and leaves the journal as it was', () => {
    const db = open();
    note(db, '2026-11-30');
    backUpDaily(db, folder, noon);
    db.close();
    const request = join(folder, 'restore.db');
    const changed = (sql: string) => () => {
      copyFileSync(join(folder, 'kaleido-2026-12-01.db'), request);
      const copy = openDatabase(request);
      copy.exec(sql);
      copy.close();
    };
    for (const prepare of [
      () => {
        writeFileSync(request, 'not a database');
      },
      () => {
        writeFileSync(request, '');
      },
      changed('PRAGMA user_version = 99'),
    ]) {
      prepare();
      expect(() => restoreCopy(folder, path, noon)).toThrow();
      expect(restoreCopy(folder, path, noon)).toBe(false);
      const same = open();
      expect(notes(same)).toEqual(['2026-11-30']);
      same.close();
    }
    expect(readdirSync(root).sort()).toEqual(['copies', 'kaleido.db']);
  });
});
