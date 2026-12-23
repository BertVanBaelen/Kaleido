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

const minute = 60_000;
const day = 24 * 60 * minute;

// The moment a local date and HH:MM occur. A time the clock skips becomes the first minute after the
// gap, a repeated one its first occurrence.
export function instantOf(date: string, time: string, timeZone: string): number {
  const format = new Intl.DateTimeFormat('sv-SE', {
    timeZone,
    dateStyle: 'short',
    timeStyle: 'short',
  });
  const offsetAt = (at: number) => Date.parse(`${format.format(at).replace(' ', 'T')}Z`) - at;
  const wall = Date.parse(`${date}T${time}Z`);
  const before = offsetAt(wall - day);
  const matches = [before, offsetAt(wall + day)]
    .map((offset) => wall - offset)
    .filter((at) => at + offsetAt(at) === wall);
  if (matches.length > 0) return Math.min(...matches);
  let [low, high] = [wall - day, wall + day];
  while (high - low > minute) {
    const middle = low + Math.floor((high - low) / minute / 2) * minute;
    if (offsetAt(middle) === before) low = middle;
    else high = middle;
  }
  return high;
}

export function isTimeZone(timeZone: string): boolean {
  try {
    new Intl.DateTimeFormat('en', { timeZone });
    return true;
  } catch {
    return false;
  }
}
