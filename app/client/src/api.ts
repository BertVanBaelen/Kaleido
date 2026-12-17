import { phoneLanguage } from './i18n';
import { applyPreferences, type Preferences } from './preferences';

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code?: string,
  ) {
    super(`Request failed with ${String(status)}${code ? ` (${code})` : ''}`);
  }
}

export interface Session extends Preferences {
  email: string;
  timeZone: string | null;
}

let ownerEmail: string | undefined;

export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body !== undefined) {
    headers.set('content-type', 'application/json');
  }
  const response = await fetch(path, { ...init, headers, credentials: 'same-origin' });
  if (!response.ok) {
    const body = (await response.json().catch(() => ({}))) as { error?: string };
    throw new ApiError(response.status, body.error);
  }
  return (response.status === 204 ? undefined : await response.json()) as T;
}

export const post = <T>(path: string, body: unknown) =>
  api<T>(path, { method: 'POST', body: JSON.stringify(body) });

export function cachedOwnerEmail(): string | undefined {
  return ownerEmail;
}

export function clearOwnerEmail(): void {
  ownerEmail = undefined;
}

export async function loadSession(): Promise<Session> {
  // A new owner has no language yet (null): follow the phone.
  const { email, language, theme, palette, timeZone } = await api<
    Omit<Session, 'language'> & { language: Preferences['language'] | null }
  >('/api/session');
  const session = {
    email,
    language: language ?? phoneLanguage(),
    theme,
    palette,
    timeZone: timeZone ?? null,
  };
  ownerEmail = email;
  applyPreferences({ language: session.language, theme, palette });
  if (session.timeZone === null) {
    // The first device to load the session decides what "today" means.
    session.timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    await api('/api/time-zone', {
      method: 'PUT',
      body: JSON.stringify({ timeZone: session.timeZone }),
    }).catch(() => undefined);
  }
  return session;
}

const journalErrors = new Map([
  ['name_required', 'errors.nameRequired'],
  ['duplicate_status', 'errors.duplicateStatus'],
  ['no_active_status', 'errors.noActiveStatus'],
  ['not_found', 'errors.notFound'],
  ['future', 'errors.future'],
  ['archived', 'errors.archived'],
  ['status_invalid', 'errors.statusInvalid'],
]);

// Translation key for a failed request; screens show it inline.
export function errorKey(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 429) return 'errors.tooMany';
    if (error.status === 503) return 'errors.unavailable';
    const key = error.code === undefined ? undefined : journalErrors.get(error.code);
    if (key) return key;
  }
  return 'errors.failed';
}
