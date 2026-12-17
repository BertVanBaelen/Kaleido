import {
  IonButton,
  IonContent,
  IonHeader,
  IonInput,
  IonPage,
  IonSpinner,
  IonText,
  IonTitle,
  IonToolbar,
} from '@ionic/react';
import { useRef, useState, type SyntheticEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { errorKey, post } from '../api';

export default function SignIn() {
  const { t, i18n } = useTranslation();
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
    <IonPage>
      <IonHeader>
        <IonToolbar>
          <IonTitle>{t('signIn.title')}</IonTitle>
        </IonToolbar>
      </IonHeader>
      <IonContent className="ion-padding">
        <form onSubmit={(event) => void submit(event)}>
          <IonText>
            <p>{t('signIn.intro')}</p>
          </IonText>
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
              <p>{t(error)}</p>
            </IonText>
          )}
          <IonButton type="submit" expand="block" className="ion-margin-top" disabled={busy}>
            {busy ? <IonSpinner name="dots" /> : t('signIn.submit')}
          </IonButton>
        </form>
      </IonContent>
    </IonPage>
  );
}
