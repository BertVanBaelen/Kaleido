import {
  IonButton,
  IonButtons,
  IonContent,
  IonHeader,
  IonIcon,
  IonLabel,
  IonPage,
  IonRouterOutlet,
  IonTabBar,
  IonTabButton,
  IonTabs,
  IonToolbar,
} from '@ionic/react';
import { calendarOutline, createOutline, listOutline } from 'ionicons/icons';
import { useTranslation } from 'react-i18next';
import { Route } from 'react-router-dom';
import { cachedOwnerEmail } from '../api';
import BrandMark from '../components/BrandMark';
import { emailInitials } from '../identity';

type Tab = 'calendar' | 'log' | 'categories';

const tabs: { tab: Tab; icon: string }[] = [
  { tab: 'calendar', icon: calendarOutline },
  { tab: 'log', icon: createOutline },
  { tab: 'categories', icon: listOutline },
];

function EmptyTab({ tab, icon }: { tab: Tab; icon: string }) {
  const { t } = useTranslation();
  const email = cachedOwnerEmail() ?? '';
  return (
    <IonPage className="app-page">
      <IonHeader className="app-header">
        <IonToolbar>
          <IonButtons slot="start" className="app-brand">
            <BrandMark decorative />
            <span>Kaleido</span>
          </IonButtons>
          <IonButtons slot="end">
            <IonButton
              routerLink="/settings"
              aria-label={t('settings.open')}
              className="avatar-link"
            >
              <span className="app-avatar" aria-hidden="true">
                {emailInitials(email)}
              </span>
            </IonButton>
          </IonButtons>
        </IonToolbar>
      </IonHeader>
      <IonContent className="app-content tab-content">
        <main className="page-shell">
          <h1 className="page-title">{t(`tabs.${tab}`)}</h1>
          <section className="empty-card">
            <span className="empty-icon" aria-hidden="true">
              <IonIcon icon={icon} />
            </span>
            <p>{t(`empty.${tab}`)}</p>
          </section>
        </main>
      </IonContent>
    </IonPage>
  );
}

export default function Tabs() {
  const { t } = useTranslation();
  return (
    <IonTabs className="app-tabs">
      <IonRouterOutlet>
        {tabs.map(({ tab, icon }) => (
          <Route key={tab} path={tab} element={<EmptyTab tab={tab} icon={icon} />} />
        ))}
      </IonRouterOutlet>
      <IonTabBar slot="bottom">
        {tabs.map(({ tab, icon }) => (
          <IonTabButton key={tab} tab={tab} href={`/${tab}`}>
            <IonIcon icon={icon} aria-hidden="true" />
            <IonLabel>{t(`tabs.${tab}`)}</IonLabel>
          </IonTabButton>
        ))}
      </IonTabBar>
    </IonTabs>
  );
}
