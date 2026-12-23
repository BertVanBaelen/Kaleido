import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import type { PushMessage, SendPush } from './push.js';
import { sendDueReminders } from './reminders.js';
import { signedInApp } from './testApp.js';

const minute = 60_000;
// Monday 14 December 2026, 21:00 in Brussels.
const due = Date.UTC(2026, 11, 14, 20, 0);
const phone = 'https://push.example.com/phone';

async function setup() {
  const app = signedInApp(due - 60 * minute);
  const { request, db } = app;
  await request('PUT', '/api/time-zone', { timeZone: 'Europe/Brussels' });
  const add = async (attribution: string, name: string, prompt = '') => {
    const [id, statusId] = [randomUUID(), randomUUID()];
    const save = (archived: boolean) =>
      request('PUT', `/api/categories/${id}`, {
        name,
        prompt,
        attribution,
        archived,
        statuses: [{ id: statusId, name: 'Good', score: 0, retired: false }],
      });
    await save(false);
    const remind = (time: string, days = '1111111', enabled = true) =>
      request('PUT', `/api/categories/${id}/reminder`, { time, days, enabled });
    const log = (date: string) =>
      request('PUT', `/api/days/${date}`, {
        id: randomUUID(),
        log: { categoryId: id, base: null, value: { id: randomUUID(), statusId, note: null } },
      });
    return { id, remind, log, archive: () => save(true) };
  };
  const subscribe = (endpoint = phone, as = request) =>
    as('PUT', '/api/push', { endpoint, keys: { p256dh: 'key', auth: 'secret' } });
  await subscribe();

  const sent: (PushMessage & { endpoint: string; ttl: number })[] = [];
  const answers: Record<string, Awaited<ReturnType<SendPush>>> = {};
  const send: SendPush = ({ endpoint }, message, ttl) => {
    sent.push({ ...message, endpoint, ttl });
    return Promise.resolve(answers[endpoint] ?? 'sent');
  };
  // What is sent at that moment.
  const check = async (at: number) => {
    sent.length = 0;
    await sendDueReminders(db, at, send);
    return [...sent];
  };
  return { ...app, add, subscribe, check, answers };
}

