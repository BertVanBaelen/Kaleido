import {
  IonButton,
  IonIcon,
  IonItem,
  IonLabel,
  IonList,
  useIonAlert,
  useIonToast,
  useIonViewWillEnter,
} from '@ionic/react';
import { addOutline, keyOutline, trashOutline } from 'ionicons/icons';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  addPasskey,
  isCancelled,
  listPasskeys,
  passkeyErrorKey,
  passkeysSupported,
  removePasskey,
  type Passkey,
} from '../passkeys';

// Only with a connection: without one there is no list, and so nothing to show.
export default function PasskeyList() {
  const { t, i18n } = useTranslation();
  const [presentAlert] = useIonAlert();
  const [presentToast] = useIonToast();
  const [passkeys, setPasskeys] = useState<Passkey[]>();
  const [busy, setBusy] = useState(false);

  const load = () => listPasskeys().then(setPasskeys, () => undefined);
  useIonViewWillEnter(() => void load());

  const change = async (work: () => Promise<void>, done: string) => {
    setBusy(true);
    try {
      await work();
      await load();
      void presentToast({ message: t(done), duration: 3000, position: 'top' });
    } catch (error) {
      if (!isCancelled(error)) {
        const message = t(passkeyErrorKey(error));
        void presentToast({ message, duration: 4000, position: 'top', color: 'danger' });
      }
    } finally {
      setBusy(false);
    }
  };

  const remove = ({ id, name }: Passkey) =>
    void presentAlert({
      header: t('passkeys.removeConfirm', { name }),
      message: t('passkeys.removeDetail'),
      buttons: [
        { text: t('actions.cancel'), role: 'cancel' },
        {
          text: t('passkeys.remove'),
          role: 'destructive',
          handler: () => void change(() => removePasskey(id), 'passkeys.removed'),
        },
      ],
    });

  if (!passkeys || (passkeys.length === 0 && !passkeysSupported())) return null;
  return (
    <IonList className="settings-card" aria-label={t('passkeys.title')}>
      {passkeys.map((passkey) => (
        <IonItem key={passkey.id} className="reminder-row" lines="full">
          <span slot="start" className="row-icon" aria-hidden="true">
            <IonIcon icon={keyOutline} />
          </span>
          <IonLabel>
            <span>{t('passkeys.on', { name: passkey.name })}</span>
            <span>
              {t('passkeys.added', {
                date: new Intl.DateTimeFormat(i18n.language, { dateStyle: 'long' }).format(
                  passkey.createdAt,
                ),
              })}
            </span>
          </IonLabel>
          <IonButton
            slot="end"
            fill="clear"
            color="danger"
            disabled={busy}
            aria-label={t('passkeys.removeLabel', { name: passkey.name })}
            onClick={() => {
              remove(passkey);
            }}
          >
            <IonIcon slot="icon-only" icon={trashOutline} aria-hidden="true" />
          </IonButton>
        </IonItem>
      ))}
      {passkeysSupported() && (
        <IonItem
          className="reminder-row"
          button
          detail={false}
          lines="none"
          disabled={busy}
          onClick={() => void change(addPasskey, 'passkeys.ready')}
        >
          <span slot="start" className="row-icon" aria-hidden="true">
            <IonIcon icon={addOutline} />
          </span>
          <IonLabel>
            <span>{t('passkeys.add')}</span>
            <span>{t('passkeys.addDetail')}</span>
          </IonLabel>
        </IonItem>
      )}
    </IonList>
  );
}
