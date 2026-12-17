import {
  IonContent,
  IonIcon,
  IonLabel,
  IonPage,
  IonRouterOutlet,
  IonTabBar,
  IonTabButton,
  IonTabs,
  useIonViewWillEnter,
} from '@ionic/react';
import { addOutline, calendarOutline, listOutline } from 'ionicons/icons';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Route } from 'react-router-dom';
import AppHeader from '../components/AppHeader';
import { loadJournal } from '../journal';
import Categories from './Categories';
import FirstRun from './FirstRun';

type Tab = 'calendar' | 'log' | 'categories';

const tabs: { tab: Tab; icon: string }[] = [
  { tab: 'calendar', icon: calendarOutline },
  { tab: 'log', icon: addOutline },
  { tab: 'categories', icon: listOutline },
];

// Placeholder until the calendar and log screens land; it already offers the first run.
function EmptyTab({ tab, icon }: { tab: Tab; icon: string }) {
  const { t } = useTranslation();
  const [empty, setEmpty] = useState(false);
  const load = () => {
    loadJournal().then(
      (journal) => {
        setEmpty(journal.categories.length === 0);
      },
      () => {
        setEmpty(false);
      },
    );
  };
  useIonViewWillEnter(load);
  return (
    <IonPage className="app-page">
      <AppHeader />
      <IonContent className="app-content tab-content">
        <main className="page-shell">
          {empty ? (
            <FirstRun onCreated={load} />
          ) : (
            <>
              <h1 className="page-title">{t(`tabs.${tab}`)}</h1>
              <section className="empty-card">
                <span className="empty-icon" aria-hidden="true">
                  <IonIcon icon={icon} />
                </span>
                <p>{t(`empty.${tab}`)}</p>
              </section>
            </>
          )}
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
