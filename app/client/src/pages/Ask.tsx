import { IonButton, IonContent, IonPage, IonSpinner, IonTextarea } from '@ionic/react';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';
import { api, ApiError, cachedOwnerEmail, errorKey, storedSession } from '../api';
import AppHeader from '../components/AppHeader';
import SyncNotice from '../components/SyncNotice';
import { onStatus, sync } from '../offline';
import { useEntrance } from '../useEntrance';

interface Answer {
  question: string;
  answer: string;
  looked: boolean;
}

// The server waits 55 seconds for Home AI.
const waitFor = 60_000;
const codes: Record<string, string> = {
  ai_limit: 'ask.limit',
  ai_setup: 'ask.setup',
  ai_mcp: 'ask.mcp',
  ai_provider: 'ask.provider',
  ai_failed: 'ask.provider',
  ai_unreachable: 'ask.unreachable',
};

const problem = (error: unknown) => {
  if (!(error instanceof ApiError)) return 'ask.noAnswer';
  // Switched off since this device last synced.
  if (error.status === 404) return 'ask.setup';
  return codes[error.code ?? ''] ?? errorKey(error);
};

function AskForm({ owner }: { owner: string | undefined }) {
  const { t, i18n } = useTranslation();
  const [question, setQuestion] = useState('');
  const [busy, setBusy] = useState(false);
  const [answer, setAnswer] = useState<Answer>();
  const [error, setError] = useState<string>();
  // The request being waited for; anything else was stopped.
  const current = useRef<AbortController>(undefined);
  useEffect(
    () => () => {
      current.current?.abort();
    },
    [],
  );

  const ask = async () => {
    const text = question.trim();
    if (text === '' || busy) return;
    const request = new AbortController();
    current.current = request;
    const timer = setTimeout(() => {
      request.abort();
    }, waitFor);
    setBusy(true);
    setError(undefined);
    setAnswer(undefined);
    try {
      // What was just logged has to be on the server before the model looks it up.
      await sync();
      // Someone else may have signed in on this device since: never ask in one name and show in another.
      const session = await storedSession();
      if (session?.email !== owner) return;
      const result = await api<Pick<Answer, 'answer' | 'looked'>>('/api/ask', {
        method: 'POST',
        headers: { 'x-kaleido-user': String(session?.id) },
        body: JSON.stringify({ question: text, language: i18n.language }),
        signal: request.signal,
      });
      if (current.current !== request) return;
      setAnswer({ ...result, question: text });
    } catch (error) {
      if (current.current === request) setError(problem(error));
    } finally {
      clearTimeout(timer);
      if (current.current === request) setBusy(false);
    }
  };

  const stop = () => {
    current.current?.abort();
    current.current = undefined;
    setBusy(false);
  };

  return (
    <>
      <form
        className="w-card ask-card"
        onSubmit={(event) => {
          event.preventDefault();
          void ask();
        }}
      >
        <IonTextarea
          className="form-field"
          label={t('ask.label')}
          labelPlacement="stacked"
          placeholder={t('ask.placeholder')}
          autoGrow
          maxlength={300}
          value={question}
          onIonInput={(event) => {
            setQuestion(event.detail.value ?? '');
          }}
        />
        <IonButton type="submit" expand="block" disabled={busy || question.trim() === ''}>
          {t('ask.send')}
        </IonButton>
      </form>
      {busy && (
        <div className="ask-wait">
          <IonSpinner />
          <p role="status">{t('ask.thinking')}</p>
          <IonButton fill="clear" onClick={stop}>
            {t('ask.stop')}
          </IonButton>
        </div>
      )}
      {error && (
        <p className="form-error w-card" role="alert">
          {t(error)}
        </p>
      )}
      <div aria-live="polite">
        {answer && (
          <section className="w-card ask-answer">
            <h2>{answer.question}</h2>
            {/* The model's words: always as plain text. */}
            <p>{answer.answer}</p>
            {!answer.looked && <p className="form-hint">{t('ask.unchecked')}</p>}
          </section>
        )}
      </div>
    </>
  );
}

export default function Ask() {
  const { t } = useTranslation();
  const entrance = useEntrance();
  // Another person on this device gets an empty page: nothing typed or answered carries over.
  const owner = useSyncExternalStore(onStatus, cachedOwnerEmail);
  return (
    <IonPage className="app-page">
      <AppHeader />
      <IonContent fullscreen className="app-content">
        <main className={`page-shell ask-shell ${entrance}`}>
          <SyncNotice />
          <h1 className="page-title">{t('ask.title')}</h1>
          <p className="form-hint">{t('ask.privacy')}</p>
          <AskForm key={owner} owner={owner} />
        </main>
      </IonContent>
    </IonPage>
  );
}
