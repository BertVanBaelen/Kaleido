import {
  IonButton,
  IonContent,
  IonInput,
  IonPage,
  IonSpinner,
  IonText,
  useIonRouter,
  useIonViewDidEnter,
} from '@ionic/react';
import { useEffect, useRef, useState, type SyntheticEvent } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { useLocation } from 'react-router-dom';
import { ApiError, errorKey, loadSession, post } from '../api';
import BrandMark from '../components/BrandMark';
import FlowerField from '../components/whimsy/FlowerField';
import Sparkles from '../components/whimsy/Sparkles';
import { takePath } from '../landing';
import { refreshPush } from '../push';
import { useEntrance } from '../useEntrance';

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
  const [focused, setFocused] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ key: string; error: boolean }>();
  const working = useRef(false);
  const input = useRef<HTMLIonInputElement>(null);
  const entrance = useEntrance();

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
      void refreshPush();
      router.push(takePath(), 'root', 'replace');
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
    <IonPage className="auth-page verify-page">
      <IonContent fullscreen>
        <main className={`auth-shell verify-shell ${entrance}`}>
          <Sparkles
            spots={[
              { left: '77%', top: 70, size: 14 },
              { left: '85%', top: 120, size: 10, color: '#F2C4CE' },
            ]}
          />
          <section className="auth-hero verify-hero" aria-labelledby="verify-title">
            <BrandMark decorative />
            <h1 id="verify-title">{t('verify.title')}</h1>
            <p className="auth-intro verify-intro">
              <Trans
                i18nKey="verify.intro"
                values={{ email: challenge?.email ?? '' }}
                components={{ strong: <strong /> }}
              />
            </p>
          </section>
          <form
            className="verify-form"
            onSubmit={submit}
            onPaste={(event) => {
              // Read the whole paste: maxlength would cut "123 456" before the spaces are stripped.
              event.preventDefault();
              accept(event.clipboardData.getData('text'));
            }}
          >
            <div className={`verify-code-entry${focused ? ' verify-code-entry--focused' : ''}`}>
              <div className="verify-code-cells" aria-hidden="true">
                {Array.from({ length: 6 }, (_, index) => (
                  <span className="verify-code-cell" key={index}>
                    {code[index] ?? ''}
                  </span>
                ))}
              </div>
              <IonInput
                ref={input}
                className="verify-code-input"
                inputmode="numeric"
                autocomplete="one-time-code"
                maxlength={6}
                aria-label={t('verify.code')}
                value={code}
                disabled={busy}
                onIonFocus={() => {
                  setFocused(true);
                }}
                onIonBlur={() => {
                  setFocused(false);
                }}
                onIonInput={(event) => {
                  event.target.value = accept(event.detail.value ?? '');
                }}
              />
            </div>
            {message && (
              <IonText
                color={message.error ? 'danger' : 'medium'}
                role={message.error ? 'alert' : 'status'}
              >
                <p className="auth-feedback">{t(message.key)}</p>
              </IonText>
            )}
            {busy && <IonSpinner name="dots" className="ion-margin-top" />}
            <IonButton
              fill="clear"
              className="auth-link w-link"
              disabled={busy}
              onClick={() => {
                void resend();
              }}
            >
              {t('verify.resend')}
            </IonButton>
            <FlowerField className="verify-flowers" />
            <div className="footer-actions auth-actions">
              <IonButton
                type="button"
                fill="outline"
                disabled={busy}
                onClick={() => {
                  router.push('/sign-in', 'back', 'replace');
                }}
              >
                {t('actions.back')}
              </IonButton>
              <IonButton type="submit" disabled={busy || code.length !== 6}>
                {busy ? <IonSpinner name="dots" /> : t('verify.submit')}
              </IonButton>
            </div>
          </form>
        </main>
      </IonContent>
    </IonPage>
  );
}
