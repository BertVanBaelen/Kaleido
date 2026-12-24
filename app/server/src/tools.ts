// What a model may look up in one person's journal. Kaleido counts and judges, the model only words it.
// The model makes up the arguments, so they are checked here.
import type { DatabaseSync } from 'node:sqlite';
import { addDays, defaultDate, type Attribution } from './dates.js';
import { band, insightDays, links, type Band, type Entry, type Link } from './insights.js';
import { userToday } from './journal.js';

export type Language = 'nl' | 'en';
export interface ToolResult {
  text: string;
  isError?: boolean;
}

interface Category {
  id: string;
  name: string;
  attribution: Attribution;
}
interface Row extends Entry {
  statusName: string;
  note: string | null;
}

// Home AI replaces a result over 16 KiB with "ask for less".
const sizeLimit = 15_000;
const noteLimit = 150;
const maxDays = 31;

interface Words {
  bands: Record<Band, string>;
  intro: (from: string, to: string) => string;
  nightBefore: string;
  nightAfter: string;
  eachNight: string;
  note: string;
  dayNote: string;
  day: string;
  empty: string;
  emptyDay: string;
  times: (count: number) => string;
  badDays: string;
  newestBadDays: (count: number) => string;
  notes: string;
  cut: string;
  linksTitle: string;
  noLinks: string;
  tooFew: string;
  link: (name: string, link: Link<Category>) => string;
}

const words: Record<Language, Words> = {
  nl: {
    bands: { good: 'goed', fair: 'matig', bad: 'slecht' },
    intro: (from, to) =>
      `Dagboek van ${from} tot en met ${to}. Elke status is goed, matig of slecht.`,
    nightBefore: 'nacht ervoor',
    nightAfter: 'nacht erna',
    eachNight: 'de nacht vóór elke dag',
    note: 'Notitie',
    dayNote: 'Dagnotitie',
    day: 'dag',
    empty: 'niets ingevuld',
    emptyDay: 'niets ingevuld in de huidige categorieën',
    times: (count) => `${String(count)} keer`,
    badDays: 'Slechte dagen, nieuwste eerst',
    newestBadDays: (count) => `De ${String(count)} nieuwste slechte dagen`,
    notes: 'Notities, nieuwste eerst',
    cut: '(Het oudste is weggelaten.)',
    linksTitle:
      'Verbanden in de laatste 26 weken. Dit zijn dingen die samengaan, geen bewijs van oorzaak.',
    noLinks: 'Geen duidelijk verband tussen de categorieën in de laatste 26 weken.',
    tooFew: 'Nog te weinig ingevulde dagen om verbanden tussen categorieën te berekenen.',
    link: (name, { other, when, afterBad: bad, afterGood: good }) => {
      const first = `${String(bad.bad)} van ${String(bad.total)} keer`;
      const second = `${String(good.bad)} van ${String(good.total)} keer`;
      if (when === 'nightBefore') {
        return `${name} was slecht in ${first} na een slechte nacht bij ${other.name}, en in ${second} na een goede.`;
      }
      if (when === 'dayBefore') {
        return `${name} was slecht in ${first} als ${other.name} de dag ervoor slecht was, en in ${second} als die goed was.`;
      }
      return `De nacht bij ${name} was slecht in ${first} na een dag waarop ${other.name} slecht was, en in ${second} na een goede dag.`;
    },
  },
  en: {
    bands: { good: 'good', fair: 'fair', bad: 'bad' },
    intro: (from, to) => `Journal from ${from} up to ${to}. Every status is good, fair or bad.`,
    nightBefore: 'night before',
    nightAfter: 'night after',
    eachNight: 'the night before each day',
    note: 'Note',
    dayNote: 'Day note',
    day: 'day',
    empty: 'nothing logged',
    emptyDay: 'nothing logged in the current categories',
    times: (count) => (count === 1 ? 'once' : `${String(count)} times`),
    badDays: 'Bad days, newest first',
    newestBadDays: (count) => `The ${String(count)} newest bad days`,
    notes: 'Notes, newest first',
    cut: '(The oldest part was left out.)',
    linksTitle: 'Links over the last 26 weeks. These go together; that is no proof of a cause.',
    noLinks: 'No clear link between the categories over the last 26 weeks.',
    tooFew: 'Too few logged days to work out links between categories.',
    link: (name, { other, when, afterBad: bad, afterGood: good }) => {
      const first = `${String(bad.bad)} of ${String(bad.total)} times`;
      const second = `${String(good.bad)} of ${String(good.total)} times`;
      if (when === 'nightBefore') {
        return `${name} was bad ${first} after a bad night in ${other.name}, and ${second} after a good one.`;
      }
      if (when === 'dayBefore') {
        return `${name} was bad ${first} when ${other.name} was bad the day before, and ${second} when it was good.`;
      }
      return `The night in ${name} was bad ${first} after a day on which ${other.name} was bad, and ${second} after a good day.`;
    },
  },
};

