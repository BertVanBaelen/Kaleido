import { describe, expect, it } from 'vitest';
import {
  daysText,
  defaultReminder,
  longWeekdayNames,
  stepHour,
  stepMinute,
  toggleDay,
} from './reminders';

describe('defaultReminder', () => {
  it('asks about today in the evening and about yesterday in the morning', () => {
    expect(defaultReminder('today')).toEqual({ time: '21:00', days: '1111111', enabled: true });
    expect(defaultReminder('yesterday').time).toBe('09:00');
  });
});

describe('stepHour', () => {
  it('keeps the minutes and wraps around midnight', () => {
    expect(stepHour('08:35', 1)).toBe('09:35');
    expect(stepHour('23:35', 1)).toBe('00:35');
    expect(stepHour('00:35', -1)).toBe('23:35');
  });
});

describe('stepMinute', () => {
  it('moves per five and wraps within the hour', () => {
    expect(stepMinute('21:00', 1)).toBe('21:05');
    expect(stepMinute('21:10', -1)).toBe('21:05');
    expect(stepMinute('21:55', 1)).toBe('21:00');
    expect(stepMinute('21:00', -1)).toBe('21:55');
  });

  it('moves another minute to the nearest five in that direction', () => {
    expect(stepMinute('21:03', 1)).toBe('21:05');
    expect(stepMinute('21:03', -1)).toBe('21:00');
    expect(stepMinute('21:58', 1)).toBe('21:00');
    expect(stepMinute('21:58', -1)).toBe('21:55');
  });
});

describe('toggleDay', () => {
  it('changes only that day', () => {
    expect(toggleDay('1111111', 0)).toBe('0111111');
    expect(toggleDay('0111110', 6)).toBe('0111111');
  });
});

describe('daysText', () => {
  const t = (key: string) => key;

  it('names the usual choices', () => {
    expect(daysText('1111111', 'nl', t)).toBe('reminders.everyDay');
    expect(daysText('1111100', 'nl', t)).toBe('reminders.weekdays');
    expect(daysText('0000011', 'nl', t)).toBe('reminders.weekend');
    expect(daysText('0000000', 'nl', t)).toBe('reminders.never');
  });

  it('lists other days in order, in the language', () => {
    expect(daysText('1010001', 'nl', t)).toBe('ma wo zo');
    expect(daysText('1010001', 'en', t)).toBe('Mon Wed Sun');
  });
});

describe('longWeekdayNames', () => {
  it('starts on Monday', () => {
    const names = longWeekdayNames('nl');
    expect([names[0], names[6]]).toEqual(['maandag', 'zondag']);
  });
});
