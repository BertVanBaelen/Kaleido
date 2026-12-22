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

// As stored: the server adds the date a new log defaults to and the logging streak up to it.
export interface JournalCategory extends Category {
  defaultDate: string;
  streak: number;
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

// Mixes the two nearest scale stops (--score-1 is 0, --score-5 is 100, one every 25).
export function scoreColor(score: number): string {
  const step = Math.min(Math.floor(score / 25), 3);
  const share = String((score - step * 25) * 4);
  return `color-mix(in srgb, var(--score-${String(step + 2)}) ${share}%, var(--score-${String(step + 1)}))`;
}

// The server's order: by score, then creation (new statuses come last in the array).
export function sortStatuses<T extends { score: number }>(statuses: T[]): T[] {
  return [...statuses].sort((a, b) => a.score - b.score);
}

// The active statuses to pick from; a logged status shows as it was stored, even when retired.
export function statusOptions(statuses: Status[], log: Log | undefined): Status[] {
  const options = statuses.filter((status) => !status.retired && status.id !== log?.statusId);
  if (log) {
    const retired = !statuses.some((status) => status.id === log.statusId && !status.retired);
    options.push({ id: log.statusId, name: log.statusName, score: log.score, retired });
  }
  return sortStatuses(options);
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

const utcDate = (date: string) => {
  const [year, month, day] = date.split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(year, month - 1, day));
};

export function addDays(date: string, days: number): string {
  const result = utcDate(date);
  result.setUTCDate(result.getUTCDate() + days);
  return result.toISOString().slice(0, 10);
}

// A real date from the URL, never later than the category allows; otherwise its default.
export function logDate(requested: string | null, defaultDate: string): string {
  if (requested === null || !/^\d{4}-\d{2}-\d{2}$/.test(requested)) return defaultDate;
  if (utcDate(requested).toISOString().slice(0, 10) !== requested) return defaultDate;
  return requested > defaultDate ? defaultDate : requested;
}

export function addMonths(month: string, months: number): string {
  const [year, monthNumber] = month.split('-').map(Number) as [number, number];
  return new Date(Date.UTC(year, monthNumber - 1 + months, 1)).toISOString().slice(0, 7);
}

export function monthLabel(month: string, language: string): string {
  return new Intl.DateTimeFormat(language, {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(utcDate(`${month}-01`));
}

export function monthName(month: string, language: string): string {
  return new Intl.DateTimeFormat(language, { month: 'long', timeZone: 'UTC' }).format(
    utcDate(`${month}-01`),
  );
}

// Short weekday names, Monday first, matching monthGrid's columns.
export function weekdayNames(language: string): string[] {
  const format = new Intl.DateTimeFormat(language, { weekday: 'short', timeZone: 'UTC' });
  // 2024-01-01 was a Monday.
  return Array.from({ length: 7 }, (_, index) =>
    format.format(new Date(Date.UTC(2024, 0, 1 + index))).replace(/\.$/, ''),
  );
}

const wordScores: Record<ScoreWord, number> = {
  veryGood: 10,
  good: 30,
  fair: 50,
  bad: 70,
  veryBad: 90,
};

// How a month's logs spread over the score words, from very good to very bad.
export function monthSummary(logs: Log[]): { word: ScoreWord; count: number; score: number }[] {
  return (Object.keys(wordScores) as ScoreWord[])
    .map((word) => ({
      word,
      count: logs.filter((log) => scoreWord(log.score) === word).length,
      score: wordScores[word],
    }))
    .filter(({ count }) => count > 0);
}

// The day to show: the current one while allowed, else the default date in its month,
// else the last day of a past month.
export function monthSelection(
  month: string,
  defaultDate: string,
  current?: string,
): string | undefined {
  if (current?.startsWith(month) && current <= defaultDate) return current;
  const defaultMonth = defaultDate.slice(0, 7);
  if (month === defaultMonth) return defaultDate;
  if (month > defaultMonth) return undefined;
  return addDays(`${addMonths(month, 1)}-01`, -1);
}

export function dayLabel(date: string, today: string, language: string): string {
  return new Intl.DateTimeFormat(language, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    ...(date.slice(0, 4) === today.slice(0, 4) ? {} : { year: 'numeric' }),
    timeZone: 'UTC',
  }).format(utcDate(date));
}

export interface LogDraft {
  statusId: string | undefined;
  note: string;
  dayNote: string;
}

const text = (value: string) => (value.trim() === '' ? null : value);

// Only what changed, so a note-only edit keeps the stored status snapshot.
export function dayChange(
  categoryId: string,
  stored: { log: Log | undefined; dayNote: string },
  draft: LogDraft,
): DayChange {
  const change: DayChange = {};
  const { log } = stored;
  const note = text(draft.note);
  if (draft.statusId !== undefined && (draft.statusId !== log?.statusId || note !== log.note)) {
    change.log = { id: log?.id ?? crypto.randomUUID(), categoryId, statusId: draft.statusId, note };
  }
  const dayNote = text(draft.dayNote);
  if (dayNote !== text(stored.dayNote)) change.dayNote = dayNote;
  return change;
}

// A form after its day was saved as `sent` and read back as `stored`: what was entered in the
// meantime stays.
export function mergeDraft(draft: LogDraft, sent: LogDraft, stored: LogDraft): LogDraft {
  return {
    statusId: draft.statusId === sent.statusId ? stored.statusId : draft.statusId,
    note: draft.note === sent.note ? stored.note : draft.note,
    dayNote: draft.dayNote === sent.dayNote ? stored.dayNote : draft.dayNote,
  };
}

// What the Log page does when its view is entered: a new URL (from the calendar) opens its
// day, but unsaved input is kept on the same URL or day, and otherwise asked about first.
export function logEntry(
  previous: string | undefined,
  search: string,
  draft: { categoryId: string; date: string; dirty: boolean },
): 'open' | 'refresh' | 'keep' | 'ask' {
  if (!draft.dirty) return search === previous ? 'refresh' : 'open';
  if (search === previous) return 'keep';
  const params = new URLSearchParams(search);
  const sameDay = params.get('category') === draft.categoryId && params.get('date') === draft.date;
  return sameDay ? 'keep' : 'ask';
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
