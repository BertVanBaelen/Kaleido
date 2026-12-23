import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { loadOptions } from './config.js';

describe('add-on options', () => {
  const root = mkdtempSync(join(tmpdir(), 'kaleido-options-'));
  const path = join(root, 'options.json');

  afterAll(() => {
    rmSync(root, { recursive: true });
  });

  it('allows startup without mounted add-on options', () => {
    expect(loadOptions(join(root, 'missing.json'))).toEqual({});
  });

  it('uses the configured canonical HTTPS origin', () => {
    writeFileSync(path, JSON.stringify({ public_url: 'https://journal.example.test/' }));
    const { publicUrl } = loadOptions(path);
    expect(publicUrl?.origin).toBe('https://journal.example.test');
    expect(publicUrl?.hostname).toBe('journal.example.test');
  });

  it.each([
    'http://journal.example.test',
    'https://journal.example.test/preview',
    'https://journal.example.test/?query=1',
    'https://user:secret@journal.example.test',
  ])('rejects a non-canonical public URL (%s)', (public_url) => {
    writeFileSync(path, JSON.stringify({ public_url }));
    expect(() => loadOptions(path)).toThrow(/public_url/);
  });

  it('parses owner email and smtp', () => {
    writeFileSync(
      path,
      JSON.stringify({
        owner_email: ' Me@Example.com ',
        smtp_host: 'smtp.example.com',
        smtp_port: 587,
        smtp_from: 'Kaleido <k@example.com>',
      }),
    );
    const options = loadOptions(path);
    expect(options.ownerEmail).toBe('me@example.com');
    expect(options.smtp).toEqual({
      host: 'smtp.example.com',
      port: 587,
      security: 'starttls',
      from: 'Kaleido <k@example.com>',
    });
  });

  it('rejects an invalid owner email', () => {
    writeFileSync(path, JSON.stringify({ owner_email: 'nope' }));
    expect(() => loadOptions(path)).toThrow('owner_email must be an email address.');
  });

  it('parses the other addresses', () => {
    writeFileSync(path, JSON.stringify({ other_emails: [' Ann@Example.com '] }));
    expect(loadOptions(path).otherEmails).toEqual(['ann@example.com']);
    for (const other_emails of ['ann@example.com', ['nope'], [null]]) {
      writeFileSync(path, JSON.stringify({ other_emails }));
      expect(() => loadOptions(path)).toThrow(/other_emails must be/);
    }
  });

  it('rejects partial smtp', () => {
    writeFileSync(path, JSON.stringify({ smtp_host: 'smtp.example.com', smtp_port: 587 }));
    expect(() => loadOptions(path)).toThrow('Set smtp_host, smtp_port and smtp_from together.');
  });
});
