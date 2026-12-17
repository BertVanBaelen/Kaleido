import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { expect, it, vi } from 'vitest';

it('opens the fixed device-test route if the installed window closes before navigation', async () => {
  const script = readFileSync(new URL('../../client/public/sw.js', import.meta.url), 'utf8');
  const openWindow = vi.fn<(url: string) => Promise<void>>().mockResolvedValue(undefined);
  const listeners = new Map<string, (event: object) => void>();
  runInNewContext(script, {
    self: {
      addEventListener: (name: string, listener: (event: object) => void) => {
        listeners.set(name, listener);
      },
      clients: {
        matchAll: () =>
          Promise.resolve([{ navigate: () => Promise.reject(new Error('The window closed.')) }]),
        openWindow,
      },
    },
  });
  const waitUntil = vi.fn<(operation: Promise<void>) => void>();
  listeners.get('notificationclick')?.({ notification: { close: () => undefined }, waitUntil });
  const operation = waitUntil.mock.calls[0]?.[0];
  await expect(operation).resolves.toBeUndefined();
  expect(openWindow).toHaveBeenCalledExactlyOnceWith('/device-test?notification=1');
});
