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

export async function loadSession(): Promise<void> {
  // A new owner has no language yet (null): follow the phone.
  const { language, theme, palette } = await api<
    Omit<Preferences, 'language'> & { language: Preferences['language'] | null }
  >('/api/session');
  applyPreferences({ language: language ?? phoneLanguage(), theme, palette });
}

// Translation key for a failed request; screens show it inline.
export function errorKey(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 429) return 'errors.tooMany';
    if (error.status === 503) return 'errors.unavailable';
  }
  return 'errors.failed';
}
