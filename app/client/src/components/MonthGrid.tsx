import type { CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { dayLabel, monthGrid, monthLabel, scoreColor, weekdayNames, type Log } from '../journal';

interface Props {
  month: string;
  // The category's logs; undefined while the month loads.
  logs: Log[] | undefined;
  today: string;
  // The category's default date: later days cannot be logged yet.
  lastDate: string;
  selected: string | undefined;
  onSelect: (date: string) => void;
}

export default function MonthGrid({ month, logs, today, lastDate, selected, onSelect }: Props) {
  const { t, i18n } = useTranslation();
  const byDate = new Map(logs?.map((log) => [log.date, log]));
  return (
    <div className="month-grid">
      <div className="month-weekdays" aria-hidden="true">
        {weekdayNames(i18n.language).map((name) => (
          <span key={name}>{name}</span>
        ))}
      </div>
      <div
        className={logs ? 'month-days' : 'month-days is-loading'}
        role="group"
        aria-label={monthLabel(month, i18n.language)}
        aria-busy={!logs}
      >
        {monthGrid(month).map((date, index) => {
          if (date === null) return <span key={`blank-${String(index)}`} />;
          const log = byDate.get(date);
          const status = log ? log.statusName : t('calendar.notLogged');
          return (
            <button
              key={date}
              type="button"
              className={log ? 'month-day is-logged' : 'month-day'}
              // A log after the default date only exists when attribution changed; keep it visible.
              disabled={date > lastDate && !log}
              aria-label={`${dayLabel(date, today, i18n.language)}, ${status}`}
              aria-pressed={date === selected}
              aria-current={date === today ? 'date' : undefined}
              style={log ? ({ '--swatch': scoreColor(log.score) } as CSSProperties) : undefined}
              onClick={() => {
                onSelect(date);
              }}
            >
              {Number(date.slice(8))}
            </button>
          );
        })}
      </div>
    </div>
  );
}
