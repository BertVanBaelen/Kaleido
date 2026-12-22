import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('./i18n', () => ({
  default: { changeLanguage: vi.fn() },
  phoneLanguage: () => 'en',
}));

const storageMock = { getItem: vi.fn(), setItem: vi.fn() };
let cachedPreferences: typeof import('./preferences').cachedPreferences;
let savePreferences: typeof import('./preferences').savePreferences;

beforeEach(async () => {
  vi.resetModules();
  vi.stubGlobal('document', { documentElement: { lang: '' } });
  vi.stubGlobal('localStorage', storageMock);
  ({ cachedPreferences, savePreferences } = await import('./preferences'));
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe('cachedPreferences', () => {
  it('ignores the theme and palette an older version stored', () => {
    storageMock.getItem.mockReturnValue(
      JSON.stringify({ language: 'nl', theme: 'dark', palette: 'forest' }),
    );
    expect(cachedPreferences()).toEqual({ language: 'nl' });
  });

  it('follows the phone when nothing usable is stored', () => {
    for (const stored of [null, '{}', 'null', 'not json']) {
      storageMock.getItem.mockReturnValue(stored);
      expect(cachedPreferences()).toEqual({ language: 'en' });
    }
  });
});

describe('savePreferences', () => {
  it('sends preference snapshots in order so an older response cannot overwrite a newer choice', async () => {
    let finishFirst!: (response: Response) => void;
    const firstResponse = new Promise<Response>((resolve) => {
      finishFirst = resolve;
    });
    const fetchMock = vi
      .fn()
      .mockImplementationOnce(() => firstResponse)
      .mockResolvedValueOnce(new Response(null, { status: 204 }));
    vi.stubGlobal('fetch', fetchMock);

    const first = savePreferences({ language: 'en' });
    const second = savePreferences({ language: 'nl' });
    await Promise.resolve();

    expect(fetchMock).toHaveBeenCalledTimes(1);

    finishFirst(new Response(null, { status: 204 }));
    await Promise.all([first, second]);

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(storageMock.setItem.mock.calls.at(-1)).toEqual([
      'kaleido.preferences',
      JSON.stringify({ language: 'nl' }),
    ]);
  });
});
