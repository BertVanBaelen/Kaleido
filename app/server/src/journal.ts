import type { DatabaseSync } from 'node:sqlite';
import type { FastifyInstance, FastifyReply, preHandlerAsyncHookHandler } from 'fastify';
import { type Attribution, defaultDate, isTimeZone, localDate, streakLength } from './dates.js';
import { transaction } from './db.js';

export class JournalError extends Error {
  constructor(
    readonly code: string,
    readonly status = 400,
  ) {
    super(code);
  }
}

export function sendError(reply: FastifyReply, error: unknown) {
  if (error instanceof JournalError) {
    return reply.code(error.status).send({ error: error.code });
  }
  throw error;
}

export function userToday(db: DatabaseSync, userId: number, now: number): string {
  const owner = db.prepare('SELECT time_zone FROM users WHERE id = ?').get(userId) as
    { time_zone: string | null } | undefined;
  return localDate(owner?.time_zone ?? 'UTC', now);
}

interface StatusBody {
  id: string;
  name: string;
  score: number;
  retired: boolean;
}
export interface CategoryBody {
  name: string;
  prompt: string;
  attribution: Attribution;
  archived: boolean;
  statuses: StatusBody[];
}

const uuid = { type: 'string', format: 'uuid' } as const;
const name = { type: 'string', minLength: 1, maxLength: 60 } as const;
export const categorySchema = {
  type: 'object',
  required: ['name', 'prompt', 'attribution', 'archived', 'statuses'],
  additionalProperties: false,
  properties: {
    name,
    prompt: { type: 'string', maxLength: 120 },
    attribution: { enum: ['today', 'yesterday'] },
    archived: { type: 'boolean' },
    statuses: {
      type: 'array',
      maxItems: 20,
      items: {
        type: 'object',
        required: ['id', 'name', 'score', 'retired'],
        additionalProperties: false,
        properties: {
          id: uuid,
          name,
          score: { type: 'integer', minimum: 0, maximum: 100 },
          retired: { type: 'boolean' },
        },
      },
    },
  },
} as const;

function upsertCategory(
  db: DatabaseSync,
  userId: number,
  id: string,
  body: CategoryBody,
  now: number,
): void {
  const owner = db.prepare('SELECT user_id FROM category WHERE id = ?').get(id) as
    { user_id: number } | undefined;
  if (owner !== undefined && owner.user_id !== userId) {
    throw new JournalError('not_found', 404);
  }
  const label = (value: string) => value.trim();
  const categoryName = label(body.name);
  const statuses = body.statuses.map((status) => ({ ...status, name: label(status.name) }));
  if (categoryName === '' || statuses.some((status) => status.name === '')) {
    throw new JournalError('name_required');
  }
  const keys = statuses.map((status) => status.name.toLocaleLowerCase());
  if (new Set(keys).size !== keys.length) {
    throw new JournalError('duplicate_status');
  }
  if (!body.archived && !statuses.some((status) => !status.retired)) {
    throw new JournalError('no_active_status');
  }
  const existing = db.prepare('SELECT id FROM status WHERE category_id = ?').all(id) as {
    id: string;
  }[];
  const sent = new Set(statuses.map((status) => status.id));
  if (existing.some((status) => !sent.has(status.id))) {
    throw new JournalError('status_removed');
  }
  const owned = db.prepare('SELECT category_id FROM status WHERE id = ?');
  if (
    statuses.some((status) => {
      const row = owned.get(status.id) as { category_id: string } | undefined;
      return row !== undefined && row.category_id !== id;
    })
  ) {
    throw new JournalError('status_invalid');
  }

  db.prepare(
    `INSERT INTO category (id, user_id, name, prompt, attribution, position, archived_at, created_at)
     VALUES (?, ?, ?, ?, ?, (SELECT COALESCE(MAX(position), 0) + 1 FROM category WHERE user_id = ?), ?, ?)
     ON CONFLICT (id) DO UPDATE SET name = excluded.name, prompt = excluded.prompt,
       attribution = excluded.attribution,
       archived_at = CASE WHEN ? THEN COALESCE(category.archived_at, ?) END`,
  ).run(
    id,
    userId,
    categoryName,
    body.prompt.trim(),
    body.attribution,
    userId,
    body.archived ? now : null,
    now,
    body.archived ? 1 : 0,
    now,
  );
  const upsert = db.prepare(
    `INSERT INTO status (id, user_id, category_id, name, score, retired_at, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (id) DO UPDATE SET name = excluded.name, score = excluded.score,
       retired_at = CASE WHEN ? THEN COALESCE(status.retired_at, ?) END`,
  );
  statuses.forEach((status, index) => {
    // Keeps creation order stable for statuses saved in the same request.
    upsert.run(
      status.id,
      userId,
      id,
      status.name,
      status.score,
      status.retired ? now : null,
      now + index,
      status.retired ? 1 : 0,
      now,
    );
  });
}

