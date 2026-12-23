import { IonIcon, IonItem, IonLabel, useIonAlert, useIonToast } from '@ionic/react';
import { chevronForwardOutline, downloadOutline } from 'ionicons/icons';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { errorKey } from '../api';
import { saveFile, toCsv, toJson, type FullJournal } from '../export';
import { loadEverything, sync, syncStatus } from '../offline';

export default function ExportItem() {
  const { t, i18n } = useTranslation();
  const [presentAlert] = useIonAlert();
  const [presentToast] = useIonToast();
  const [busy, setBusy] = useState(false);

  const showError = (error: unknown) =>
    void presentToast({
      message: t(errorKey(error)),
      duration: 4000,
      position: 'top',
      color: 'danger',
    });

  const save = (journal: FullJournal, extension: 'csv' | 'json') => {
    const now = new Date();
    const text =
      extension === 'json'
        ? toJson(journal, now)
        : toCsv(journal, {
            // What Excel splits on where the language is used.
            separator: i18n.language === 'nl' ? ';' : ',',
            header: ['date', 'category', 'status', 'score', 'note'].map((key) =>
              t(`export.columns.${key}`),
            ),
            dayNote: t('export.dayNote'),
          });
    const type = extension === 'json' ? 'application/json' : 'text/csv';
    const day = new Intl.DateTimeFormat('en-CA').format(now);
    saveFile(new File([text], `kaleido-${day}.${extension}`, { type })).catch((error: unknown) => {
      if (!(error instanceof DOMException && error.name === 'AbortError')) showError(error);
    });
  };

  const start = async () => {
    setBusy(true);
    try {
      await sync();
      const journal = await loadEverything();
      const complete = syncStatus().state === 'idle';
      void presentAlert({
        header: t('export.title'),
        message: `${t('export.detail')}${complete ? '' : ` ${t('export.incomplete')}`}`,
        buttons: [
          {
            text: t('export.csv'),
            handler: () => {
              save(journal, 'csv');
            },
          },
          {
            text: t('export.json'),
            handler: () => {
              save(journal, 'json');
            },
          },
          { text: t('actions.cancel'), role: 'cancel' },
        ],
      });
    } catch (error) {
      showError(error);
    } finally {
      setBusy(false);
    }
  };

  return (
    <IonItem
      className="reminder-row"
      button
      detail
      detailIcon={chevronForwardOutline}
      lines="none"
      disabled={busy}
      onClick={() => void start()}
    >
      <span slot="start" className="row-icon" aria-hidden="true">
        <IonIcon icon={downloadOutline} />
      </span>
      <IonLabel>
        <span>{t('export.title')}</span>
        <span>{t('export.subtitle')}</span>
      </IonLabel>
    </IonItem>
  );
}
