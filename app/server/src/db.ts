import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export const migrations = [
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
  CREATE TABLE users (
    id INTEGER PRIMARY KEY,
    email TEXT NOT NULL UNIQUE,
    language TEXT,
    theme TEXT NOT NULL DEFAULT 'system',
    palette TEXT NOT NULL DEFAULT 'lavender',
    time_zone TEXT
  );
  INSERT INTO users (id, email, language, theme, palette)
    SELECT id, email, language, theme, palette FROM owner;
  DROP TABLE owner;
  ALTER TABLE session ADD COLUMN user_id INTEGER REFERENCES users (id);
  UPDATE session SET user_id = 1;
  DELETE FROM session WHERE user_id NOT IN (SELECT id FROM users);
  CREATE TABLE category (
    id TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users (id),
    name TEXT NOT NULL,
    prompt TEXT NOT NULL,
    attribution TEXT NOT NULL CHECK (attribution IN ('today', 'yesterday')),
    position INTEGER NOT NULL,
    archived_at INTEGER,
    created_at INTEGER NOT NULL
  );
  CREATE TABLE status (
    id TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users (id),
    category_id TEXT NOT NULL REFERENCES category (id),
    name TEXT NOT NULL,
    score INTEGER NOT NULL CHECK (score BETWEEN 0 AND 100),
    retired_at INTEGER,
    created_at INTEGER NOT NULL
  );
  CREATE TABLE log (
    id TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users (id),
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
    user_id INTEGER NOT NULL REFERENCES users (id),
    date TEXT NOT NULL,
    note TEXT NOT NULL,
    updated_at INTEGER NOT NULL,
    PRIMARY KEY (user_id, date)
  );
  `,
  // The first mutation owns everything stored before devices synced. Its ID is random, so a device
  // that knew another database starts over.
  `
  CREATE TABLE mutation (
    rev INTEGER PRIMARY KEY AUTOINCREMENT,
    id TEXT NOT NULL UNIQUE,
    user_id INTEGER REFERENCES users (id),
    created_at INTEGER NOT NULL
  );
  INSERT INTO mutation (rev, id, created_at) VALUES (1, lower(hex(randomblob(16))), 0);
  ALTER TABLE log ADD COLUMN rev INTEGER NOT NULL DEFAULT 1;
  ALTER TABLE log ADD COLUMN deleted_at INTEGER;
  ALTER TABLE day_note ADD COLUMN rev INTEGER NOT NULL DEFAULT 1;
  CREATE INDEX log_feed ON log (user_id, rev);
  CREATE INDEX day_note_feed ON day_note (user_id, rev);
  ALTER TABLE users ADD COLUMN smart_reminders INTEGER NOT NULL DEFAULT 1;
  CREATE TABLE reminder (
    category_id TEXT PRIMARY KEY REFERENCES category (id),
    time TEXT NOT NULL,
    days TEXT NOT NULL,
    enabled INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  );
  CREATE TABLE push_subscription (
    endpoint TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users (id),
    session_hash TEXT NOT NULL REFERENCES session (token_hash),
    p256dh TEXT NOT NULL,
    auth TEXT NOT NULL,
    created_at INTEGER NOT NULL
  );
  CREATE TABLE reminder_dispatch (
    category_id TEXT NOT NULL REFERENCES category (id),
    occurrence TEXT NOT NULL,
    endpoint TEXT NOT NULL,
    sent_at INTEGER NOT NULL,
    PRIMARY KEY (category_id, occurrence, endpoint)
  );
  CREATE TABLE setting (
    name TEXT PRIMARY KEY,
    value TEXT NOT NULL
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

// The admin is the user with id 1, whose email follows the configured owner_email.
export const adminId = 1;

// Without a configured email the stored admin (if any) is left as is.
export function provisionOwner(db: DatabaseSync, email: string | undefined): void {
  if (email === undefined) {
    return;
  }
  db.exec('BEGIN');
  try {
    const owner = db.prepare('SELECT email FROM users WHERE id = 1').get() as
      { email: string } | undefined;
    if (owner === undefined) {
      db.prepare('INSERT INTO users (id, email) VALUES (1, ?)').run(email);
    } else if (owner.email !== email) {
      db.prepare('UPDATE users SET email = ? WHERE id = 1').run(email);
      db.prepare('UPDATE session SET revoked_at = ? WHERE user_id = 1 AND revoked_at IS NULL').run(
        Date.now(),
      );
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
