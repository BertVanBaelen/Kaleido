import {
  IonButton,
  IonContent,
  IonIcon,
  IonItem,
  IonLabel,
  IonList,
  IonPage,
  IonSelect,
  IonSelectOption,
  useIonAlert,
  useIonRouter,
  useIonToast,
  useIonViewWillEnter,
} from '@ionic/react';
import { chevronForwardOutline, languageOutline, notificationsOutline } from 'ionicons/icons';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { cachedOwnerEmail, clearOwnerEmail } from '../api';
import AppHeader from '../components/AppHeader';
import EraseJournal from '../components/EraseJournal';
import ExportItem from '../components/ExportItem';
import PasskeyList from '../components/PasskeyList';
import FlowerField from '../components/whimsy/FlowerField';
import { emailInitials } from '../identity';
import { forgetJournal, loadJournal, sync, syncStatus } from '../offline';
import { cachedPreferences, savePreferences, type Preferences } from '../preferences';
import { disablePush } from '../push';
import { signOutDisposition } from '../signOut';
import { useEntrance } from '../useEntrance';
import { useSynced } from '../useSynced';

const languages: Preferences['language'][] = ['nl', 'en'];

export default function Settings() {
  const { t } = useTranslation();
  const router = useIonRouter();
  const [presentToast] = useIonToast();
  const [presentAlert] = useIonAlert();
  const [preferences, setPreferences] = useState(cachedPreferences);
  const currentPreferences = useRef(preferences);
  const savedPreferences = useRef(preferences);
  const saveRevision = useRef(0);
  const [reminders, setReminders] = useState<{ active: number; total: number }>();
  const entrance = useEntrance();
  const ownerEmail = cachedOwnerEmail() ?? '';

  const countReminders = () => {
    loadJournal().then(
      (journal) => {
        const categories = journal.categories.filter((category) => !category.archived);
        const active = categories.filter((category) => category.reminder?.enabled).length;
        setReminders({ active, total: categories.length });
      },
      () => undefined,
    );
  };
  useIonViewWillEnter(countReminders);
  useSynced(countReminders);

  const showError = (key: string) =>
    void presentToast({ message: t(key), duration: 4000, position: 'top', color: 'danger' });

  const update = (change: Partial<Preferences>) => {
    const next = { ...currentPreferences.current, ...change };
    currentPreferences.current = next;
    setPreferences(next);
    const revision = ++saveRevision.current;
    savePreferences(next).then(
      () => {
        savedPreferences.current = next;
      },
      () => {
        if (revision === saveRevision.current) {
          currentPreferences.current = savedPreferences.current;
          setPreferences(savedPreferences.current);
        }
        showError('settings.saveFailed');
      },
    );
  };

  const signOut = async (path: string, everywhere: boolean) => {
    await sync();
    const { waiting, blocked } = syncStatus();
    if (waiting + blocked === 0) {
      await endSession(path, everywhere);
      return;
    }
    void presentAlert({
      header: t('signOut.unsent', { count: waiting + blocked }),
      message: t('signOut.unsentDetail', { count: waiting + blocked }),
      buttons: [
        { text: t('actions.cancel'), role: 'cancel' },
        {
          text: t('signOut.discard'),
          role: 'destructive',
          handler: () => void endSession(path, everywhere),
        },
      ],
    });
  };

  const endSession = async (path: string, everywhere: boolean) => {
    const response = await fetch(path, { method: 'POST', credentials: 'same-origin' }).catch(
      () => undefined,
    );
    const result = signOutDisposition(response, everywhere);
    if (result === 'reauthenticate') {
      clearOwnerEmail();
      router.push('/sign-in?reason=global-signout-auth-required', 'root', 'replace');
      return;
    }
    if (result === 'error') {
      showError('settings.signOutFailed');
      return;
    }
    await leave();
  };

  // This device keeps nothing of the user whose session just ended.
  const leave = async () => {
    clearOwnerEmail();
    await forgetJournal();
    await disablePush();
    router.push('/sign-in', 'root', 'replace');
  };

  const confirmSignOut = (header: string, action: string, path: string, everywhere: boolean) =>
    void presentAlert({
      header: t(header),
      buttons: [
        { text: t('actions.cancel'), role: 'cancel' },
        { text: t(action), role: 'destructive' },
      ],
      // Not in the button's handler: a second question is ignored until this one is gone.
      onDidDismiss: (event: CustomEvent<{ role?: string }>) => {
        if (event.detail.role === 'destructive') void signOut(path, everywhere);
      },
    });

  return (
    <IonPage className="app-page settings-page">
      <AppHeader settingsActive />
      <IonContent fullscreen className="app-content">
        <main className={`page-shell settings-shell ${entrance}`}>
          <h1 className="page-title">{t('settings.title')}</h1>
          <section className="profile-card">
            <span className="profile-avatar" aria-hidden="true">
              {emailInitials(ownerEmail)}
            </span>
            <div className="profile-details">
              <h2>{t('settings.profile')}</h2>
              <p>{ownerEmail}</p>
            </div>
          </section>
          <IonList className="settings-card">
            <IonItem
              className="reminder-row"
              button
              detail
              detailIcon={chevronForwardOutline}
              lines="full"
              routerLink="/reminders"
            >
              <span slot="start" className="row-icon" aria-hidden="true">
                <IonIcon icon={notificationsOutline} />
              </span>
              <IonLabel>
                <span>{t('reminders.title')}</span>
                {reminders && <span>{t('reminders.summary', reminders)}</span>}
              </IonLabel>
            </IonItem>
            <IonItem className="reminder-row" lines="full">
              <span slot="start" className="row-icon" aria-hidden="true">
                <IonIcon icon={languageOutline} />
              </span>
              <IonSelect
                label={t('settings.language')}
                labelPlacement="stacked"
                toggleIcon={chevronForwardOutline}
                okText={t('actions.ok')}
                cancelText={t('actions.cancel')}
                value={preferences.language}
                onIonChange={(event) => {
                  update({ language: event.detail.value as Preferences['language'] });
                }}
              >
                {languages.map((language) => (
                  <IonSelectOption key={language} value={language}>
                    {t(`language.${language}`)}
                  </IonSelectOption>
                ))}
              </IonSelect>
            </IonItem>
            <ExportItem />
          </IonList>
          <PasskeyList />
          <FlowerField className="settings-flowers" />
          <IonButton
            className="sign-out"
            fill="outline"
            expand="block"
            onClick={() => {
              confirmSignOut('signOut.confirm', 'signOut.action', '/api/auth/sign-out', false);
            }}
          >
            {t('signOut.action')}
          </IonButton>
          <IonButton
            className="w-link"
            fill="clear"
            expand="block"
            onClick={() => {
              confirmSignOut(
                'signOut.everywhereConfirm',
                'signOut.everywhere',
                '/api/auth/sign-out-all',
                true,
              );
            }}
          >
            {t('signOut.everywhere')}
          </IonButton>
          <EraseJournal email={ownerEmail} onErased={() => void leave()} />
        </main>
      </IonContent>
    </IonPage>
  );
}
