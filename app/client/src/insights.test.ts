import { describe, expect, it, vi } from 'vitest';

vi.mock('./preferences', () => ({ applyPreferences: vi.fn() }));

import { chance, links, trend, weekdays } from './insights';
import { addDays, type Attribution, type JournalCategory, type Log } from './journal';

// A Wednesday.
const today = '2026-12-23';
const ago = (days: number) => addDays(today, -days);
const log = (categoryId: string, date: string, score: number): Log => ({
  id: `${categoryId} ${date}`,
  categoryId,
  date,
  statusId: 's',
  statusName: 's',
  score,
  note: null,
});
const category = (id: string, attribution: Attribution): JournalCategory => ({
  id,
  name: id,
  prompt: '',
  attribution,
  archived: false,
  statuses: [],
  defaultDate: today,
  streak: 0,
  reminder: null,
});

describe('chance', () => {
  it('matches the known outcome of the exact test', () => {
    // The lady tasting tea: 3 of 4 right.
    expect(chance({ bad: 3, total: 4 }, { bad: 1, total: 4 })).toBeCloseTo(17 / 70);
    expect(chance({ bad: 0, total: 4 }, { bad: 2, total: 4 })).toBeCloseTo(1);
  });
});

describe('trend', () => {
  it('counts per week from Monday, with the limits of good, fair and bad', () => {
    const { weeks } = trend(
      [
        log('a', '2026-12-20', 39),
        log('a', '2026-12-21', 40),
        log('a', '2026-12-22', 59),
        log('a', '2026-12-23', 60),
        log('b', '2026-12-23', 0),
      ],
      'a',
      today,
    );
    expect(weeks).toHaveLength(12);
    expect(weeks[0]?.from).toBe('2026-10-05');
    expect(weeks.slice(-2)).toEqual([
      { from: '2026-12-14', good: 1, fair: 0, bad: 0 },
      { from: '2026-12-21', good: 0, fair: 2, bad: 1 },
    ]);
  });

  it('compares four weeks with the four before, once both have fourteen logs', () => {
    const logs = [
      ...Array.from({ length: 14 }, (_, day) => log('a', ago(day), day < 9 ? 0 : 90)),
      ...Array.from({ length: 14 }, (_, day) => log('a', ago(28 + day), day < 4 ? 0 : 50)),
    ];
    expect(trend(logs, 'a', today).periods).toEqual({
      now: { good: 9, total: 14 },
      before: { good: 4, total: 14 },
    });
    expect(trend(logs.slice(0, -1), 'a', today).periods).toBeUndefined();
  });
});

describe('weekdays', () => {
  const every = (days: number, score: (date: string, index: number) => number) =>
    Array.from({ length: days }, (_, index) => log('a', ago(index), score(ago(index), index)));
  const friday = (date: string) => new Date(date).getUTCDay() === 5;

  it('waits for enough logs', () => {
    expect(
      weekdays(
        every(55, () => 90),
        'a',
        today,
      ),
    ).toEqual({ count: 55 });
  });

  it('names the one weekday that stands out', () => {
    const { days, worst } = weekdays(
      every(84, (date, index) => (friday(date) || index % 5 === 0 ? 90 : 10)),
      'a',
      today,
    );
    expect(days?.map(({ total }) => total)).toEqual([12, 12, 12, 12, 12, 12, 12]);
    expect(worst).toMatchObject({ day: 4, one: { bad: 12, total: 12 } });
    expect((worst?.rest.total ?? 0) + 12).toBe(84);
  });

  it('names none when the difference can be chance, or every day is bad', () => {
    let fridays = 0;
    // 4 of 8 Fridays against about a fifth of the other days.
    const slight = every(56, (date, index) =>
      friday(date) ? (fridays++ < 4 ? 90 : 10) : index % 5 === 0 ? 90 : 10,
    );
    expect(weekdays(slight, 'a', today).worst).toBeUndefined();
    expect(
      weekdays(
        every(84, () => 90),
        'a',
        today,
      ).worst,
    ).toBeUndefined();
  });
});

describe('links', () => {
  // The other category is bad every third day; this one is bad `offset` days later.
  const journal = (offset: number, days = 90) =>
    Array.from({ length: days }, (_, index) => [
      log('other', ago(index), index % 3 === 0 ? 90 : 10),
      log('own', ago(index), (index + offset) % 3 === 0 ? 90 : 10),
    ]).flat();

  it.each([
    ['today', 'today', 'dayBefore', 1],
    ['today', 'yesterday', 'nightBefore', 1],
    ['yesterday', 'today', 'thatDay', 0],
    ['yesterday', 'yesterday', 'nightBefore', 1],
  ] as const)('compares %s with %s on the right day', (own, other, when, offset) => {
    const args = [category('own', own), [category('other', other)], today] as const;
    const { found } = links(journal(offset), ...args);
    expect(found).toHaveLength(1);
    expect(found[0]?.when).toBe(when);
    expect(found[0]?.afterBad.bad).toBe(found[0]?.afterBad.total);
    expect(found[0]?.afterGood.bad).toBe(0);
    expect(found[0]?.dates[0]).toBe(ago(offset === 0 ? 0 : 2));
    expect(found[0]?.dates).toHaveLength(found[0]?.afterBad.bad ?? 0);
    // The same days read a day off show nothing.
    expect(links(journal(offset === 0 ? 1 : 0), ...args).found).toEqual([]);
  });

  it('tells too few days from no link', () => {
    const args = [category('own', 'today'), [category('other', 'today')], today] as const;
    expect(links(journal(1, 27), ...args)).toEqual({ enough: false, found: [] });
    expect(links(journal(0), ...args)).toEqual({ enough: true, found: [] });
  });

  it('leaves out days where one of both was not logged', () => {
    const args = [category('own', 'today'), [category('other', 'today')], today] as const;
    const logs = journal(1).filter(
      ({ categoryId, date }) => categoryId === 'own' || date > ago(20),
    );
    expect(links(logs, ...args).enough).toBe(false);
  });
});
