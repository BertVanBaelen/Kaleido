import { describe, expect, it } from 'vitest';
import { addDays, defaultDate, localDate, streakLength } from './dates.js';

describe('dates', () => {
  it('uses the calendar date in the given time zone', () => {
    expect(localDate('Europe/Brussels', Date.UTC(2026, 11, 13, 23, 30))).toBe('2026-12-14');
    expect(localDate('UTC', Date.UTC(2026, 11, 13, 23, 30))).toBe('2026-12-13');
  });

  it('adds calendar days across month ends', () => {
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
  });

  it('shifts yesterday categories by one day', () => {
    expect(defaultDate('yesterday', '2026-12-14')).toBe('2026-12-13');
    expect(defaultDate('today', '2026-12-14')).toBe('2026-12-14');
  });
});

describe('streakLength', () => {
  const streak = (dates: string[], from = '2026-12-22') => streakLength(new Set(dates), from);

  it('counts consecutive logged days back from the date', () => {
    expect(streak([])).toBe(0);
    expect(streak(['2026-12-22', '2026-12-21'])).toBe(2);
    expect(streak(['2026-12-22', '2026-12-20'])).toBe(1);
  });

  it('keeps the streak while the date itself is still open', () => {
    expect(streak(['2026-12-21', '2026-12-20'])).toBe(2);
    expect(streak(['2026-12-20'])).toBe(0);
  });

  it('runs across New Year', () => {
    expect(streak(['2027-01-01', '2026-12-31'], '2027-01-01')).toBe(2);
  });
});
