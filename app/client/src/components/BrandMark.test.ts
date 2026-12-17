import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import BrandMark from './BrandMark';

describe('BrandMark', () => {
  it('names the mark Kaleido for assistive technology', () => {
    expect(renderToStaticMarkup(createElement(BrandMark))).toContain('alt="Kaleido"');
  });

  it('hides decorative copies from assistive technology', () => {
    expect(renderToStaticMarkup(createElement(BrandMark, { decorative: true }))).toContain(
      'alt=""',
    );
  });
});
