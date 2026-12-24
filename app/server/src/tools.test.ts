import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { addDays } from './dates.js';
import { adminId } from './db.js';
import { seedCategory, signedInApp } from './testApp.js';
import { journalDays, journalLinks } from './tools.js';

const now = Date.parse('2026-12-23T12:00:00Z');
const sleep = { Goed: 0, Onrustig: 50, 'Te kort': 90 };
const sport = { Getraind: 0, Rustdag: 50, 'Niet bewogen': 90 };

async function journal() {
  const app = signedInApp(now);
  const night = await seedCategory(app.request, 'Slaap', 'yesterday', sleep);
  const workout = await seedCategory(app.request, 'Sporten', 'today', sport);
  const days = (from: string, to: string) => journalDays(app.db, adminId, { from, to }, 'nl', now);
  const linked = (args: Record<string, unknown> = {}) =>
    journalLinks(app.db, adminId, args, 'nl', now);
  return { ...app, night, workout, days, linked };
}

describe('journal_days', () => {
  it('puts the night before a day next to it, not the night after', async () => {
    const { night, workout, days, request } = await journal();
    await night('2026-12-20', 'Te kort', 'laat gewerkt');
    await night('2026-12-21', 'Goed');
    await workout('2026-12-21', 'Niet bewogen', 'geen zin');
    await request('PUT', '/api/days/2026-12-21', {
      id: randomUUID(),
      dayNote: { base: null, value: 'hoofdpijn\nen:  moe' },
    });

    const { text } = days('2026-12-21', '2026-12-21');
    expect(text).toContain(
      [
        'maandag 2026-12-21:',
        '- Slaap, nacht ervoor: Te kort (slecht). Notitie: laat gewerkt',
        '- Slaap, nacht erna: Goed (goed)',
        '- Sporten: Niet bewogen (slecht). Notitie: geen zin',
        '- Dagnotitie: hoofdpijn en: moe',
      ].join('\n'),
    );
  });

  it('gives a note of a night once, and says which days are empty', async () => {
    const { night, days } = await journal();
    await night('2026-12-20', 'Goed', 'vroeg in bed');

    const { text } = days('2026-12-20', '2026-12-22');
    expect(text.match(/vroeg in bed/g)).toHaveLength(1);
    expect(text).toContain('dinsdag 2026-12-22:\n- niets ingevuld in de huidige categorieën');
  });

  it('counts a longer period, with each night under the day that follows it', async () => {
    const { night, workout, days } = await journal();
    await night('2026-12-09', 'Te kort', 'piekeren');
    await workout('2026-12-10', 'Niet bewogen', 'regen');
    await workout('2026-12-11', 'Getraind');

    const { text } = days('2026-12-01', '2026-12-23');
    expect(text).toContain(
      'Slaap (de nacht vóór elke dag):\n- Te kort (slecht): 1 keer\n- Slechte dagen, nieuwste eerst: 2026-12-10',
    );
    expect(text).toContain('- Getraind (goed): 1 keer');
    expect(text).toContain('- 2026-12-10, nacht ervoor, Slaap (Te kort (slecht)): piekeren');
    expect(text).toContain('- 2026-12-10, Sporten (Niet bewogen (slecht)): regen');
  });

  it('says so when it names only the newest bad days', async () => {
    const { workout, days } = await journal();
    for (let day = 1; day <= 8; day++) await workout(`2026-12-0${String(day)}`, 'Niet bewogen');

    expect(days('2026-12-01', '2026-12-23').text).toContain(
      '- De 7 nieuwste slechte dagen: 2026-12-08, 2026-12-07,',
    );
  });

  it('stays small enough for Home AI and says what it left out', async () => {
    const { workout, days, request } = await journal();
    const food = await seedCategory(request, 'Eten', 'today', { Gezond: 0 });
    const work = await seedCategory(request, 'Werk', 'today', { Druk: 90 });
    for (let day = 0; day < 31; day++) {
      const date = addDays('2026-11-23', day);
      const note = `${String(day)} ${'é'.repeat(900)}`;
      await workout(date, 'Niet bewogen', note);
      await food(date, 'Gezond', note);
      await work(date, 'Druk', note);
    }

    const { text } = days('2026-11-23', '2026-12-23');
    expect(Buffer.byteLength(text)).toBeLessThanOrEqual(15_000);
    expect(text).toContain('- Niet bewogen (slecht): 31 keer');
    expect(text).toContain('(Het oudste is weggelaten.)');
    // The newest note is kept, the oldest is not.
    expect(text).toContain('2026-12-23, Sporten');
    expect(text).not.toContain('2026-11-23, Sporten');
  });

  it('refuses arguments it cannot use', async () => {
    const { days } = await journal();
    for (const [from, to] of [
      ['2026-12-1', '2026-12-23'],
      ['2026-13-01', '2026-13-02'],
      ['2026-12-23', '2026-12-01'],
      ['2026-12-24', '2026-12-30'],
      ['2026-11-01', '2026-12-23'],
    ] as const) {
      expect(days(from, to).isError, `${from} ${to}`).toBe(true);
    }
  });

  it('never reads another journal, and leaves out archived categories', async () => {
    const { db, workout, days, otherUser } = await journal();
    const theirs = await seedCategory(otherUser(), 'Geheim', 'today', { Ja: 0 });
    await theirs('2026-12-22', 'Ja', 'van iemand anders');
    await workout('2026-12-22', 'Getraind');

    expect(days('2026-12-22', '2026-12-22').text).not.toMatch(/Geheim|iemand anders/);

    db.prepare('UPDATE category SET archived_at = 1 WHERE user_id = ? AND name = ?').run(
      adminId,
      'Sporten',
    );
    expect(days('2026-12-22', '2026-12-22').text).not.toContain('Getraind');
  });
});

describe('journal_links', () => {
  it('reports the link the Insights page shows', async () => {
    const { night, workout, linked } = await journal();
    // Forty days: after a short night always missed, after a good one always trained.
    for (let day = 0; day < 40; day++) {
      const date = addDays('2026-11-01', day);
      const bad = day % 2 === 0;
      await night(addDays(date, -1), bad ? 'Te kort' : 'Goed');
      await workout(date, bad ? 'Niet bewogen' : 'Getraind');
    }

    // Asked about either side of the link.
    for (const category of ['sporten', 'Slaap']) {
      expect(linked({ category }).text).toContain(
        '- Sporten was slecht in 20 van 20 keer na een slechte nacht bij Slaap, en in 0 van 20 keer na een goede.',
      );
    }
  });

  it('says when there is too little to tell, and names the categories', async () => {
    const { linked } = await journal();
    expect(linked().text).toBe(
      'Nog te weinig ingevulde dagen om verbanden tussen categorieën te berekenen.',
    );
    const unknown = linked({ category: 'Weer' });
    expect(unknown.isError).toBe(true);
    expect(unknown.text).toContain('Slaap, Sporten');
  });
});
