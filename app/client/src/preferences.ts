import i18n, { phoneLanguage, type Language } from './i18n';

export interface Preferences {
  language: Language;
  theme: 'system' | 'light' | 'dark';
  palette: 'lavender' | 'forest' | 'sunset' | 'rose';
}

const storageKey = 'kaleido.preferences';
const systemDark = window.matchMedia('(prefers-color-scheme: dark)');
let current: Preferences | undefined;
let saveQueue: Promise<void> = Promise.resolve();

export function cachedPreferences(): Preferences {
  const defaults: Preferences = { language: phoneLanguage(), theme: 'system', palette: 'lavender' };
  try {
    const stored = JSON.parse(localStorage.getItem(storageKey) ?? '{}') as Partial<Preferences>;
    return { ...defaults, ...stored };
  } catch {
    return defaults;
  }
}

function applyDark(theme: Preferences['theme']): void {
  const dark = theme === 'dark' || (theme === 'system' && systemDark.matches);
  document.documentElement.classList.toggle('ion-palette-dark', dark);
}

export function applyPreferences(p: Preferences): void {
  current = p;
  const html = document.documentElement;
  html.dataset.palette = p.palette;
  html.lang = p.language;
  applyDark(p.theme);
  void i18n.changeLanguage(p.language);
  localStorage.setItem(storageKey, JSON.stringify(p));
}

export function savePreferences(p: Preferences): Promise<void> {
  const save = saveQueue.then(async () => {
    const response = await fetch('/api/preferences', {
      method: 'PUT',
      credentials: 'same-origin',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(p),
    });
    if (!response.ok) {
      throw new Error(`Saving preferences failed with ${String(response.status)}`);
    }
    applyPreferences(p);
  });
  saveQueue = save.catch(() => undefined);
  return save;
}

systemDark.addEventListener('change', () => {
  if (current) {
    applyDark(current.theme);
  }
});
