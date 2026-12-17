import { IonApp, IonContent, IonPage, IonRouterOutlet, IonText } from '@ionic/react';
import { IonReactRouter } from '@ionic/react-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Navigate, Route } from 'react-router-dom';
import { ApiError, loadSession } from './api';
import CategoryEditor from './pages/CategoryEditor';
import Settings from './pages/Settings';
import SignIn from './pages/SignIn';
import Tabs from './pages/Tabs';
import VerifyCode from './pages/VerifyCode';

const signedOutPaths = ['/sign-in', '/verify'];

function Unavailable() {
  const { t } = useTranslation();
  return (
    <IonPage>
      <IonContent className="ion-padding">
        <IonText>
          <p>{t('errors.unavailable')}</p>
        </IonText>
      </IonContent>
    </IonPage>
  );
}

// Settles the start URL from the session before the router renders, so no screen flashes.
function useSessionStatus() {
  const [status, setStatus] = useState<'checking' | 'ready' | 'unavailable'>('checking');
  useEffect(() => {
    const signedOutPath = () => signedOutPaths.includes(window.location.pathname);
    loadSession().then(
      () => {
        if (signedOutPath()) {
          window.history.replaceState(null, '', '/calendar');
        }
        setStatus('ready');
      },
      (error: unknown) => {
        const status = error instanceof ApiError ? error.status : 0;
        if (status === 503) {
          setStatus('unavailable');
          return;
        }
        if (status === 401 && !signedOutPath()) {
          window.history.replaceState(null, '', '/sign-in');
        }
        setStatus('ready');
      },
    );
  }, []);
  return status;
}

export default function App() {
  const status = useSessionStatus();
  return (
    <IonApp>
      {status === 'unavailable' && <Unavailable />}
      {status === 'ready' && (
        <IonReactRouter>
          <IonRouterOutlet>
            <Route path="/settings" element={<Settings />} />
            <Route path="/categories/:id" element={<CategoryEditor />} />
            <Route path="/sign-in" element={<SignIn />} />
            <Route path="/verify" element={<VerifyCode />} />
            <Route path="/" element={<Navigate to="/calendar" replace />} />
            <Route path="/*" element={<Tabs />} />
          </IonRouterOutlet>
        </IonReactRouter>
      )}
    </IonApp>
  );
}
