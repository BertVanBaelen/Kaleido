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
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { errorKey } from '../api';
import AppHeader from '../components/AppHeader';
import MonthGrid from '../components/MonthGrid';
import SyncNotice from '../components/SyncNotice';
import SeasonSky from '../components/whimsy/SeasonSky';
import TulipBloom from '../components/whimsy/TulipBloom';
import {
  addDays,
  addMonths,
  dayLabel,
  monthLabel,
  monthName,
  monthSelection,
  monthSummary,
  scoreColor,
  type Days,
  type Journal,
  type Log,
} from '../journal';
import { takeLanding, type Landing } from '../landing';
import { loadDays, loadJournal } from '../offline';
import { particles, seasonOf } from '../season';
import { useEntrance } from '../useEntrance';
import { useHeldPlace } from '../useHeldPlace';
import { useSynced } from '../useSynced';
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
  // A status that Log just saved, on its way into the grid.
  const [landing, setLanding] = useState<Landing>();
  const entrance = useEntrance();
  const requests = useRef(0);
  // The month asked for last, which a render may not have caught up with.
  const wanted = useRef('');
  const content = useRef<HTMLIonContentElement>(null);
  const arrows = useRef<HTMLDivElement>(null);
  const holdArrows = useHeldPlace(content, arrows);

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
    setLanding(undefined);
  });

  // The month does not bloom after a pearl has landed in it.
  const land = () => {
    setBloomed(view.current.bloom);
    setLanding(undefined);
  };

  const fetchMonth = (next: string) => {
    const request = ++requests.current;
    wanted.current = next;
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
    const arriving = takeLanding();
    if (arriving) {
      setTurn(undefined);
      // Without motion the day is just shown; Log gives the message.
      if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) setLanding(arriving);
    }
    loadJournal().then(
      (journalLoaded) => {
        // Read now: the month may have changed since the request.
        const current = view.current;
        setJournal(journalLoaded);
        const { categories } = journalLoaded;
        const category =
          categories.find(
            (candidate) => candidate.id === (arriving?.categoryId ?? current.categoryId),
          ) ??
          categories.find((candidate) => !candidate.archived) ??
          categories[0];
        if (!category) return;
        const next =
          arriving?.date.slice(0, 7) ?? (current.month || category.defaultDate.slice(0, 7));
        setCategoryId(category.id);
        setMonth(next);
        setSelected(arriving?.date ?? monthSelection(next, category.defaultDate, current.selected));
        fetchMonth(next);
      },
      (failure: unknown) => {
        setLoadError(errorKey(failure));
      },
    );
  };

  // Logs may have changed on the Log tab, so every visit reloads the shown month.
  useIonViewWillEnter(load);
  // A sync changes what is shown, never where the owner is.
  useSynced(() => {
    if (!view.current.categoryId) {
      load();
      return;
    }
    loadJournal().then(
      (journalLoaded) => {
        setJournal(journalLoaded);
        fetchMonth(wanted.current);
      },
      () => undefined,
    );
  });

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
  const unsent = days?.unsent.filter(
    (change) =>
      change.date === selected &&
      (change.categoryId === undefined || change.categoryId === categoryId),
  );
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
                <SyncNotice />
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
                        blooming={!landing && bloom !== undefined && bloom !== bloomed}
                        awaiting={landing?.date}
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
                        {!category.archived && (
                          <IonButton
                            className="insights-open"
                            fill="clear"
                            routerLink={`/insights/${category.id}`}
                          >
                            {t('insights.open')}
                            <IonIcon slot="end" icon={chevronForwardOutline} aria-hidden="true" />
                          </IonButton>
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
                      {unsent && unsent.length > 0 && (
                        <p className="calendar-unsent">
                          {t(
                            unsent.some((change) => change.blocked)
                              ? 'sync.dayBlocked'
                              : 'sync.dayWaiting',
                          )}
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
      {landing && (
        <TulipBloom
          message={landing.message}
          color={scoreColor(landing.score)}
          ready={
            categoryId === landing.categoryId &&
            (logs?.some(({ date }) => date === landing.date) ?? false)
          }
          target={() =>
            content.current?.querySelector(`[data-date="${landing.date}"] .month-circle`)
          }
          onDone={land}
        />
      )}
    </IonPage>
  );
}
