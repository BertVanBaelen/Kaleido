import {
  band,
  recent,
  share,
  standsOut,
  difference,
  type Band,
  type Link as Found,
} from '../../server/src/insights.js';
import { addDays, type JournalCategory, type Log } from './journal';

// The link rules live with the server, which answers questions with them; see there.
export { chance, insightDays, links, type Band, type Share } from '../../server/src/insights.js';

export type Week = Record<Band, number> & { from: string };
export type Link = Found<JournalCategory>;

export const weekdayLogs = 56;
const periodDays = 28;
const periodLogs = 14;

// Monday is 0.
const weekday = (date: string) => (new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7;

export function trend(logs: Log[], categoryId: string, until: string) {
  const own = logs.filter((log) => log.categoryId === categoryId);
  const monday = addDays(until, -weekday(until));
  const weeks = Array.from({ length: 12 }, (_, index): Week => {
    const from = addDays(monday, (index - 11) * 7);
    const week: Week = { from, good: 0, fair: 0, bad: 0 };
    for (const log of own) {
      if (log.date >= from && log.date < addDays(from, 7)) week[band(log.score)]++;
    }
    return week;
  });
  const period = (last: string) => {
    const days = own.filter((log) => log.date > addDays(last, -periodDays) && log.date <= last);
    return {
      good: days.filter((log) => band(log.score) === 'good').length,
      total: days.length,
    };
  };
  const now = period(until);
  const before = period(addDays(until, -periodDays));
  const comparable = now.total >= periodLogs && before.total >= periodLogs;
  return { weeks, periods: comparable ? { now, before } : undefined };
}

// The logged days, and once there are enough the share of bad ones per weekday, Monday first.
export function weekdays(logs: Log[], categoryId: string, until: string) {
  const own = recent(logs, categoryId, until);
  if (own.length < weekdayLogs) return { count: own.length };
  const days = Array.from({ length: 7 }, (_, day) =>
    share(own.filter((log) => weekday(log.date) === day)),
  );
  const all = share(own);
  const worst = days
    .map((one, day) => ({
      day,
      one,
      rest: { bad: all.bad - one.bad, total: all.total - one.total },
    }))
    .filter(({ one, rest }) => one.total >= 8 && rest.total > 0 && standsOut(one, rest, 0.3))
    .sort((a, b) => difference(b.one, b.rest) - difference(a.one, a.rest))[0];
  return { count: own.length, days, worst };
}
