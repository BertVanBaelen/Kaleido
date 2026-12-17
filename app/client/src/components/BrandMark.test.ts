import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import BrandMark from './BrandMark';

describe('BrandMark', () => {
  it('exposes an accessible Kaleido name and renders nine decorative tiles', () => {
    const markup = renderToStaticMarkup(createElement(BrandMark));
    expect(markup).toContain('role="img" aria-label="Kaleido"');
    expect(markup.match(/aria-hidden="true"/g)).toHaveLength(9);
  });

  it('hides decorative copies from assistive technology', () => {
    const markup = renderToStaticMarkup(createElement(BrandMark, { decorative: true }));
    expect(markup).toMatch(/<span class="brand-mark" aria-hidden="true">/);
    expect(markup.match(/aria-hidden="true"/g)).toHaveLength(10);
  });
});
