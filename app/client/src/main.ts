import {
  browserSupportsWebAuthn,
  startAuthentication,
  startRegistration,
  type PublicKeyCredentialCreationOptionsJSON,
  type PublicKeyCredentialRequestOptionsJSON,
} from '@simplewebauthn/browser';
import './style.css';

const worker =
  'serviceWorker' in navigator
    ? navigator.serviceWorker.register('/sw.js').catch(() => {
        console.warn('The device test service worker could not start.');
        return null;
      })
    : null;

const deviceTest = document.getElementById('device-test');
const preview = document.getElementById('preview');
if (deviceTest && preview && location.pathname === '/device-test') {
  preview.hidden = true;
  deviceTest.hidden = false;
  setupDeviceTest(deviceTest);
}

function setupDeviceTest(section: HTMLElement): void {
  const key = section.querySelector('input');
  const status = section.querySelector('[role="status"]');
  if (!key || !status) {
    throw new Error('Device test controls are missing.');
  }
  const buttons = Array.from(section.querySelectorAll('button'));

  if (new URLSearchParams(location.search).get('notification') === '1') {
    status.textContent = 'Opened from the test notification.';
  }

  async function post(path: string, token: string, body?: object): Promise<Response> {
    const headers = new Headers({ authorization: `Bearer ${token}` });
    if (body) {
      headers.set('content-type', 'application/json');
    }
    const response = await fetch(`/api/device-test/${path}`, {
      method: 'POST',
      headers,
      body: body ? JSON.stringify(body) : null,
      cache: 'no-store',
    });
    if (response.status === 404) {
      throw new Error('The device test is not enabled in the add-on.');
    }
    if (!response.ok) {
      const data: unknown = await response.json();
      if (data && typeof data === 'object' && 'error' in data && typeof data.error === 'string') {
        throw new Error(data.error);
      }
      throw new Error(`The device test failed (${String(response.status)}).`);
    }
    return response;
  }

  const run = async (action: string | undefined): Promise<void> => {
    const token = key.value.trim();
    if (!token) {
      status.textContent = 'Enter the device test key first.';
      key.focus();
      return;
    }
    for (const button of buttons) {
      button.disabled = true;
    }
    status.textContent = 'Working...';
    try {
      if (action === 'push') {
        if (!worker || !('PushManager' in window) || !('Notification' in window)) {
          throw new Error('Open Kaleido from the Home Screen on iPhone or use Chrome on Android.');
        }
        if ((await Notification.requestPermission()) !== 'granted') {
          throw new Error('Notifications are disabled. Enable them in your device settings.');
        }
        const installed = await worker;
        if (installed === null) {
          throw new Error('The service worker is unavailable. Reload Kaleido and try again.');
        }
        const registration = await navigator.serviceWorker.ready;
        const response = await post('push-key', token);
        const { publicKey } = (await response.json()) as { publicKey: string };
        const applicationServerKey = Uint8Array.from(
          atob(publicKey.replaceAll('-', '+').replaceAll('_', '/')),
          (byte) => byte.charCodeAt(0),
        );
        const previous = await registration.pushManager.getSubscription();
        await previous?.unsubscribe();
        const subscription = await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey,
        });
        await post('push', token, subscription.toJSON());
        status.textContent = 'Push service accepted the request. Wait for the notification.';
        return;
      }
      if (!browserSupportsWebAuthn()) {
        throw new Error('Passkeys are not available in this browser.');
      }
      if (action === 'enroll') {
        const response = await post('register-options', token);
        const optionsJSON = (await response.json()) as PublicKeyCredentialCreationOptionsJSON;
        await post('register', token, await startRegistration({ optionsJSON }));
        status.textContent = 'Preview passkey enrolled.';
      } else {
        const response = await post('login-options', token);
        const optionsJSON = (await response.json()) as PublicKeyCredentialRequestOptionsJSON;
        await post('login', token, await startAuthentication({ optionsJSON }));
        status.textContent = 'Preview passkey sign-in verified.';
      }
    } catch (error) {
      status.textContent = error instanceof Error ? error.message : 'The device test failed.';
    } finally {
      for (const button of buttons) {
        button.disabled = false;
      }
    }
  };

  for (const button of buttons) {
    button.addEventListener('click', () => void run(button.dataset.test));
  }
}
