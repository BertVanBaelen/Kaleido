import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const migrations = [
  `
  CREATE TABLE owner (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    email TEXT NOT NULL,
    language TEXT,
    theme TEXT NOT NULL DEFAULT 'system',
    palette TEXT NOT NULL DEFAULT 'lavender'
  );
  CREATE TABLE email_challenge (
    id TEXT PRIMARY KEY,
    code_hash TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    expires_at INTEGER NOT NULL,
    attempts INTEGER NOT NULL DEFAULT 0,
    used_at INTEGER
  );
  CREATE TABLE session (
    token_hash TEXT PRIMARY KEY,
    created_at INTEGER NOT NULL,
    expires_at INTEGER NOT NULL,
    revoked_at INTEGER
  );
  `,
  `
  ALTER TABLE owner ADD COLUMN time_zone TEXT;
  CREATE TABLE category (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    prompt TEXT NOT NULL,
    attribution TEXT NOT NULL CHECK (attribution IN ('today', 'yesterday')),
    position INTEGER NOT NULL,
    archived_at INTEGER,
    created_at INTEGER NOT NULL
  );
  CREATE TABLE status (
    id TEXT PRIMARY KEY,
    category_id TEXT NOT NULL REFERENCES category (id),
    name TEXT NOT NULL,
    score INTEGER NOT NULL CHECK (score BETWEEN 0 AND 100),
    retired_at INTEGER,
    created_at INTEGER NOT NULL
  );
  CREATE TABLE log (
    id TEXT PRIMARY KEY,
    category_id TEXT NOT NULL REFERENCES category (id),
    date TEXT NOT NULL,
    status_id TEXT NOT NULL REFERENCES status (id),
    status_name TEXT NOT NULL,
    score INTEGER NOT NULL,
    note TEXT,
    source TEXT NOT NULL DEFAULT 'manual',
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    UNIQUE (category_id, date)
  );
  CREATE TABLE day_note (
    date TEXT PRIMARY KEY,
    note TEXT NOT NULL,
    updated_at INTEGER NOT NULL
  );
  `,
];

export function openDatabase(path: string): DatabaseSync {
  if (path !== ':memory:') {
    mkdirSync(dirname(path), { recursive: true });
  }
  const db = new DatabaseSync(path);
  db.exec('PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL;');
  const { user_version: version } = db.prepare('PRAGMA user_version').get() as {
    user_version: number;
  };
  for (let index = version; index < migrations.length; index++) {
    db.exec('BEGIN');
    try {
      db.exec(migrations[index] ?? '');
      db.exec(`PRAGMA user_version = ${String(index + 1)}`);
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }
  return db;
}

// Without a configured email the stored owner (if any) is left as is.
export function provisionOwner(db: DatabaseSync, email: string | undefined): void {
  if (email === undefined) {
    return;
  }
  db.exec('BEGIN');
  try {
    const owner = db.prepare('SELECT email FROM owner WHERE id = 1').get() as
      { email: string } | undefined;
    if (owner === undefined) {
      db.prepare('INSERT INTO owner (id, email) VALUES (1, ?)').run(email);
    } else if (owner.email !== email) {
      db.prepare('UPDATE owner SET email = ? WHERE id = 1').run(email);
      db.prepare('UPDATE session SET revoked_at = ? WHERE revoked_at IS NULL').run(Date.now());
    }
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

export function transaction<T>(db: DatabaseSync, work: () => T): T {
  db.exec('BEGIN');
  try {
    const result = work();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}
