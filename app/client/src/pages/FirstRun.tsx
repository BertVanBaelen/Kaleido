import {
  IonButton,
  IonCard,
  IonContent,
  IonFooter,
  IonHeader,
  IonModal,
  IonTitle,
  IonToggle,
  IonToolbar,
} from '@ionic/react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { errorKey } from '../api';
import CategoryForm from '../components/CategoryForm';
import ScoreTrack from '../components/ScoreTrack';
import { categoryProblem, sortStatuses, templates, type Category } from '../journal';
import { saveTemplates } from '../offline';
import { useEntrance } from '../useEntrance';

interface Template {
  category: Category;
  included: boolean;
}

function TemplateCard({
  template,
  onToggle,
  onEdit,
  disabled,
}: {
  template: Template;
  onToggle: (included: boolean) => void;
  onEdit: () => void;
  disabled: boolean;
}) {
  const { t } = useTranslation();
  const { category, included } = template;
  const statuses = sortStatuses(category.statuses);
  return (
    <IonCard className={included ? 'category-card' : 'category-card is-skipped'}>
      <div className="category-card-heading">
        <h2>{category.name}</h2>
        <IonToggle
          aria-label={t('firstRun.include', { name: category.name })}
          checked={included}
          disabled={disabled}
          onIonChange={(event) => {
            onToggle(event.detail.checked);
          }}
        />
      </div>
      {category.prompt && <p>{category.prompt}</p>}
      <ScoreTrack scores={statuses.map((status) => status.score)} />
      <p className="template-statuses">{statuses.map((status) => status.name).join(' · ')}</p>
      <IonButton
        className="template-edit"
        fill="clear"
        size="small"
        disabled={disabled}
        onClick={onEdit}
      >
        {t('firstRun.edit')}
      </IonButton>
    </IonCard>
  );
}

// Shown instead of a tab's content while the owner has no categories at all.
export default function FirstRun({ onCreated }: { onCreated: () => void }) {
  const { t } = useTranslation();
  const [items, setItems] = useState<Template[]>(() =>
    templates(t).map((category) => ({ category, included: true })),
  );
  const [draft, setDraft] = useState<Category>();
  const [draftError, setDraftError] = useState<string>();
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const entrance = useEntrance();
  const included = items.filter((item) => item.included).map((item) => item.category);

  const update = (id: string, change: Partial<Template>) => {
    setItems((current) =>
      current.map((item) => (item.category.id === id ? { ...item, ...change } : item)),
    );
  };

  const closeEditor = () => {
    setDraft(undefined);
    setDraftError(undefined);
  };

  const applyDraft = () => {
    if (!draft) return;
    const problem = categoryProblem(draft);
    if (problem) {
      setDraftError(problem);
      return;
    }
    update(draft.id, { category: draft });
    closeEditor();
  };

  const create = async () => {
    setBusy(true);
    setError(undefined);
    try {
      await saveTemplates(included);
      onCreated();
    } catch (saveError) {
      setError(errorKey(saveError));
      setBusy(false);
    }
  };

  return (
    <section className={`first-run ${entrance}`}>
      <h1 className="page-title">{t('firstRun.title')}</h1>
      <p className="page-subtitle">{t('firstRun.intro')}</p>
      <div className="category-cards">
        {items.map((item) => (
          <TemplateCard
            key={item.category.id}
            template={item}
            disabled={busy}
            onToggle={(value) => {
              update(item.category.id, { included: value });
            }}
            onEdit={() => {
              setDraft(item.category);
            }}
          />
        ))}
      </div>
      {error && (
        <p className="form-error" role="alert">
          {t(error)}
        </p>
      )}
      <IonButton
        className="new-category"
        expand="block"
        disabled={busy || included.length === 0}
        onClick={() => void create()}
      >
        {t('firstRun.create', { count: included.length })}
      </IonButton>
      <IonButton
        className="start-empty"
        fill="clear"
        expand="block"
        disabled={busy}
        routerLink="/categories/new"
      >
        {t('firstRun.startEmpty')}
      </IonButton>
      <IonModal className="template-editor" isOpen={draft !== undefined} onDidDismiss={closeEditor}>
        <IonHeader className="app-header">
          <IonToolbar>
            <IonTitle>{t('firstRun.editTitle')}</IonTitle>
          </IonToolbar>
        </IonHeader>
        <IonContent fullscreen className="app-content">
          <main className="page-shell editor-shell">
            {draft && <CategoryForm value={draft} onChange={setDraft} />}
          </main>
        </IonContent>
        <IonFooter className="editor-footer">
          {draftError && (
            <p className="form-error" role="alert">
              {t(draftError)}
            </p>
          )}
          <div className="footer-actions">
            <IonButton fill="outline" onClick={closeEditor}>
              {t('actions.cancel')}
            </IonButton>
            <IonButton onClick={applyDraft}>{t('actions.done')}</IonButton>
          </div>
        </IonFooter>
      </IonModal>
    </section>
  );
}
