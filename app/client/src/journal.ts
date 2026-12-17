import { api } from './api';

export type Attribution = 'today' | 'yesterday';

export interface Status {
  id: string;
  name: string;
  score: number;
  retired: boolean;
}

export interface Category {
  id: string;
  name: string;
  prompt: string;
  attribution: Attribution;
  archived: boolean;
  statuses: Status[];
}

// As stored: the server adds the date a new log defaults to.
export interface JournalCategory extends Category {
  defaultDate: string;
}

export interface Journal {
  today: string;
  categories: JournalCategory[];
}

export interface Log {
  id: string;
  categoryId: string;
  date: string;
  statusId: string;
  statusName: string;
  score: number;
  note: string | null;
}

export interface DayNote {
  date: string;
  note: string;
}

export interface Days {
  logs: Log[];
  dayNotes: DayNote[];
}

export interface DayChange {
  log?: { id: string; categoryId: string; statusId: string; note: string | null };
  dayNote?: string | null;
}

export type ScoreWord = 'veryGood' | 'good' | 'fair' | 'bad' | 'veryBad';

const put = (path: string, body: unknown) =>
  api<undefined>(path, { method: 'PUT', body: JSON.stringify(body) });

const categoryBody = ({ name, prompt, attribution, archived, statuses }: Category) => ({
  name,
  prompt,
  attribution,
  archived,
  statuses: statuses.map(({ id, name, score, retired }) => ({ id, name, score, retired })),
});

export const loadJournal = () => api<Journal>('/api/journal');

export const saveCategory = (category: Category) =>
  put(`/api/categories/${category.id}`, categoryBody(category));

export const saveTemplates = (categories: Category[]) =>
  api<undefined>('/api/templates', {
    method: 'POST',
    body: JSON.stringify({
      categories: categories.map((category) => ({ id: category.id, ...categoryBody(category) })),
    }),
  });

export const saveOrder = (ids: string[]) => put('/api/categories/order', { ids });

export const saveTimeZone = (timeZone: string) => put('/api/time-zone', { timeZone });

export const loadDays = (from: string, to: string) => api<Days>(`/api/days?from=${from}&to=${to}`);

export const saveDay = (date: string, change: DayChange) => put(`/api/days/${date}`, change);

export const deleteLog = (date: string, categoryId: string) =>
  api<undefined>(`/api/days/${date}/logs/${categoryId}`, { method: 'DELETE' });

export function scoreWord(score: number): ScoreWord {
  if (score < 20) return 'veryGood';
  if (score < 40) return 'good';
  if (score < 60) return 'fair';
  if (score < 80) return 'bad';
  return 'veryBad';
}

// 0 is green, 50 amber and 100 red; the label is always shown next to the colour.
export function scoreColor(score: number): string {
  if (score <= 50) {
    return `color-mix(in oklch, var(--score-good) ${String((50 - score) * 2)}%, var(--score-ok))`;
  }
  return `color-mix(in oklch, var(--score-bad) ${String((score - 50) * 2)}%, var(--score-ok))`;
}

// The server's order: by score, then creation (new statuses come last in the array).
export function sortStatuses<T extends { score: number }>(statuses: T[]): T[] {
  return [...statuses].sort((a, b) => a.score - b.score);
}

export function moveItem<T>(items: T[], from: number, to: number): T[] {
  const next = [...items];
  next.splice(to, 0, ...next.splice(from, 1));
  return next;
}

// The server's checks, in its order, so the form can explain a problem before saving.
export function categoryProblem(category: Category): string | undefined {
  const names = category.statuses.map((status) => status.name.trim());
  if (category.name.trim() === '' || names.includes('')) return 'errors.nameRequired';
  const keys = names.map((name) => name.toLocaleLowerCase());
  if (new Set(keys).size !== keys.length) return 'errors.duplicateStatus';
  if (!category.archived && category.statuses.every((status) => status.retired)) {
    return 'errors.noActiveStatus';
  }
  return undefined;
}

// Dates of a YYYY-MM month, padded with nulls so the first column is Monday.
export function monthGrid(month: string): (string | null)[] {
  const [year, monthNumber] = month.split('-').map(Number) as [number, number];
  const first = new Date(Date.UTC(year, monthNumber - 1, 1));
  const length = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
  const leading = (first.getUTCDay() + 6) % 7;
  return [
    ...Array.from({ length: leading }, () => null),
    ...Array.from({ length }, (_, index) => `${month}-${String(index + 1).padStart(2, '0')}`),
  ];
}

const templateScores = {
  sleep: {
    attribution: 'yesterday',
    statuses: { wellRested: 0, restless: 50, lateToBed: 75, tooShort: 90 },
  },
  food: { attribution: 'today', statuses: { healthy: 0, okay: 40, snacks: 75, skipped: 90 } },
  exercise: {
    attribution: 'today',
    statuses: { trained: 0, walk: 25, restDay: 50, noMovement: 90 },
  },
} as const;

// Created in the active language; the owner reviews them before anything is saved.
export function templates(t: (key: string) => string): Category[] {
  return Object.entries(templateScores).map(([key, { attribution, statuses }]) => ({
    id: crypto.randomUUID(),
    name: t(`templates.${key}.name`),
    prompt: t(`templates.${key}.prompt`),
    attribution,
    archived: false,
    statuses: Object.entries(statuses).map(([status, score]) => ({
      id: crypto.randomUUID(),
      name: t(`templates.${key}.statuses.${status}`),
      score,
      retired: false,
    })),
  }));
}
