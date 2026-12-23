import {
  IonButton,
  IonContent,
  IonFooter,
  IonIcon,
  IonItem,
  IonLabel,
  IonList,
  IonPage,
  IonSpinner,
  useIonAlert,
  useIonRouter,
} from '@ionic/react';
import { chevronForwardOutline, notificationsOutline } from 'ionicons/icons';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useParams } from 'react-router-dom';
import { errorKey } from '../api';
import AppHeader from '../components/AppHeader';
import CategoryForm from '../components/CategoryForm';
import ReminderSheet from '../components/ReminderSheet';
import { categoryProblem, type Category, type Reminder } from '../journal';
import { loadJournal, saveCategory, saveReminder, sync } from '../offline';
import { enablePush } from '../push';
import { daysText } from '../reminders';
import { useEntrance } from '../useEntrance';

const blankCategory = (): Category => ({
  id: crypto.randomUUID(),
  name: '',
  prompt: '',
  attribution: 'today',
  archived: false,
  statuses: [],
});

export default function CategoryEditor() {
  const { id = 'new' } = useParams();
  const isNew = id === 'new';
  const { t, i18n } = useTranslation();
  const router = useIonRouter();
  const [presentAlert] = useIonAlert();
  const [stored, setStored] = useState<Category>();
  const [draft, setDraft] = useState<Category | undefined>(() =>
    isNew ? blankCategory() : undefined,
  );
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [reminder, setReminder] = useState<Reminder | null>(null);
  const [settingReminder, setSettingReminder] = useState(false);
  const entrance = useEntrance();

  useEffect(() => {
    if (isNew) return;
    // Saving replaces the whole category, so start from the newest one.
    sync()
      .then(loadJournal)
      .then(
        ({ categories }) => {
          const category = categories.find((candidate) => candidate.id === id);
          if (!category) {
            setError('errors.notFound');
            return;
          }
          setStored(category);
          setDraft(category);
          setReminder(category.reminder);
        },
        (loadError: unknown) => {
          setError(errorKey(loadError));
        },
      );
  }, [id, isNew]);

  const leave = () => {
    if (router.canGoBack()) router.goBack();
    else router.push('/categories', 'back', 'replace');
  };

  const save = async (category: Category, thenLeave: boolean) => {
    const problem = categoryProblem(category);
    if (problem) {
      setError(problem);
      return;
    }
    setBusy(true);
    setError(undefined);
    try {
      await saveCategory(category);
      if (thenLeave) {
        leave();
        return;
      }
      setStored(category);
      setDraft(category);
    } catch (saveError) {
      setError(errorKey(saveError));
    } finally {
      setBusy(false);
    }
  };

  // Saved apart from the form, whose unsaved edits stay as they are.
  const storeReminder = async (next: Reminder) => {
    // Asks for permission within the tap. The Reminders page explains it when this device cannot.
    if (!reminder?.enabled) void enablePush().catch(() => undefined);
    await saveReminder(id, next);
    setReminder(next);
  };

  // Archiving keeps the stored version; unsaved edits are discarded.
  const confirmArchive = (category: Category) =>
    void presentAlert({
      header: t('category.archiveConfirm', { name: category.name }),
      message: t('category.archiveDetail'),
      buttons: [
        { text: t('actions.cancel'), role: 'cancel' },
        {
          text: t('category.archiveAction'),
          role: 'destructive',
          handler: () => void save({ ...category, archived: true }, true),
        },
      ],
    });

  const archived = stored?.archived === true;

  return (
    <IonPage className="app-page editor-page">
      <AppHeader brandOnly />
      <IonContent fullscreen className="app-content">
        <main className={`page-shell editor-shell ${entrance}`}>
          <h1 className="page-title">{t(isNew ? 'category.new' : 'category.edit')}</h1>
          {draft === undefined && error === undefined && <IonSpinner className="page-spinner" />}
          {archived && <p className="form-notice">{t('category.archivedNotice')}</p>}
          {draft && (
            <CategoryForm
              value={draft}
              onChange={setDraft}
              saved={new Set(stored?.statuses.map((status) => status.id))}
              disabled={archived || busy}
            />
          )}
          {stored && !archived && (
            <IonList className="settings-card">
              <IonItem
                className="reminder-row"
                button
                detail
                detailIcon={chevronForwardOutline}
                lines="none"
                disabled={busy}
                onClick={() => {
                  setSettingReminder(true);
                }}
              >
                <span slot="start" className="row-icon" aria-hidden="true">
                  <IonIcon icon={notificationsOutline} />
                </span>
                <IonLabel>
                  <span>{t('reminders.row')}</span>
                  <span>
                    {reminder?.enabled
                      ? `${reminder.time} · ${daysText(reminder.days, i18n.language, t)}`
                      : t('reminders.off')}
                  </span>
                </IonLabel>
              </IonItem>
            </IonList>
          )}
          {stored && !archived && (
            <IonButton
              className="archive-button"
              fill="clear"
              color="danger"
              expand="block"
              disabled={busy}
              onClick={() => {
                confirmArchive(stored);
              }}
            >
              {t('category.archive')}
            </IonButton>
          )}
        </main>
      </IonContent>
      <ReminderSheet
        category={stored && settingReminder ? { ...stored, reminder } : undefined}
        onSave={storeReminder}
        onClose={() => {
          setSettingReminder(false);
        }}
      />
      <IonFooter className="editor-footer">
        {error && (
          <p className="form-error" role="alert">
            {t(error)}
          </p>
        )}
        <div className="footer-actions">
          <IonButton fill="outline" onClick={leave}>
            {t(archived || draft === undefined ? 'actions.back' : 'actions.cancel')}
          </IonButton>
          {stored && archived ? (
            <IonButton
              disabled={busy}
              onClick={() => void save({ ...stored, archived: false }, false)}
            >
              {t('category.restore')}
            </IonButton>
          ) : (
            draft && (
              <IonButton disabled={busy} onClick={() => void save(draft, true)}>
                {t('actions.save')}
              </IonButton>
            )
          )}
        </div>
      </IonFooter>
    </IonPage>
  );
}
