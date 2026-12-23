import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import { migrations, openDatabase, provisionUsers } from './db.js';
import { createSession, hashSecret } from './session.js';

function addSession(db: ReturnType<typeof openDatabase>, tokenHash: string): void {
  db.prepare(
    'INSERT INTO session (token_hash, created_at, expires_at, user_id) VALUES (?, ?, ?, 1)',
  ).run(tokenHash, 1, 2);
}

function revokedSessions(db: ReturnType<typeof openDatabase>): number {
  const row = db
    .prepare('SELECT count(*) AS count FROM session WHERE revoked_at IS NOT NULL')
    .get() as { count: number };
  return row.count;
}

describe('database', () => {
  it('migrates an empty database to the latest version', () => {
    const db = openDatabase(':memory:');
    expect(db.prepare('PRAGMA user_version').get()).toEqual({ user_version: 5 });
    expect(db.prepare('PRAGMA foreign_keys').get()).toEqual({ foreign_keys: 1 });
    const tables = db
      .prepare("SELECT name FROM sqlite_schema WHERE type = 'table' ORDER BY name")
      .all()
      .map((row) => row.name);
    expect(tables).toEqual([
      'category',
      'day_note',
      'email_challenge',
      'log',
      'mutation',
      'passkey',
      'push_subscription',
      'reminder',
      'reminder_dispatch',
      'session',
      'setting',
      'sqlite_sequence',
      'status',
      'users',
    ]);
    db.close();
  });

  it('keeps data across reopen', () => {
    const dir = mkdtempSync(join(tmpdir(), 'kaleido-db-'));
    try {
      const path = join(dir, 'kaleido.db');
      const first = openDatabase(path);
      expect(first.prepare('PRAGMA journal_mode').get()).toEqual({ journal_mode: 'wal' });
      provisionUsers(first, 'owner@example.com');
      const token = createSession(first, 1, 1);
      first.close();

      const second = openDatabase(path);
      expect(second.prepare('PRAGMA user_version').get()).toEqual({ user_version: 5 });
      expect(second.prepare('SELECT id, email, theme, palette FROM users').all()).toEqual([
        { id: 1, email: 'owner@example.com', theme: 'system', palette: 'lavender' },
      ]);
      expect(
        second
          .prepare('SELECT revoked_at FROM session WHERE token_hash = ?')
          .get(hashSecret(token)),
      ).toEqual({ revoked_at: null });
      second.close();
    } finally {
      rmSync(dir, { recursive: true });
    }
  });

  it('gives a journal from before syncing its first version', () => {
    const dir = mkdtempSync(join(tmpdir(), 'kaleido-db-'));
    try {
      const path = join(dir, 'kaleido.db');
      const old = new DatabaseSync(path);
      migrations.slice(0, 2).forEach((migration) => {
        old.exec(migration);
      });
      old.exec(`
        PRAGMA user_version = 2;
        INSERT INTO users (id, email) VALUES (1, 'owner@example.com');
        INSERT INTO category (id, user_id, name, prompt, attribution, position, created_at)
          VALUES ('c', 1, 'Sleep', '', 'today', 0, 0);
        INSERT INTO status (id, user_id, category_id, name, score, created_at)
          VALUES ('s', 1, 'c', 'Good', 0, 0);
        INSERT INTO log (id, user_id, category_id, date, status_id, status_name, score, note, created_at, updated_at)
          VALUES ('l', 1, 'c', '2026-12-13', 's', 'Good', 0, 'Kept', 0, 0);
        INSERT INTO day_note (user_id, date, note, updated_at) VALUES (1, '2026-12-13', 'Kept too', 0);
      `);
      old.close();

      const db = openDatabase(path);
      const { id } = db.prepare('SELECT id FROM mutation').get() as { id: string };
      expect(id).toMatch(/^[0-9a-f]{32}$/);
      expect(
        db.prepare('SELECT note, mutation.id, deleted_at FROM log JOIN mutation USING (rev)').get(),
      ).toEqual({ note: 'Kept', id, deleted_at: null });
      expect(
        db.prepare('SELECT note, mutation.id FROM day_note JOIN mutation USING (rev)').get(),
      ).toEqual({ note: 'Kept too', id });
      db.close();
    } finally {
      rmSync(dir, { recursive: true });
    }
  });

  it('revokes sessions when the owner email changes', () => {
    const db = openDatabase(':memory:');
    provisionUsers(db, 'owner@example.com');
    addSession(db, 'a');
    addSession(db, 'b');
    provisionUsers(db, 'new@example.com');
    expect(db.prepare('SELECT email FROM users').get()).toEqual({ email: 'new@example.com' });
    expect(revokedSessions(db)).toBe(2);
    db.close();
  });

  it('follows the list of other addresses', () => {
    const db = openDatabase(':memory:');
    const users = () => db.prepare('SELECT id, email, allowed FROM users ORDER BY id').all();
    const owner = { id: 1, email: 'owner@example.com', allowed: 1 };
    // The owner in the list and a repeated address change nothing.
    provisionUsers(db, owner.email, ['ann@example.com', owner.email, 'ann@example.com']);
    expect(users()).toEqual([owner, { id: 2, email: 'ann@example.com', allowed: 1 }]);
    const addFor = (id: number) => {
      db.prepare(
        'INSERT INTO session (token_hash, created_at, expires_at, user_id) VALUES (?, 0, 1, ?)',
      ).run(`of ${String(id)}`, id);
      db.prepare(
        `INSERT INTO email_challenge (id, code_hash, created_at, expires_at, user_id)
         VALUES (?, '', 0, 1, ?)`,
      ).run(`of ${String(id)}`, id);
    };
    addFor(1);
    addFor(2);

    provisionUsers(db, owner.email);
    expect(users()).toEqual([owner, { id: 2, email: 'ann@example.com', allowed: 0 }]);
    expect(db.prepare('SELECT token_hash FROM session WHERE revoked_at IS NOT NULL').all()).toEqual(
      [{ token_hash: 'of 2' }],
    );
    expect(db.prepare('SELECT id FROM email_challenge').all()).toEqual([{ id: 'of 1' }]);

    // Listed again: the same user, so the same journal.
    provisionUsers(db, owner.email, ['ann@example.com']);
    expect(users()).toEqual([owner, { id: 2, email: 'ann@example.com', allowed: 1 }]);
    db.close();
  });

  it('refuses an owner address that has a journal of its own', () => {
    const db = openDatabase(':memory:');
    provisionUsers(db, 'owner@example.com', ['ann@example.com']);
    expect(() => {
      provisionUsers(db, 'ann@example.com');
    }).toThrow(/owner_email/);
    expect(db.prepare('SELECT email FROM users WHERE id = 1').get()).toEqual({
      email: 'owner@example.com',
    });
    db.close();
  });

  it('keeps sessions when the owner email is unchanged', () => {
    const db = openDatabase(':memory:');
    provisionUsers(db, 'owner@example.com');
    addSession(db, 'a');
    provisionUsers(db, 'owner@example.com');
    expect(revokedSessions(db)).toBe(0);
    db.close();
  });
});
