import type { DatabaseSync } from 'node:sqlite';
import type { FastifyInstance, preHandlerAsyncHookHandler } from 'fastify';
import { type Attribution, addDays, defaultDate } from './dates.js';
import { transaction } from './db.js';
import { JournalError, sendError, userToday } from './journal.js';

const date = { type: 'string', pattern: '^\\d{4}-\\d{2}-\\d{2}$' } as const;
const uuid = { type: 'string', format: 'uuid' } as const;
const note = { type: ['string', 'null'], maxLength: 2000 } as const;
// The version of a record the device changed: the ID of the mutation that wrote it.
const base = { type: ['string', 'null'], maxLength: 64 } as const;

interface LogChange {
  categoryId: string;
  base: string | null;
  value: { id: string; statusId: string; note: string | null } | null;
}
interface NoteChange {
  base: string | null;
  value: string | null;
}
interface Mutation {
  id: string;
  log?: LogChange;
  dayNote?: NoteChange;
}
interface Context {
  db: DatabaseSync;
  userId: number;
  day: string;
  today: string;
  now: number;
  rev: number;
}

const present = (value: string | null) => (value === null || value.trim() === '' ? null : value);

function assertDate(value: string): void {
  if (addDays(value, 0) !== value) {
    throw new JournalError('date');
  }
}

// A change made on another version than the stored one, unless both removed the record or never had it.
const conflicts = (base: string | null, stored: { version: string; removed: boolean }) =>
  base !== stored.version && !(stored.removed && base === null);

function changeLog(context: Context, { categoryId, base, value }: LogChange): void {
  const { db, userId, day, today, now, rev } = context;
  const category = db
    .prepare('SELECT attribution, archived_at FROM category WHERE id = ? AND user_id = ?')
    .get(categoryId, userId) as
    { attribution: Attribution; archived_at: number | null } | undefined;
  if (category === undefined) {
    throw new JournalError('not_found', 404, ['log']);
  }
  if (category.archived_at !== null) {
    throw new JournalError('archived', 409, ['log']);
  }
  if (value !== null && day > defaultDate(category.attribution, today)) {
    throw new JournalError('future', 400, ['log']);
  }
  const existing = db
    .prepare(
      `SELECT status_id, note, deleted_at, mutation.id AS version
       FROM log JOIN mutation USING (rev) WHERE category_id = ? AND date = ?`,
    )
    .get(categoryId, day) as
    | { status_id: string; note: string | null; deleted_at: number | null; version: string }
    | undefined;
  const stored = existing?.deleted_at === null ? existing : undefined;
  const text = present(value?.note ?? null);
  const same =
    value === null
      ? stored === undefined
      : stored?.status_id === value.statusId && stored.note === text;
  if (
    existing !== undefined &&
    !same &&
    conflicts(base, { version: existing.version, removed: stored === undefined })
  ) {
    throw new JournalError('conflict', 409, ['log']);
  }
  if (value === null) {
    db.prepare(
      `UPDATE log SET deleted_at = COALESCE(deleted_at, ?), note = NULL, updated_at = ?, rev = ?
       WHERE category_id = ? AND date = ?`,
    ).run(now, now, rev, categoryId, day);
    return;
  }
  // Keeping the same status keeps its label and score snapshots, even if retired since.
  if (stored?.status_id === value.statusId) {
    db.prepare(
      'UPDATE log SET note = ?, updated_at = ?, rev = ? WHERE category_id = ? AND date = ?',
    ).run(text, now, rev, categoryId, day);
    return;
  }
  const status = db
    .prepare(
      'SELECT name, score FROM status WHERE id = ? AND category_id = ? AND user_id = ? AND retired_at IS NULL',
    )
    .get(value.statusId, categoryId, userId) as { name: string; score: number } | undefined;
  if (status === undefined) {
    throw new JournalError('status_invalid', 400, ['log']);
  }
  db.prepare(
    `INSERT INTO log (id, user_id, category_id, date, status_id, status_name, score, note, created_at, updated_at, rev)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (category_id, date) DO UPDATE SET status_id = excluded.status_id,
       status_name = excluded.status_name, score = excluded.score, note = excluded.note,
       updated_at = excluded.updated_at, rev = excluded.rev, deleted_at = NULL`,
  ).run(
    value.id,
    userId,
    categoryId,
    day,
    value.statusId,
    status.name,
    status.score,
    text,
    now,
    now,
    rev,
  );
}

