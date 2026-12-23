import type { DatabaseSync } from 'node:sqlite';
import * as webpush from 'web-push';

export interface Subscription {
  endpoint: string;
  p256dh: string;
  auth: string;
}

// What the service worker shows, and the page a tap opens.
export interface PushMessage {
  title: string;
  body: string;
  url: string;
  tag: string;
}

export type SendPush = (
  subscription: Subscription,
  message: PushMessage,
  ttlSeconds: number,
) => Promise<'sent' | 'gone' | 'failed'>;

// Made at the first start. Subscriptions only work with the key they were made with.
export function vapidKeys(db: DatabaseSync): { publicKey: string; privateKey: string } {
  const read = () =>
    db.prepare("SELECT value FROM setting WHERE name = 'vapid'").get() as
      { value: string } | undefined;
  if (read() === undefined) {
    db.prepare("INSERT INTO setting (name, value) VALUES ('vapid', ?)").run(
      JSON.stringify(webpush.generateVAPIDKeys()),
    );
  }
  return JSON.parse(read()?.value ?? '') as { publicKey: string; privateKey: string };
}

export function createPush(db: DatabaseSync, publicUrl: URL): SendPush {
  const subject = publicUrl.protocol === 'https:' ? publicUrl.href : 'mailto:kaleido@localhost';
  const vapidDetails = { subject, ...vapidKeys(db) };
  return async ({ endpoint, p256dh, auth }, message, ttlSeconds) => {
    try {
      await webpush.sendNotification(
        { endpoint, keys: { p256dh, auth } },
        JSON.stringify(message),
        { vapidDetails, TTL: ttlSeconds, urgency: 'high', timeout: 10_000 },
      );
      return 'sent';
    } catch (error) {
      const status = error instanceof webpush.WebPushError ? error.statusCode : undefined;
      if (status === 404 || status === 410) return 'gone';
      // The endpoint is a secret, so only the service's host is logged.
      console.error(
        `Could not send a reminder through ${new URL(endpoint).host}:`,
        status ?? String(error),
      );
      return 'failed';
    }
  };
}
