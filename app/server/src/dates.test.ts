import { describe, expect, it } from 'vitest';
import { addDays, defaultDate, instantOf, localDate } from './dates.js';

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

describe('instantOf', () => {
  const brussels = (date: string, time: string) =>
    new Date(instantOf(date, time, 'Europe/Brussels')).toISOString();

  it('follows summer and winter time', () => {
    expect(brussels('2026-12-14', '21:00')).toBe('2026-12-14T20:00:00.000Z');
    expect(brussels('2026-07-14', '21:00')).toBe('2026-07-14T19:00:00.000Z');
    expect(brussels('2027-03-28', '21:00')).toBe('2027-03-28T19:00:00.000Z');
    expect(new Date(instantOf('2026-12-14', '21:00', 'UTC')).toISOString()).toBe(
      '2026-12-14T21:00:00.000Z',
    );
  });

  it('moves a skipped time to the first minute after the gap', () => {
    expect(brussels('2027-03-28', '02:30')).toBe('2027-03-28T01:00:00.000Z');
    // Lord Howe Island moves by half an hour.
    expect(new Date(instantOf('2026-10-04', '02:15', 'Australia/Lord_Howe')).toISOString()).toBe(
      '2026-10-03T15:30:00.000Z',
    );
  });

  it('takes the first of a repeated time', () => {
    expect(brussels('2026-10-25', '02:30')).toBe('2026-10-25T00:30:00.000Z');
  });
});
