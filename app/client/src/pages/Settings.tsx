import {
  getConfig,
  IonBackButton,
  IonButtons,
  IonContent,
  IonHeader,
  IonItem,
  IonLabel,
  IonList,
  IonListHeader,
  IonPage,
  IonRadio,
  IonRadioGroup,
  IonSegment,
  IonSegmentButton,
  IonSelect,
  IonSelectOption,
  IonTitle,
  IonToolbar,
  useIonAlert,
  useIonRouter,
  useIonToast,
} from '@ionic/react';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { cachedOwnerEmail, clearOwnerEmail } from '../api';
import { emailInitials } from '../identity';
import { cachedPreferences, savePreferences, type Preferences } from '../preferences';
import { signOutDisposition } from '../signOut';

const themes: Preferences['theme'][] = ['system', 'light', 'dark'];
const palettes: Preferences['palette'][] = ['lavender', 'forest', 'sunset', 'rose'];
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
  const ownerEmail = cachedOwnerEmail() ?? '';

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
    clearOwnerEmail();
    router.push('/sign-in', 'root', 'replace');
  };

  const confirmSignOut = (header: string, action: string, path: string, everywhere: boolean) =>
    void presentAlert({
      header: t(header),
      buttons: [
        { text: t('actions.cancel'), role: 'cancel' },
        {
          text: t(action),
          role: 'destructive',
          handler: () => void signOut(path, everywhere),
        },
      ],
    });

  return (
    <IonPage className="app-page settings-page">
      <IonHeader className="app-header">
        <IonToolbar>
          <IonButtons slot="start">
            <IonBackButton
              defaultHref="/calendar"
              text={getConfig()?.get('mode') === 'ios' ? t('actions.back') : null}
            />
          </IonButtons>
          <IonTitle>{t('settings.title')}</IonTitle>
        </IonToolbar>
      </IonHeader>
      <IonContent className="app-content settings-content">
        <main className="settings-shell">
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
            <IonListHeader>
              <IonLabel>{t('settings.appearance')}</IonLabel>
            </IonListHeader>
            <IonItem>
              <IonSegment
                aria-label={t('settings.theme')}
                value={preferences.theme}
                onIonChange={(event) => {
                  update({ theme: event.detail.value as Preferences['theme'] });
                }}
              >
                {themes.map((theme) => (
                  <IonSegmentButton key={theme} value={theme}>
                    <IonLabel>{t(`theme.${theme}`)}</IonLabel>
                  </IonSegmentButton>
                ))}
              </IonSegment>
            </IonItem>
          </IonList>
          <IonList className="settings-card">
            <IonListHeader>
              <IonLabel>{t('settings.palette')}</IonLabel>
            </IonListHeader>
            <IonRadioGroup
              value={preferences.palette}
              onIonChange={(event) => {
                update({ palette: event.detail.value as Preferences['palette'] });
              }}
            >
              {palettes.map((palette) => (
                <IonItem key={palette}>
                  <span
                    slot="start"
                    className="palette-swatch"
                    data-palette={palette}
                    aria-hidden="true"
                  />
                  <IonRadio value={palette}>{t(`palette.${palette}`)}</IonRadio>
                </IonItem>
              ))}
            </IonRadioGroup>
          </IonList>
          <IonList className="settings-card">
            <IonItem>
              <IonSelect
                label={t('settings.language')}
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
          </IonList>
          <IonList className="settings-card">
            <IonListHeader>
              <IonLabel>{t('settings.account')}</IonLabel>
            </IonListHeader>
            <IonItem
              button
              detail={false}
              onClick={() => {
                confirmSignOut('signOut.confirm', 'signOut.action', '/api/auth/sign-out', false);
              }}
            >
              <IonLabel color="danger">{t('signOut.action')}</IonLabel>
            </IonItem>
            <IonItem
              button
              detail={false}
              onClick={() => {
                confirmSignOut(
                  'signOut.everywhereConfirm',
                  'signOut.everywhere',
                  '/api/auth/sign-out-all',
                  true,
                );
              }}
            >
              <IonLabel color="danger">{t('signOut.everywhere')}</IonLabel>
            </IonItem>
          </IonList>
        </main>
      </IonContent>
    </IonPage>
  );
}
