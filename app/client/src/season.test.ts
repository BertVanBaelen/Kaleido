import { describe, expect, it } from 'vitest';
import { particles, seasonOf, type Season } from './season';

describe('seasonOf', () => {
  it('names the season of a month', () => {
    expect(['2026-02', '2026-03', '2026-06', '2026-09', '2026-12'].map(seasonOf)).toEqual([
      'winter',
      'spring',
      'summer',
      'autumn',
      'winter',
    ]);
    expect(['2026-01', '2026-05', '2026-08', '2026-11'].map(seasonOf)).toEqual([
      'winter',
      'spring',
      'summer',
      'autumn',
    ]);
  });
});

describe('particles', () => {
  it('gives each season its own number of particles, the same on every call', () => {
    const counts: [Season, number][] = [
      ['winter', 18],
      ['spring', 16],
      ['summer', 14],
      ['autumn', 14],
    ];
    for (const [season, count] of counts) {
      expect(particles(season)).toHaveLength(count);
      expect(particles(season)).toEqual(particles(season));
      expect(new Set(particles(season).map((particle) => particle.key)).size).toBe(count);
    }
  });

  it('places them with React style properties', () => {
    // The first snowflake, computed with the canvas formulas.
    expect(particles('winter')[0]?.style).toEqual({
      left: '20%',
      width: '7px',
      height: '7px',
      animationDuration: '11.2s,4.3s',
      animationDelay: '-0.6s,-4.2s',
    });
  });
});
