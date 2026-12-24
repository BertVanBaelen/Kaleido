// What goes together with what. The Insights page shows it and the Ask page answers with it, so the app
// imports these from here. Why they are this strict: docs/superpowers/specs/2026-12-23-insights-design.md
import { addDays, type Attribution } from './dates.js';

export type Band = 'good' | 'fair' | 'bad';
export interface Entry {
  categoryId: string;
  date: string;
  score: number;
}
export interface Share {
  bad: number;
  total: number;
}
export interface Link<C> {
  other: C;
  when: 'thatDay' | 'dayBefore' | 'nightBefore';
  afterBad: Share;
  afterGood: Share;
  // The bad days that followed a bad one, newest first.
  dates: string[];
}

// Half a year. Links also look at the day before the first one.
export const insightDays = 182;

export const band = (score: number): Band => (score < 40 ? 'good' : score < 60 ? 'fair' : 'bad');

export const share = (logs: readonly Entry[]): Share => ({
  bad: logs.filter((log) => band(log.score) === 'bad').length,
  total: logs.length,
});

export const recent = <E extends Entry>(logs: readonly E[], categoryId: string, until: string) => {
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

export const difference = (one: Share, rest: Share) => one.bad / one.total - rest.bad / rest.total;

export const standsOut = (one: Share, rest: Share, least: number) =>
  difference(one, rest) >= least && chance(one, rest) < 0.005;

// What this category goes together with. `enough` is false while no other category has the days for it.
export function links<C extends { id: string; attribution: Attribution }>(
  logs: readonly Entry[],
  category: C,
  others: readonly C[],
  until: string,
): { enough: boolean; found: Link<C>[] } {
  const own = recent(logs, category.id, until);
  let enough = false;
  const found: Link<C>[] = [];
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
