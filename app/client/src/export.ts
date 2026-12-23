import type { Attribution, DayNote, Log, Reminder, Status } from './journal';

export interface FullJournal {
  timeZone: string | null;
  smartReminders: boolean;
  categories: {
    id: string;
    name: string;
    prompt: string;
    attribution: Attribution;
    archived: boolean;
    reminder: Reminder | null;
    statuses: Status[];
  }[];
  logs: Log[];
  dayNotes: DayNote[];
}

const byDate = (a: { date: string }, b: { date: string }) => a.date.localeCompare(b.date);

// Everything, exactly as it is stored. Raise `version` when a field changes its meaning.
export const toJson = (journal: FullJournal, now: Date): string =>
  JSON.stringify(
    {
      app: 'kaleido',
      version: 1,
      exportedAt: now.toISOString(),
      ...journal,
      logs: journal.logs.toSorted(byDate),
      dayNotes: journal.dayNotes.toSorted(byDate),
    },
    null,
    2,
  );

// Excel would run text that starts like a formula, and shows a note like "- slept badly" as an error.
const cell = (value: string | number) => {
  const text =
    typeof value === 'string' && /^[=+\-@\t\r]/.test(value) ? `'${value}` : String(value);
  return /[",;\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
};

// One row per log and per day note. The byte order mark tells Excel that it is UTF-8.
export function toCsv(
  { categories, logs, dayNotes }: FullJournal,
  { separator, header, dayNote }: { separator: string; header: string[]; dayNote: string },
): string {
  const order = new Map(categories.map(({ id }, index) => [id, index]));
  const names = new Map(categories.map(({ id, name }) => [id, name]));
  const rows = [
    ...logs
      .toSorted((a, b) => (order.get(a.categoryId) ?? 0) - (order.get(b.categoryId) ?? 0))
      .map(({ date, categoryId, statusName, score, note }) => ({
        date,
        cells: [names.get(categoryId) ?? '', statusName, score, note ?? ''],
      })),
    ...dayNotes.map(({ date, note }) => ({ date, cells: [dayNote, '', '', note] })),
  ].toSorted(byDate);
  const lines = [header, ...rows.map(({ date, cells }) => [date, ...cells])];
  return `\uFEFF${lines.map((line) => line.map(cell).join(separator)).join('\r\n')}\r\n`;
}

// Call it right in a tap: iOS only then opens its share sheet, the way to save from an installed app.
export async function saveFile(file: File): Promise<void> {
  if ('standalone' in navigator && navigator.canShare({ files: [file] })) {
    await navigator.share({ files: [file] });
    return;
  }
  const link = document.createElement('a');
  link.href = URL.createObjectURL(file);
  link.download = file.name;
  link.click();
  setTimeout(() => {
    URL.revokeObjectURL(link.href);
  }, 60_000);
}
