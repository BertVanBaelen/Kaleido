import { createHash, timingSafeEqual } from 'node:crypto';
import rateLimit from '@fastify/rate-limit';
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
  type AuthenticationResponseJSON,
  type RegistrationResponseJSON,
  type WebAuthnCredential,
} from '@simplewebauthn/server';
import { decodeAttestationObject } from '@simplewebauthn/server/helpers';
import type { FastifyInstance } from 'fastify';
import { generateVAPIDKeys, sendNotification, type PushSubscription } from 'web-push';
import type { PreviewOptions } from './config.js';

const challengeLifetime = 120_000;

function digest(value: string): Buffer {
  return createHash('sha256').update(value).digest();
}

function pushEndpoint(value: string): URL | null {
  const url = URL.parse(value);
  if (url?.protocol !== 'https:' || url.port || url.username || url.password) {
    return null;
  }
  return url.hostname === 'fcm.googleapis.com' || url.hostname.endsWith('.push.apple.com')
    ? url
    : null;
}

export async function registerDeviceTest(
  app: FastifyInstance,
  { publicUrl, deviceTestToken }: Required<PreviewOptions>,
): Promise<void> {
  await app.register(rateLimit, { global: true, max: 30, timeWindow: '1 minute' });
  const expectedAuthorization = digest(`Bearer ${deviceTestToken}`);
  const expectedOrigin = publicUrl.origin;
  const expectedRPID = publicUrl.hostname;
  const vapid = generateVAPIDKeys();
  let credential: WebAuthnCredential | undefined;
  let pending: { kind: 'register' | 'login'; challenge: string; expires: number } | undefined;

  function takeChallenge(kind: 'register' | 'login'): string | undefined {
    if (pending?.kind !== kind) {
      return undefined;
    }
    const { challenge, expires } = pending;
    pending = undefined;
    return Date.now() < expires ? challenge : undefined;
  }

  app.addHook('onRequest', (request, reply, done) => {
    void reply.header('cache-control', 'no-store');
    if (
      request.headers.origin !== expectedOrigin ||
      !timingSafeEqual(digest(request.headers.authorization ?? ''), expectedAuthorization)
    ) {
      void reply.code(403).send({ error: 'Use the configured public URL and device test key.' });
      return;
    }
    done();
  });

  app.post('/push-key', (_request, reply) => reply.send({ publicKey: vapid.publicKey }));

  app.post<{ Body: PushSubscription }>(
    '/push',
    {
      schema: {
        body: {
          type: 'object',
          required: ['endpoint', 'keys'],
          properties: {
            endpoint: { type: 'string', maxLength: 2048 },
            keys: {
              type: 'object',
              required: ['auth', 'p256dh'],
              properties: {
                auth: { type: 'string', pattern: '^[A-Za-z0-9_-]{22}$' },
                p256dh: { type: 'string', pattern: '^[A-Za-z0-9_-]{87}$' },
              },
            },
          },
        },
      },
    },
    async (request, reply) => {
      const endpoint = pushEndpoint(request.body.endpoint);
      if (!endpoint) {
        return reply.code(400).send({ error: 'Use Chrome on Android or installed Safari on iOS.' });
      }
      try {
        await sendNotification(
          { endpoint: endpoint.href, keys: request.body.keys },
          'device-test',
          {
            TTL: 60,
            timeout: 10_000,
            vapidDetails: { ...vapid, subject: expectedOrigin },
          },
        );
      } catch {
        console.warn('The device test push request failed.');
        return reply.code(502).send({ error: 'The push service did not accept the test.' });
      }
      return reply.code(204).send();
    },
  );

  app.post('/register-options', async (_request, reply) => {
    const options = await generateRegistrationOptions({
      rpName: 'Kaleido device preview',
      rpID: expectedRPID,
      userName: 'kaleido-device-preview',
      userDisplayName: 'Kaleido device preview',
      attestationType: 'none',
      timeout: challengeLifetime,
      authenticatorSelection: {
        authenticatorAttachment: 'platform',
        residentKey: 'required',
        userVerification: 'required',
      },
    });
    pending = {
      kind: 'register',
      challenge: options.challenge,
      expires: Date.now() + challengeLifetime,
    };
    return reply.send(options);
  });

  app.post<{ Body: RegistrationResponseJSON }>('/register', async (request, reply) => {
    const expectedChallenge = takeChallenge('register');
    if (!expectedChallenge) {
      return reply.code(409).send({ error: 'Start a new passkey enrollment.' });
    }
    let format;
    try {
      format = decodeAttestationObject(
        Buffer.from(request.body.response.attestationObject, 'base64url'),
      ).get('fmt');
    } catch {
      return reply.code(400).send({ error: 'Could not verify passkey enrollment.' });
    }
    if (format !== 'none') {
      return reply.code(400).send({ error: 'Preview passkeys only accept anonymous attestation.' });
    }
    const result = await verifyRegistrationResponse({
      response: request.body,
      expectedChallenge,
      expectedOrigin,
      expectedRPID,
      requireUserVerification: true,
    }).catch(() => null);
    if (!result?.verified) {
      return reply.code(400).send({ error: 'Could not verify passkey enrollment.' });
    }
    credential = result.registrationInfo.credential;
    return reply.code(204).send();
  });

  app.post('/login-options', async (_request, reply) => {
    if (!credential) {
      return reply.code(409).send({ error: 'Enroll a preview passkey first.' });
    }
    const options = await generateAuthenticationOptions({
      rpID: expectedRPID,
      allowCredentials: [{ id: credential.id }],
      userVerification: 'required',
      timeout: challengeLifetime,
    });
    pending = {
      kind: 'login',
      challenge: options.challenge,
      expires: Date.now() + challengeLifetime,
    };
    return reply.send(options);
  });

  app.post<{ Body: AuthenticationResponseJSON }>('/login', async (request, reply) => {
    const expectedChallenge = takeChallenge('login');
    if (!credential || !expectedChallenge) {
      return reply.code(409).send({ error: 'Start a new passkey sign-in.' });
    }
    const current = credential;
    const result = await verifyAuthenticationResponse({
      response: request.body,
      credential: current,
      expectedChallenge,
      expectedOrigin,
      expectedRPID,
      requireUserVerification: true,
    }).catch(() => null);
    if (!result?.verified) {
      return reply.code(400).send({ error: 'Could not verify passkey sign-in.' });
    }
    current.counter = result.authenticationInfo.newCounter;
    return reply.code(204).send();
  });
}
