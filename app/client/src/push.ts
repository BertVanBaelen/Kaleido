import { api } from './api';

// What this device can do with reminders: 'ready' has a subscription, 'ask' can get one,
// 'blocked' was refused, 'install' (iPhone, iPad) works only from the home screen.
export type PushState = 'ready' | 'ask' | 'blocked' | 'install' | 'unsupported';

const supported = () =>
  'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

async function currentSubscription() {
  const registration = await navigator.serviceWorker.getRegistration();
  return registration?.pushManager.getSubscription();
}

export async function pushSupport(): Promise<PushState> {
  if (!supported()) {
    // Only iOS and iPadOS have `standalone`; it is false in a browser tab, where push is missing.
    const { standalone } = navigator as Navigator & { standalone?: boolean };
    return standalone === false ? 'install' : 'unsupported';
  }
  if (Notification.permission === 'denied') return 'blocked';
  if (Notification.permission === 'default') return 'ask';
  return (await currentSubscription()) ? 'ready' : 'ask';
}

// The server's notation for a key: base64url without padding.
function keyText(key: ArrayBuffer | null): string {
  return btoa(String.fromCharCode(...new Uint8Array(key ?? new ArrayBuffer(0))))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replace(/=+$/, '');
}

// Gives the server this device's subscription, made anew when there is none for the server's key.
async function subscribe(): Promise<void> {
  const { publicKey } = await api<{ publicKey: string }>('/api/push');
  // Without a registration `ready` would never settle.
  if (!(await navigator.serviceWorker.getRegistration())) throw new Error('No service worker');
  const { pushManager } = await navigator.serviceWorker.ready;
  let existing = await pushManager.getSubscription();
  if (existing && keyText(existing.options.applicationServerKey) !== publicKey) {
    await existing.unsubscribe();
    existing = null;
  }
  const subscription =
    existing ??
    (await pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: publicKey }));
  const { endpoint, keys } = subscription.toJSON();
  try {
    await api('/api/push', { method: 'PUT', body: JSON.stringify({ endpoint, keys }) });
  } catch (error) {
    // The server does not know the new subscription, so this device must not look ready.
    if (!existing) await subscription.unsubscribe();
    throw error;
  }
}

// Call it right in a tap: iOS only asks for permission while the tap is being handled.
export async function enablePush(): Promise<PushState> {
  if (supported() && (await Notification.requestPermission()) === 'granted') await subscribe();
  return pushSupport();
}

// Links this device to the current session without asking anything. After signing in again, or when the
// browser ended the subscription, it makes a new one: the permission is still there.
export async function refreshPush(): Promise<void> {
  try {
    if (supported() && Notification.permission === 'granted') await subscribe();
  } catch {
    // Offline or signed out: the next start tries again.
  }
}

export async function disablePush(): Promise<void> {
  try {
    await (await currentSubscription())?.unsubscribe();
  } catch {
    // Signing out already stops the server from sending.
  }
}