// A removed day note stays as an empty one, so other devices hear about it.
function changeDayNote(context: Context, { base, value }: NoteChange): void {
  const { db, userId, day, today, now, rev } = context;
  const text = present(value) ?? '';
  if (text !== '' && day > today) {
    throw new JournalError('future', 400, ['dayNote']);
  }
  const existing = db
    .prepare(
      'SELECT note, mutation.id AS version FROM day_note JOIN mutation USING (rev) WHERE day_note.user_id = ? AND date = ?',
    )
    .get(userId, day) as { note: string; version: string } | undefined;
  if (
    existing !== undefined &&
    existing.note !== text &&
    conflicts(base, { version: existing.version, removed: existing.note === '' })
  ) {
    throw new JournalError('conflict', 409, ['dayNote']);
  }
  if (existing === undefined && text === '') return;
  db.prepare(
    `INSERT INTO day_note (user_id, date, note, updated_at, rev) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT (user_id, date) DO UPDATE SET note = excluded.note, updated_at = excluded.updated_at,
       rev = excluded.rev`,
  ).run(userId, day, text, now, rev);
}

export function dayRoutes(
  app: FastifyInstance,
  {
    db,
    now,
    requireSession,
  }: { db: DatabaseSync; now: () => number; requireSession: preHandlerAsyncHookHandler },
  done: () => void,
): void {
  app.addHook('preHandler', requireSession);

  // One mutation: everything in it is stored, or nothing. Sending it again changes nothing.
  app.put<{ Params: { date: string }; Body: Mutation }>(
    '/days/:date',
    {
      schema: {
        params: { type: 'object', properties: { date } },
        body: {
          type: 'object',
          required: ['id'],
          additionalProperties: false,
          properties: {
            id: uuid,
            log: {
              type: 'object',
              required: ['categoryId', 'base', 'value'],
              additionalProperties: false,
              properties: {
                categoryId: uuid,
                base,
                value: {
                  type: ['object', 'null'],
                  required: ['id', 'statusId', 'note'],
                  additionalProperties: false,
                  properties: { id: uuid, statusId: uuid, note },
                },
              },
            },
            dayNote: {
              type: 'object',
              required: ['base', 'value'],
              additionalProperties: false,
              properties: { base, value: note },
            },
          },
        },
      },
    },
    async (request, reply) => {
      const { id, log, dayNote } = request.body;
      const { userId } = request;
      const day = request.params.date;
      const time = now();
      try {
        assertDate(day);
        transaction(db, () => {
          const seen = db.prepare('SELECT user_id FROM mutation WHERE id = ?').get(id) as
            { user_id: number | null } | undefined;
          if (seen !== undefined) {
            if (seen.user_id !== userId) throw new JournalError('not_found', 404);
            return;
          }
          const { lastInsertRowid } = db
            .prepare('INSERT INTO mutation (id, user_id, created_at) VALUES (?, ?, ?)')
            .run(id, userId, time);
          const today = userToday(db, userId, time);
          const context = { db, userId, day, today, now: time, rev: Number(lastInsertRowid) };
          if (log !== undefined) changeLog(context, log);
          if (dayNote !== undefined) changeDayNote(context, dayNote);
        });
      } catch (error) {
        return sendError(reply, error);
      }
      return reply.code(204).send();
    },
  );
  done();
}
