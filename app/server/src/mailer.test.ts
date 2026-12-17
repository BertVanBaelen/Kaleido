import { describe, expect, it } from 'vitest';
import type { SmtpOptions } from './config.js';
import { codeMessage, transportOptions } from './mailer.js';

const smtp: SmtpOptions = {
  host: 'smtp.example.com',
  port: 465,
  security: 'tls',
  username: 'user',
  password: 'secret',
  from: 'kaleido@example.com',
};

describe('mailer', () => {
  it('maps the SMTP security setting', () => {
    expect(transportOptions(smtp)).toMatchObject({
      host: 'smtp.example.com',
      port: 465,
      secure: true,
      requireTLS: false,
      auth: { user: 'user', pass: 'secret' },
    });
    expect(transportOptions({ ...smtp, security: 'starttls' })).toMatchObject({
      secure: false,
      requireTLS: true,
    });
    const plain = transportOptions({
      host: smtp.host,
      port: 25,
      security: 'none',
      from: smtp.from,
    });
    expect(plain).toMatchObject({ secure: false, requireTLS: false });
    expect(plain).not.toHaveProperty('auth');
  });

  it('writes the code, its validity and the public URL in the request language', () => {
    const url = new URL('https://journal.example.com');
    for (const language of ['en', 'nl'] as const) {
      const { subject, text } = codeMessage('012345', language, url);
      expect(subject).toBeTruthy();
      expect(text).toContain('012345');
      expect(text).toContain('10');
      expect(text).toContain('https://journal.example.com/');
    }
    expect(codeMessage('012345', 'nl', url).text).toContain('minuten');
    expect(codeMessage('012345', 'en', url).text).toContain('minutes');
  });

  it('adds a branded HTML version with the code and a link back', () => {
    const url = new URL('https://journal.example.com/?a=1&b=<2>');
    const { html } = codeMessage('012345', 'nl', url);
    expect(html).toContain('<html lang="nl">');
    expect(html).toContain('012345');
    expect(html).toContain('href="https://journal.example.com/?a=1&amp;b=%3C2%3E"');
    expect(html).toContain('10 minuten');
    expect(codeMessage('012345', 'en', url).html).toContain('<html lang="en">');
  });
});
