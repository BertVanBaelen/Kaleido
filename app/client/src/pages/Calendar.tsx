import {
  IonButton,
  IonContent,
  IonFooter,
  IonIcon,
  IonLabel,
  IonPage,
  IonSegment,
  IonSegmentButton,
  IonSpinner,
  useIonViewWillEnter,
} from '@ionic/react';
import { chevronBackOutline, chevronForwardOutline } from 'ionicons/icons';
import { useRef, useState, type CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { errorKey } from '../api';
import AppHeader from '../components/AppHeader';
import MonthGrid from '../components/MonthGrid';
import {
  addDays,
  addMonths,
  dayLabel,
  loadDays,
  loadJournal,
  monthLabel,
  monthSelection,
  monthSummary,
  scoreColor,
  type Days,
  type Journal,
} from '../journal';
import FirstRun from './FirstRun';

export default function Calendar() {
  const { t, i18n } = useTranslation();
  const [journal, setJournal] = useState<Journal>();
  const [categoryId, setCategoryId] = useState('');
  const [month, setMonth] = useState('');
  const [loaded, setLoaded] = useState<{ month: string; days: Days }>();
  const [selected, setSelected] = useState<string>();
  const [loadError, setLoadError] = useState<string>();
  const requests = useRef(0);
  // Read by the view-enter handler, which keeps its first closure.
  const view = useRef({ categoryId, month, selected });
  view.current = { categoryId, month, selected };

  const fetchMonth = (next: string) => {
    const request = ++requests.current;
    loadDays(`${next}-01`, addDays(`${addMonths(next, 1)}-01`, -1)).then(
      (days) => {
        if (request === requests.current) setLoaded({ month: next, days });
      },
      (failure: unknown) => {
        if (request === requests.current) setLoadError(errorKey(failure));
      },
    );
  };

  const load = () => {
    const current = view.current;
    setLoadError(undefined);
    loadJournal().then(
      (journalLoaded) => {
        setJournal(journalLoaded);
        const { categories } = journalLoaded;
        const category =
          categories.find((candidate) => candidate.id === current.categoryId) ??
          categories.find((candidate) => !candidate.archived) ??
          categories[0];
        if (!category) return;
        const next = current.month || category.defaultDate.slice(0, 7);
        setCategoryId(category.id);
        setMonth(next);
        setSelected(monthSelection(next, category.defaultDate, current.selected));
        fetchMonth(next);
      },
      (failure: unknown) => {
        setLoadError(errorKey(failure));
      },
    );
  };

  // Logs may have changed on the Log tab, so every visit reloads the shown month.
  useIonViewWillEnter(load);

  const category = journal?.categories.find((candidate) => candidate.id === categoryId);

  const showMonth = (next: string) => {
    if (!category) return;
    setMonth(next);
    setSelected(monthSelection(next, category.defaultDate));
    setLoadError(undefined);
    fetchMonth(next);
  };

  const pick = (id: string) => {
    const next = journal?.categories.find((candidate) => candidate.id === id);
    if (!next) return;
    setCategoryId(id);
    setSelected(monthSelection(month, next.defaultDate, selected));
  };

  const days = loaded?.month === month ? loaded.days : undefined;
  const logs = days?.logs.filter((log) => log.categoryId === categoryId);
  const log = logs?.find((candidate) => candidate.date === selected);
  const dayNote = days?.dayNotes.find((note) => note.date === selected)?.note;
  const summary = monthSummary(logs ?? []);
  const label = month ? monthLabel(month, i18n.language) : '';
  // Archived categories stay here, after the active ones, so their history remains visible.
  const segmentCategories = journal
    ? [
        ...journal.categories.filter((candidate) => !candidate.archived),
        ...journal.categories.filter((candidate) => candidate.archived),
      ]
    : [];
  const relative =
    selected === journal?.today
      ? t('log.today')
      : selected && journal && selected === addDays(journal.today, -1)
        ? t('log.yesterday')
        : undefined;
  const dateText = selected && journal ? dayLabel(selected, journal.today, i18n.language) : '';
  const action = category?.archived ? 'calendar.view' : log ? 'calendar.edit' : 'calendar.log';

  return (
    <IonPage className="app-page">
      <AppHeader />
      <IonContent className={category ? 'app-content' : 'app-content tab-content'}>
        <main className="page-shell calendar-shell">
          {journal?.categories.length === 0 ? (
            <FirstRun onCreated={load} />
          ) : (
            <>
              <div>
                <h1 className="page-title">{category ? category.name : t('tabs.calendar')}</h1>
                {category && (
                  <p className="page-subtitle">
                    {category.archived && `${t('categories.archived')} · `}
                    {logs ? `${label} · ${t('calendar.logged', { count: logs.length })}` : label}
                  </p>
                )}
              </div>
              {journal === undefined && loadError === undefined && (
                <IonSpinner className="page-spinner" />
              )}
              {loadError && (
                <div className="form-error" role="alert">
                  <p>{t('calendar.loadFailed')}</p>
                  <IonButton fill="clear" onClick={load}>
                    {t('actions.retry')}
                  </IonButton>
                </div>
              )}
              {category && journal && (
                <>
                  <section className="month-card">
                    <MonthGrid
                      month={month}
                      logs={logs}
                      today={journal.today}
                      lastDate={category.defaultDate}
                      selected={selected}
                      onSelect={setSelected}
                    />
                  </section>
                  {logs && (
                    <section className="month-card month-summary">
                      {summary.length === 0 ? (
                        <p className="form-hint">{t('calendar.nothingLogged')}</p>
                      ) : (
                        <>
                          <div className="summary-bar" aria-hidden="true">
                            {summary.map(({ word, count, score }) => (
                              <span
                                key={word}
                                style={
                                  {
                                    flexGrow: count,
                                    '--swatch': scoreColor(score),
                                  } as CSSProperties
                                }
                              />
                            ))}
                          </div>
                          <ul className="summary-legend">
                            {summary.map(({ word, count, score }) => (
                              <li
                                key={word}
                                style={{ '--swatch': scoreColor(score) } as CSSProperties}
                              >
                                {t(`score.${word}`)} · {count}
                              </li>
                            ))}
                          </ul>
                        </>
                      )}
                    </section>
                  )}
                </>
              )}
            </>
          )}
        </main>
      </IonContent>
      {category && journal && (
        <IonFooter className="dock-footer">
          <div className="dock">
            <IonSegment
              className="pill-segment"
              aria-label={t('tabs.categories')}
              value={categoryId}
              scrollable={segmentCategories.length > 3}
              onIonChange={(event) => {
                pick(String(event.detail.value));
              }}
            >
              {segmentCategories.map((candidate) => (
                <IonSegmentButton key={candidate.id} value={candidate.id}>
                  <IonLabel>{candidate.name}</IonLabel>
                </IonSegmentButton>
              ))}
            </IonSegment>
            {selected && (
              <div className="calendar-day">
                <div className="calendar-day-text">
                  <p className="calendar-day-date">
                    {relative ? `${relative} · ${dateText}` : dateText}
                  </p>
                  {log ? (
                    <span className="score-chip" style={{ background: scoreColor(log.score) }}>
                      {log.statusName}
                    </span>
                  ) : (
                    days && <span className="calendar-day-empty">{t('calendar.notLogged')}</span>
                  )}
                  {log?.note && (
                    <p className="calendar-note">
                      <span>{category.name}</span>
                      {log.note}
                    </p>
                  )}
                  {dayNote && (
                    <p className="calendar-note">
                      <span>{t('calendar.dayNote')}</span>
                      {dayNote}
                    </p>
                  )}
                </div>
                {selected <= category.defaultDate && (
                  <IonButton routerLink={`/log?category=${category.id}&date=${selected}`}>
                    {t(action)}
                  </IonButton>
                )}
              </div>
            )}
            <div className="month-nav">
              <IonButton
                fill="clear"
                aria-label={t('calendar.previous')}
                onClick={() => {
                  showMonth(addMonths(month, -1));
                }}
              >
                <IonIcon slot="icon-only" icon={chevronBackOutline} aria-hidden="true" />
              </IonButton>
              <h2 aria-live="polite">{label}</h2>
              <IonButton
                fill="clear"
                aria-label={t('calendar.next')}
                disabled={month >= journal.today.slice(0, 7)}
                onClick={() => {
                  showMonth(addMonths(month, 1));
                }}
              >
                <IonIcon slot="icon-only" icon={chevronForwardOutline} aria-hidden="true" />
              </IonButton>
            </div>
          </div>
        </IonFooter>
      )}
    </IonPage>
  );
}
