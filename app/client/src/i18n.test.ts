import { describe, expect, it } from 'vitest';
import en from './locales/en.json';
import nl from './locales/nl.json';

function keys(value: object, prefix = ''): string[] {
  return Object.entries(value)
    .flatMap(([key, child]: [string, unknown]) =>
      typeof child === 'object' && child !== null
        ? keys(child, `${prefix}${key}.`)
        : [`${prefix}${key}`],
    )
    .sort();
}

describe('translations', () => {
  it('en and nl have the same keys', () => {
    expect(keys(nl)).toEqual(keys(en));
    expect(keys(en).length).toBeGreaterThan(0);
  });
});
