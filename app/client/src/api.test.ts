import { afterEach, describe, expect, it, vi } from 'vitest';

const applyPreferences = vi.hoisted(() => vi.fn());
vi.mock('./preferences', () => ({ applyPreferences }));

import { cachedOwnerEmail, clearOwnerEmail, loadSession } from './api';

describe('loadSession', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it('returns and caches the owner email from the authenticated session', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            email: 'owner@example.com',
            language: 'nl',
            theme: 'light',
            palette: 'lavender',
          }),
          { status: 200 },
        ),
      ),
    );

    const session = await loadSession();

    expect(session).toEqual({
      email: 'owner@example.com',
      language: 'nl',
      theme: 'light',
      palette: 'lavender',
    });
    expect(cachedOwnerEmail()).toBe('owner@example.com');
    expect(applyPreferences).toHaveBeenCalledWith({
      language: 'nl',
      theme: 'light',
      palette: 'lavender',
    });
  });

  it('clears the cached owner email after sign-out', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            email: 'owner@example.com',
            language: 'nl',
            theme: 'light',
            palette: 'lavender',
          }),
          { status: 200 },
        ),
      ),
    );

    await loadSession();
    clearOwnerEmail();

    expect(cachedOwnerEmail()).toBeUndefined();
  });
});
