import {
  IonContent,
  IonIcon,
  IonLabel,
  IonPage,
  IonRouterOutlet,
  IonTabBar,
  IonTabButton,
  IonTabs,
} from '@ionic/react';
import { addOutline, calendarOutline, listOutline } from 'ionicons/icons';
import { useTranslation } from 'react-i18next';
import { Route } from 'react-router-dom';
import AppHeader from '../components/AppHeader';
import Categories from './Categories';

type Tab = 'calendar' | 'log' | 'categories';

const tabs: { tab: Tab; icon: string }[] = [
  { tab: 'calendar', icon: calendarOutline },
  { tab: 'log', icon: addOutline },
  { tab: 'categories', icon: listOutline },
];

function EmptyTab({ tab, icon }: { tab: Tab; icon: string }) {
  const { t } = useTranslation();
  return (
    <IonPage className="app-page">
      <AppHeader />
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
        <Route path="calendar" element={<EmptyTab tab="calendar" icon={calendarOutline} />} />
        <Route path="log" element={<EmptyTab tab="log" icon={addOutline} />} />
        <Route path="categories" element={<Categories />} />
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
