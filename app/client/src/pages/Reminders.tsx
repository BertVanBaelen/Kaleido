import {
  IonButton,
  IonContent,
  IonIcon,
  IonPage,
  IonSpinner,
  IonToggle,
  useIonRouter,
  useIonToast,
  useIonViewWillEnter,
} from '@ionic/react';
import { chevronBackOutline, chevronForwardOutline } from 'ionicons/icons';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { errorKey } from '../api';
import AppHeader from '../components/AppHeader';
import ReminderSheet from '../components/ReminderSheet';
import SyncNotice from '../components/SyncNotice';
import type { Journal, JournalCategory, Reminder } from '../journal';
import { loadJournal, saveReminder, saveSmartReminders } from '../offline';
import { enablePush, pushSupport, type PushState } from '../push';
import { daysText, defaultReminder } from '../reminders';
import { useEntrance } from '../useEntrance';
import { useSynced } from '../useSynced';

export default function Reminders() {
  const { t, i18n } = useTranslation();
  const router = useIonRouter();
  const [presentToast] = useIonToast();
  const [journal, setJournal] = useState<Journal>();
  const [failed, setFailed] = useState(false);
  const [device, setDevice] = useState<PushState>();
  const [deviceError, setDeviceError] = useState<string>();
  const [editing, setEditing] = useState<JournalCategory>();
  const saves = useRef(Promise.resolve());
  const saving = useRef(0);
  const entrance = useEntrance();

  const load = () => {
    loadJournal().then(
      (next) => {
        // While a choice is being saved the stored one is older; `save` loads again after it.
        if (saving.current === 0) setJournal(next);
        setFailed(false);
      },
      () => {
        setFailed(true);
      },
    );
  };
  const checkDevice = () => void pushSupport().then(setDevice);
  useIonViewWillEnter(() => {
    load();
    checkDevice();
  });
  useSynced(load);
  // Back from the phone's settings, where notifications may have been allowed.
  useEffect(() => {
    document.addEventListener('visibilitychange', checkDevice);
    return () => {
      document.removeEventListener('visibilitychange', checkDevice);
    };
  }, []);

  const allowDevice = () => {
    setDeviceError(undefined);
    enablePush().then(setDevice, (pushError: unknown) => {
      setDeviceError(errorKey(pushError));
    });
  };

  // One request at a time, so the last choice also arrives last. Loading afterwards puts back
  // what could not be saved.
  const save = (request: () => Promise<void>) => {
    saving.current++;
    const saved = saves.current.then(request);
    const settle = () => {
      saving.current--;
      load();
    };
    saves.current = saved.then(settle, settle);
    return saved;
  };

  // The permission question must come from the same tap, so this never waits for anything first.
  const store = (category: JournalCategory, reminder: Reminder) => {
    if (reminder.enabled && !category.reminder?.enabled && device !== 'ready') allowDevice();
    return save(() => saveReminder(category.id, reminder));
  };

  const showError = (saveError: unknown) =>
    void presentToast({
      message: t(errorKey(saveError)),
      duration: 4000,
      position: 'top',
      color: 'danger',
    });

  const toggle = (category: JournalCategory, reminder: Reminder) => {
    setJournal(
      (current) =>
        current && {
          ...current,
          categories: current.categories.map((other) =>
            other.id === category.id ? { ...other, reminder } : other,
          ),
        },
    );
    store(category, reminder).catch(showError);
  };

  const toggleSmart = (smartReminders: boolean) => {
    setJournal((current) => current && { ...current, smartReminders });
    save(() => saveSmartReminders(smartReminders)).catch(showError);
  };

  const leave = () => {
    if (router.canGoBack()) router.goBack();
    else router.push('/settings', 'back', 'replace');
  };

  const active = journal?.categories.filter((category) => !category.archived) ?? [];

  const categoryCard = (category: JournalCategory) => {
    const reminder = category.reminder ?? {
      ...defaultReminder(category.attribution),
      enabled: false,
    };
    const { name, prompt } = category;
    const days = daysText(reminder.days, i18n.language, t);
    return (
      <section key={category.id} className="w-card category-card reminder-card">
        <div className="category-card-heading">
          <div>
            <h2>{name}</h2>
            {prompt && <p>{prompt}</p>}
          </div>
          <IonToggle
            aria-label={t('reminders.toggle', { name })}
            checked={reminder.enabled}
            onIonChange={(event) => {
              toggle(category, { ...reminder, enabled: event.detail.checked });
            }}
          />
        </div>
        <button
          type="button"
          className={reminder.enabled ? 'reminder-time' : 'reminder-time is-off'}
          aria-label={t('reminders.change', { name, time: reminder.time, days })}
          onClick={() => {
            setEditing(category);
          }}
        >
          <span>{reminder.time}</span>
          <span>
            {days}
            <IonIcon icon={chevronForwardOutline} aria-hidden="true" />
          </span>
        </button>
      </section>
    );
  };

  return (
    <IonPage className="app-page settings-page">
      <AppHeader settingsActive />
      <IonContent fullscreen className="app-content">
        <main className={`page-shell reminders-shell ${entrance}`}>
          <SyncNotice />
          <IonButton className="reminders-back" fill="clear" onClick={leave}>
            <IonIcon slot="start" icon={chevronBackOutline} aria-hidden="true" />
            {t('settings.title')}
          </IonButton>
          <div>
            <h1 className="page-title">{t('reminders.title')}</h1>
            <p className="page-subtitle">{t('reminders.intro')}</p>
          </div>
          {!journal && !failed && <IonSpinner className="page-spinner" />}
          {failed && (
            <div className="form-error w-card" role="alert">
              <p>{t('reminders.loadFailed')}</p>
              <IonButton fill="clear" onClick={load}>
                {t('actions.retry')}
              </IonButton>
            </div>
          )}
          {journal && active.length === 0 && (
            <div className="w-card reminder-card">
              <p className="form-hint">{t('reminders.noCategories')}</p>
              <IonButton expand="block" routerLink="/categories">
                {t('log.toCategories')}
              </IonButton>
            </div>
          )}
          {journal && active.length > 0 && (
            <>
              {device && device !== 'ready' && (
                <section className="w-card reminder-card" aria-live="polite">
                  <p className="form-hint">{t(`reminders.device.${device}`)}</p>
                  {device === 'ask' && (
                    <IonButton expand="block" onClick={allowDevice}>
                      {t('reminders.allow')}
                    </IonButton>
                  )}
                  {deviceError && <p className="form-error">{t(deviceError)}</p>}
                </section>
              )}
              {active.map(categoryCard)}
              <section className="w-card category-card reminder-card">
                <div className="category-card-heading">
                  <div>
                    <h2>{t('reminders.smart')}</h2>
                    <p>{t('reminders.smartDetail')}</p>
                  </div>
                  <IonToggle
                    aria-label={t('reminders.smart')}
                    checked={journal.smartReminders}
                    onIonChange={(event) => {
                      toggleSmart(event.detail.checked);
                    }}
                  />
                </div>
              </section>
              <p className="form-hint">{t('reminders.timeZone', { timeZone: journal.timeZone })}</p>
            </>
          )}
        </main>
      </IonContent>
      <ReminderSheet
        category={editing}
        onSave={(reminder) => (editing ? store(editing, reminder) : Promise.resolve())}
        onClose={() => {
          setEditing(undefined);
        }}
      />
    </IonPage>
  );
}
