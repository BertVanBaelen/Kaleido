import { IonIcon, IonLabel, IonRouterOutlet, IonTabBar, IonTabButton, IonTabs } from '@ionic/react';
import { addOutline, calendarOutline, chatbubbleOutline, optionsOutline } from 'ionicons/icons';
import { useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';
import { Route, useLocation } from 'react-router-dom';
import { canAsk, onStatus } from '../offline';
import Ask from './Ask';
import Calendar from './Calendar';
import Categories from './Categories';
import Insights from './Insights';
import Log from './Log';
import Reminders from './Reminders';
import Settings from './Settings';

type Tab = 'calendar' | 'log' | 'ask' | 'categories';

const tabs: { tab: Tab; icon: string }[] = [
  { tab: 'calendar', icon: calendarOutline },
  { tab: 'log', icon: addOutline },
  { tab: 'ask', icon: chatbubbleOutline },
  { tab: 'categories', icon: optionsOutline },
];

export default function Tabs() {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const askable = useSyncExternalStore(onStatus, canAsk);
  const shown = tabs.filter(({ tab }) => tab !== 'ask' || askable);
  const index = shown.findIndex(({ tab }) => pathname.startsWith(`/${tab}`));
  // Ionic keeps an attribute whose value turns undefined, so Settings needs a value of its own.
  const current = shown[index]?.tab ?? 'none';
  // Where the pill behind the current tab goes, see shell.css.
  const place = { '--count': String(shown.length), '--tab': String(Math.max(index, 0)) };
  return (
    <IonTabs className="app-tabs">
      <IonRouterOutlet>
        <Route path="calendar" element={<Calendar />} />
        <Route path="log" element={<Log />} />
        <Route path="categories" element={<Categories />} />
        <Route path="ask" element={<Ask />} />
        <Route path="settings" element={<Settings />} />
        <Route path="reminders" element={<Reminders />} />
        <Route path="insights/:id" element={<Insights />} />
      </IonRouterOutlet>
      <IonTabBar slot="bottom" data-tab={current} style={place}>
        {shown.map(({ tab, icon }) => (
          <IonTabButton key={tab} tab={tab} href={`/${tab}`}>
            <IonIcon icon={icon} aria-hidden="true" />
            <IonLabel>{t(`tabs.${tab}`)}</IonLabel>
          </IonTabButton>
        ))}
      </IonTabBar>
    </IonTabs>
  );
}
