import {
  IonButton,
  IonButtons,
  IonCard,
  IonContent,
  IonIcon,
  IonItem,
  IonLabel,
  IonList,
  IonPage,
  IonReorder,
  IonReorderGroup,
  IonSpinner,
  useIonToast,
  useIonViewWillEnter,
} from '@ionic/react';
import { chevronDownOutline, chevronUpOutline } from 'ionicons/icons';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { errorKey } from '../api';
import AppHeader from '../components/AppHeader';
import ScoreTrack from '../components/ScoreTrack';
import SyncNotice from '../components/SyncNotice';
import FlowerField from '../components/whimsy/FlowerField';
import Sparkles from '../components/whimsy/Sparkles';
import { moveItem, type JournalCategory } from '../journal';
import { loadJournal, saveOrder } from '../offline';
import { useEntrance } from '../useEntrance';
import { useSynced } from '../useSynced';
import FirstRun from './FirstRun';

function CategoryCard({ category }: { category: JournalCategory }) {
  const { t } = useTranslation();
  const active = category.statuses.filter((status) => !status.retired);
  return (
    <IonCard
      button
      routerLink={`/categories/${category.id}`}
      className={category.archived ? 'category-card is-archived' : 'category-card'}
    >
      <div className="category-card-heading">
        <h2>{category.name}</h2>
        <span>{t('categories.statusCount', { count: active.length })}</span>
      </div>
      {category.prompt && <p>{category.prompt}</p>}
      <ScoreTrack scores={active.map((status) => status.score)} />
    </IonCard>
  );
}

export default function Categories() {
  const { t } = useTranslation();
  const [presentToast] = useIonToast();
  const [categories, setCategories] = useState<JournalCategory[]>();
  const [error, setError] = useState<string>();
  const [ordering, setOrdering] = useState(false);
  const orderSaves = useRef(Promise.resolve());
  const entrance = useEntrance();

  const load = () => {
    loadJournal().then(
      (journal) => {
        setCategories(journal.categories);
        setError(undefined);
      },
      (loadError: unknown) => {
        setError(errorKey(loadError));
      },
    );
  };
  useIonViewWillEnter(load);
  useSynced(() => {
    if (!ordering) load();
  });

  const active = categories?.filter((category) => !category.archived) ?? [];
  const archived = categories?.filter((category) => category.archived) ?? [];

  const reorder = (next: JournalCategory[]) => {
    const all = [...next, ...archived];
    setCategories(all);
    // One request at a time, so an older order never lands after a newer one.
    orderSaves.current = orderSaves.current
      .then(() => saveOrder(all.map((category) => category.id)))
      .catch((saveError: unknown) => {
        void presentToast({
          message: t(errorKey(saveError)),
          duration: 4000,
          position: 'top',
          color: 'danger',
        });
        load();
      });
  };

  return (
    <IonPage className="app-page categories-page">
      <AppHeader />
      <IonContent fullscreen className="app-content">
        <main className={`page-shell categories-shell ${entrance}`}>
          {categories?.length === 0 ? (
            <FirstRun onCreated={load} />
          ) : (
            <>
              <SyncNotice />
              <div className="page-heading">
                <div>
                  <h1 className="page-title">{t('tabs.categories')}</h1>
                  <p className="page-subtitle">{t('categories.intro')}</p>
                </div>
                {active.length > 1 && (
                  <IonButton
                    fill={ordering ? 'solid' : 'outline'}
                    shape="round"
                    size="small"
                    onClick={() => {
                      setOrdering(!ordering);
                    }}
                  >
                    {t(ordering ? 'actions.done' : 'categories.order')}
                  </IonButton>
                )}
              </div>
              <FlowerField className="category-meadow" />
              <Sparkles
                spots={[
                  { left: '77%', top: 84, size: 12 },
                  { left: '14%', top: 100, size: 10, color: '#BFD8E8' },
                ]}
              />
              {categories === undefined && error === undefined && (
                <IonSpinner className="page-spinner" />
              )}
              {error && (
                <div className="form-error w-card" role="alert">
                  <p>{t('categories.loadFailed')}</p>
                  <IonButton fill="clear" onClick={load}>
                    {t('actions.retry')}
                  </IonButton>
                </div>
              )}
              {ordering ? (
                <IonList className="order-list" lines="full">
                  <IonReorderGroup
                    disabled={false}
                    onIonReorderEnd={(event) => {
                      reorder(moveItem(active, event.detail.from, event.detail.to));
                      event.detail.complete(false);
                    }}
                  >
                    {active.map((category, index) => (
                      <IonItem key={category.id}>
                        <IonLabel>{category.name}</IonLabel>
                        <IonButtons slot="end">
                          <IonButton
                            aria-label={t('categories.moveUp', { name: category.name })}
                            disabled={index === 0}
                            onClick={() => {
                              reorder(moveItem(active, index, index - 1));
                            }}
                          >
                            <IonIcon slot="icon-only" icon={chevronUpOutline} />
                          </IonButton>
                          <IonButton
                            aria-label={t('categories.moveDown', { name: category.name })}
                            disabled={index === active.length - 1}
                            onClick={() => {
                              reorder(moveItem(active, index, index + 1));
                            }}
                          >
                            <IonIcon slot="icon-only" icon={chevronDownOutline} />
                          </IonButton>
                        </IonButtons>
                        <IonReorder slot="end" />
                      </IonItem>
                    ))}
                  </IonReorderGroup>
                </IonList>
              ) : (
                <div className="category-cards">
                  {active.map((category) => (
                    <CategoryCard key={category.id} category={category} />
                  ))}
                </div>
              )}
              {categories && !ordering && (
                <IonButton className="new-category" expand="block" routerLink="/categories/new">
                  {t('categories.new')}
                </IonButton>
              )}
              {archived.length > 0 && !ordering && (
                <section className="archived-section">
                  <h2 className="section-title">{t('categories.archived')}</h2>
                  <div className="category-cards">
                    {archived.map((category) => (
                      <CategoryCard key={category.id} category={category} />
                    ))}
                  </div>
                </section>
              )}
            </>
          )}
        </main>
      </IonContent>
    </IonPage>
  );
}
