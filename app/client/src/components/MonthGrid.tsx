import type { CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { dayLabel, monthGrid, monthLabel, scoreColor, weekdayNames, type Log } from '../journal';
import { sparklePath } from './whimsy/Sparkles';

interface Props {
  month: string;
  categoryId: string;
  // The category's logs; undefined while the month loads.
  logs: Log[] | undefined;
  // Dates with the category's note or a day note.
  notes: ReadonlySet<string>;
  today: string;
  // The category's default date: later days cannot be logged yet.
  lastDate: string;
  selected: string | undefined;
  onSelect: (date: string) => void;
  blooming: boolean;
  // The day whose pearl is still on its way.
  awaiting?: string | undefined;
  // The month change being shown: this grid turns away, or it turns in.
  turn: { to: 'next' | 'previous'; phase: 'out' | 'in' } | undefined;
}

export default function MonthGrid({
  month,
  categoryId,
  logs,
  notes,
  today,
  lastDate,
  selected,
  onSelect,
  blooming,
  awaiting,
  turn,
}: Props) {
  const { t, i18n } = useTranslation();
  const byDate = new Map(logs?.map((log) => [log.date, log]));
  const cells = monthGrid(month);
  const middleRow = (Math.ceil(cells.length / 7) - 1) / 2;
  const classes = ['month-days'];
  if (!logs) classes.push('is-loading');
  if (blooming) classes.push('is-blooming');
  if (turn) classes.push(`is-turning-${turn.phase}`, `to-${turn.to}`);
  return (
    <div className="month-grid">
      <div className="month-weekdays" aria-hidden="true">
        {weekdayNames(i18n.language).map((name) => (
          <span key={name}>{name}</span>
        ))}
      </div>
      <div
        className={classes.join(' ')}
        role="group"
        aria-label={monthLabel(month, i18n.language)}
        aria-busy={!logs}
        inert={turn?.phase === 'out'}
      >
        {cells.map((date, index) => {
          if (date === null) return <span key={`blank-${String(index)}`} />;
          const log = byDate.get(date);
          const status = log ? log.statusName : t('calendar.notLogged');
          const label = `${dayLabel(date, today, i18n.language)}, ${status}`;
          const row = Math.floor(index / 7);
          const column = index % 7;
          return (
            <button
              key={date}
              type="button"
              className={
                log ? `month-day is-logged${date === awaiting ? ' is-awaiting' : ''}` : 'month-day'
              }
              data-date={date}
              // A log after the default date only exists when attribution changed; keep it visible.
              disabled={date > lastDate && !log}
              aria-label={notes.has(date) ? `${label}, ${t('calendar.hasNote')}` : label}
              aria-pressed={date === selected}
              aria-current={date === today ? 'date' : undefined}
              onClick={() => {
                onSelect(date);
              }}
            >
              <span className="month-circle">
                {log && (
                  <span
                    // A new bead per category, so a category change during a bloom starts it again.
                    key={categoryId}
                    className="month-bead"
                    style={
                      {
                        '--swatch': scoreColor(log.score),
                        // The bloom spreads from the middle, the glint from the top left.
                        '--bloom': `${String(Math.round(Math.hypot(column - 3, row - middleRow) * 100))}ms`,
                        '--glint': `${String((row + column) * 80)}ms`,
                      } as CSSProperties
                    }
                  />
                )}
                <span className="month-number">{Number(date.slice(8))}</span>
                {notes.has(date) && (
                  <svg className="month-star" viewBox="0 0 24 24" aria-hidden="true">
                    <path d={sparklePath} fill="currentColor" />
                  </svg>
                )}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
