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
  // Codes from before belong to nobody.
  `
  ALTER TABLE users ADD COLUMN allowed INTEGER NOT NULL DEFAULT 0;
  DELETE FROM email_challenge;
  ALTER TABLE email_challenge ADD COLUMN user_id INTEGER REFERENCES users (id);
  `,
  `
  CREATE TABLE passkey (
    id TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users (id),
    public_key BLOB NOT NULL,
    counter INTEGER NOT NULL,
    name TEXT NOT NULL,
    created_at INTEGER NOT NULL
  );
  ALTER TABLE users ADD COLUMN erased_rev INTEGER NOT NULL DEFAULT 0;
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

// Who may sign in follows the add-on options. Without a configured owner nobody can, so nothing changes.
export function provisionUsers(
  db: DatabaseSync,
  ownerEmail: string | undefined,
  otherEmails: string[] = [],
): void {
  if (ownerEmail === undefined) {
    return;
  }
  // Their devices drop their copy; a code that was already mailed and their passkeys no longer work.
  const lockOut = (users: string) => {
    db.prepare(
      `UPDATE session SET revoked_at = ?
       WHERE revoked_at IS NULL AND user_id IN (SELECT id FROM users WHERE ${users})`,
    ).run(Date.now());
    for (const table of ['email_challenge', 'passkey']) {
      db.exec(`DELETE FROM ${table} WHERE user_id IN (SELECT id FROM users WHERE ${users})`);
    }
  };
  transaction(db, () => {
    const userWith = db.prepare('SELECT id FROM users WHERE email = ?');
    const known = userWith.get(ownerEmail)?.id;
    if (known !== undefined && known !== adminId) {
      throw new Error('owner_email already has a journal of its own. Use another address.');
    }
    if (known === undefined) {
      db.prepare(
        `INSERT INTO users (id, email) VALUES (?, ?)
         ON CONFLICT (id) DO UPDATE SET email = excluded.email`,
      ).run(adminId, ownerEmail);
      lockOut(`id = ${String(adminId)}`);
    }
    const add = db.prepare('INSERT INTO users (email) VALUES (?) ON CONFLICT (email) DO NOTHING');
    for (const email of otherEmails) add.run(email);
    db.prepare('UPDATE users SET allowed = email IN (SELECT value FROM json_each(?))').run(
      JSON.stringify([ownerEmail, ...otherEmails]),
    );
    lockOut('NOT allowed');
  });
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