describe('sendDueReminders', () => {
  it('sends a reminder once, from its time until half an hour later', async () => {
    const { add, check } = await setup();
    const food = await add('today', 'Food', 'How was your food?');
    await food.remind('21:00');
    expect(await check(due - 1)).toEqual([]);
    expect(await check(due + 10 * minute)).toEqual([
      {
        endpoint: phone,
        ttl: 20 * 60,
        title: 'Food',
        body: 'How was your food?',
        url: `/log?category=${food.id}&date=2026-12-14&reminder=21:00`,
        tag: food.id,
      },
    ]);
    expect(await check(due + 11 * minute)).toEqual([]);
    expect(await check(due + 24 * 60 * minute)).toHaveLength(1);
    expect(await check(due + 2 * 24 * 60 * minute + 30 * minute)).toEqual([]);
  });

  it('skips a day that is logged, unless smart reminders are off', async () => {
    const { add, check, request } = await setup();
    const sleep = await add('yesterday', 'Sleep');
    await sleep.remind('21:00');
    await sleep.log('2026-12-13');
    expect(await check(due)).toEqual([]);
    await request('PUT', '/api/smart-reminders', { enabled: false });
    expect(await check(due)).toMatchObject([
      {
        url: `/log?category=${sleep.id}&date=2026-12-13&reminder=21:00`,
        body: 'Tijd om te loggen.',
      },
    ]);
  });

  it('reminds again after the log is removed', async () => {
    const { add, check, request } = await setup();
    const food = await add('today', 'Food');
    await food.remind('21:00');
    await food.log('2026-12-14');
    const { logs } = (await request('GET', '/api/sync')).json<{ logs: { version: string }[] }>();
    await request('PUT', '/api/days/2026-12-14', {
      id: randomUUID(),
      log: { categoryId: food.id, base: logs[0]?.version, value: null },
    });
    expect(await check(due)).toHaveLength(1);
  });

  it('follows the chosen weekdays, the switch and the archive', async () => {
    const { add, check } = await setup();
    const food = await add('today', 'Food');
    await food.remind('21:00', '0111111');
    expect(await check(due)).toEqual([]);
    await food.remind('21:00', '1000000', false);
    expect(await check(due)).toEqual([]);
    await food.remind('21:00', '1000000');
    await food.archive();
    expect(await check(due)).toEqual([]);
  });

  it('still sends just after midnight what was due just before', async () => {
    const { add, check } = await setup();
    const food = await add('today', 'Food');
    await food.remind('23:50', '1000000');
    const [message] = await check(due + 3 * 60 * minute + 5 * minute);
    expect(message?.url).toContain('date=2026-12-14');
  });

  it('starts a reminder set after its own time at the next one', async () => {
    const { add, check, clock } = await setup();
    const food = await add('today', 'Food');
    clock.now = due + 5 * minute;
    await food.remind('21:00');
    expect(await check(due + 6 * minute)).toEqual([]);
  });

  it('tries a failed device again and forgets one that is gone', async () => {
    const { add, check, answers, subscribe, db } = await setup();
    const food = await add('today', 'Food');
    await food.remind('21:00');
    const old = 'https://push.example.com/old';
    await subscribe(old);
    answers[phone] = 'failed';
    answers[old] = 'gone';
    expect(await check(due)).toHaveLength(2);
    expect(db.prepare('SELECT endpoint FROM push_subscription').all()).toEqual([
      { endpoint: phone },
    ]);
    answers[phone] = 'sent';
    expect(await check(due + minute)).toHaveLength(1);
    expect(await check(due + 2 * minute)).toEqual([]);
  });

  it('stops for a signed-out device, not for an expired session', async () => {
    const { add, check, request, db } = await setup();
    const food = await add('today', 'Food');
    await food.remind('21:00');
    db.prepare('UPDATE session SET expires_at = 0').run();
    expect(await check(due)).toHaveLength(1);
    db.prepare('UPDATE session SET expires_at = ?').run(due * 2);
    expect((await request('POST', '/api/auth/sign-out')).statusCode).toBe(204);
    expect(await check(due + 24 * 60 * minute)).toEqual([]);
  });

  it('keeps reminders and devices apart per user', async () => {
    const { add, check, otherUser, subscribe, request } = await setup();
    const food = await add('today', 'Food');
    await food.remind('21:00');
    const other = otherUser();
    const theirs = await other('PUT', `/api/categories/${food.id}/reminder`, {
      time: '08:00',
      days: '1111111',
      enabled: false,
    });
    expect(theirs.statusCode).toBe(404);
    await subscribe('https://push.example.com/other', other);
    expect(await check(due)).toMatchObject([{ endpoint: phone }]);
    const feed = (await request('GET', '/api/sync')).json<{ categories: object[] }>();
    expect(feed.categories).toMatchObject([
      { reminder: { time: '21:00', days: '1111111', enabled: true } },
    ]);
  });
});

describe('reminder requests', () => {
  it('refuses impossible times, days and endpoints', async () => {
    const { add, subscribe } = await setup();
    const { remind } = await add('today', 'Food');
    for (const [time, days] of [
      ['24:00', '1111111'],
      ['9:00', '1111111'],
      ['21:00', '111111'],
    ] as const) {
      expect((await remind(time, days)).statusCode).toBe(400);
    }
    expect((await subscribe('http://push.example.com/phone')).statusCode).toBe(400);
  });

  it('keeps one key pair', async () => {
    const { request } = await setup();
    const { publicKey } = (await request('GET', '/api/push')).json<{ publicKey: string }>();
    expect(Buffer.from(publicKey, 'base64url')).toHaveLength(65);
    expect((await request('GET', '/api/push')).json()).toEqual({ publicKey });
  });
});
