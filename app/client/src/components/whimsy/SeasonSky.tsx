import { particles, seasonOf, type Season } from '../../season';

const particleClass: Record<Season, string> = {
  winter: 'w-snow',
  spring: 'w-blos',
  summer: 'w-fly',
  autumn: 'w-leaf',
};

// The weather of a YYYY-MM month, filling the nearest positioned ancestor.
export default function SeasonSky({ month }: { month: string }) {
  const season = seasonOf(month);
  return (
    <div className="season-sky" aria-hidden="true">
      {particles(season).map(({ key, style }) => (
        <span key={key} className={particleClass[season]} style={style} />
      ))}
    </div>
  );
}
