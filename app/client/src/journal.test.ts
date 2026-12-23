import { describe, expect, it, vi } from 'vitest';

vi.mock('./preferences', () => ({ applyPreferences: vi.fn() }));

import {
  addDays,
  addMonths,
  categoryProblem,
  dayChange,
  dayLabel,
  logDate,
  logEntry,
  mergeDraft,
  monthGrid,
  monthLabel,
  monthName,
  monthSelection,
  monthSummary,
  moveItem,
  scoreColor,
  scoreWord,
  sortStatuses,
  statusOptions,
  streakLength,
  templates,
  weekdayNames,
  type Category,
  type Log,
} from './journal';

describe('categoryProblem', () => {
  const category: Category = {
    id: 'c',
    name: 'Sleep',
    prompt: '',
    attribution: 'today',
    archived: false,
    statuses: [
      { id: 'a', name: 'Good', score: 10, retired: false },
      { id: 'b', name: 'Bad', score: 90, retired: true },
    ],
  };

  it('accepts a named category with an active status', () => {
    expect(categoryProblem(category)).toBeUndefined();
  });

  it('names the first rule the server would reject', () => {
    expect(categoryProblem({ ...category, name: '  ' })).toBe('errors.nameRequired');
    const statuses = [...category.statuses, { id: 'd', name: ' good ', score: 50, retired: true }];
    expect(categoryProblem({ ...category, statuses })).toBe('errors.duplicateStatus');
    const retired = category.statuses.map((status) => ({ ...status, retired: true }));
    expect(categoryProblem({ ...category, statuses: retired })).toBe('errors.noActiveStatus');
    expect(categoryProblem({ ...category, statuses: retired, archived: true })).toBeUndefined();
  });
});

describe('sortStatuses', () => {
  it('orders by score and keeps creation order for ties', () => {
    const statuses = [
      { id: 'a', score: 50 },
      { id: 'b', score: 10 },
      { id: 'c', score: 50 },
      { id: 'd', score: 0 },
    ];
    expect(sortStatuses(statuses).map((status) => status.id)).toEqual(['d', 'b', 'a', 'c']);
    expect(statuses.map((status) => status.id)).toEqual(['a', 'b', 'c', 'd']);
  });
});

describe('moveItem', () => {
  it('moves one item to a new index without changing the input', () => {
    const ids = ['a', 'b', 'c'];
    expect(moveItem(ids, 2, 0)).toEqual(['c', 'a', 'b']);
    expect(moveItem(ids, 0, 1)).toEqual(['b', 'a', 'c']);
    expect(ids).toEqual(['a', 'b', 'c']);
  });
});

describe('scoreWord', () => {
  it('names each fifth of the scale', () => {
    expect(scoreWord(0)).toBe('veryGood');
    expect(scoreWord(19)).toBe('veryGood');
    expect(scoreWord(20)).toBe('good');
    expect(scoreWord(40)).toBe('fair');
    expect(scoreWord(79)).toBe('bad');
    expect(scoreWord(80)).toBe('veryBad');
    expect(scoreWord(100)).toBe('veryBad');
  });
});

describe('scoreColor', () => {
  it('mixes the two nearest of the five scale stops in sRGB', () => {
    expect(scoreColor(0)).toBe('color-mix(in srgb, var(--score-2) 0%, var(--score-1))');
    expect(scoreColor(25)).toBe('color-mix(in srgb, var(--score-3) 0%, var(--score-2))');
    expect(scoreColor(40)).toBe('color-mix(in srgb, var(--score-3) 60%, var(--score-2))');
    expect(scoreColor(99)).toBe('color-mix(in srgb, var(--score-5) 96%, var(--score-4))');
    expect(scoreColor(100)).toBe('color-mix(in srgb, var(--score-5) 100%, var(--score-4))');
  });
});

describe('monthGrid', () => {
  it('starts on Monday with empty leading cells', () => {
    const december = monthGrid('2026-12');
    expect(december[0]).toBeNull();
    expect(december[1]).toBe('2026-12-01');
    expect(december.filter((day) => day !== null)).toHaveLength(31);
    expect(december.at(-1)).toBe('2026-12-31');
  });

  it('has no leading cells for a month starting on Monday and six for Sunday', () => {
    expect(monthGrid('2026-06')[0]).toBe('2026-06-01');
    const february = monthGrid('2026-02');
    expect(february.slice(0, 7)).toEqual([null, null, null, null, null, null, '2026-02-01']);
    expect(february.at(-1)).toBe('2026-02-28');
  });
});

