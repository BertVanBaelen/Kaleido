import { IonApp, IonContent, IonPage, IonRouterOutlet, IonText } from '@ionic/react';
import { IonReactRouter } from '@ionic/react-router';
import { useTranslation } from 'react-i18next';
import { Navigate, Route } from 'react-router-dom';
import Settings from './pages/Settings';
import Tabs from './pages/Tabs';

// Placeholder until the sign-in screens exist.
function SignedOut() {
  const { t } = useTranslation();
  return (
    <IonPage>
      <IonContent className="ion-padding">
        <IonText>
          <p>{t('signOut.done')}</p>
        </IonText>
      </IonContent>
    </IonPage>
  );
}

export default function App() {
  return (
    <IonApp>
      <IonReactRouter>
        <IonRouterOutlet>
          <Route path="/settings" element={<Settings />} />
          <Route path="/sign-in" element={<SignedOut />} />
          <Route path="/" element={<Navigate to="/calendar" replace />} />
          <Route path="/*" element={<Tabs />} />
        </IonRouterOutlet>
      </IonReactRouter>
    </IonApp>
  );
}
