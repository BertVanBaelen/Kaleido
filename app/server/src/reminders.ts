import type { DatabaseSync } from 'node:sqlite';
import type { FastifyInstance, preHandlerAsyncHookHandler } from 'fastify';
import { type Attribution, addDays, defaultDate, instantOf, localDate } from './dates.js';
import { type SendPush, type Subscription, vapidKeys } from './push.js';

const minute = 60_000;
// An unsent reminder lapses after this, rather than arriving hours late.
const grace = 30 * minute;

// Monday first, as the days of a reminder are stored.
const weekday = (date: string) => (new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7;

interface Rule {
  categoryId: string;
  time: string;
  days: string;
  updatedAt: number;
  name: string;
  prompt: string;
  attribution: Attribution;
  userId: number;
  timeZone: string | null;
  language: string | null;
  smart: number;
}

// Sends what is due and was not sent before. Safe to call as often as you like.
export async function sendDueReminders(
  db: DatabaseSync,
  now: number,
  send: SendPush,
): Promise<void> {
  db.prepare('DELETE FROM reminder_dispatch WHERE sent_at < ?').run(now - 48 * 60 * minute);
  const rules = db
    .prepare(
      `SELECT category.id AS categoryId, time, days, updated_at AS updatedAt, name, prompt, attribution,
         users.id AS userId, time_zone AS timeZone, language, smart_reminders AS smart
       FROM reminder JOIN category ON category.id = category_id JOIN users ON users.id = user_id
       WHERE enabled = 1 AND archived_at IS NULL`,
    )
    .all() as unknown as Rule[];
  const logged = db.prepare(
    'SELECT 1 FROM log WHERE category_id = ? AND date = ? AND deleted_at IS NULL',
  );
  // An expired session keeps its reminders; signing out ends them.
  const subscriptions = db.prepare(
    `SELECT endpoint, p256dh, auth FROM push_subscription JOIN session ON token_hash = session_hash
     WHERE push_subscription.user_id = ? AND revoked_at IS NULL AND push_subscription.created_at <= ?`,
  );
  const claim = db.prepare('INSERT OR IGNORE INTO reminder_dispatch VALUES (?, ?, ?, ?)');
  const release = db.prepare(
    'DELETE FROM reminder_dispatch WHERE category_id = ? AND occurrence = ? AND endpoint = ?',
  );
  const sends: Promise<void>[] = [];

  for (const rule of rules) {
    const timeZone = rule.timeZone ?? 'UTC';
    const today = localDate(timeZone, now);
    // Yesterday's too: a reminder just before midnight may still be on its way after it.
    for (const date of [addDays(today, -1), today]) {
      if (rule.days[weekday(date)] !== '1') continue;
      const due = instantOf(date, rule.time, timeZone);
      // A reminder set after its own time starts at the next one.
      if (due > now || due + grace <= now || due < rule.updatedAt) continue;
      const target = defaultDate(rule.attribution, date);
      if (rule.smart === 1 && logged.get(rule.categoryId, target) !== undefined) continue;
      const occurrence = `${date} ${rule.time}`;
      const message = {
        title: rule.name,
        body: rule.prompt || (rule.language === 'en' ? 'Time to log.' : 'Tijd om te loggen.'),
        // The time sets it apart from the calendar's link to the same day, so a tap always opens it.
        url: `/log?category=${rule.categoryId}&date=${target}&reminder=${rule.time}`,
        tag: rule.categoryId,
      };
      for (const subscription of subscriptions.all(rule.userId, due) as unknown as Subscription[]) {
        const { endpoint } = subscription;
        // Claimed before sending, so a crash or restart never sends it twice.
        if (claim.run(rule.categoryId, occurrence, endpoint, now).changes === 0) continue;
        sends.push(
          send(subscription, message, Math.ceil((due + grace - now) / 1000)).then((result) => {
            if (result === 'failed') release.run(rule.categoryId, occurrence, endpoint);
            if (result === 'gone') {
              db.prepare('DELETE FROM push_subscription WHERE endpoint = ?').run(endpoint);
            }
          }),
        );
      }
    }
  }
  await Promise.all(sends);
}

export function reminderRoutes(
  app: FastifyInstance,
  {
    db,
    now,
    requireSession,
  }: { db: DatabaseSync; now: () => number; requireSession: preHandlerAsyncHookHandler },
  done: () => void,
): void {
  app.addHook('preHandler', requireSession);

  app.put<{ Params: { id: string }; Body: { time: string; days: string; enabled: boolean } }>(
    '/categories/:id/reminder',
    {
      schema: {
        params: { type: 'object', properties: { id: { type: 'string', format: 'uuid' } } },
        body: {
          type: 'object',
          required: ['time', 'days', 'enabled'],
          additionalProperties: false,
          properties: {
            time: { type: 'string', pattern: '^([01]\\d|2[0-3]):[0-5]\\d$' },
            days: { type: 'string', pattern: '^[01]{7}$' },
            enabled: { type: 'boolean' },
          },
        },
      },
    },
    async (request, reply) => {
      const { id } = request.params;
      const { time, days, enabled } = request.body;
      const { changes } = db
        .prepare(
          `INSERT INTO reminder (category_id, time, days, enabled, updated_at)
           SELECT id, ?, ?, ?, ? FROM category WHERE id = ? AND user_id = ?
           ON CONFLICT (category_id) DO UPDATE SET time = excluded.time, days = excluded.days,
             enabled = excluded.enabled, updated_at = excluded.updated_at`,
        )
        .run(time, days, enabled ? 1 : 0, now(), id, request.userId);
      return changes === 0 ? reply.code(404).send({ error: 'not_found' }) : reply.code(204).send();
    },
  );

  app.put<{ Body: { enabled: boolean } }>(
    '/smart-reminders',
    {
      schema: {
        body: {
          type: 'object',
          required: ['enabled'],
          additionalProperties: false,
          properties: { enabled: { type: 'boolean' } },
        },
      },
    },
    async (request, reply) => {
      db.prepare('UPDATE users SET smart_reminders = ? WHERE id = ?').run(
        request.body.enabled ? 1 : 0,
        request.userId,
      );
      return reply.code(204).send();
    },
  );

  app.get('/push', async (_request, reply) => reply.send({ publicKey: vapidKeys(db).publicKey }));

  // One row per browser subscription, tied to the session that sent it last.
  app.put<{ Body: { endpoint: string; keys: { p256dh: string; auth: string } } }>(
    '/push',
    {
      schema: {
        body: {
          type: 'object',
          required: ['endpoint', 'keys'],
          properties: {
            endpoint: { type: 'string', pattern: '^https://', maxLength: 1024 },
            keys: {
              type: 'object',
              required: ['p256dh', 'auth'],
              properties: {
                p256dh: { type: 'string', maxLength: 128 },
                auth: { type: 'string', maxLength: 64 },
              },
            },
          },
        },
      },
    },
    async (request, reply) => {
      const { endpoint, keys } = request.body;
      db.prepare(
        `INSERT INTO push_subscription (endpoint, user_id, session_hash, p256dh, auth, created_at)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT (endpoint) DO UPDATE SET user_id = excluded.user_id,
           session_hash = excluded.session_hash, p256dh = excluded.p256dh, auth = excluded.auth`,
      ).run(endpoint, request.userId, request.sessionHash, keys.p256dh, keys.auth, now());
      return reply.code(204).send();
    },
  );
  done();
}
