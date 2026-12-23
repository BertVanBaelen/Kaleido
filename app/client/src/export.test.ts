import { describe, expect, it } from 'vitest';
import { toCsv, toJson, type FullJournal } from './export';

const category = (id: string, name: string) => ({
  id,
  name,
  prompt: '',
  attribution: 'today' as const,
  archived: false,
  reminder: null,
  statuses: [],
});
const log = (date: string, categoryId: string, note: string | null) => ({
  id: `${categoryId} ${date}`,
  categoryId,
  date,
  statusId: 'good',
  statusName: 'Good',
  score: 0,
  note,
});
const journal: FullJournal = {
  timeZone: 'Europe/Brussels',
  smartReminders: true,
  categories: [category('sleep', 'Sleep'), category('food', 'Food; drinks')],
  logs: [
    log('2026-12-14', 'food', 'Said "no";\nthen ate'),
    log('2026-12-14', 'sleep', null),
    log('2026-12-13', 'sleep', '- slept badly'),
  ],
  dayNotes: [{ date: '2026-12-13', note: '=HYPERLINK("x")' }],
};

describe('export', () => {
  it('writes a table that Excel reads as plain text', () => {
    const header = ['Date', 'Category', 'Status', 'Score', 'Note'];
    expect(toCsv(journal, { separator: ';', header, dayNote: 'Day' })).toBe(
      [
        '\uFEFFDate;Category;Status;Score;Note',
        "2026-12-13;Sleep;Good;0;'- slept badly",
        `2026-12-13;Day;;;"'=HYPERLINK(""x"")"`,
        '2026-12-14;Sleep;Good;0;',
        '2026-12-14;"Food; drinks";Good;0;"Said ""no"";\nthen ate"',
        '',
      ].join('\r\n'),
    );
  });

  it('writes everything as it is stored', () => {
    const file = JSON.parse(toJson(journal, new Date(0))) as FullJournal;
    expect(file).toMatchObject({ app: 'kaleido', version: 1, categories: journal.categories });
    expect(file.logs.map(({ date }) => date)).toEqual(['2026-12-13', '2026-12-14', '2026-12-14']);
    expect(file.dayNotes).toEqual(journal.dayNotes);
  });
});
