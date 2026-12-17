import { IonIcon, IonLabel, IonRouterOutlet, IonTabBar, IonTabButton, IonTabs } from '@ionic/react';
import { addOutline, calendarOutline, listOutline } from 'ionicons/icons';
import { useTranslation } from 'react-i18next';
import { Route } from 'react-router-dom';
import Calendar from './Calendar';
import Categories from './Categories';
import Log from './Log';

type Tab = 'calendar' | 'log' | 'categories';

const tabs: { tab: Tab; icon: string }[] = [
  { tab: 'calendar', icon: calendarOutline },
  { tab: 'log', icon: addOutline },
  { tab: 'categories', icon: listOutline },
];

export default function Tabs() {
  const { t } = useTranslation();
  return (
    <IonTabs className="app-tabs">
      <IonRouterOutlet>
        <Route path="calendar" element={<Calendar />} />
        <Route path="log" element={<Log />} />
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
