import { weekdayNames, type Attribution, type Reminder } from './journal';

// What switching on starts with: a day is asked about in the evening, or the next morning.
export const defaultReminder = (attribution: Attribution): Reminder => ({
  time: attribution === 'yesterday' ? '09:00' : '21:00',
  days: '1111111',
  enabled: true,
});

const twoDigits = (value: number) => String(value).padStart(2, '0');

export function stepHour(time: string, step: 1 | -1): string {
  const hour = Number(time.slice(0, 2));
  return `${twoDigits((hour + step + 24) % 24)}${time.slice(2)}`;
}

// Per five, and from 21:03 to 21:05 or 21:00. The hour stays when the minutes wrap.
export function stepMinute(time: string, step: 1 | -1): string {
  const fives = Number(time.slice(3)) / 5;
  const next = step === 1 ? Math.floor(fives) + 1 : Math.ceil(fives) - 1;
  return `${time.slice(0, 3)}${twoDigits((next * 5 + 60) % 60)}`;
}

export const toggleDay = (days: string, index: number): string =>
  days.slice(0, index) + (days[index] === '1' ? '0' : '1') + days.slice(index + 1);

const namedDays = new Map([
  ['1111111', 'reminders.everyDay'],
  ['1111100', 'reminders.weekdays'],
  ['0000011', 'reminders.weekend'],
  ['0000000', 'reminders.never'],
]);

export function daysText(days: string, language: string, t: (key: string) => string): string {
  const named = namedDays.get(days);
  if (named) return t(named);
  return weekdayNames(language)
    .filter((_, index) => days[index] === '1')
    .join(' ');
}

// Full weekday names, Monday first, like weekdayNames.
export function longWeekdayNames(language: string): string[] {
  const format = new Intl.DateTimeFormat(language, { weekday: 'long', timeZone: 'UTC' });
  // 2024-01-01 was a Monday.
  return Array.from({ length: 7 }, (_, index) =>
    format.format(new Date(Date.UTC(2024, 0, 1 + index))),
  );
}
