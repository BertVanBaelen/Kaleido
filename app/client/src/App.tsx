import {
  IonApp,
  IonContent,
  IonPage,
  IonRouterOutlet,
  IonText,
  useIonRouter,
  useIonToast,
} from '@ionic/react';
import { IonReactRouter } from '@ionic/react-router';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Navigate, Route } from 'react-router-dom';
import { ApiError, loadSession, storedSession } from './api';
import { applyUpdate, watchUpdates } from './appUpdate';
import { rememberPath } from './landing';
import { onStatus, startSync, syncStatus } from './offline';
import CategoryEditor from './pages/CategoryEditor';
import SignIn from './pages/SignIn';
import Tabs from './pages/Tabs';
import VerifyCode from './pages/VerifyCode';
import { refreshPush } from './push';

// A tapped reminder, which may arrive before the router is there to open it.
const tapped: { url: string | undefined; open: () => void } = {
  url: undefined,
  open: () => undefined,
};
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.addEventListener(
    'message',
    ({ data }: MessageEvent<{ open?: string }>) => {
      tapped.url = data.open;
      tapped.open();
    },
  );
}

const signedOutPaths = ['/sign-in', '/verify'];
const signedOutPath = () => signedOutPaths.includes(window.location.pathname);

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
    const settle = async () => {
      // A device that was signed in opens at once, also without a connection.
      const stored = await storedSession().catch(() => undefined);
      const session = loadSession();
      if (stored && !signedOutPath()) {
        session.catch(() => undefined);
        return 'ready';
      }
      try {
        await session;
        if (signedOutPath()) window.history.replaceState(null, '', '/calendar');
      } catch (error) {
        const status = error instanceof ApiError ? error.status : 0;
        if (status === 503) return 'unavailable';
        if (status === 401 && !signedOutPath()) {
          rememberPath();
          window.history.replaceState(null, '', '/sign-in');
        }
      }
      return 'ready';
    };
    void settle().then(setStatus);
  }, []);
  return status;
}

// What reaches the app from outside its screens: a session that ended, a tapped reminder, an update.
function Background() {
  const { t } = useTranslation();
  const router = useIonRouter();
  const [presentToast] = useIonToast();
  const latest = useRef({ router, presentToast, t });
  latest.current = { router, presentToast, t };

  useEffect(() => {
    const stopSync = startSync();
    const stopStatus = onStatus(() => {
      const { state, busy } = syncStatus();
      // While busy it is the outcome of an earlier round, from before signing in.
      if (state !== 'signedOut' || busy || signedOutPath()) return;
      rememberPath();
      latest.current.router.push('/sign-in', 'root', 'replace');
    });
    void refreshPush();
    tapped.open = () => {
      const { url } = tapped;
      tapped.url = undefined;
      if (!url) return;
      if (signedOutPath()) rememberPath(url);
      else latest.current.router.push(url);
    };
    tapped.open();
    return () => {
      stopSync();
      stopStatus();
      tapped.open = () => undefined;
    };
  }, []);

  useEffect(() => {
    watchUpdates(() => {
      const { presentToast, t } = latest.current;
      void presentToast({
        message: t('update.ready'),
        position: 'top',
        buttons: [
          { text: t('actions.later'), role: 'cancel' },
          { text: t('update.apply'), handler: () => void applyUpdate() },
        ],
      });
    }).catch(() => undefined);
  }, []);
  return null;
}

export default function App() {
  const status = useSessionStatus();
  return (
    <IonApp>
      {status === 'unavailable' && <Unavailable />}
      {status === 'ready' && (
        <IonReactRouter>
          <Background />
          <IonRouterOutlet>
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
