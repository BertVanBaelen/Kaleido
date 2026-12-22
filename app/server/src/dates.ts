export type Attribution = 'today' | 'yesterday';

export function localDate(timeZone: string, now: number): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone }).format(now);
}

export function addDays(date: string, days: number): string {
  const [year = 0, month = 1, day = 1] = date.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10);
}

export function defaultDate(attribution: Attribution, today: string): string {
  return attribution === 'yesterday' ? addDays(today, -1) : today;
}

// Consecutive logged days ending at `from`; an unlogged `from` is still open, so it breaks nothing.
export function streakLength(logged: ReadonlySet<string>, from: string): number {
  let date = logged.has(from) ? from : addDays(from, -1);
  let length = 0;
  while (logged.has(date)) {
    length++;
    date = addDays(date, -1);
  }
  return length;
}

export function isTimeZone(timeZone: string): boolean {
  try {
    new Intl.DateTimeFormat('en', { timeZone });
    return true;
  } catch {
    return false;
  }
}
