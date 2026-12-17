import { afterEach, describe, expect, it, vi } from 'vitest';

const applyPreferences = vi.hoisted(() => vi.fn());
vi.mock('./preferences', () => ({ applyPreferences }));

import { ApiError, cachedOwnerEmail, clearOwnerEmail, errorKey, loadSession } from './api';

describe('errorKey', () => {
  it('names journal validation errors', () => {
    expect(errorKey(new ApiError(400, 'name_required'))).toBe('errors.nameRequired');
    expect(errorKey(new ApiError(400, 'duplicate_status'))).toBe('errors.duplicateStatus');
    expect(errorKey(new ApiError(400, 'no_active_status'))).toBe('errors.noActiveStatus');
    expect(errorKey(new ApiError(404, 'not_found'))).toBe('errors.notFound');
    expect(errorKey(new ApiError(400, 'future'))).toBe('errors.future');
    expect(errorKey(new ApiError(409, 'archived'))).toBe('errors.archived');
    expect(errorKey(new ApiError(400, 'status_invalid'))).toBe('errors.statusInvalid');
  });

  it('falls back to a generic message for unknown codes', () => {
    expect(errorKey(new ApiError(400, 'Bad Request'))).toBe('errors.failed');
    expect(errorKey(new Error('offline'))).toBe('errors.failed');
    expect(errorKey(new ApiError(429))).toBe('errors.tooMany');
  });
});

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
            timeZone: 'Europe/Brussels',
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
      timeZone: 'Europe/Brussels',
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

  const sessionWithZone = (timeZone: string | null) =>
    new Response(
      JSON.stringify({
        email: 'owner@example.com',
        language: 'nl',
        theme: 'light',
        palette: 'lavender',
        timeZone,
      }),
      { status: 200 },
    );

  it('stores the device time zone once when the server has none', async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(sessionWithZone(null))
      .mockResolvedValueOnce(new Response(null, { status: 204 }));
    vi.stubGlobal('fetch', fetch);

    const session = await loadSession();

    const deviceZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    expect(session.timeZone).toBe(deviceZone);
    expect(fetch).toHaveBeenCalledWith(
      '/api/time-zone',
      expect.objectContaining({ method: 'PUT', body: JSON.stringify({ timeZone: deviceZone }) }),
    );
  });

  it('keeps a stored time zone without saving it again', async () => {
    const fetch = vi.fn().mockResolvedValueOnce(sessionWithZone('Asia/Tokyo'));
    vi.stubGlobal('fetch', fetch);

    const session = await loadSession();

    expect(session.timeZone).toBe('Asia/Tokyo');
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});
