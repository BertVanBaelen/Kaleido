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
  useIonRouter,
  useIonToast,
  useIonViewDidLeave,
  useIonViewWillEnter,
} from '@ionic/react';
import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation } from 'react-router-dom';
import { errorKey } from '../api';
import AppHeader from '../components/AppHeader';
import SyncNotice from '../components/SyncNotice';
import Crystal from '../components/whimsy/Crystal';
import Sparkles from '../components/whimsy/Sparkles';
import TulipToast from '../components/whimsy/TulipToast';
import {
  addDays,
  dayChange,
  dayLabel,
  logDate,
  logEntry,
  mergeDraft,
  scoreColor,
  scoreWord,
  statusOptions,
  type Days,
  type Journal,
  type LogDraft,
} from '../journal';
import { sendToCalendar } from '../landing';
import { deleteLog, loadDays, loadJournal, saveDay, sync } from '../offline';
import { useEntrance } from '../useEntrance';
import { useHeldPlace } from '../useHeldPlace';
import { useSynced } from '../useSynced';
import FirstRun from './FirstRun';

// What is stored for one category on one date.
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

// The day on screen and what is entered for it.
interface Form {
  day: Day | undefined;
  draft: LogDraft;
}

const unsaved = ({ day, draft }: Form) => {
  const change = day ? dayChange(day.categoryId, storedOf(day), draft) : {};
  const needsStatus = draft.statusId === undefined && draft.note.trim() !== '';
  return { change, needsStatus, dirty: needsStatus || Object.keys(change).length > 0 };
};

