import { IonButton, useIonRouter } from '@ionic/react';
import { useState, useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';
import { rememberPath } from '../landing';
import { onStatus, sync, syncStatus } from '../offline';
import ConflictSheet from './ConflictSheet';

// What the owner should know about syncing; nothing when all is well. Signing in replaces the page, so
// one with unsaved input decides in `leave` when to go.
export default function SyncNotice({
  leave = (go) => {
    go();
  },
}: {
  leave?: (go: () => void) => void;
}) {
  const { t } = useTranslation();
  const router = useIonRouter();
  const { state, busy, waiting, blocked } = useSyncExternalStore(onStatus, syncStatus);
  const [reviewing, setReviewing] = useState(false);
  return (
    <>
      <div className="sync-notices" role="status">
        {state === 'offline' && (
          <div className="sync-notice">
            <p>{waiting > 0 ? t('sync.offlineWaiting', { count: waiting }) : t('sync.offline')}</p>
            <IonButton fill="clear" disabled={busy} onClick={() => void sync()}>
              {t('actions.retry')}
            </IonButton>
          </div>
        )}
        {state === 'expired' && (
          <div className="sync-notice">
            <p>{t('sync.expired')}</p>
            <IonButton
              fill="clear"
              onClick={() => {
                leave(() => {
                  rememberPath();
                  router.push('/sign-in');
                });
              }}
            >
              {t('sync.signIn')}
            </IonButton>
          </div>
        )}
        {state === 'idle' && busy && waiting > 0 && (
          <div className="sync-notice is-sending">
            <p>{t('sync.sending')}</p>
          </div>
        )}
        {blocked > 0 && (
          <div className="sync-notice">
            <p>{t('sync.blocked', { count: blocked })}</p>
            <IonButton
              fill="clear"
              onClick={() => {
                setReviewing(true);
              }}
            >
              {t('sync.review')}
            </IonButton>
          </div>
        )}
      </div>
      <ConflictSheet
        isOpen={reviewing}
        onClose={() => {
          setReviewing(false);
        }}
      />
    </>
  );
}
