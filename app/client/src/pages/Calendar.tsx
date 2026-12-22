import {
  IonButton,
  IonContent,
  IonIcon,
  IonLabel,
  IonPage,
  IonSegment,
  IonSegmentButton,
  IonSpinner,
  useIonViewDidLeave,
  useIonViewWillEnter,
} from '@ionic/react';
import { chevronBackOutline, chevronForwardOutline } from 'ionicons/icons';
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { errorKey } from '../api';
import AppHeader from '../components/AppHeader';
import MonthGrid from '../components/MonthGrid';
import SeasonSky from '../components/whimsy/SeasonSky';
import {
  addDays,
  addMonths,
  dayLabel,
  loadDays,
  loadJournal,
  monthLabel,
  monthName,
  monthSelection,
  monthSummary,
  scoreColor,
  type Days,
  type Journal,
  type Log,
} from '../journal';
import { particles, seasonOf } from '../season';
import { useEntrance } from '../useEntrance';
import FirstRun from './FirstRun';

// The grid of a month that is turning away.
interface Leaving {
  month: string;
  logs: Log[] | undefined;
  notes: ReadonlySet<string>;
  selected: string | undefined;
}

// As long as the animations in motion.css.
const turnOutMs = 180;
const turnInMs = 450;
const bloomMs = 2900;