const categoriesOf = (db: DatabaseSync, userId: number) =>
  db
    .prepare(
      'SELECT id, name, attribution FROM category WHERE user_id = ? AND archived_at IS NULL ORDER BY position',
    )
    .all(userId) as unknown as Category[];

const logsOf = (db: DatabaseSync, userId: number, from: string, to: string) =>
  db
    .prepare(
      `SELECT category_id AS categoryId, date, status_name AS statusName, score, note FROM log
       WHERE user_id = ? AND deleted_at IS NULL AND date BETWEEN ? AND ?`,
    )
    .all(userId, from, to) as unknown as Row[];

// Notes are the person's own words: on one line, so that one cannot pose as more than a note.
const short = (note: string) => {
  const line = note.replace(/\s+/g, ' ').trim();
  return line.length > noteLimit ? `${line.slice(0, noteLimit)}…` : line;
};

// As many lines as fit, in the order given: what matters most comes first.
function fit(lines: string[], cut: string): string {
  let text = '';
  for (const line of lines) {
    if (Buffer.byteLength(`${text}${line}\n${cut}`) > sizeLimit) return `${text}${cut}`;
    text += `${line}\n`;
  }
  return text.trimEnd();
}

const isDate = (value: unknown): value is string =>
  typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && addDays(value, 0) === value;

const weekdayOf = (date: string, language: Language) =>
  new Intl.DateTimeFormat(language, { weekday: 'long', timeZone: 'UTC' }).format(
    new Date(`${date}T00:00:00Z`),
  );

const refused = (text: string): ToolResult => ({ text, isError: true });