describe('templates', () => {
  const t = (key: string) => key;

  it('offers Sleep, Food and Exercise with the proposed scores', () => {
    const [sleep, food, exercise, ...rest] = templates(t);
    expect(rest).toEqual([]);
    expect(sleep).toMatchObject({
      name: 'templates.sleep.name',
      prompt: 'templates.sleep.prompt',
      attribution: 'yesterday',
      archived: false,
    });
    expect(sleep?.statuses.map((status) => status.score)).toEqual([0, 50, 75, 90]);
    expect(sleep?.statuses[0]).toMatchObject({
      name: 'templates.sleep.statuses.wellRested',
      retired: false,
    });
    expect(food).toMatchObject({ name: 'templates.food.name', attribution: 'today' });
    expect(food?.statuses.map((status) => status.score)).toEqual([0, 40, 75, 90]);
    expect(exercise).toMatchObject({ name: 'templates.exercise.name', attribution: 'today' });
    expect(exercise?.statuses.map((status) => status.score)).toEqual([0, 25, 50, 90]);
  });

  it('creates fresh IDs on every call', () => {
    const first = templates(t);
    const second = templates(t);
    const ids = [...first, ...second].flatMap((category) => [
      category.id,
      ...category.statuses.map((status) => status.id),
    ]);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.every((id) => /^[0-9a-f-]{36}$/.test(id))).toBe(true);
  });
});

describe('logDate', () => {
  it('uses a real requested date up to the default date', () => {
    expect(logDate('2026-12-01', '2026-12-16')).toBe('2026-12-01');
    expect(logDate('2026-12-16', '2026-12-16')).toBe('2026-12-16');
  });

  it('falls back to the default date for missing, invalid and later dates', () => {
    expect(logDate(null, '2026-12-16')).toBe('2026-12-16');
    expect(logDate('2026-02-30', '2026-12-16')).toBe('2026-12-16');
    expect(logDate('16-12-2026', '2026-12-16')).toBe('2026-12-16');
    expect(logDate('2026-12-17', '2026-12-16')).toBe('2026-12-16');
  });
});

describe('logEntry', () => {
  const open = { categoryId: 'sleep', date: '2026-12-14' };
  const calendar = '?category=sleep&date=2026-12-15';

  it('opens a new URL and refreshes the same one when nothing is unsaved', () => {
    expect(logEntry(undefined, calendar, { ...open, dirty: false })).toBe('open');
    expect(logEntry(calendar, calendar, { ...open, dirty: false })).toBe('refresh');
  });

  it('keeps unsaved input on the same URL and on a new URL for the same day', () => {
    expect(logEntry(calendar, calendar, { ...open, dirty: true })).toBe('keep');
    expect(logEntry('', '?category=sleep&date=2026-12-14', { ...open, dirty: true })).toBe('keep');
  });

  it('asks before a new URL replaces unsaved input', () => {
    expect(logEntry('', calendar, { ...open, dirty: true })).toBe('ask');
    expect(logEntry(calendar, '', { ...open, dirty: true })).toBe('ask');
  });
});

describe('dayLabel', () => {
  it('names the weekday of the calendar date, whatever the device zone', () => {
    expect(dayLabel('2026-12-16', '2026-12-17', 'nl')).toBe('woensdag 16 december');
  });

  it('adds the year only for another year than today', () => {
    expect(dayLabel('2025-12-16', '2026-01-02', 'nl')).toBe('dinsdag 16 december 2025');
  });
});

describe('mergeDraft', () => {
  const sent = { statusId: 's1', note: 'Late ', dayNote: '' };
  const stored = { statusId: 's1', note: 'Late', dayNote: 'Rainy' };

  it('takes what the server holds when nothing was entered during the save', () => {
    expect(mergeDraft({ ...sent }, sent, stored)).toEqual(stored);
  });

  it('keeps each field that was changed during the save', () => {
    expect(mergeDraft({ ...sent, note: 'Late again' }, sent, stored)).toEqual({
      ...stored,
      note: 'Late again',
    });
    expect(mergeDraft({ statusId: 's2', note: '', dayNote: 'Sunny' }, sent, stored)).toEqual({
      statusId: 's2',
      note: '',
      dayNote: 'Sunny',
    });
  });
});

describe('dayChange', () => {
  const log: Log = {
    id: 'l',
    categoryId: 'c',
    date: '2026-12-16',
    statusId: 's1',
    statusName: 'Good',
    score: 10,
    note: 'Old',
  };

  it('sends a new log with a fresh id and a blank note as null', () => {
    const change = dayChange(
      'c',
      { log: undefined, dayNote: '' },
      { statusId: 's1', note: '  ', dayNote: '' },
    );
    expect(change).toEqual({
      log: { id: expect.any(String) as string, categoryId: 'c', statusId: 's1', note: null },
    });
  });

  it('keeps the stored log id and status for a note-only edit', () => {
    expect(
      dayChange('c', { log, dayNote: '' }, { statusId: 's1', note: 'New', dayNote: '' }),
    ).toEqual({ log: { id: 'l', categoryId: 'c', statusId: 's1', note: 'New' } });
  });

  it('sends only a changed day note, and null to clear it', () => {
    const same = { statusId: 's1', note: 'Old' };
    expect(dayChange('c', { log, dayNote: '' }, { ...same, dayNote: 'Rainy' })).toEqual({
      dayNote: 'Rainy',
    });
    expect(dayChange('c', { log, dayNote: 'Rainy' }, { ...same, dayNote: ' ' })).toEqual({
      dayNote: null,
    });
    expect(dayChange('c', { log, dayNote: 'Rainy' }, { ...same, dayNote: 'Rainy' })).toEqual({});
  });

  it('sends no log without a status', () => {
    expect(
      dayChange(
        'c',
        { log: undefined, dayNote: '' },
        { statusId: undefined, note: 'x', dayNote: '' },
      ),
    ).toEqual({});
  });
});