export default function Calendar() {
  const { t, i18n } = useTranslation();
  const [journal, setJournal] = useState<Journal>();
  const [categoryId, setCategoryId] = useState('');
  const [month, setMonth] = useState('');
  const [loaded, setLoaded] = useState<{ month: string; days: Days }>();
  const [selected, setSelected] = useState<string>();
  const [loadError, setLoadError] = useState<string>();
  // A month change: the old grid turns away while `leaving` is set, then the new one turns in.
  const [turn, setTurn] = useState<{ to: 'next' | 'previous'; leaving?: Leaving }>();
  // The view whose bloom has played; the shown view blooms while it is another one.
  const [bloomed, setBloomed] = useState<string>();
  const entrance = useEntrance();
  const requests = useRef(0);
  const content = useRef<HTMLIonContentElement>(null);
  const arrows = useRef<HTMLDivElement>(null);
  const arrowsTop = useRef<number>(undefined);

  // On short screens the dock scrolls with the page, and a month change alters the height above it.
  // Called right before such a change, so the next tap still lands on the arrow and not on Log.
  const holdArrows = () => {
    const box = arrows.current?.getBoundingClientRect();
    if (box?.height && box.top < window.innerHeight && box.bottom > 0) arrowsTop.current = box.top;
  };

  // After every render, and before it is painted: scrolls the held arrows back to their place.
  useLayoutEffect(() => {
    const top = arrowsTop.current;
    arrowsTop.current = undefined;
    if (top === undefined || !arrows.current) return;
    const moved = arrows.current.getBoundingClientRect().top - top;
    if (moved !== 0) void content.current?.scrollByPoint(0, moved, 0);
  });

  const category = journal?.categories.find((candidate) => candidate.id === categoryId);
  const days = loaded?.month === month ? loaded.days : undefined;
  const logs = days?.logs.filter((log) => log.categoryId === categoryId);
  const leaving = turn?.leaving;
  // Undefined until there is something to bloom. A quiet reload keeps the same value.
  const bloom = logs && !leaving ? `${categoryId} ${month}` : undefined;

  // Read by the view handlers, which keep their first closure, and by the turn's timer.
  const view = useRef({ categoryId, month, selected, bloom });
  view.current = { categoryId, month, selected, bloom };

  useEffect(() => {
    if (!turn) return;
    const from = turn.leaving?.month;
    const timer = setTimeout(
      () => {
        holdArrows();
        // Quick taps may have moved on, or back, since the turn began.
        setTurn(from ? { to: view.current.month > from ? 'next' : 'previous' } : undefined);
      },
      from ? turnOutMs : turnInMs,
    );
    return () => {
      clearTimeout(timer);
    };
  }, [turn]);

  useEffect(() => {
    if (!bloom) return;
    const timer = setTimeout(() => {
      setBloomed(bloom);
    }, bloomMs);
    return () => {
      clearTimeout(timer);
      setBloomed(undefined);
    };
  }, [bloom]);

  // Ionic hides the page, which would restart what is still playing when it shows again.
  useIonViewDidLeave(() => {
    setTurn(undefined);
    setBloomed(view.current.bloom);
  });

  const fetchMonth = (next: string) => {
    const request = ++requests.current;
    loadDays(`${next}-01`, addDays(`${addMonths(next, 1)}-01`, -1)).then(
      (days) => {
        if (request !== requests.current) return;
        holdArrows();
        setLoaded({ month: next, days });
      },
      (failure: unknown) => {
        if (request !== requests.current) return;
        holdArrows();
        setLoadError(errorKey(failure));
      },
    );
  };

  const load = () => {
    setLoadError(undefined);
    loadJournal().then(
      (journalLoaded) => {
        // Read now: the month may have changed since the request.
        const current = view.current;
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

  const showMonth = (next: string) => {
    if (!category) return;
    holdArrows();
    if (!leaving && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setTurn({
        to: next > month ? 'next' : 'previous',
        leaving: { month, logs, notes, selected },
      });
    }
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

  const notes = new Set([
    ...(logs ?? []).filter((candidate) => candidate.note).map(({ date }) => date),
    ...(days?.dayNotes ?? []).map(({ date }) => date),
  ]);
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
  const loggedText = logs && t('calendar.logged', { count: logs.length });
  const action = category?.archived ? 'calendar.view' : log ? 'calendar.edit' : 'calendar.log';

  return (
    // An attribute, because Ionic keeps its own state in the page's classes.
    <IonPage className="app-page" data-season={month ? seasonOf(month) : undefined}>
      <AppHeader />
      <IonContent ref={content} fullscreen fixedSlotPlacement="before" className="app-content">
        {month && (
          <div slot="fixed" className="season-layer">
            <SeasonSky month={month} />
          </div>
        )}
        <div className="dock-page">
          <main className={`page-shell calendar-shell ${entrance}`}>
            {journal?.categories.length === 0 ? (
              <FirstRun onCreated={load} />
            ) : (
              <>
                <div className="calendar-heading">
                  <h1 className="page-title">{category ? category.name : t('tabs.calendar')}</h1>
                  {category && (
                    <p className="page-subtitle">
                      {category.archived && `${t('categories.archived')} · `}
                      {loggedText ? `${label} · ${loggedText}` : label}
                    </p>
                  )}
                  {category && category.streak >= 2 && (
                    <p className="streak">
                      {t('calendar.streak', { count: category.streak })}
                      {particles('summer')
                        .slice(0, category.streak)
                        .map(({ key, style }) => (
                          <span key={key} className="w-fly" style={style} aria-hidden="true" />
                        ))}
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
                        {...(leaving ?? { month, logs, notes, selected })}
                        categoryId={categoryId}
                        today={journal.today}
                        lastDate={category.defaultDate}
                        onSelect={setSelected}
                        blooming={bloom !== undefined && bloom !== bloomed}
                        turn={turn && { to: turn.to, phase: leaving ? 'out' : 'in' }}
                      />
                    </section>
                    {(logs ?? !loadError) && (
                      <section className="month-card month-summary" aria-busy={!logs}>
                        <div className="summary-heading">
                          <h2>
                            {t('calendar.summaryTitle', {
                              category: category.name,
                              month: monthName(month, i18n.language),
                            })}
                          </h2>
                          <span>{loggedText}</span>
                        </div>
                        {!logs ? (
                          <div className="summary-bar" />
                        ) : summary.length === 0 ? (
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
          {category && journal && (
            <div className="dock-footer">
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
                        days && (
                          <span className="score-chip is-empty">{t('calendar.notLogged')}</span>
                        )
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
                <div ref={arrows} className="month-nav">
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
            </div>
          )}
        </div>
      </IonContent>
    </IonPage>
  );
}