export function journalDays(
  db: DatabaseSync,
  userId: number,
  { from, to }: Record<string, unknown>,
  language: Language,
  now: number,
): ToolResult {
  const today = userToday(db, userId, now);
  if (!isDate(from) || !isDate(to)) return refused('Give from and to as YYYY-MM-DD.');
  if (from > to) return refused('from must not be after to.');
  if (from > today) return refused(`There is nothing after today, ${today}.`);
  if (to > addDays(from, maxDays - 1)) return refused(`Ask for at most ${String(maxDays)} days.`);
  const last = to > today ? today : to;
  // Newest first, so that the oldest days are the ones that do not fit.
  const days: string[] = [];
  for (let date = last; date >= from; date = addDays(date, -1)) days.push(date);

  const word = words[language];
  const categories = categoriesOf(db, userId);
  const logs = new Map(
    logsOf(db, userId, addDays(from, -1), last).map((log) => [
      `${log.categoryId} ${log.date}`,
      log,
    ]),
  );
  const dayNotes = new Map(
    (
      db
        .prepare(
          "SELECT date, note FROM day_note WHERE user_id = ? AND date BETWEEN ? AND ? AND note <> ''",
        )
        .all(userId, from, last) as { date: string; note: string }[]
    ).map(({ date, note }) => [date, note]),
  );
  const status = (log: Row) => `${log.statusName} (${word.bands[band(log.score)]})`;
  const lines = [word.intro(from, last)];

  if (days.length <= 7) {
    for (const date of days) {
      lines.push(`${weekdayOf(date, language)} ${date}:`);
      const before = lines.length;
      for (const { id, name, attribution } of categories) {
        const add = (label: string, log: Row | undefined, note: boolean) => {
          if (log === undefined) return;
          const text = note && log.note ? `. ${word.note}: ${short(log.note)}` : '';
          lines.push(`- ${label}: ${status(log)}${text}`);
        };
        if (attribution === 'today') {
          add(name, logs.get(`${id} ${date}`), true);
          continue;
        }
        // A night is stored on the day it starts. Its note is given once, so it cannot count twice.
        add(`${name}, ${word.nightBefore}`, logs.get(`${id} ${addDays(date, -1)}`), true);
        add(`${name}, ${word.nightAfter}`, logs.get(`${id} ${date}`), date === last);
      }
      const note = dayNotes.get(date);
      if (note !== undefined) lines.push(`- ${word.dayNote}: ${short(note)}`);
      if (lines.length === before) lines.push(`- ${word.emptyDay}`);
    }
    return { text: fit(lines, word.cut) };
  }

  const notes: { date: string; line: string }[] = [];
  for (const { id, name, attribution } of categories) {
    const night = attribution === 'yesterday';
    // Each entry under the day it says something about: a night under the day that follows it.
    const entries = days.flatMap((date) => {
      const log = logs.get(`${id} ${night ? addDays(date, -1) : date}`);
      return log ? [{ date, log }] : [];
    });
    lines.push(night ? `${name} (${word.eachNight}):` : `${name}:`);
    if (entries.length === 0) lines.push(`- ${word.empty}`);
    const counts = new Map<string, number>();
    for (const { log } of entries) counts.set(status(log), (counts.get(status(log)) ?? 0) + 1);
    for (const [label, count] of counts) lines.push(`- ${label}: ${word.times(count)}`);
    const bad = entries.filter(({ log }) => band(log.score) === 'bad');
    if (bad.length > 0) {
      const newest = bad.slice(0, 7);
      const label = bad.length > newest.length ? word.newestBadDays(newest.length) : word.badDays;
      lines.push(`- ${label}: ${newest.map(({ date }) => date).join(', ')}`);
    }
    const label = night ? `${word.nightBefore}, ${name}` : name;
    for (const { date, log } of entries) {
      if (log.note) {
        notes.push({ date, line: `- ${date}, ${label} (${status(log)}): ${short(log.note)}` });
      }
    }
  }
  for (const [date, note] of dayNotes) {
    notes.push({ date, line: `- ${date}, ${word.day}: ${short(note)}` });
  }
  if (notes.length > 0) {
    notes.sort((a, b) => b.date.localeCompare(a.date));
    lines.push(`${word.notes}:`, ...notes.map(({ line }) => line));
  }
  return { text: fit(lines, word.cut) };
}

export function journalLinks(
  db: DatabaseSync,
  userId: number,
  { category }: Record<string, unknown>,
  language: Language,
  now: number,
): ToolResult {
  const word = words[language];
  const categories = categoriesOf(db, userId);
  const asked =
    typeof category === 'string' && category.trim() !== ''
      ? categories.filter(
          ({ name }) => name.toLocaleLowerCase() === category.trim().toLocaleLowerCase(),
        )
      : categories;
  if (asked.length === 0 && categories.length > 0) {
    const names = categories.map(({ name }) => name).join(', ');
    return refused(`There is no category with that name. The categories are: ${names}.`);
  }
  const today = userToday(db, userId, now);
  const logs = logsOf(db, userId, addDays(today, -insightDays - 2), today);
  let enough = false;
  const lines: string[] = [];
  const wanted = new Set(asked.map(({ id }) => id));
  for (const one of categories) {
    // A named category counts on both sides: what goes before it, and what it goes before.
    const others = categories.filter(
      ({ id }) => id !== one.id && (wanted.has(one.id) || wanted.has(id)),
    );
    const result = links(logs, one, others, defaultDate(one.attribution, today));
    enough ||= result.enough;
    for (const link of result.found) lines.push(`- ${word.link(one.name, link)}`);
  }
  if (lines.length === 0) return { text: enough ? word.noLinks : word.tooFew };
  return { text: fit([word.linksTitle, ...lines], word.cut) };
}
