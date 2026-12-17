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
