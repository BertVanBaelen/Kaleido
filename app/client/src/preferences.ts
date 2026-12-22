import i18n, { phoneLanguage, type Language } from './i18n';

export interface Preferences {
  language: Language;
}

const storageKey = 'kaleido.preferences';
let saveQueue: Promise<void> = Promise.resolve();

export function cachedPreferences(): Preferences {
  // Only the language is read: older versions also stored a theme and palette.
  try {
    const { language } = JSON.parse(
      localStorage.getItem(storageKey) ?? '{}',
    ) as Partial<Preferences>;
    return { language: language ?? phoneLanguage() };
  } catch {
    return { language: phoneLanguage() };
  }
}

export function applyPreferences(p: Preferences): void {
  document.documentElement.lang = p.language;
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
