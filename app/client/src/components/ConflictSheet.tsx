import { IonButton, IonContent, IonHeader, IonModal, IonTitle, IonToolbar } from '@ionic/react';
import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { errorKey, ApiError } from '../api';
import { dayLabel, localDate, scoreColor, type Log } from '../journal';
import { discard, loadBlocked, onChanged, resubmit, type BlockedChange } from '../offline';

function Version({
  title,
  log,
  note,
  empty,
}: {
  title: string;
  log?: Log | undefined;
  note?: string;
  empty: string;
}) {
  return (
    <div className="conflict-version">
      <h4>{title}</h4>
      {log && (
        <p className="conflict-status">
          <span
            className="status-swatch"
            style={{ '--swatch': scoreColor(log.score) } as CSSProperties}
          />
          {log.statusName}
        </p>
      )}
      <p className="conflict-note">{note}</p>
      {!log && note === undefined && <p>{empty}</p>}
    </div>
  );
}

function Change({ change, onLeave }: { change: BlockedChange; onLeave: () => void }) {
  const { t, i18n } = useTranslation();
  const [busy, setBusy] = useState(false);
  const { operation, category, mine, theirs } = change;
  const { seq, date, log, blocked } = operation;
  const today = localDate(Intl.DateTimeFormat().resolvedOptions().timeZone, Date.now());
  const decide = (choice: (seq: number) => Promise<void>) => {
    setBusy(true);
    void choice(seq).finally(() => {
      setBusy(false);
    });
  };
  const conflict = blocked?.error === 'conflict';
  const aboutLog = blocked?.parts.includes('log') === true;
  const side = (title: string, version: BlockedChange['mine']) => (
    <Version
      title={title}
      empty={t(aboutLog ? 'conflict.nothing' : 'conflict.noNote')}
      log={aboutLog ? version.log : undefined}
      {...note(aboutLog ? version.log?.note : version.dayNote)}
    />
  );
  return (
    <section className="conflict-card">
      <h3>
        {aboutLog ? (category?.name ?? '') : t('calendar.dayNote')}
        <span>{dayLabel(date, today, i18n.language)}</span>
      </h3>
      <p>
        {conflict
          ? t('conflict.changedElsewhere')
          : `${t('conflict.refused')} ${t(errorKey(new ApiError(400, blocked?.error)))}`}
      </p>
      {side(t('conflict.mine'), mine)}
      {conflict && side(t('conflict.theirs'), theirs)}
      <div className="conflict-actions">
        {!conflict && log && (
          <IonButton
            expand="block"
            routerLink={`/log?category=${log.categoryId}&date=${date}`}
            onClick={onLeave}
          >
            {t('conflict.change')}
          </IonButton>
        )}
        <IonButton
          expand="block"
          fill={conflict || !log ? 'solid' : 'outline'}
          disabled={busy}
          onClick={() => {
            decide(resubmit);
          }}
        >
          {t(conflict ? 'conflict.keepMine' : 'actions.retry')}
        </IonButton>
        <IonButton
          expand="block"
          fill={conflict ? 'outline' : 'clear'}
          {...(!conflict && { color: 'danger' })}
          disabled={busy}
          onClick={() => {
            decide(discard);
          }}
        >
          {t(conflict ? 'conflict.keepTheirs' : 'conflict.discard')}
        </IonButton>
      </div>
    </section>
  );
}

const note = (text: string | null | undefined) => (text ? { note: text } : {});

// Every change the server did not accept, with the choices that settle it.
export default function ConflictSheet({
  isOpen,
  onClose,
}: {
  isOpen: boolean;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const modal = useRef<HTMLIonModalElement>(null);
  const [changes, setChanges] = useState<BlockedChange[]>([]);
  const close = useCallback(() => void modal.current?.dismiss(), []);

  useEffect(() => {
    if (!isOpen) return;
    const load = () =>
      void loadBlocked().then((loaded) => {
        setChanges(loaded);
        if (loaded.length === 0) close();
      });
    load();
    return onChanged(load);
  }, [isOpen, close]);

  return (
    <IonModal
      ref={modal}
      isOpen={isOpen}
      initialBreakpoint={0.9}
      breakpoints={[0, 0.9]}
      expandToScroll={false}
      onDidDismiss={onClose}
      className="status-sheet"
    >
      <IonHeader className="sheet-header">
        <IonToolbar>
          <IonTitle>{t('conflict.title')}</IonTitle>
        </IonToolbar>
      </IonHeader>
      <IonContent className="sheet-content">
        <div className="sheet-shell">
          {changes.map((change) => (
            <Change key={change.operation.seq} change={change} onLeave={close} />
          ))}
          <IonButton fill="clear" className="w-link" expand="block" onClick={close}>
            {t('actions.back')}
          </IonButton>
        </div>
      </IonContent>
    </IonModal>
  );
}
