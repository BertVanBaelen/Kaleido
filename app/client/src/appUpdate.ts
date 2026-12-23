// The installed app updates in the background. The new version waits in the service worker until it is
// safe to switch, because that takes a reload.
const worker = 'serviceWorker' in navigator ? navigator.serviceWorker : undefined;

// Switches to the version that is waiting, if any, and reloads.
export async function applyUpdate(): Promise<void> {
  const waiting = (await worker?.getRegistration())?.waiting;
  if (!worker || !waiting) return;
  const reload = () => {
    window.location.reload();
  };
  worker.addEventListener('controllerchange', reload);
  waiting.postMessage('apply-update');
  // Rather the old version than none, and no reload once something may be typed.
  await new Promise((resolve) => setTimeout(resolve, 3000));
  worker.removeEventListener('controllerchange', reload);
}

// Calls back when a new version is waiting, and looks for one whenever the app is opened again.
export async function watchUpdates(onReady: () => void): Promise<void> {
  if (!worker || !import.meta.env.PROD) return;
  const registration = await worker.register('/sw.js');
  registration.addEventListener('updatefound', () => {
    const { installing } = registration;
    installing?.addEventListener('statechange', () => {
      // The very first version takes over by itself.
      if (installing.state !== 'installed') return;
      setTimeout(() => {
        if (registration.waiting) onReady();
      }, 1000);
    });
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') registration.update().catch(() => undefined);
  });
}
