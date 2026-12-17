import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { loadPreviewOptions } from './config.js';

describe('add-on options', () => {
  const root = mkdtempSync(join(tmpdir(), 'kaleido-options-'));
  const path = join(root, 'options.json');

  afterAll(() => {
    rmSync(root, { recursive: true });
  });

  it('allows startup without mounted add-on options', () => {
    expect(loadPreviewOptions(join(root, 'missing.json'))).toEqual({});
  });

  it('uses the configured canonical HTTPS origin', () => {
    writeFileSync(path, JSON.stringify({ public_url: 'https://journal.example.test/' }));
    const { publicUrl } = loadPreviewOptions(path);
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
    expect(() => loadPreviewOptions(path)).toThrow(/public_url/);
  });

  it('does not permit enabling probes without a canonical HTTPS origin', () => {
    writeFileSync(path, JSON.stringify({ device_test_token: 'a'.repeat(43) }));
    expect(() => loadPreviewOptions(path)).toThrow(/public_url/);
  });
});
