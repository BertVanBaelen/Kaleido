import { addDays, type JournalCategory, type Log } from './journal';

// The rules and why they are this strict: docs/superpowers/specs/2026-12-23-insights-design.md

export type Band = 'good' | 'fair' | 'bad';
export type Week = Record<Band, number> & { from: string };
export interface Share {
  bad: number;
  total: number;
}
export interface Link {
  other: JournalCategory;
  when: 'thatDay' | 'dayBefore' | 'nightBefore';
  afterBad: Share;
  afterGood: Share;
  // The bad days that followed a bad one, newest first.
  dates: string[];
}

// Half a year. Links also look at the day before the first one.
export const insightDays = 182;
export const weekdayLogs = 56;
const periodDays = 28;
const periodLogs = 14;

const band = (score: number): Band => (score < 40 ? 'good' : score < 60 ? 'fair' : 'bad');

// Monday is 0.
const weekday = (date: string) => (new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7;

const share = (logs: Log[]): Share => ({
  bad: logs.filter((log) => band(log.score) === 'bad').length,
  total: logs.length,
});

const recent = (logs: Log[], categoryId: string, until: string) => {
  const after = addDays(until, -insightDays);
  return logs.filter(
    (log) => log.categoryId === categoryId && log.date > after && log.date <= until,
  );
};

const logFactorials = [0];
for (let n = 1; n <= 2 * insightDays; n++) {
  logFactorials.push((logFactorials[n - 1] ?? 0) + Math.log(n));
}
const logChoose = (n: number, k: number) =>
  (logFactorials[n] ?? 0) - (logFactorials[k] ?? 0) - (logFactorials[n - k] ?? 0);

// Fisher's exact test, one-sided: how likely `one` has at least this many bad days when the bad days
// of both are spread by chance.
export function chance(one: Share, rest: Share): number {
  const all = one.total + rest.total;
  const bad = one.bad + rest.bad;
  let sum = 0;
  for (let k = one.bad; k <= Math.min(bad, one.total); k++) {
    if (one.total - k > all - bad) continue;
    sum += Math.exp(
      logChoose(bad, k) + logChoose(all - bad, one.total - k) - logChoose(all, one.total),
    );
  }
  return sum;
}

const difference = (one: Share, rest: Share) => one.bad / one.total - rest.bad / rest.total;

const standsOut = (one: Share, rest: Share, least: number) =>
  difference(one, rest) >= least && chance(one, rest) < 0.005;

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

// What this category goes together with. `enough` is false while no other category has the days for it.
export function links(
  logs: Log[],
  category: JournalCategory,
  others: readonly JournalCategory[],
  until: string,
): { enough: boolean; found: Link[] } {
  const own = recent(logs, category.id, until);
  let enough = false;
  const found: Link[] = [];
  for (const other of others) {
    const bands = new Map(
      logs.filter((log) => log.categoryId === other.id).map((log) => [log.date, band(log.score)]),
    );
    // A night is stored on the day it starts, so what came before it is that same day.
    const when =
      other.attribution === 'yesterday'
        ? 'nightBefore'
        : category.attribution === 'yesterday'
          ? 'thatDay'
          : 'dayBefore';
    const after = (wanted: Band) =>
      own.filter(({ date }) => bands.get(when === 'thatDay' ? date : addDays(date, -1)) === wanted);
    const afterBadDays = after('bad');
    const afterBad = share(afterBadDays);
    const afterGood = share(after('good'));
    if (afterBad.total < 10 || afterGood.total < 10) continue;
    enough = true;
    if (!standsOut(afterBad, afterGood, 0.25)) continue;
    const dates = afterBadDays
      .filter((log) => band(log.score) === 'bad')
      .map((log) => log.date)
      .sort()
      .reverse();
    found.push({ other, when, afterBad, afterGood, dates });
  }
  found.sort((a, b) => difference(b.afterBad, b.afterGood) - difference(a.afterBad, a.afterGood));
  return { enough, found };
}
