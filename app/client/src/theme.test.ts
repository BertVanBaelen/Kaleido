import { describe, expect, it } from 'vitest';
import { statusScale } from './theme';

function luminance(hex: string): number {
  const [r = 0, g = 0, b = 0] = [1, 3, 5].map((i) => {
    const channel = parseInt(hex.slice(i, i + 2), 16) / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (light + 0.05) / (dark + 0.05);
}

describe('status scale', () => {
  it('status colours reach 3:1 contrast on light and dark backgrounds', () => {
    expect(statusScale).toHaveLength(5);
    // Light background, Ionic iOS dark and Ionic Material dark.
    for (const background of ['#ffffff', '#000000', '#121212']) {
      for (const colour of statusScale) {
        expect(contrast(colour, background), `${colour} on ${background}`).toBeGreaterThanOrEqual(
          3,
        );
      }
    }
  });
});
