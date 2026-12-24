import type { DatabaseSync } from 'node:sqlite';
import type { FastifyInstance, preHandlerAsyncHookHandler } from 'fastify';
import type { Attribution } from './dates.js';

interface CategoryRow {
  id: string;
  name: string;
  prompt: string;
  attribution: Attribution;
  archived_at: number | null;
  time: string | null;
  days: string | null;
  enabled: number | null;
}

function listCategories(db: DatabaseSync, userId: number) {
  const categories = db
    .prepare(
      `SELECT id, name, prompt, attribution, archived_at, time, days, enabled
       FROM category LEFT JOIN reminder ON category_id = id
       WHERE user_id = ? ORDER BY position, created_at`,
    )
    .all(userId) as unknown as CategoryRow[];
  const statuses = db.prepare(
    `SELECT id, name, score, retired_at FROM status WHERE category_id = ? AND user_id = ?
     ORDER BY score, created_at`,
  );
  return categories.map(({ archived_at, time, days, enabled, ...category }) => ({
    ...category,
    archived: archived_at !== null,
    reminder: time === null ? null : { time, days, enabled: enabled === 1 },
    statuses: (
      statuses.all(category.id, userId) as {
        id: string;
        name: string;
        score: number;
        retired_at: number | null;
      }[]
    ).map(({ retired_at, ...status }) => ({ ...status, retired: retired_at !== null })),
  }));
}

export function syncRoutes(
  app: FastifyInstance,
  {
    db,
    canAsk,
    requireSession,
  }: { db: DatabaseSync; canAsk: boolean; requireSession: preHandlerAsyncHookHandler },
  done: () => void,
): void {
  app.addHook('preHandler', requireSession);

  // What changed since the device's cursor, or everything when this database does not know it: on a new
  // device, or after a backup was restored. Also when the user erased the journal since.
  // shortcut: one page however much changed; split it when a journal grows past a few megabytes.
  app.get<{ Querystring: { cursor?: string } }>(
    '/sync',
    {
      schema: {
        querystring: {
          type: 'object',
          properties: { cursor: { type: 'string', maxLength: 64 } },
        },
      },
    },
    async (request, reply) => {
      const { userId } = request;
      const known = db
        .prepare(
          `SELECT rev FROM mutation
           WHERE id = ? AND rev >= (SELECT erased_rev FROM users WHERE id = ?)`,
        )
        .get(request.query.cursor ?? '', userId) as { rev: number } | undefined;
      const full = known === undefined;
      const since = known?.rev ?? 0;
      const { id: cursor } = db
        .prepare('SELECT id FROM mutation ORDER BY rev DESC LIMIT 1')
        .get() as { id: string };
      const user = db
        .prepare('SELECT time_zone, smart_reminders FROM users WHERE id = ?')
        .get(userId) as { time_zone: string | null; smart_reminders: number };
      const logs = db
        .prepare(
          `SELECT log.id, category_id AS categoryId, date, status_id AS statusId,
             status_name AS statusName, score, note, mutation.id AS version, deleted_at
           FROM log JOIN mutation USING (rev)
           WHERE log.user_id = ? AND rev > ? AND (deleted_at IS NULL OR NOT ?) ORDER BY rev`,
        )
        .all(userId, since, full ? 1 : 0) as { deleted_at: number | null }[];
      const dayNotes = db
        .prepare(
          `SELECT date, note, mutation.id AS version FROM day_note JOIN mutation USING (rev)
           WHERE day_note.user_id = ? AND rev > ? AND (note <> '' OR NOT ?) ORDER BY rev`,
        )
        .all(userId, since, full ? 1 : 0);
      return reply.send({
        cursor,
        full,
        timeZone: user.time_zone,
        smartReminders: user.smart_reminders === 1,
        categories: listCategories(db, userId),
        logs: logs.map(({ deleted_at, ...log }) => ({ ...log, deleted: deleted_at !== null })),
        dayNotes,
        ...(canAsk && { canAsk }),
      });
    },
  );
  done();
}
