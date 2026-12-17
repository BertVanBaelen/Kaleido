import { describe, expect, it, vi } from 'vitest';

vi.mock('./preferences', () => ({ applyPreferences: vi.fn() }));

import {
  categoryProblem,
  monthGrid,
  moveItem,
  scoreColor,
  scoreWord,
  sortStatuses,
  templates,
  type Category,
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
  it('mixes green into amber up to 50 and red into amber above', () => {
    expect(scoreColor(0)).toBe('color-mix(in oklch, var(--score-good) 100%, var(--score-ok))');
    expect(scoreColor(25)).toBe('color-mix(in oklch, var(--score-good) 50%, var(--score-ok))');
    expect(scoreColor(50)).toBe('color-mix(in oklch, var(--score-good) 0%, var(--score-ok))');
    expect(scoreColor(75)).toBe('color-mix(in oklch, var(--score-bad) 50%, var(--score-ok))');
    expect(scoreColor(100)).toBe('color-mix(in oklch, var(--score-bad) 100%, var(--score-ok))');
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
