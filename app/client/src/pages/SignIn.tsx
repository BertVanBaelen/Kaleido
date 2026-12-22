import { IonButton, IonContent, IonInput, IonPage, IonSpinner, IonText } from '@ionic/react';
import { useRef, useState, type CSSProperties, type SyntheticEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation, useNavigate } from 'react-router-dom';
import { errorKey, post } from '../api';
import BrandMark from '../components/BrandMark';
import FlowerField from '../components/whimsy/FlowerField';
import Garland from '../components/whimsy/Garland';
import { scoreColor } from '../journal';
import { useEntrance } from '../useEntrance';

const beadScores = [8, 25, 6, 48, 20, 74, 10];

export default function SignIn() {
  const { t, i18n } = useTranslation();
  const location = useLocation();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const sending = useRef(false);
  const [error, setError] = useState<string>();
  const entrance = useEntrance();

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
    <IonPage className="auth-page sign-in-page">
      <IonContent fullscreen>
        <main className={`auth-shell sign-in-shell ${entrance}`}>
          <Garland />
          <section className="auth-hero" aria-labelledby="brand-title">
            <BrandMark className="brand-mark--large" />
            <h1 id="brand-title">Kaleido</h1>
            <p>{t('signIn.tagline')}</p>
            <div className="auth-colour-dots" aria-hidden="true">
              {beadScores.map((score) => (
                <span
                  key={score}
                  className="w-bead"
                  style={{ '--swatch': scoreColor(score) } as CSSProperties}
                />
              ))}
            </div>
          </section>
          <div className="sign-in-bottom">
            <FlowerField className="sign-in-flowers" />
            <form className="auth-card" onSubmit={(event) => void submit(event)}>
              {new URLSearchParams(location.search).get('reason') ===
                'global-signout-auth-required' && (
                <IonText className="auth-notice" role="status">
                  <p className="auth-feedback">{t('signOut.reauthenticateForEverywhere')}</p>
                </IonText>
              )}
              <div className="visually-hidden">
                <h2>{t('signIn.title')}</h2>
                <p>{t('signIn.intro')}</p>
              </div>
              <IonInput
                className="form-field"
                type="email"
                autocomplete="email"
                inputmode="email"
                label={t('signIn.email')}
                labelPlacement="stacked"
                placeholder={t('signIn.emailPlaceholder')}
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
          </div>
        </main>
      </IonContent>
    </IonPage>
  );
}
