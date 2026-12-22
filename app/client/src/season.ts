export type Season = 'winter' | 'spring' | 'summer' | 'autumn';

// One snowflake, blossom, firefly or leaf: `style` goes straight on its element.
export interface Particle {
  key: number;
  style: Record<string, string>;
}

export function seasonOf(month: string): Season {
  const number = Number(month.slice(5, 7));
  if (number <= 2 || number === 12) return 'winter';
  if (number <= 5) return 'spring';
  if (number <= 8) return 'summer';
  return 'autumn';
}

// Looks random but is the same on every render, so particles never jump.
export const rnd = (i: number, k: number) => {
  const x = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453;
  return x - Math.floor(x);
};
const percent = (value: number) => `${String(Math.round(value))}%`;
const seconds = (value: number) => `${value.toFixed(1)}s`;

// One [rnd channel, duration] per animation of the element, in its CSS order. The negative delay
// starts each animation part way, so the sky is already full.
const timing = (i: number, ...animations: [number, number][]) => ({
  animationDuration: animations.map(([, duration]) => seconds(duration)).join(),
  animationDelay: animations.map(([k, duration]) => `-${seconds(rnd(i, k) * duration)}`).join(),
});

// A falling piece: its column across the sky and its square size.
const piece = (i: number, spread: number, size: number) => ({
  left: percent(rnd(i, 4) * spread),
  width: `${String(size)}px`,
  height: `${String(size)}px`,
});

const blossomColors = ['#F6C6D0', '#FFE9EE', '#F2B7C6', '#FAD7DF'];
const leafColors = ['#E8A25C', '#D9774F', '#E6C16A', '#C9695B', '#B9854A'];

const seasons: Record<Season, { count: number; style: (i: number) => Record<string, string> }> = {
  winter: {
    count: 18,
    style: (i) => ({
      ...piece(i, 96, 6 + Math.round(rnd(i, 1) * 6)),
      ...timing(i, [5, 11 + rnd(i, 2) * 8], [6, 3.5 + rnd(i, 3) * 3]),
    }),
  },
  spring: {
    count: 16,
    style: (i) => ({
      ...piece(i, 95, 10 + Math.round(rnd(i, 1) * 5)),
      background: blossomColors[i % blossomColors.length] ?? '',
      ...timing(i, [5, 12 + rnd(i, 2) * 8], [6, 3 + rnd(i, 3) * 2.5], [8, 6 + rnd(i, 7) * 5]),
    }),
  },
  // Fireflies hover where they are instead of falling.
  summer: {
    count: 14,
    style: (i) => ({
      left: percent(4 + rnd(i, 4) * 90),
      top: percent(6 + rnd(i, 9) * 78),
      ...timing(i, [5, 8 + rnd(i, 2) * 7], [6, 2.4 + rnd(i, 3) * 2.2]),
    }),
  },
  autumn: {
    count: 14,
    style: (i) => ({
      ...piece(i, 94, 14 + Math.round(rnd(i, 1) * 8)),
      background: leafColors[i % leafColors.length] ?? '',
      ...timing(i, [5, 12 + rnd(i, 2) * 8], [6, 3.5 + rnd(i, 3) * 2.5], [8, 2.2 + rnd(i, 7) * 1.4]),
    }),
  },
};

export function particles(season: Season): Particle[] {
  const { count, style } = seasons[season];
  return Array.from({ length: count }, (_, key) => ({ key, style: style(key) }));
}
