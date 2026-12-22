import {
  IonButton,
  IonContent,
  IonLabel,
  IonPage,
  IonRadio,
  IonRadioGroup,
  IonSegment,
  IonSegmentButton,
  IonSpinner,
  IonTextarea,
  useIonAlert,
  useIonToast,
  useIonViewDidLeave,
  useIonViewWillEnter,
} from '@ionic/react';
import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { errorKey } from '../api';
import AppHeader from '../components/AppHeader';
import Crystal from '../components/whimsy/Crystal';
import Sparkles from '../components/whimsy/Sparkles';
import TulipToast from '../components/whimsy/TulipToast';
import {
  addDays,
  dayChange,
  dayLabel,
  deleteLog,
  loadDays,
  loadJournal,
  logDate,
  logEntry,
  saveDay,
  scoreColor,
  scoreWord,
  statusOptions,
  type Days,
  type Journal,
  type LogDraft,
} from '../journal';
import { useEntrance } from '../useEntrance';
import { useHeldPlace } from '../useHeldPlace';
import FirstRun from './FirstRun';

// What the server holds for one category on one date.
interface Day {
  categoryId: string;
  date: string;
  days: Days;
}

const storedOf = ({ categoryId, date, days }: Day) => ({
  log: days.logs.find((log) => log.categoryId === categoryId),
  dayNote: days.dayNotes.find((note) => note.date === date)?.note ?? '',
});

const draftOf = (day: Day): LogDraft => {
  const { log, dayNote } = storedOf(day);
  return { statusId: log?.statusId, note: log?.note ?? '', dayNote };
};

const noteLimit = 2000;

// As long as the ripple in motion.css.
const rippleMs = 900;

// Around the crystal, which hangs 100px from the right.
const sparkles = [
  { left: 'calc(100% - 156px)', top: 12, size: 13, color: '#F2C4CE' },
  { left: 'calc(100% - 61px)', top: 38, size: 10 },
  { left: 'calc(100% - 66px)', top: 76, size: 9, color: '#BFD8E8' },
];

