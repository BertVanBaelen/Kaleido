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
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { cachedPreferences, savePreferences, type Preferences } from '../preferences';

const themes: Preferences['theme'][] = ['system', 'light', 'dark'];
const palettes: Preferences['palette'][] = ['lavender', 'forest', 'sunset', 'rose'];
const languages: Preferences['language'][] = ['nl', 'en'];

export default function Settings() {
  const { t } = useTranslation();
  const router = useIonRouter();
  const [presentToast] = useIonToast();
  const [presentAlert] = useIonAlert();
  const [preferences, setPreferences] = useState(cachedPreferences);

  const showError = (key: string) =>
    void presentToast({ message: t(key), duration: 4000, position: 'top', color: 'danger' });

  const update = (change: Partial<Preferences>) => {
    const previous = preferences;
    const next = { ...previous, ...change };
    setPreferences(next);
    savePreferences(next).catch(() => {
      setPreferences(previous);
      showError('settings.saveFailed');
    });
  };

  const signOut = async (path: string) => {
    const response = await fetch(path, { method: 'POST', credentials: 'same-origin' }).catch(
      () => undefined,
    );
    // 401 means this device was already signed out.
    if (!response || (!response.ok && response.status !== 401)) {
      showError('settings.signOutFailed');
      return;
    }
    router.push('/sign-in', 'root', 'replace');
  };

  const confirmSignOut = (header: string, action: string, path: string) =>
    void presentAlert({
      header: t(header),
      buttons: [
        { text: t('actions.cancel'), role: 'cancel' },
        { text: t(action), role: 'destructive', handler: () => void signOut(path) },
      ],
    });

  return (
    <IonPage>
      <IonHeader>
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
      <IonContent>
        <IonList inset>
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
        <IonList inset>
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
        <IonList inset>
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
        <IonList inset>
          <IonListHeader>
            <IonLabel>{t('settings.account')}</IonLabel>
          </IonListHeader>
          <IonItem
            button
            detail={false}
            onClick={() => {
              confirmSignOut('signOut.confirm', 'signOut.action', '/api/auth/sign-out');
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
              );
            }}
          >
            <IonLabel color="danger">{t('signOut.everywhere')}</IonLabel>
          </IonItem>
        </IonList>
      </IonContent>
    </IonPage>
  );
}
