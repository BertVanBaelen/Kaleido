import { IonButton, IonButtons, IonHeader, IonToolbar } from '@ionic/react';
import { useTranslation } from 'react-i18next';
import { cachedOwnerEmail } from '../api';
import { emailInitials } from '../identity';
import BrandMark from './BrandMark';

export default function AppHeader() {
  const { t } = useTranslation();
  return (
    <IonHeader className="app-header">
      <IonToolbar>
        <IonButtons slot="start" className="app-brand">
          <BrandMark decorative />
          <span>Kaleido</span>
        </IonButtons>
        <IonButtons slot="end">
          <IonButton routerLink="/settings" aria-label={t('settings.open')} className="avatar-link">
            <span className="app-avatar" aria-hidden="true">
              {emailInitials(cachedOwnerEmail() ?? '')}
            </span>
          </IonButton>
        </IonButtons>
      </IonToolbar>
    </IonHeader>
  );
}
