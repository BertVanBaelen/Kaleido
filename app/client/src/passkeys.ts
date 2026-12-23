import { ApiError, api, errorKey, post } from './api';

export interface Passkey {
  id: string;
  name: string;
  createdAt: number;
}

// Browsers from before about spring 2025 lack these functions and keep the email code.
export const passkeysSupported = () =>
  'PublicKeyCredential' in window &&
  'parseCreationOptionsFromJSON' in PublicKeyCredential &&
  'parseRequestOptionsFromJSON' in PublicKeyCredential;

export const listPasskeys = () => api<Passkey[]>('/api/auth/passkeys');

export const removePasskey = (id: string) =>
  api<undefined>(`/api/auth/passkeys/${encodeURIComponent(id)}`, { method: 'DELETE' });

// In this order: Android browsers also mention Linux, and iPhones a Mac.
const deviceName = () =>
  ['iPhone', 'iPad', 'Android', 'Windows', 'Mac', 'Linux'].find((name) =>
    navigator.userAgent.includes(name),
  ) ?? 'Kaleido';

export async function addPasskey(): Promise<void> {
  const options = await post<PublicKeyCredentialCreationOptionsJSON>(
    '/api/auth/passkeys/options',
    {},
  );
  const credential = (await navigator.credentials.create({
    publicKey: PublicKeyCredential.parseCreationOptionsFromJSON(options),
  })) as PublicKeyCredential;
  await post('/api/auth/passkeys', {
    credential: credential.toJSON() as unknown,
    name: deviceName(),
  });
}

// Lets the phone ask which passkey to use. `user` is whose it is, before anything is signed in.
export async function askPasskey() {
  const options = await post<PublicKeyCredentialRequestOptionsJSON>(
    '/api/auth/passkeys/challenge',
    {},
  );
  const credential = (await navigator.credentials.get({
    publicKey: PublicKeyCredential.parseRequestOptionsFromJSON(options),
  })) as PublicKeyCredential;
  const { userHandle } = credential.response as AuthenticatorAssertionResponse;
  return {
    user: Number(new TextDecoder().decode(userHandle ?? undefined)),
    signIn: () =>
      post('/api/auth/passkeys/sign-in', { credential: credential.toJSON() as unknown }),
  };
}

// The browser does not tell apart who closed its question, had no passkey or waited too long.
export const isCancelled = (error: unknown) =>
  error instanceof DOMException && ['NotAllowedError', 'AbortError'].includes(error.name);

export function passkeyErrorKey(error: unknown): string {
  if (isCancelled(error)) return 'passkeys.notUsed';
  if (error instanceof DOMException && error.name === 'InvalidStateError') return 'passkeys.exists';
  if (error instanceof ApiError && error.code === 'passkey_unknown') return 'passkeys.unknown';
  return errorKey(error);
}
