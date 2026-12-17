import {
  getConfig,
  IonBackButton,
  IonButton,
  IonButtons,
  IonContent,
  IonHeader,
  IonInput,
  IonPage,
  IonSpinner,
  IonText,
  IonTitle,
  IonToolbar,
  useIonRouter,
  useIonViewDidEnter,
} from '@ionic/react';
import { useEffect, useRef, useState, type SyntheticEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation } from 'react-router-dom';
import { ApiError, errorKey, loadSession, post } from '../api';

interface Challenge {
  challengeId: string;
  email: string;
}

export default function VerifyCode() {
  const { t, i18n } = useTranslation();
  const router = useIonRouter();
  const routed = useLocation().state as Challenge | null;
  const [challenge, setChallenge] = useState(routed);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ key: string; error: boolean }>();
  const working = useRef(false);
  const input = useRef<HTMLIonInputElement>(null);

  // A new code request from the sign-in screen starts over.
  useEffect(() => {
    if (routed) {
      setChallenge(routed);
      setCode('');
      setMessage(undefined);
    }
  }, [routed?.challengeId]);

  useIonViewDidEnter(() => {
    void input.current?.setFocus();
  });

  const run = async (action: () => Promise<void>) => {
    if (working.current) {
      return;
    }
    working.current = true;
    setBusy(true);
    setMessage(undefined);
    try {
      await action();
    } catch (failure) {
      const invalid = failure instanceof ApiError && failure.code === 'invalid_code';
      setMessage({ key: invalid ? 'verify.invalid' : errorKey(failure), error: true });
      setCode('');
    } finally {
      working.current = false;
      setBusy(false);
    }
  };

  const verify = (value: string) =>
    run(async () => {
      if (!challenge) {
        router.push('/sign-in', 'back', 'replace');
        return;
      }
      await post('/api/auth/verify', { challengeId: challenge.challengeId, code: value });
      await loadSession();
      router.push('/calendar', 'root', 'replace');
    });

  const resend = () =>
    run(async () => {
      if (!challenge) {
        router.push('/sign-in', 'back', 'replace');
        return;
      }
      const { challengeId } = await post<{ challengeId: string }>('/api/auth/code', {
        email: challenge.email,
        language: i18n.language,
      });
      setChallenge({ ...challenge, challengeId });
      setMessage({ key: 'verify.resent', error: false });
    });

  const accept = (value: string) => {
    const digits = value.replace(/\D/g, '').slice(0, 6);
    setCode(digits);
    if (digits.length === 6) {
      void verify(digits);
    }
    return digits;
  };

  const submit = (event: SyntheticEvent) => {
    event.preventDefault();
    if (code.length === 6) {
      void verify(code);
    }
  };

  return (
    <IonPage>
      <IonHeader>
        <IonToolbar>
          <IonButtons slot="start">
            <IonBackButton
              defaultHref="/sign-in"
              text={getConfig()?.get('mode') === 'ios' ? t('actions.back') : null}
            />
          </IonButtons>
          <IonTitle>{t('verify.title')}</IonTitle>
        </IonToolbar>
      </IonHeader>
      <IonContent className="ion-padding">
        <form
          onSubmit={submit}
          onPaste={(event) => {
            // Read the whole paste: maxlength would cut "123 456" before the spaces are stripped.
            event.preventDefault();
            accept(event.clipboardData.getData('text'));
          }}
        >
          <IonText>
            <p>{t('verify.intro', { email: challenge?.email ?? '' })}</p>
          </IonText>
          <IonInput
            ref={input}
            inputmode="numeric"
            autocomplete="one-time-code"
            maxlength={6}
            label={t('verify.code')}
            labelPlacement="floating"
            fill="outline"
            value={code}
            disabled={busy}
            onIonInput={(event) => {
              event.target.value = accept(event.detail.value ?? '');
            }}
          />
          {message && (
            <IonText color={message.error ? 'danger' : 'medium'} role="alert">
              <p>{t(message.key)}</p>
            </IonText>
          )}
          {busy && <IonSpinner name="dots" className="ion-margin-top" />}
          <IonButton
            fill="clear"
            expand="block"
            className="ion-margin-top"
            disabled={busy}
            onClick={() => void resend()}
          >
            {t('verify.resend')}
          </IonButton>
        </form>
      </IonContent>
    </IonPage>
  );
}