const sameDay = (a: Day | undefined, b: Day | undefined) =>
  a?.categoryId === b?.categoryId && a?.date === b?.date;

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
  const router = useIonRouter();
  const { pathname, search } = useLocation();
  const [journal, setJournal] = useState<Journal>();
  const [form, setForm] = useState<Form>({
    day: undefined,
    draft: { statusId: undefined, note: '', dayNote: '' },
  });
  const { day, draft } = form;
  // The form as it is right now, for code that runs after a request or from an older render.
  const latest = useRef(form);
  const show = (next: Form) => {
    latest.current = next;
    setForm(next);
  };
  const edit = (entered: Partial<LogDraft>) => {
    const { day, draft } = latest.current;
    show({ day, draft: { ...draft, ...entered } });
  };
  const [showDayNote, setShowDayNote] = useState(false);
  const [segment, setSegment] = useState('');
  const [loadError, setLoadError] = useState<string>();
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const dayNoteField = useRef<HTMLIonTextareaElement>(null);
  const requests = useRef(0);
  // Settles when the last save asked for is done; the next one waits for it.
  const saves = useRef(Promise.resolve(true));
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

  const shown = useRef(false);
  // Ionic hides the page, which would restart the ripple when it shows again.
  useIonViewDidLeave(() => {
    shown.current = false;
    setPicked(undefined);
  });

  const category = journal?.categories.find((candidate) => candidate.id === day?.categoryId);
  const stored = day && storedOf(day);
  const { dirty } = unsaved(form);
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
  view.current.dirty = dirty;

  // `sent` is the draft of a save that reads its day back; `quiet` gives way to unsaved input.
  const open = async (
    categoryId: string,
    date: string,
    { sent, quiet = false }: { sent?: LogDraft; quiet?: boolean } = {},
  ) => {
    const request = ++requests.current;
    const days = await loadDays(date, date);
    if (request !== requests.current || (quiet && unsaved(latest.current).dirty)) return;
    const next = { categoryId, date, days };
    holdDock();
    const loaded = draftOf(next);
    show({ day: next, draft: sent ? mergeDraft(latest.current.draft, sent, loaded) : loaded });
    setSegment(categoryId);
    setShowDayNote((shown) => (sent !== undefined && shown) || loaded.dayNote !== '');
    // A save of the day that was left may still be running.
    if (!sent) setBusy(false);
    setError(undefined);
  };

  // Whether the link's date was simply the day to log. Then the page moves along to the next day.
  const onDefaultDate = useRef(false);
  const explicitDate = () =>
    onDefaultDate.current ? null : new URLSearchParams(window.location.search).get('date');

  const load = (keepCategory: boolean) => {
    const params = new URLSearchParams(window.location.search);
    const wanted = () => (keepCategory ? latest.current.day?.categoryId : params.get('category'));
    const request = requests.current;
    const { draft } = latest.current;
    loadJournal()
      .then(async (stored) => {
        // A reminder can open a category this device has not heard of yet.
        const known = stored.categories.some((candidate) => candidate.id === wanted());
        const loaded = known || !wanted() ? stored : await sync().then(loadJournal);
        // Another day was asked for meanwhile, which is newer than this refresh.
        if (keepCategory && request !== requests.current) return;
        // Something was entered while this link waited for the sync.
        if (!keepCategory && latest.current.draft !== draft && unsaved(latest.current).dirty) {
          view.current.confirmUnsaved(() => {
            load(false);
          });
          return;
        }
        setJournal(loaded);
        const found = loaded.categories.find((candidate) => candidate.id === wanted());
        if (!keepCategory && wanted() && !found && loaded.categories.length > 0) {
          // The link never opened, so it still counts as new.
          view.current.search = undefined;
          setLoadError('log.unknownCategory');
          return;
        }
        if (keepCategory && unsaved(latest.current).dirty) {
          setLoadError(undefined);
          return;
        }
        const target = found ?? loaded.categories.find((candidate) => !candidate.archived);
        if (target) {
          if (!keepCategory) onDefaultDate.current = params.get('date') === target.defaultDate;
          const date = logDate(explicitDate(), target.defaultDate);
          await open(target.id, date, { quiet: keepCategory });
        } else show({ ...latest.current, day: undefined });
        setLoadError(undefined);
      })
      .catch((failure: unknown) => {
        // The link never opened, so it still counts as new.
        if (!keepCategory) view.current.search = undefined;
        setLoadError(errorKey(failure));
      });
  };

  const enter = () => {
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
  };
  useIonViewWillEnter(() => {
    shown.current = true;
    enter();
  });
  // A tapped reminder can change the link while this page is already open.
  useEffect(() => {
    if (shown.current && pathname === '/log' && search && search !== view.current.search) enter();
  }, [pathname, search]);
  useSynced(() => {
    load(latest.current.day !== undefined);
  });

  const store = async (asked: Day | undefined, toCalendar: boolean): Promise<boolean> => {
    const { day, draft } = latest.current;
    if (!day || !sameDay(day, asked)) return false;
    const { change, needsStatus, dirty } = unsaved(latest.current);
    if (needsStatus) {
      setError('log.pickStatus');
      return false;
    }
    if (!dirty) return true;
    const request = requests.current;
    // A newly chosen status, saved with the button, is shown arriving in the calendar.
    const chosen =
      toCalendar && change.log && draft.statusId !== storedOf(day).log?.statusId
        ? category?.statuses.find((candidate) => candidate.id === draft.statusId)
        : undefined;
    setBusy(true);
    setError(undefined);
    try {
      await saveDay(day.date, change, day.days);
      const message = change.log
        ? t('log.loggedToast', { category: category?.name ?? '' })
        : t('log.saved');
      // Not when something else was entered or opened while the save ran.
      const leaves =
        chosen !== undefined &&
        latest.current.draft === draft &&
        request === requests.current &&
        sameDay(day, latest.current.day) &&
        window.location.pathname === '/log';
      if (leaves) {
        const { categoryId, date } = day;
        sendToCalendar({ categoryId, date, score: chosen.score, message });
        router.push('/calendar', 'none');
      }
      // Without motion the calendar plays nothing, so the message shows here.
      if (!leaves || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        setBloom((last) => ({ key: (last?.key ?? 0) + 1, message }));
      }
      // Another day may have been asked for, or have arrived, meanwhile.
      if (request === requests.current && sameDay(day, latest.current.day)) {
        await open(day.categoryId, day.date, { sent: draft }).catch(() => undefined);
      }
    } catch (failure) {
      setError(errorKey(failure));
      return false;
    } finally {
      setBusy(false);
    }
    return true;
  };

  // Saves one at a time. A second save finds nothing left to do, stores what was entered during the
  // first, or tries again when that failed.
  const save = (toCalendar = false): Promise<boolean> => {
    const asked = latest.current.day;
    saves.current = saves.current.then(() => store(asked, toCalendar));
    return saves.current;
  };

  const remove = async ({ day, draft }: Form) => {
    if (!day) return;
    setBusy(true);
    setError(undefined);
    try {
      await deleteLog(day.date, day.categoryId, day.days);
      if (sameDay(day, latest.current.day)) {
        const days = {
          ...day.days,
          logs: day.days.logs.filter((log) => log.categoryId !== day.categoryId),
        };
        const cleared = { ...draft, statusId: undefined, note: '' };
        holdDock();
        show({ day: { ...day, days }, draft: mergeDraft(latest.current.draft, draft, cleared) });
      }
      endBloom();
      void presentToast({ message: t('log.removed'), duration: 1500, position: 'top' });
    } catch (failure) {
      setError(errorKey(failure));
    } finally {
      setBusy(false);
    }
  };

  const confirmRemove = () => {
    // Another day can arrive while the question is open.
    const asked = latest.current;
    void presentAlert({
      header: t('log.removeConfirm'),
      message: t('log.removeDetail'),
      buttons: [
        { text: t('actions.cancel'), role: 'cancel' },
        {
          text: t('log.removeAction'),
          role: 'destructive',
          handler: () => {
            // In line with the saves, so a later save cannot overtake it.
            saves.current = saves.current.then(() => remove(asked)).then(() => true);
          },
        },
      ],
    });
  };

  // Saves until nothing entered is left, also what is typed while a save runs.
  const saveAll = async (): Promise<boolean> => {
    let sent: LogDraft;
    do {
      sent = latest.current.draft;
      if (!(await save())) return false;
      // The same draft: saved, but it could not be read back.
    } while (latest.current.draft !== sent && unsaved(latest.current).dirty);
    return true;
  };

  // Asks before unsaved input is dropped: Save stores it first, Cancel or a failed save keeps it.
  const confirmUnsaved = (go: () => void, onStay?: () => void) =>
    void presentAlert({
      header: t('log.unsaved', { name: category?.name ?? '' }),
      buttons: [
        { text: t('actions.cancel'), role: 'cancel' },
        { text: t('log.discard'), role: 'destructive', handler: go },
        {
          text: t('actions.save'),
          handler: () => {
            void saveAll().then((saved) => {
              if (saved) go();
              else onStay?.();
            });
          },
        },
      ],
      onDidDismiss: (event: CustomEvent<{ role?: string }>) => {
        if (event.detail.role === 'cancel' || event.detail.role === 'backdrop') onStay?.();
      },
    });
  view.current.confirmUnsaved = confirmUnsaved;

  const select = (categoryId: string) => {
    const next = journal?.categories.find((candidate) => candidate.id === categoryId);
    if (!next || !day || !category || categoryId === day.categoryId) return;
    // A date picked in the calendar carries over; otherwise each category opens on its own day.
    const date = explicitDate() === null ? next.defaultDate : logDate(day.date, next.defaultDate);
    // Back to the pill of the day on screen.
    const showCategory = () => {
      setSegment(latest.current.day?.categoryId ?? '');
    };
    const go = () => {
      open(categoryId, date).catch((failure: unknown) => {
        showCategory();
        setError(errorKey(failure));
      });
    };
    if (!dirty) {
      go();
      return;
    }
    confirmUnsaved(go, showCategory);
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
                <SyncNotice
                  leave={(go) => {
                    if (dirty) confirmUnsaved(go);
                    else go();
                  }}
                />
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
                    <p>{t(loadError === 'log.unknownCategory' ? loadError : 'log.loadFailed')}</p>
                    <IonButton
                      fill="clear"
                      onClick={() => {
                        // A link that never opened is tried again, unless that drops unsaved input.
                        const reopen = !dirty && view.current.search === undefined;
                        if (reopen) view.current.search = window.location.search;
                        load(!reopen);
                      }}
                    >
                      {t('actions.retry')}
                    </IonButton>
                  </div>
                )}
                {journal &&
                  journal.categories.length > 0 &&
                  journal.categories.every((candidate) => candidate.archived) &&
                  !category &&
                  !loadError && (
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
                        edit({ statusId });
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
                          disabled={readOnly || busy}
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
                      onIonInput={(event) => {
                        edit({ note: event.detail.value ?? '' });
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
                        onIonInput={(event) => {
                          edit({ dayNote: event.detail.value ?? '' });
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
                    disabled={busy || !dirty}
                    onClick={() => void save(true)}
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
