import {
  IonButton,
  IonFooter,
  IonHeader,
  IonIcon,
  IonModal,
  IonTitle,
  IonToolbar,
  useIonToast,
} from '@ionic/react';
import { chevronDownOutline, chevronUpOutline } from 'ionicons/icons';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { errorKey } from '../api';
import { weekdayNames, type JournalCategory, type Reminder } from '../journal';
import {
  daysText,
  defaultReminder,
  longWeekdayNames,
  stepHour,
  stepMinute,
  toggleDay,
} from '../reminders';

export type ReminderTarget = Pick<
  JournalCategory,
  'id' | 'name' | 'prompt' | 'attribution' | 'reminder'
>;

interface FormProps {
  category: ReminderTarget;
  onSave: (reminder: Reminder) => Promise<void>;
  // The save failed after the sheet was swiped away.
  onLateError: (key: string) => void;
  onClose: () => void;
}

function ReminderForm({ category, onSave, onLateError, onClose }: FormProps) {
  const { t, i18n } = useTranslation();
  const initial = category.reminder ?? defaultReminder(category.attribution);
  const [time, setTime] = useState(initial.time);
  const [days, setDays] = useState(initial.days);
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const content = useRef<HTMLDivElement>(null);
  const dayNames = longWeekdayNames(i18n.language);

  const save = () => {
    setBusy(true);
    setError(undefined);
    onSave({ time, days, enabled: true }).then(
      () => {
        // Swiped away in the meantime: the sheet may be open for another category by now.
        if (content.current) onClose();
      },
      (saveError: unknown) => {
        if (!content.current) onLateError(errorKey(saveError));
        setError(errorKey(saveError));
        setBusy(false);
      },
    );
  };

  const unit = (name: 'hour' | 'minute', value: string, step: typeof stepHour) => (
    <div className="reminder-unit">
      <button
        type="button"
        aria-label={t(`reminders.${name}Later`)}
        onClick={() => {
          setTime((current) => step(current, 1));
        }}
      >
        <IonIcon icon={chevronUpOutline} aria-hidden="true" />
      </button>
      <span aria-hidden="true">{value}</span>
      <button
        type="button"
        aria-label={t(`reminders.${name}Earlier`)}
        onClick={() => {
          setTime((current) => step(current, -1));
        }}
      >
        <IonIcon icon={chevronDownOutline} aria-hidden="true" />
      </button>
    </div>
  );

  return (
    <>
      <IonHeader className="sheet-header">
        <IonToolbar>
          <IonTitle>
            <h2 className="reminder-title">{t('reminders.sheetTitle', { name: category.name })}</h2>
          </IonTitle>
        </IonToolbar>
      </IonHeader>
      {/* Ionic's class, so that swiping down scrolls back up before it moves the sheet. */}
      <div ref={content} className="sheet-shell ion-content-scroll-host">
        {category.prompt && <p className="page-subtitle">{category.prompt}</p>}
        <output className="visually-hidden">{time}</output>
        <div className="reminder-clock">
          {unit('hour', time.slice(0, 2), stepHour)}
          <span aria-hidden="true">:</span>
          {unit('minute', time.slice(3), stepMinute)}
        </div>
        <div className="reminder-days" role="group" aria-label={t('reminders.days')}>
          {weekdayNames(i18n.language).map((name, index) => (
            <button
              key={name}
              type="button"
              aria-label={dayNames[index]}
              aria-pressed={days[index] === '1'}
              onClick={() => {
                setDays((current) => toggleDay(current, index));
              }}
            >
              {name}
            </button>
          ))}
        </div>
        <p className="form-hint">{daysText(days, i18n.language, t)}</p>
      </div>
      <IonFooter className="sheet-footer">
        {error && (
          <p className="form-error" role="alert">
            {t(error)}
          </p>
        )}
        <div className="footer-actions">
          <IonButton fill="outline" onClick={onClose}>
            {t('actions.cancel')}
          </IonButton>
          <IonButton disabled={busy} onClick={save}>
            {t('actions.save')}
          </IonButton>
        </div>
      </IonFooter>
    </>
  );
}

interface Props {
  // Open while there is one.
  category: ReminderTarget | undefined;
  // Called within the tap on Save, with the reminder switched on.
  onSave: (reminder: Reminder) => Promise<void>;
  onClose: () => void;
}

export default function ReminderSheet({ category, onSave, onClose }: Props) {
  const { t } = useTranslation();
  const [presentToast] = useIonToast();
  const modal = useRef<HTMLIonModalElement>(null);
  return (
    <IonModal
      ref={modal}
      isOpen={category !== undefined}
      initialBreakpoint={1}
      breakpoints={[0, 1]}
      onDidDismiss={onClose}
      className="status-sheet reminder-sheet"
    >
      {category && (
        <ReminderForm
          key={category.id}
          category={category}
          onSave={onSave}
          onLateError={(key) =>
            void presentToast({
              message: t(key),
              duration: 4000,
              position: 'top',
              color: 'danger',
            })
          }
          onClose={() => void modal.current?.dismiss()}
        />
      )}
    </IonModal>
  );
}
