import { IonButton, IonButtons, IonHeader, IonToolbar } from '@ionic/react';
import { useTranslation } from 'react-i18next';
import { cachedOwnerEmail } from '../api';
import { emailInitials } from '../identity';
import Sparkles from './whimsy/Sparkles';
import Tulip from './whimsy/Tulip';

interface Props {
  // The category editor: no way out to Settings that would lose a half-filled form.
  brandOnly?: boolean;
  settingsActive?: boolean;
}

export default function AppHeader({ brandOnly = false, settingsActive = false }: Props) {
  const { t } = useTranslation();
  return (
    <IonHeader className="app-header">
      <IonToolbar>
        <IonButtons slot="start" className="app-brand">
          <Tulip size={28} />
          <span>Kaleido</span>
        </IonButtons>
        {!brandOnly && (
          <IonButtons slot="end">
            <IonButton
              routerLink="/settings"
              aria-label={t('settings.open')}
              aria-current={settingsActive ? 'page' : undefined}
              className="avatar-link"
            >
              <span
                className={settingsActive ? 'app-avatar is-active' : 'app-avatar'}
                aria-hidden="true"
              >
                {emailInitials(cachedOwnerEmail() ?? '')}
              </span>
            </IonButton>
          </IonButtons>
        )}
      </IonToolbar>
      <Sparkles
        spots={[
          { left: '60%', top: 24, size: 14 },
          { left: '70%', top: 46, size: 10, color: '#F2C4CE' },
        ]}
      />
    </IonHeader>
  );
}