export default function Log() {
  const { t, i18n } = useTranslation();
  const [presentAlert] = useIonAlert();
  const [presentToast] = useIonToast();
  const [journal, setJournal] = useState<Journal>();
  const [day, setDay] = useState<Day>();
  const [draft, setDraft] = useState<LogDraft>({ statusId: undefined, note: '', dayNote: '' });
  const [showDayNote, setShowDayNote] = useState(false);
  const [segment, setSegment] = useState('');
  const [loadError, setLoadError] = useState<string>();
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const dayNoteField = useRef<HTMLIonTextareaElement>(null);
  const requests = useRef(0);
  // The status whose card ripples, from a pick until the ripple has played.
  const [picked, setPicked] = useState<{ statusId: string }>();
  // The toast of the last save; its key makes the next one bloom anew.
  const [bloom, setBloom] = useState<{ key: number; message: string }>();
  const endBloom = useCallback(() => {
    setBloom(undefined);
  }, []);
  const entrance = useEntrance();
  const content = useRef<HTMLIonContentElement>(null);
  const dock = useRef<HTMLDivElement>(null);
  const holdDock = useHeldPlace(content, dock);

  useEffect(() => {
    if (!picked) return;
    const timer = setTimeout(() => {
      setPicked(undefined);
    }, rippleMs);
    return () => {
      clearTimeout(timer);
    };
  }, [picked]);

  // Ionic hides the page, which would restart the ripple when it shows again.
  useIonViewDidLeave(() => {
    setPicked(undefined);
  });

  const category = journal?.categories.find((candidate) => candidate.id === day?.categoryId);
  const stored = day && storedOf(day);
  const change = day && stored ? dayChange(day.categoryId, stored, draft) : {};
  const dirty = Object.keys(change).length > 0;
  const needsStatus = draft.statusId === undefined && draft.note.trim() !== '';
  // Read by the view-enter handler, which keeps its first closure.
  const view = useRef({
    search: undefined as string | undefined,
    categoryId: '',
    date: '',
    dirty: false,
    confirmUnsaved: (go: () => void) => {
      go();
    },
  });
  view.current.categoryId = day?.categoryId ?? '';
  view.current.date = day?.date ?? '';
  view.current.dirty = dirty || needsStatus;

  const open = async (categoryId: string, date: string) => {
    const request = ++requests.current;
    const days = await loadDays(date, date);
    if (request !== requests.current) return;
    const next = { categoryId, date, days };
    holdDock();
    setDay(next);
    setSegment(categoryId);
    setDraft(draftOf(next));
    setShowDayNote(storedOf(next).dayNote !== '');
    setError(undefined);
  };

  const explicitDate = () => new URLSearchParams(window.location.search).get('date');

  const load = (keepCategory: boolean) => {
    const params = new URLSearchParams(window.location.search);
    loadJournal()
      .then(async (loaded) => {
        setJournal(loaded);
        const wanted = keepCategory ? view.current.categoryId : params.get('category');
        const target =
          loaded.categories.find((candidate) => candidate.id === wanted) ??
          loaded.categories.find((candidate) => !candidate.archived);
        if (target) await open(target.id, logDate(params.get('date'), target.defaultDate));
        else setDay(undefined);
        setLoadError(undefined);
      })
      .catch((failure: unknown) => {
        setLoadError(errorKey(failure));
      });
  };

  useIonViewWillEnter(() => {
    const { search } = window.location;
    const { categoryId, date, dirty } = view.current;
    const entry = logEntry(view.current.search, search, { categoryId, date, dirty });
    if (entry === 'ask') {
      // Until the new day opens, the same link asks again.
      view.current.confirmUnsaved(() => {
        view.current.search = search;
        load(false);
      });
      return;
    }
    view.current.search = search;
    if (entry === 'refresh') load(true);
    if (entry === 'open') load(false);
  });

  const save = async (): Promise<boolean> => {
    if (!day || busy) return false;
    if (needsStatus) {
      setError('log.pickStatus');
      return false;
    }
    if (!dirty) return true;
    setBusy(true);
    setError(undefined);
    try {
      await saveDay(day.date, change);
    } catch (failure) {
      setError(errorKey(failure));
      return false;
    } finally {
      setBusy(false);
    }
    const message = change.log
      ? t('log.loggedToast', { category: category?.name ?? '' })
      : t('log.saved');
    setBloom((last) => ({ key: (last?.key ?? 0) + 1, message }));
    await open(day.categoryId, day.date).catch(() => undefined);
    return true;
  };

  const remove = async () => {
    if (!day) return;
    setBusy(true);
    setError(undefined);
    try {
      await deleteLog(day.date, day.categoryId);
      const days = {
        ...day.days,
        logs: day.days.logs.filter((log) => log.categoryId !== day.categoryId),
      };
      holdDock();
      setDay({ ...day, days });
      setDraft({ ...draft, statusId: undefined, note: '' });
      endBloom();
      void presentToast({ message: t('log.removed'), duration: 1500, position: 'top' });
    } catch (failure) {
      setError(errorKey(failure));
    } finally {
      setBusy(false);
    }
  };

  const confirmRemove = () =>
    void presentAlert({
      header: t('log.removeConfirm'),
      message: t('log.removeDetail'),
      buttons: [
        { text: t('actions.cancel'), role: 'cancel' },
        { text: t('log.removeAction'), role: 'destructive', handler: () => void remove() },
      ],
    });

  // Asks before unsaved input is dropped: Save stores it first, Cancel keeps it.
  const confirmUnsaved = (go: () => void, onCancel?: () => void) =>
    void presentAlert({
      header: t('log.unsaved', { name: category?.name ?? '' }),
      buttons: [
        { text: t('actions.cancel'), role: 'cancel' },
        { text: t('log.discard'), role: 'destructive', handler: go },
        {
          text: t('actions.save'),
          handler: () => {
            void save().then((saved) => {
              if (saved) go();
            });
          },
        },
      ],
      onDidDismiss: (event: CustomEvent<{ role?: string }>) => {
        if (event.detail.role === 'cancel' || event.detail.role === 'backdrop') onCancel?.();
      },
    });
  view.current.confirmUnsaved = confirmUnsaved;

  const select = (categoryId: string) => {
    const next = journal?.categories.find((candidate) => candidate.id === categoryId);
    if (!next || !day || !category || categoryId === day.categoryId) return;
    // A date picked in the calendar carries over; otherwise each category opens on its own day.
    const date = explicitDate() === null ? next.defaultDate : logDate(day.date, next.defaultDate);
    const go = () => {
      open(categoryId, date).catch((failure: unknown) => {
        setSegment(day.categoryId);
        setError(errorKey(failure));
      });
    };
    if (!dirty && !needsStatus) {
      go();
      return;
    }
    confirmUnsaved(go, () => {
      setSegment(day.categoryId);
    });
  };

  const revealDayNote = () => {
    setShowDayNote(true);
    setTimeout(() => {
      void dayNoteField.current?.setFocus();
    }, 50);
  };

  const firstRun = journal?.categories.length === 0;
  const docked = category !== undefined && day !== undefined;
  const readOnly = category?.archived === true;
  const log = stored?.log;
  const options = statusOptions(category?.statuses ?? [], log);
  const segmentCategories =
    journal?.categories.filter((candidate) => !candidate.archived || candidate === category) ?? [];
  const relative =
    day?.date === journal?.today
      ? t('log.today')
      : day && journal && day.date === addDays(journal.today, -1)
        ? t('log.yesterday')
        : undefined;
  const dateText = day && journal ? dayLabel(day.date, journal.today, i18n.language) : '';

  return (
    <IonPage className="app-page log-page">
      <AppHeader />
      {!firstRun && (
        // The string where it passes over the header; the rest scrolls with the page.
        <div className="crystal-string">
          <Crystal />
        </div>
      )}
      <IonContent ref={content} fullscreen className="app-content">
        <div className="dock-page">
          {!firstRun && (
            <>
              <Crystal />
              <Sparkles spots={sparkles} />
            </>
          )}
          <main className={`page-shell log-shell ${entrance}`}>
            {firstRun ? (
              <FirstRun
                onCreated={() => {
                  load(false);
                }}
              />
            ) : (
              <>
                <div className="log-heading">
                  <h1 className="page-title">{t('tabs.log')}</h1>
                  {day && (
                    <p className="page-subtitle">
                      {relative ? `${relative} · ${dateText}` : dateText}
                    </p>
                  )}
                </div>
                {journal === undefined && loadError === undefined && (
                  <IonSpinner className="page-spinner" />
                )}
                {loadError && (
                  <div className="form-error" role="alert">
                    <p>{t('log.loadFailed')}</p>
                    <IonButton
                      fill="clear"
                      onClick={() => {
                        load(true);
                      }}
                    >
                      {t('actions.retry')}
                    </IonButton>
                  </div>
                )}
                {journal && journal.categories.length > 0 && !category && !loadError && (
                  <section className="form-notice">
                    <p>{t('log.noActive')}</p>
                    <IonButton fill="clear" routerLink="/categories">
                      {t('log.toCategories')}
                    </IonButton>
                  </section>
                )}
                {category && day && (
                  <div className="log-form">
                    {readOnly && (
                      <section className="form-notice">
                        <p>{t('log.archived', { name: category.name })}</p>
                        <IonButton fill="clear" routerLink={`/categories/${category.id}`}>
                          {t('log.openCategory')}
                        </IonButton>
                      </section>
                    )}
                    <h2 className="log-prompt">{category.prompt || category.name}</h2>
                    <IonRadioGroup
                      className="status-options"
                      value={draft.statusId}
                      onIonChange={(event) => {
                        const statusId = event.detail.value as string;
                        setDraft((current) => ({ ...current, statusId }));
                        setPicked({ statusId });
                        setError(undefined);
                      }}
                    >
                      {options.map((status) => (
                        <IonRadio
                          key={status.id}
                          value={status.id}
                          className="status-option"
                          // Not a class, which would drop Ionic's own, and never undefined, which it ignores.
                          data-picked={String(status.id === picked?.statusId)}
                          justify="start"
                          labelPlacement="end"
                          disabled={readOnly}
                          style={{ '--swatch': scoreColor(status.score) } as CSSProperties}
                        >
                          <span className="status-option-name">{status.name}</span>
                          <span className="status-option-word">
                            {t(`score.${scoreWord(status.score)}`)}
                            {status.retired && ` · ${t('log.retiredStatus')}`}
                          </span>
                        </IonRadio>
                      ))}
                    </IonRadioGroup>
                    <IonTextarea
                      className="form-field"
                      label={t('log.note', { name: category.name })}
                      labelPlacement="stacked"
                      placeholder={t('log.notePlaceholder')}
                      value={draft.note}
                      maxlength={noteLimit}
                      counter
                      autoGrow
                      readonly={readOnly}
                      disabled={busy}
                      onIonInput={(event) => {
                        const note = event.detail.value ?? '';
                        setDraft((current) => ({ ...current, note }));
                      }}
                    />
                    {showDayNote && (
                      <IonTextarea
                        ref={dayNoteField}
                        className="form-field"
                        label={t('log.dayNote')}
                        labelPlacement="stacked"
                        value={draft.dayNote}
                        maxlength={noteLimit}
                        counter
                        autoGrow
                        disabled={busy}
                        onIonInput={(event) => {
                          const dayNote = event.detail.value ?? '';
                          setDraft((current) => ({ ...current, dayNote }));
                        }}
                      />
                    )}
                    {log && !readOnly && (
                      <IonButton
                        className="remove-log"
                        fill="clear"
                        color="danger"
                        expand="block"
                        disabled={busy}
                        onClick={confirmRemove}
                      >
                        {t('log.remove')}
                      </IonButton>
                    )}
                  </div>
                )}
              </>
            )}
          </main>
          {docked && (
            <div ref={dock} className="dock-footer">
              <div className="dock">
                <IonSegment
                  className="pill-segment"
                  aria-label={t('tabs.categories')}
                  value={segment}
                  scrollable={segmentCategories.length > 3}
                  onIonChange={(event) => {
                    const categoryId = String(event.detail.value);
                    setSegment(categoryId);
                    select(categoryId);
                  }}
                >
                  {segmentCategories.map((candidate) => (
                    <IonSegmentButton key={candidate.id} value={candidate.id}>
                      <IonLabel>{candidate.name}</IonLabel>
                    </IonSegmentButton>
                  ))}
                </IonSegment>
                {error && (
                  <p className="form-error" role="alert">
                    {t(error)}
                  </p>
                )}
                <div className="log-actions">
                  {showDayNote ? (
                    <span />
                  ) : (
                    <IonButton fill="clear" className="w-link add-day-note" onClick={revealDayNote}>
                      {t('log.addDayNote')}
                    </IonButton>
                  )}
                  <IonButton
                    className="save-log"
                    disabled={busy || (!dirty && !needsStatus)}
                    onClick={() => void save()}
                  >
                    {t('actions.save')}
                  </IonButton>
                </div>
              </div>
            </div>
          )}
        </div>
      </IonContent>
      {bloom && <TulipToast key={bloom.key} message={bloom.message} onDone={endBloom} />}
    </IonPage>
  );
}
