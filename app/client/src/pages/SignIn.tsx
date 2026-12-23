import {
  IonButton,
  IonContent,
  IonIcon,
  IonInput,
  IonPage,
  IonSpinner,
  IonText,
  useIonAlert,
  useIonRouter,
} from '@ionic/react';
import { keyOutline } from 'ionicons/icons';
import { useRef, useState, type CSSProperties, type SyntheticEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation, useNavigate } from 'react-router-dom';
import { errorKey, loadSession, post } from '../api';
import BrandMark from '../components/BrandMark';
import FlowerField from '../components/whimsy/FlowerField';
import Garland from '../components/whimsy/Garland';
import { scoreColor } from '../journal';
import { takePath } from '../landing';
import { unsentChanges } from '../offline';
import { askPasskey, passkeyErrorKey, passkeysSupported } from '../passkeys';
import { refreshPush } from '../push';
import { useEntrance } from '../useEntrance';

const beadScores = [8, 25, 6, 48, 20, 74, 10];

export default function SignIn() {
  const { t, i18n } = useTranslation();
  const location = useLocation();
  const navigate = useNavigate();
  const router = useIonRouter();
  const [presentAlert] = useIonAlert();
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const sending = useRef(false);
  const [error, setError] = useState<string>();
  const entrance = useEntrance();

  const run = async (work: () => Promise<void>, describe: (error: unknown) => string) => {
    if (sending.current) return;
    sending.current = true;
    setBusy(true);
    setError(undefined);
    try {
      await work();
    } catch (failure) {
      setError(describe(failure));
    } finally {
      sending.current = false;
      setBusy(false);
    }
  };

  // Signing in as someone else deletes what this device could not send yet, so that is asked first.
  const mayContinue = async (isSame: (owner: { user?: number; email: string }) => boolean) => {
    const unsent = await unsentChanges().catch(() => undefined);
    if (!unsent?.count || !unsent.email) return true;
    const { count, user, email: owner } = unsent;
    if (isSame({ ...(user !== undefined && { user }), email: owner })) return true;
    return new Promise<boolean>((resolve) => {
      void presentAlert({
        header: t('signOut.unsent', { count }),
        message: t('signIn.otherUser', { count, email: owner }),
        buttons: [
          { text: t('actions.cancel'), role: 'cancel' },
          { text: t('signIn.discard'), role: 'destructive' },
        ],
        onDidDismiss: (event: CustomEvent<{ role?: string }>) => {
          resolve(event.detail.role === 'destructive');
        },
      });
    });
  };

  const submit = (event: SyntheticEvent) => {
    event.preventDefault();
    const address = email.trim();
    if (!address) return;
    void run(async () => {
      if (!(await mayContinue((owner) => owner.email === address.toLowerCase()))) return;
      const { challengeId } = await post<{ challengeId: string }>('/api/auth/code', {
        email: address,
        language: i18n.language,
      });
      void navigate('/verify', { state: { challengeId, email: address } });
    }, errorKey);
  };

  const usePasskey = () =>
    void run(async () => {
      const passkey = await askPasskey();
      if (!(await mayContinue((owner) => owner.user === passkey.user))) return;
      await passkey.signIn();
      await loadSession();
      void refreshPush();
      router.push(takePath(), 'root', 'replace');
    }, passkeyErrorKey);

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
            <form className="auth-card" onSubmit={submit}>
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
              {passkeysSupported() && (
                <>
                  <div className="auth-or">{t('signIn.or')}</div>
                  <IonButton
                    type="button"
                    fill="outline"
                    expand="block"
                    disabled={busy}
                    onClick={usePasskey}
                  >
                    <IonIcon slot="start" icon={keyOutline} aria-hidden="true" />
                    {t('signIn.passkey')}
                  </IonButton>
                </>
              )}
            </form>
          </div>
        </main>
      </IonContent>
    </IonPage>
  );
}
