import type { DatabaseSync } from 'node:sqlite';
import type { FastifyInstance, preHandlerAsyncHookHandler } from 'fastify';
import { type Attribution, addDays, defaultDate } from './dates.js';
import { transaction } from './db.js';
import { JournalError, sendError, userToday } from './journal.js';

const date = { type: 'string', pattern: '^\\d{4}-\\d{2}-\\d{2}$' } as const;
const uuid = { type: 'string', format: 'uuid' } as const;
const note = { type: ['string', 'null'], maxLength: 2000 } as const;
const maxRange = 62;

interface DayBody {
  log?: { id: string; categoryId: string; statusId: string; note: string | null };
  dayNote?: string | null;
}

const present = (value: string | null | undefined) =>
  value === null || value === undefined || value.trim() === '' ? null : value;

function assertDate(value: string): void {
  if (addDays(value, 0) !== value) {
    throw new JournalError('date');
  }
}

function saveLog(
  userId: number,
  db: DatabaseSync,
  day: string,
  today: string,
  log: NonNullable<DayBody['log']>,
  now: number,
) {
  const category = db
    .prepare('SELECT attribution, archived_at FROM category WHERE id = ? AND user_id = ?')
    .get(log.categoryId, userId) as
    { attribution: Attribution; archived_at: number | null } | undefined;
  if (category === undefined) {
    throw new JournalError('not_found', 404);
  }
  if (category.archived_at !== null) {
    throw new JournalError('archived', 409);
  }
  if (day > defaultDate(category.attribution, today)) {
    throw new JournalError('future');
  }
  const existing = db
    .prepare('SELECT status_id FROM log WHERE category_id = ? AND date = ?')
    .get(log.categoryId, day) as { status_id: string } | undefined;
  const text = present(log.note);
  // Keeping the same status keeps its label and score snapshots, even if retired since.
  if (existing?.status_id === log.statusId) {
    db.prepare('UPDATE log SET note = ?, updated_at = ? WHERE category_id = ? AND date = ?').run(
      text,
      now,
      log.categoryId,
      day,
    );
    return;
  }
  const status = db
    .prepare(
      'SELECT name, score FROM status WHERE id = ? AND category_id = ? AND user_id = ? AND retired_at IS NULL',
    )
    .get(log.statusId, log.categoryId, userId) as { name: string; score: number } | undefined;
  if (status === undefined) {
    throw new JournalError('status_invalid');
  }
  db.prepare(
    `INSERT INTO log (id, user_id, category_id, date, status_id, status_name, score, note, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (category_id, date) DO UPDATE SET status_id = excluded.status_id,
       status_name = excluded.status_name, score = excluded.score, note = excluded.note,
       updated_at = excluded.updated_at`,
  ).run(
    log.id,
    userId,
    log.categoryId,
    day,
    log.statusId,
    status.name,
    status.score,
    text,
    now,
    now,
  );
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

  app.get<{ Querystring: { from: string; to: string } }>(
    '/days',
    {
      schema: {
        querystring: {
          type: 'object',
          required: ['from', 'to'],
          properties: { from: date, to: date },
        },
      },
    },
    async (request, reply) => {
      const { from, to } = request.query;
      if (to < from || addDays(from, maxRange - 1) < to) {
        return reply.code(400).send({ error: 'range' });
      }
      const logs = db
        .prepare(
          `SELECT id, category_id AS categoryId, date, status_id AS statusId,
             status_name AS statusName, score, note
           FROM log WHERE user_id = ? AND date BETWEEN ? AND ? ORDER BY date`,
        )
        .all(request.userId, from, to);
      const dayNotes = db
        .prepare(
          'SELECT date, note FROM day_note WHERE user_id = ? AND date BETWEEN ? AND ? ORDER BY date',
        )
        .all(request.userId, from, to);
      return reply.send({ logs, dayNotes });
    },
  );

  app.put<{ Params: { date: string }; Body: DayBody }>(
    '/days/:date',
    {
      schema: {
        params: { type: 'object', properties: { date } },
        body: {
          type: 'object',
          additionalProperties: false,
          properties: {
            log: {
              type: 'object',
              required: ['id', 'categoryId', 'statusId', 'note'],
              additionalProperties: false,
              properties: { id: uuid, categoryId: uuid, statusId: uuid, note },
            },
            dayNote: note,
          },
        },
      },
    },
    async (request, reply) => {
      const day = request.params.date;
      const { log, dayNote } = request.body;
      const time = now();
      const { userId } = request;
      const today = userToday(db, userId, time);
      try {
        assertDate(day);
        transaction(db, () => {
          if (log !== undefined) {
            saveLog(userId, db, day, today, log, time);
          }
          if (dayNote !== undefined) {
            const text = present(dayNote);
            if (text === null) {
              db.prepare('DELETE FROM day_note WHERE user_id = ? AND date = ?').run(userId, day);
            } else if (day > today) {
              throw new JournalError('future');
            } else {
              db.prepare(
                `INSERT INTO day_note (user_id, date, note, updated_at) VALUES (?, ?, ?, ?)
                 ON CONFLICT (user_id, date) DO UPDATE SET note = excluded.note, updated_at = excluded.updated_at`,
              ).run(userId, day, text, time);
            }
          }
        });
      } catch (error) {
        return sendError(reply, error);
      }
      return reply.code(204).send();
    },
  );

  app.delete<{ Params: { date: string; categoryId: string } }>(
    '/days/:date/logs/:categoryId',
    {
      schema: {
        params: { type: 'object', properties: { date, categoryId: uuid } },
      },
    },
    async (request, reply) => {
      const { date: day, categoryId } = request.params;
      const archived = db
        .prepare('SELECT archived_at FROM category WHERE id = ? AND user_id = ?')
        .get(categoryId, request.userId) as { archived_at: number | null } | undefined;
      if (archived === undefined) {
        return reply.code(404).send({ error: 'not_found' });
      }
      if (archived.archived_at !== null) {
        return reply.code(409).send({ error: 'archived' });
      }
      db.prepare('DELETE FROM log WHERE user_id = ? AND category_id = ? AND date = ?').run(
        request.userId,
        categoryId,
        day,
      );
      return reply.code(204).send();
    },
  );
  done();
}
