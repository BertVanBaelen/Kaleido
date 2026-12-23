import { IonIcon, IonLabel, IonRouterOutlet, IonTabBar, IonTabButton, IonTabs } from '@ionic/react';
import { addOutline, calendarOutline, optionsOutline } from 'ionicons/icons';
import { useTranslation } from 'react-i18next';
import { Route, useLocation } from 'react-router-dom';
import Calendar from './Calendar';
import Categories from './Categories';
import Insights from './Insights';
import Log from './Log';
import Reminders from './Reminders';
import Settings from './Settings';

type Tab = 'calendar' | 'log' | 'categories';

const tabs: { tab: Tab; icon: string }[] = [
  { tab: 'calendar', icon: calendarOutline },
  { tab: 'log', icon: addOutline },
  { tab: 'categories', icon: optionsOutline },
];

export default function Tabs() {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  // Ionic keeps an attribute whose value turns undefined, so Settings needs a value of its own.
  const current = tabs.find(({ tab }) => pathname.startsWith(`/${tab}`))?.tab ?? 'none';
  return (
    <IonTabs className="app-tabs">
      <IonRouterOutlet>
        <Route path="calendar" element={<Calendar />} />
        <Route path="log" element={<Log />} />
        <Route path="categories" element={<Categories />} />
        <Route path="settings" element={<Settings />} />
        <Route path="reminders" element={<Reminders />} />
        <Route path="insights/:id" element={<Insights />} />
      </IonRouterOutlet>
      <IonTabBar slot="bottom" data-tab={current}>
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
