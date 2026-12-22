import {
  IonButton,
  IonInput,
  IonItem,
  IonLabel,
  IonList,
  IonSegment,
  IonSegmentButton,
} from '@ionic/react';
import { useState, type CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import {
  scoreColor,
  scoreWord,
  sortStatuses,
  type Attribution,
  type Category,
  type Status,
} from '../journal';
import ScoreTrack from './ScoreTrack';
import StatusSheet, { type StatusEditing } from './StatusSheet';

const attributions: Attribution[] = ['today', 'yesterday'];
const maxStatuses = 20;

interface Props {
  value: Category;
  onChange: (category: Category) => void;
  // IDs the server already stores; omitted on first run, where nothing is saved yet.
  saved?: ReadonlySet<string>;
  disabled?: boolean;
}

export default function CategoryForm({ value, onChange, saved, disabled = false }: Props) {
  const { t } = useTranslation();
  const [editing, setEditing] = useState<StatusEditing>();
  const active = sortStatuses(value.statuses.filter((status) => !status.retired));
  const retired = sortStatuses(value.statuses.filter((status) => status.retired));

  const update = (change: Partial<Category>) => {
    onChange({ ...value, ...change });
  };
  const open = (status: Status, isNew = false) => {
    if (!disabled) setEditing({ status, isNew, removable: !saved?.has(status.id) });
  };
  const saveStatus = (status: Status) => {
    const exists = value.statuses.some((current) => current.id === status.id);
    update({
      statuses: exists
        ? value.statuses.map((current) => (current.id === status.id ? status : current))
        : [...value.statuses, status],
    });
  };

  const statusItem = (status: Status, number?: number) => (
    <IonItem
      key={status.id}
      button={!disabled}
      detail={false}
      className={status.retired ? 'status-item is-retired' : 'status-item'}
      onClick={() => {
        open(status);
      }}
    >
      <span slot="start" className="status-number">
        {number}
      </span>
      <span
        slot="start"
        className="status-swatch"
        style={{ '--swatch': scoreColor(status.score) } as CSSProperties}
      />
      <IonLabel>
        <span className="status-name">{status.name}</span>{' '}
        <span className="status-word">
          {status.retired ? t('status.retired') : t(`score.${scoreWord(status.score)}`)}
        </span>
      </IonLabel>
    </IonItem>
  );

  return (
    <div className="category-form">
      <IonInput
        className="form-field"
        label={t('category.name')}
        labelPlacement="stacked"
        maxlength={60}
        value={value.name}
        disabled={disabled}
        onIonInput={(event) => {
          update({ name: event.detail.value ?? '' });
        }}
      />
      <IonInput
        className="form-field"
        label={t('category.prompt')}
        labelPlacement="stacked"
        maxlength={120}
        value={value.prompt}
        disabled={disabled}
        onIonInput={(event) => {
          update({ prompt: event.detail.value ?? '' });
        }}
      />
      <div className="form-group">
        <span className="form-label" id={`attribution-${value.id}`}>
          {t('category.attribution')}
        </span>
        <IonSegment
          className="pill-segment"
          aria-labelledby={`attribution-${value.id}`}
          value={value.attribution}
          disabled={disabled}
          onIonChange={(event) => {
            update({ attribution: event.detail.value as Attribution });
          }}
        >
          {attributions.map((attribution) => (
            <IonSegmentButton key={attribution} value={attribution}>
              <IonLabel>{t(`category.${attribution}`)}</IonLabel>
            </IonSegmentButton>
          ))}
        </IonSegment>
      </div>
      <section className="form-card">
        <div className="form-card-heading">
          <h2>{t('category.statuses')}</h2>
          <span>{t('categories.statusCount', { count: active.length })}</span>
        </div>
        <ScoreTrack scores={active.map((status) => status.score)} />
        <div className="score-ends" aria-hidden="true">
          <span>{t('category.good')}</span>
          <span>{t('category.bad')}</span>
        </div>
        {active.length === 0 && <p className="form-hint">{t('category.noStatuses')}</p>}
        <IonList lines="full" className="status-list">
          {active.map((status, index) => statusItem(status, index + 1))}
          {retired.map((status) => statusItem(status))}
        </IonList>
        {!disabled && value.statuses.length < maxStatuses && (
          <IonButton
            className="add-status"
            fill="outline"
            expand="block"
            onClick={() => {
              open({ id: crypto.randomUUID(), name: '', score: 50, retired: false }, true);
            }}
          >
            {t('category.addStatus')}
          </IonButton>
        )}
      </section>
      <StatusSheet
        editing={editing}
        statuses={value.statuses}
        onSave={saveStatus}
        onRemove={(id) => {
          update({ statuses: value.statuses.filter((status) => status.id !== id) });
        }}
        onClose={() => {
          setEditing(undefined);
        }}
      />
    </div>
  );
}
