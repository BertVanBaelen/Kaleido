import { IonButton, useIonAlert, useIonToast } from '@ionic/react';
import { useTranslation } from 'react-i18next';
import { ApiError, errorKey, post } from '../api';

type Answer = CustomEvent<{ role?: string; data?: { values?: { code?: string } } }>;

// Every question starts after the one before it is gone: Ionic ignores a second one until then.
export default function EraseJournal({ email, onErased }: { email: string; onErased: () => void }) {
  const { t, i18n } = useTranslation();
  const [presentAlert] = useIonAlert();
  const [presentToast] = useIonToast();

  const showError = (error: unknown) =>
    void presentToast({
      message: t(errorKey(error)),
      duration: 4000,
      position: 'top',
      color: 'danger',
    });

  const explain = () =>
    void presentAlert({
      header: t('erase.confirm'),
      message: t('erase.detail', { email }),
      buttons: [
        { text: t('actions.cancel'), role: 'cancel' },
        { text: t('erase.sendCode'), role: 'destructive' },
      ],
      onDidDismiss: ({ detail }: Answer) => {
        if (detail.role === 'destructive') sendCode().catch(showError);
      },
    });

  const sendCode = async () => {
    const { challengeId } = await post<{ challengeId: string }>('/api/auth/code', {
      email,
      language: i18n.language,
    });
    askCode(challengeId, t('erase.enterCode', { email }));
  };

  const askCode = (challengeId: string, message: string) =>
    void presentAlert({
      header: t('erase.action'),
      message,
      inputs: [
        {
          name: 'code',
          type: 'text',
          placeholder: t('verify.code'),
          attributes: { inputmode: 'numeric', autocomplete: 'one-time-code', maxlength: 6 },
        },
      ],
      buttons: [
        { text: t('actions.cancel'), role: 'cancel' },
        { text: t('erase.final'), role: 'destructive' },
      ],
      onDidDismiss: ({ detail }: Answer) => {
        if (detail.role !== 'destructive') return;
        erase(challengeId, detail.data?.values?.code?.trim() ?? '').catch(showError);
      },
    });

  const erase = async (challengeId: string, code: string) => {
    try {
      if (!/^\d{6}$/.test(code)) throw new ApiError(400, 'invalid_code');
      await post('/api/auth/erase', { challengeId, code });
    } catch (error) {
      if (!(error instanceof ApiError) || error.code !== 'invalid_code') throw error;
      askCode(challengeId, t('verify.invalid'));
      return;
    }
    onErased();
  };

  return (
    <IonButton className="w-link" fill="clear" expand="block" onClick={explain}>
      {t('erase.action')}
    </IonButton>
  );
}
