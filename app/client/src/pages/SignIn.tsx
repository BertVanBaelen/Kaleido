import { IonButton, IonContent, IonInput, IonPage, IonSpinner, IonText } from '@ionic/react';
import { useRef, useState, type SyntheticEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation, useNavigate } from 'react-router-dom';
import { errorKey, post } from '../api';
import BrandMark from '../components/BrandMark';

export default function SignIn() {
  const { t, i18n } = useTranslation();
  const location = useLocation();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const sending = useRef(false);
  const [error, setError] = useState<string>();

  const submit = async (event: SyntheticEvent) => {
    event.preventDefault();
    if (sending.current || !email.trim()) {
      return;
    }
    sending.current = true;
    setBusy(true);
    setError(undefined);
    try {
      const { challengeId } = await post<{ challengeId: string }>('/api/auth/code', {
        email: email.trim(),
        language: i18n.language,
      });
      void navigate('/verify', { state: { challengeId, email: email.trim() } });
    } catch (failure) {
      setError(errorKey(failure));
    } finally {
      sending.current = false;
      setBusy(false);
    }
  };

  return (
    <IonPage className="auth-page">
      <IonContent fullscreen className="ion-padding">
        <main className="auth-shell sign-in-shell">
          <section className="auth-hero" aria-labelledby="brand-title">
            <BrandMark className="brand-mark--large" />
            <h1 id="brand-title">Kaleido</h1>
            <p>{t('signIn.tagline')}</p>
            <div className="auth-colour-dots" aria-hidden="true">
              <span />
              <span />
              <span />
              <span />
              <span />
            </div>
          </section>
          <form className="auth-card" onSubmit={(event) => void submit(event)}>
            {new URLSearchParams(location.search).get('reason') ===
              'global-signout-auth-required' && (
              <IonText className="auth-notice" role="status">
                <p className="auth-feedback">{t('signOut.reauthenticateForEverywhere')}</p>
              </IonText>
            )}
            <div>
              <h2>{t('signIn.title')}</h2>
              <p className="auth-intro">{t('signIn.intro')}</p>
            </div>
            <IonInput
              type="email"
              autocomplete="email"
              inputmode="email"
              label={t('signIn.email')}
              labelPlacement="floating"
              fill="outline"
              required
              value={email}
              disabled={busy}
              onIonInput={(event) => {
                setEmail(event.detail.value ?? '');
              }}
            />
            {error && (
              <IonText color="danger" role="alert">
                <p className="auth-feedback">{t(error)}</p>
              </IonText>
            )}
            <IonButton type="submit" expand="block" disabled={busy}>
              {busy ? <IonSpinner name="dots" /> : t('signIn.submit')}
            </IonButton>
          </form>
        </main>
      </IonContent>
    </IonPage>
  );
}
