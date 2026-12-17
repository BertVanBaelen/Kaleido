import { readFileSync } from 'node:fs';

export interface PreviewOptions {
  publicUrl?: URL;
  deviceTestToken?: string;
}

export function loadPreviewOptions(path: string): PreviewOptions {
  let json: string;
  try {
    json = readFileSync(path, 'utf8');
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') {
      return {};
    }
    throw error;
  }

  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    throw new Error('Add-on options must be valid JSON.');
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('Add-on options must be a JSON object.');
  }

  const options: PreviewOptions = {};
  const publicUrl: unknown = Reflect.get(raw, 'public_url');
  if (publicUrl !== undefined && publicUrl !== '') {
    const url = typeof publicUrl === 'string' ? URL.parse(publicUrl) : null;
    if (
      url?.protocol !== 'https:' ||
      (publicUrl !== url.origin && publicUrl !== url.href) ||
      url.href !== `${url.origin}/`
    ) {
      throw new Error('public_url must be a canonical HTTPS origin without a path or credentials.');
    }
    options.publicUrl = url;
  }

  const token: unknown = Reflect.get(raw, 'device_test_token');
  if (token !== undefined && token !== '') {
    if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{32,128}$/.test(token)) {
      throw new Error('device_test_token must contain 32 to 128 URL-safe characters.');
    }
    if (!options.publicUrl) {
      throw new Error('Set public_url before enabling the device test.');
    }
    options.deviceTestToken = token;
  }
  return options;
}