export function journalRoutes(
  app: FastifyInstance,
  {
    db,
    now,
    requireSession,
  }: { db: DatabaseSync; now: () => number; requireSession: preHandlerAsyncHookHandler },
  done: () => void,
): void {
  app.addHook('preHandler', requireSession);

  app.get('/journal', async (request, reply) => {
    const { userId } = request;
    const today = userToday(db, userId, now());
    const categories = db
      .prepare(
        `SELECT id, name, prompt, attribution, archived_at FROM category WHERE user_id = ? ORDER BY position, created_at`,
      )
      .all(userId) as {
      id: string;
      name: string;
      prompt: string;
      attribution: Attribution;
      archived_at: number | null;
    }[];
    const statuses = db.prepare(
      `SELECT id, name, score, retired_at FROM status WHERE category_id = ? AND user_id = ?
       ORDER BY score, created_at`,
    );
    // shortcut: reads every log date of a category on each load; bound the query if that gets slow.
    const logs = db.prepare('SELECT date FROM log WHERE category_id = ? AND user_id = ?');
    const streak = (categoryId: string, from: string) => {
      const rows = logs.all(categoryId, userId) as { date: string }[];
      return streakLength(new Set(rows.map((row) => row.date)), from);
    };
    return reply.send({
      today,
      categories: categories.map(({ archived_at, ...category }) => {
        const from = defaultDate(category.attribution, today);
        return {
          ...category,
          archived: archived_at !== null,
          defaultDate: from,
          streak: streak(category.id, from),
          statuses: (
            statuses.all(category.id, userId) as {
              id: string;
              name: string;
              score: number;
              retired_at: number | null;
            }[]
          ).map(({ retired_at, ...status }) => ({ ...status, retired: retired_at !== null })),
        };
      }),
    });
  });

  app.put<{ Params: { id: string }; Body: CategoryBody }>(
    '/categories/:id',
    {
      schema: {
        params: { type: 'object', properties: { id: uuid } },
        body: categorySchema,
      },
    },
    async (request, reply) => {
      try {
        transaction(db, () => {
          upsertCategory(db, request.userId, request.params.id, request.body, now());
        });
      } catch (error) {
        return sendError(reply, error);
      }
      return reply.code(204).send();
    },
  );

  app.post<{ Body: { categories: (CategoryBody & { id: string })[] } }>(
    '/templates',
    {
      schema: {
        body: {
          type: 'object',
          required: ['categories'],
          additionalProperties: false,
          properties: {
            categories: {
              type: 'array',
              maxItems: 10,
              items: {
                ...categorySchema,
                required: [...categorySchema.required, 'id'],
                properties: { ...categorySchema.properties, id: uuid },
              },
            },
          },
        },
      },
    },
    async (request, reply) => {
      try {
        transaction(db, () => {
          for (const { id, ...category } of request.body.categories) {
            upsertCategory(db, request.userId, id, category, now());
          }
        });
      } catch (error) {
        return sendError(reply, error);
      }
      return reply.code(204).send();
    },
  );

  app.put<{ Body: { ids: string[] } }>(
    '/categories/order',
    {
      schema: {
        body: {
          type: 'object',
          required: ['ids'],
          additionalProperties: false,
          properties: { ids: { type: 'array', maxItems: 200, items: uuid } },
        },
      },
    },
    async (request, reply) => {
      const update = db.prepare('UPDATE category SET position = ? WHERE id = ? AND user_id = ?');
      transaction(db, () => {
        request.body.ids.forEach((id, index) => update.run(index + 1, id, request.userId));
      });
      return reply.code(204).send();
    },
  );

  app.put<{ Body: { timeZone: string } }>(
    '/time-zone',
    {
      schema: {
        body: {
          type: 'object',
          required: ['timeZone'],
          additionalProperties: false,
          properties: { timeZone: { type: 'string', maxLength: 64 } },
        },
      },
    },
    async (request, reply) => {
      if (!isTimeZone(request.body.timeZone)) {
        return reply.code(400).send({ error: 'time_zone' });
      }
      db.prepare('UPDATE users SET time_zone = ? WHERE id = ?').run(
        request.body.timeZone,
        request.userId,
      );
      return reply.code(204).send();
    },
  );
  done();
}
