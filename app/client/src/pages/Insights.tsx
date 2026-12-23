import {
  IonButton,
  IonContent,
  IonIcon,
  IonPage,
  IonSpinner,
  useIonRouter,
  useIonViewWillEnter,
} from '@ionic/react';
import { chevronBackOutline } from 'ionicons/icons';
import { useState, type CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { useParams } from 'react-router-dom';
import AppHeader from '../components/AppHeader';
import SyncNotice from '../components/SyncNotice';
import {
  insightDays,
  links,
  trend,
  weekdayLogs,
  weekdays,
  type Band,
  type Link,
  type Share,
} from '../insights';
import {
  addDays,
  dayLabel,
  scoreColor,
  weekdayNames,
  type Journal,
  type JournalCategory,
  type Log,
} from '../journal';
import { loadDays, loadJournal } from '../offline';
import { useEntrance } from '../useEntrance';
import { useSynced } from '../useSynced';

const bandScores: Record<Band, number> = { good: 10, fair: 50, bad: 90 };
// Good on top, as in the design.
const bands = Object.keys(bandScores) as Band[];
const swatch = (band: Band) => ({ '--swatch': scoreColor(bandScores[band]) }) as CSSProperties;

export default function Insights() {
  const { t, i18n } = useTranslation();
  const router = useIonRouter();
  const { id } = useParams();
  const [loaded, setLoaded] = useState<{ journal: Journal; logs: Log[] }>();
  const [failed, setFailed] = useState(false);
  const entrance = useEntrance();

  const load = () => {
    const read = async () => {
      const journal = await loadJournal();
      const { logs } = await loadDays(addDays(journal.today, -insightDays - 2), journal.today);
      setLoaded({ journal, logs });
      setFailed(false);
    };
    read().catch(() => {
      setFailed(true);
    });
  };
  useIonViewWillEnter(load);
  useSynced(load);

  const leave = () => {
    if (router.canGoBack()) router.goBack();
    else router.push('/calendar', 'back', 'replace');
  };

  const active = loaded?.journal.categories.filter((category) => !category.archived) ?? [];
  const category = active.find((candidate) => candidate.id === id);

  return (
    <IonPage className="app-page">
      <AppHeader />
      <IonContent fullscreen className="app-content">
        <main className={`page-shell insights-shell ${entrance}`}>
          <SyncNotice />
          <IonButton className="page-back" fill="clear" onClick={leave}>
            <IonIcon slot="start" icon={chevronBackOutline} aria-hidden="true" />
            {t('tabs.calendar')}
          </IonButton>
          <div>
            <h1 className="page-title">{category?.name ?? t('insights.title')}</h1>
            {category && <p className="page-subtitle">{t('insights.title')}</p>}
          </div>
          {!loaded && !failed && <IonSpinner className="page-spinner" />}
          {(failed || (loaded && !category)) && (
            <div className="form-error w-card" role="alert">
              <p>{t('insights.loadFailed')}</p>
              <IonButton fill="clear" onClick={load}>
                {t('actions.retry')}
              </IonButton>
            </div>
          )}
          {loaded && category && (
            <>
              <TrendCard logs={loaded.logs} category={category} language={i18n.language} />
              <WeekdayCard logs={loaded.logs} category={category} language={i18n.language} />
              <LinksCard
                logs={loaded.logs}
                category={category}
                others={active.filter((other) => other !== category)}
                today={loaded.journal.today}
                language={i18n.language}
              />
            </>
          )}
        </main>
      </IonContent>
    </IonPage>
  );
}

interface CardProps {
  logs: Log[];
  category: JournalCategory;
  language: string;
}

function TrendCard({ logs, category, language }: CardProps) {
  const { t } = useTranslation();
  const { weeks, periods } = trend(logs, category.id, category.defaultDate);
  const shortDate = (date: string) =>
    new Intl.DateTimeFormat(language, { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(
      new Date(`${date}T00:00:00Z`),
    );
  return (
    <section className="w-card insight-card">
      <h2>{t('insights.trend')}</h2>
      <ol className="insight-weeks">
        {weeks.map((week) => (
          <li key={week.from}>
            <span className="visually-hidden">
              {t('insights.week', {
                date: shortDate(week.from),
                good: week.good,
                fair: week.fair,
                bad: week.bad,
              })}
            </span>
            {bands.flatMap((band) =>
              Array.from({ length: week[band] }, (_, index) => (
                <i key={`${band} ${String(index)}`} style={swatch(band)} aria-hidden="true" />
              )),
            )}
          </li>
        ))}
      </ol>
      <div className="insight-range" aria-hidden="true">
        <span>{shortDate(weeks[0]?.from ?? category.defaultDate)}</span>
        <span>{t('insights.thisWeek')}</span>
      </div>
      <ul className="summary-legend">
        {bands.map((band) => (
          <li key={band} style={swatch(band)}>
            {t(`score.${band}`)}
          </li>
        ))}
      </ul>
      <p>
        {periods
          ? t('insights.compare', {
              good: periods.now.good,
              total: periods.now.total,
              goodBefore: periods.before.good,
              totalBefore: periods.before.total,
            })
          : t('insights.compareEarly')}
      </p>
    </section>
  );
}

function WeekdayCard({ logs, category, language }: CardProps) {
  const { t } = useTranslation();
  const { count, days, worst } = weekdays(logs, category.id, category.defaultDate);
  const names = weekdayNames(language);
  const fullNames = weekdayNames(language, 'long');
  return (
    <section className="w-card insight-card">
      <h2>{t('insights.weekdays')}</h2>
      {!days ? (
        <p>{t('insights.weekdaysEarly', { needed: weekdayLogs, count })}</p>
      ) : (
        <>
          <p className="form-hint">{t('insights.weekdaysDetail')}</p>
          <ol className="insight-weekdays">
            {days.map(({ bad, total }, day) => (
              <li key={names[day]} className={day === worst?.day ? 'is-worst' : undefined}>
                <span className="visually-hidden">
                  {t('insights.weekday', { day: fullNames[day], bad, total })}
                </span>
                <span className="insight-column" aria-hidden="true">
                  <i style={{ height: `${String(total ? (bad / total) * 100 : 0)}%` }} />
                </span>
                <span aria-hidden="true">{names[day]}</span>
              </li>
            ))}
          </ol>
          <p>
            {worst
              ? t('insights.weekdayWorst', {
                  day: fullNames[worst.day],
                  bad: worst.one.bad,
                  total: worst.one.total,
                  otherBad: worst.rest.bad,
                  otherTotal: worst.rest.total,
                })
              : t('insights.weekdayNone')}
          </p>
        </>
      )}
    </section>
  );
}

function LinksCard({
  logs,
  category,
  others,
  today,
  language,
}: CardProps & { others: JournalCategory[]; today: string }) {
  const { t } = useTranslation();
  const { enough, found } = links(logs, category, others, category.defaultDate);
  const row = (label: string, { bad, total }: Share) => (
    <div className="insight-row">
      <dt>{label}</dt>
      <dd>
        <span className="insight-meter" aria-hidden="true">
          <i style={{ width: `${String((bad / total) * 100)}%` }} />
        </span>
        {t('insights.share', { bad, total })}
      </dd>
    </div>
  );
  const link = ({ other, when, afterBad, afterGood, dates }: Link) => (
    <div key={other.id} className="insight-link">
      <p>{t(`insights.${when}`, { other: other.name, name: category.name })}</p>
      <p className="form-hint">{t('insights.shareTitle', { name: category.name })}</p>
      <dl>
        {row(t('insights.afterBad', { other: other.name }), afterBad)}
        {row(t('insights.afterGood', { other: other.name }), afterGood)}
      </dl>
      <details>
        <summary>{t('insights.days', { count: dates.length })}</summary>
        <ul>
          {dates.map((date) => (
            <li key={date}>
              <IonButton
                fill="clear"
                size="small"
                routerLink={`/log?category=${category.id}&date=${date}`}
              >
                {dayLabel(date, today, language)}
              </IonButton>
            </li>
          ))}
        </ul>
      </details>
    </div>
  );
  return (
    <section className="w-card insight-card">
      <h2>{t('insights.links')}</h2>
      {found.length > 0 ? (
        <>
          {found.map(link)}
          <p className="form-hint">{t('insights.noProof')}</p>
        </>
      ) : (
        <p>
          {t(
            others.length === 0
              ? 'insights.linksAlone'
              : enough
                ? 'insights.linksNone'
                : 'insights.linksEarly',
          )}
        </p>
      )}
    </section>
  );
}
