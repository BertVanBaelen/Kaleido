import { phoneLanguage } from './i18n';
import { takePath } from './landing';
import { applyPreferences, type Preferences } from './preferences';
import { exclusive, rememberSession, transact, type Part } from './store';

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code?: string,
    // The parts of a day's change that the server refused.
    readonly parts?: Part[],
  ) {
    super(`Request failed with ${String(status)}${code ? ` (${code})` : ''}`);
  }
}

export interface Session extends Preferences {
  id: number;
  email: string;
  timeZone: string | null;
}

// A connection that hangs counts as none.
const timeLimit = 20_000;

let ownerEmail: string | undefined;

export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body !== undefined) {
    headers.set('content-type', 'application/json');
  }
  const response = await fetch(path, {
    signal: AbortSignal.timeout(timeLimit),
    ...init,
    headers,
    credentials: 'same-origin',
  });
  if (!response.ok) {
    const body = (await response.json().catch(() => ({}))) as { error?: string; parts?: Part[] };
    throw new ApiError(response.status, body.error, body.parts);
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

// The session this device was last signed in with; lets the app open without a connection.
export async function storedSession(): Promise<Session | undefined> {
  const session = await transact('readonly', (tx) => tx.meta('session'));
  ownerEmail = session?.email;
  return session;
}

// A sync round already holds the lock and passes its own way of storing.
export async function loadSession(hold = exclusive): Promise<Session> {
  // A new owner has no language yet (null): follow the phone.
  const { id, email, language, timeZone } = await api<
    Omit<Session, 'language'> & { language: Preferences['language'] | null }
  >('/api/session');
  const session = { id, email, language: language ?? phoneLanguage(), timeZone: timeZone ?? null };
  ownerEmail = email;
  applyPreferences({ language: session.language });
  if (session.timeZone === null) {
    // The first device to load the session decides what "today" means.
    session.timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    await api('/api/time-zone', {
      method: 'PUT',
      body: JSON.stringify({ timeZone: session.timeZone }),
    }).catch(() => undefined);
  }
  // The page to return to was the previous user's.
  if (await hold(() => rememberSession(session))) takePath();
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
