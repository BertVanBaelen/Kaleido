import {
  IonButton,
  IonContent,
  IonFooter,
  IonHeader,
  IonInput,
  IonModal,
  IonRange,
  IonTitle,
  IonToolbar,
} from '@ionic/react';
import { useRef, useState, type CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { scoreColor, scoreWord, sortStatuses, type Status } from '../journal';

export interface StatusEditing {
  status: Status;
  isNew: boolean;
  // Saved statuses keep their logs' meaning, so they are retired instead of removed.
  removable: boolean;
}

interface FormProps {
  editing: StatusEditing;
  statuses: Status[];
  onSave: (status: Status) => void;
  onRemove: () => void;
  onCancel: () => void;
}

function StatusForm({ editing, statuses, onSave, onRemove, onCancel }: FormProps) {
  const { t } = useTranslation();
  const [name, setName] = useState(editing.status.name);
  const [score, setScore] = useState(editing.status.score);
  const draft = { ...editing.status, name: name.trim(), score };
  const listed = statuses.some((status) => status.id === draft.id)
    ? statuses.map((status) => (status.id === draft.id ? draft : status))
    : [...statuses, draft];
  const order = sortStatuses(listed.filter((status) => !status.retired || status.id === draft.id));
  const others = order.filter((status) => status.id !== draft.id);
  const word = (value: number) => t(`score.${scoreWord(value)}`);

  return (
    <>
      <IonHeader className="sheet-header">
        <IonToolbar>
          <IonTitle>{t(editing.isNew ? 'status.add' : 'status.edit')}</IonTitle>
        </IonToolbar>
      </IonHeader>
      <IonContent className="sheet-content">
        <div className="sheet-shell">
          <IonInput
            className="form-field"
            label={t('status.name')}
            labelPlacement="stacked"
            maxlength={60}
            value={name}
            onIonInput={(event) => {
              setName(event.detail.value ?? '');
            }}
          />
          <div className="score-heading">
            <span>{t('status.score')}</span>
            <span className="score-chip" style={{ background: scoreColor(score) }}>
              {word(score)}
            </span>
          </div>
          <div className="score-slider" style={{ '--swatch': scoreColor(score) } as CSSProperties}>
            {others.map((status) => (
              <span
                key={status.id}
                className="score-mark"
                style={{ '--score': status.score } as CSSProperties}
              />
            ))}
            <IonRange
              className="score-range"
              aria-label={t('status.score')}
              min={0}
              max={100}
              value={score}
              onIonInput={(event) => {
                setScore(Number(event.detail.value));
              }}
            />
          </div>
          <div className="score-ends" aria-hidden="true">
            <span>{t('category.good')}</span>
            <span>{t('category.bad')}</span>
          </div>
          <h3 className="sheet-subtitle">{t('status.order')}</h3>
          <ol className="status-order">
            {order.map((status, index) => (
              <li key={status.id} className={status.id === draft.id ? 'is-current' : undefined}>
                <span className="status-number">{index + 1}</span>
                <span
                  className="status-swatch"
                  style={{ '--swatch': scoreColor(status.score) } as CSSProperties}
                />
                <span className="status-name">
                  {status.name}{' '}
                  {editing.isNew && status.id === draft.id && (
                    <span className="status-new">{t('status.new')}</span>
                  )}
                </span>
                <span className="status-word">{word(status.score)}</span>
              </li>
            ))}
          </ol>
          {!editing.isNew &&
            (editing.removable ? (
              <IonButton fill="clear" color="danger" expand="block" onClick={onRemove}>
                {t('status.remove')}
              </IonButton>
            ) : (
              <IonButton
                fill="clear"
                color={draft.retired ? 'primary' : 'danger'}
                expand="block"
                onClick={() => {
                  onSave({ ...draft, retired: !draft.retired });
                }}
              >
                {t(draft.retired ? 'status.restore' : 'status.retire')}
              </IonButton>
            ))}
        </div>
      </IonContent>
      <IonFooter className="sheet-footer">
        <div className="footer-actions">
          <IonButton fill="outline" onClick={onCancel}>
            {t('actions.cancel')}
          </IonButton>
          <IonButton
            disabled={draft.name === ''}
            onClick={() => {
              onSave(draft);
            }}
          >
            {t(editing.isNew ? 'status.add' : 'actions.save')}
          </IonButton>
        </div>
      </IonFooter>
    </>
  );
}

interface Props {
  editing: StatusEditing | undefined;
  statuses: Status[];
  onSave: (status: Status) => void;
  onRemove: (id: string) => void;
  onClose: () => void;
}

export default function StatusSheet({ editing, statuses, onSave, onRemove, onClose }: Props) {
  const modal = useRef<HTMLIonModalElement>(null);
  const close = () => void modal.current?.dismiss();
  return (
    <IonModal
      ref={modal}
      isOpen={editing !== undefined}
      initialBreakpoint={0.9}
      breakpoints={[0, 0.9]}
      expandToScroll={false}
      onDidDismiss={onClose}
      className="status-sheet"
    >
      {editing && (
        <StatusForm
          key={editing.status.id}
          editing={editing}
          statuses={statuses}
          onSave={(status) => {
            onSave(status);
            close();
          }}
          onRemove={() => {
            onRemove(editing.status.id);
            close();
          }}
          onCancel={close}
        />
      )}
    </IonModal>
  );
}
