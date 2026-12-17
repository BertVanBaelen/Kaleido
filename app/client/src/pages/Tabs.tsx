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
  IonText,
  IonTitle,
  IonToolbar,
} from '@ionic/react';
import { calendarOutline, createOutline, listOutline, settingsOutline } from 'ionicons/icons';
import { useTranslation } from 'react-i18next';
import { Navigate, Route } from 'react-router-dom';

type Tab = 'calendar' | 'log' | 'categories';

const tabs: { tab: Tab; icon: string }[] = [
  { tab: 'calendar', icon: calendarOutline },
  { tab: 'log', icon: createOutline },
  { tab: 'categories', icon: listOutline },
];

function EmptyTab({ tab }: { tab: Tab }) {
  const { t } = useTranslation();
  return (
    <IonPage>
      <IonHeader>
        <IonToolbar>
          <IonTitle>{t(`tabs.${tab}`)}</IonTitle>
          <IonButtons slot="end">
            <IonButton routerLink="/settings" aria-label={t('settings.open')}>
              <IonIcon slot="icon-only" icon={settingsOutline} />
            </IonButton>
          </IonButtons>
        </IonToolbar>
      </IonHeader>
      <IonContent className="ion-padding">
        <IonText color="medium">
          <p>{t(`empty.${tab}`)}</p>
        </IonText>
      </IonContent>
    </IonPage>
  );
}

export default function Tabs() {
  const { t } = useTranslation();
  return (
    <IonTabs>
      <IonRouterOutlet>
        {tabs.map(({ tab }) => (
          <Route key={tab} path={tab} element={<EmptyTab tab={tab} />} />
        ))}
        <Route path="*" element={<Navigate to="/calendar" replace />} />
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
