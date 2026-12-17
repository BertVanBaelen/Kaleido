import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('./i18n', () => ({
  default: { changeLanguage: vi.fn() },
  phoneLanguage: () => 'en',
}));

const storageMock = { setItem: vi.fn() };
let savePreferences: typeof import('./preferences').savePreferences;

beforeEach(async () => {
  vi.resetModules();
  vi.stubGlobal('window', {
    matchMedia: () => ({ matches: false, addEventListener: vi.fn() }),
  });
  vi.stubGlobal('document', {
    documentElement: { dataset: {}, lang: '', classList: { toggle: vi.fn() } },
  });
  vi.stubGlobal('localStorage', storageMock);
  ({ savePreferences } = await import('./preferences'));
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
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

    const first = savePreferences({ language: 'en', theme: 'light', palette: 'forest' });
    const second = savePreferences({ language: 'en', theme: 'dark', palette: 'rose' });
    await Promise.resolve();

    expect(fetchMock).toHaveBeenCalledTimes(1);

    finishFirst(new Response(null, { status: 204 }));
    await Promise.all([first, second]);

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(storageMock.setItem.mock.calls.at(-1)).toEqual([
      'kaleido.preferences',
      JSON.stringify({ language: 'en', theme: 'dark', palette: 'rose' }),
    ]);
  });
});