describe('addDays', () => {
  it('crosses month, leap-day and year boundaries', () => {
    expect(addDays('2026-01-01', -1)).toBe('2025-12-31');
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
    expect(addDays('2026-02-28', 1)).toBe('2026-03-01');
  });
});

describe('statusOptions', () => {
  const statuses = [
    { id: 'bad', name: 'Bad', score: 85, retired: false },
    { id: 'okay', name: 'Okay', score: 45, retired: true },
    { id: 'great', name: 'Rested', score: 30, retired: false },
  ];
  const log = (statusId: string, statusName: string, score: number) => ({
    id: 'log',
    categoryId: 'sleep',
    date: '2026-12-16',
    statusId,
    statusName,
    score,
    note: null,
  });

  it('offers the active statuses by score', () => {
    expect(statusOptions(statuses, undefined).map((status) => status.id)).toEqual(['great', 'bad']);
  });

  it('shows the logged status as it was stored', () => {
    expect(statusOptions(statuses, log('great', 'Great', 5))).toEqual([
      { id: 'great', name: 'Great', score: 5, retired: false },
      { id: 'bad', name: 'Bad', score: 85, retired: false },
    ]);
  });

  it('keeps a retired logged status', () => {
    expect(statusOptions(statuses, log('okay', 'Okay', 45))).toEqual(
      [
        { id: 'okay', name: 'Okay', score: 45, retired: true },
        { id: 'great', name: 'Rested', score: 30, retired: false },
        { id: 'bad', name: 'Bad', score: 85, retired: false },
      ].sort((a, b) => a.score - b.score),
    );
  });
});

describe('addMonths', () => {
  it('crosses year boundaries both ways', () => {
    expect(addMonths('2026-12', 1)).toBe('2027-01');
    expect(addMonths('2026-01', -1)).toBe('2025-12');
    expect(addMonths('2026-03', -14)).toBe('2025-01');
  });
});

describe('monthLabel', () => {
  it('names the month and year in the language', () => {
    expect(monthLabel('2026-12', 'nl')).toBe('december 2026');
    expect(monthLabel('2026-12', 'en')).toBe('December 2026');
  });
});

describe('monthName', () => {
  it('names the month without its year', () => {
    expect(monthName('2026-12', 'nl')).toBe('december');
    expect(monthName('2026-03', 'en')).toBe('March');
  });
});

describe('weekdayNames', () => {
  it('starts on Monday', () => {
    expect(weekdayNames('nl')).toEqual(['ma', 'di', 'wo', 'do', 'vr', 'za', 'zo']);
    expect(weekdayNames('en')[0]).toBe('Mon');
  });
});

describe('monthSummary', () => {
  const log = (score: number) => ({
    id: String(score),
    categoryId: 'sleep',
    date: '2026-12-01',
    statusId: 's',
    statusName: 'S',
    score,
    note: null,
  });

  it('counts logs per score word from very good to very bad', () => {
    expect(monthSummary([log(95), log(5), log(50), log(10), log(5)])).toEqual([
      { word: 'veryGood', count: 3, score: 10 },
      { word: 'fair', count: 1, score: 50 },
      { word: 'veryBad', count: 1, score: 90 },
    ]);
  });

  it('is empty without logs', () => {
    expect(monthSummary([])).toEqual([]);
  });
});

describe('monthSelection', () => {
  it('selects the default date in its own month', () => {
    expect(monthSelection('2026-12', '2026-12-16')).toBe('2026-12-16');
  });

  it('selects the last day of an earlier month', () => {
    expect(monthSelection('2026-11', '2026-12-16')).toBe('2026-11-30');
    expect(monthSelection('2028-02', '2028-03-01')).toBe('2028-02-29');
  });

  it('selects nothing when the whole month is still to come', () => {
    expect(monthSelection('2026-12', '2026-11-30')).toBeUndefined();
  });

  it('keeps the current day while it is in the month and allowed', () => {
    expect(monthSelection('2026-12', '2026-12-16', '2026-12-03')).toBe('2026-12-03');
    expect(monthSelection('2026-12', '2026-12-16', '2026-12-17')).toBe('2026-12-16');
    expect(monthSelection('2026-12', '2026-12-16', '2026-11-03')).toBe('2026-12-16');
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
