import { readFileSync } from 'node:fs';

export interface SmtpOptions {
  host: string;
  port: number;
  security: 'tls' | 'starttls' | 'none';
  username?: string;
  password?: string;
  from: string;
}

export interface Options {
  publicUrl?: URL;
  ownerEmail?: string;
  otherEmails?: string[];
  smtp?: SmtpOptions;
  // Home AI, for the Ask page. Without it there is no page and no MCP server.
  ai?: { url: URL; secret: string };
}

function parseEmail(value: unknown, key: string): string {
  const email = typeof value === 'string' ? value.trim().toLowerCase() : '';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error(`${key} must be an email address.`);
  }
  return email;
}

export function loadOptions(path: string): Options {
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
  const get = (key: string): unknown => {
    const value: unknown = Reflect.get(raw, key);
    return value === '' ? undefined : value;
  };
  const getString = (key: string): string | undefined => {
    const value = get(key);
    if (value !== undefined && typeof value !== 'string') {
      throw new Error(`${key} must be a string.`);
    }
    return value;
  };

  const options: Options = {};
  const publicUrl = get('public_url');
  if (publicUrl !== undefined) {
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

  const ownerEmail = get('owner_email');
  if (ownerEmail !== undefined) {
    options.ownerEmail = parseEmail(ownerEmail, 'owner_email');
  }

  const otherEmails = get('other_emails');
  if (otherEmails !== undefined) {
    if (!Array.isArray(otherEmails)) {
      throw new Error('other_emails must be a list.');
    }
    options.otherEmails = otherEmails.map((email) => parseEmail(email, 'Each of other_emails'));
  }

  const aiHost = getString('ai_host');
  const aiSecret = getString('ai_secret');
  if (aiHost !== undefined || aiSecret !== undefined) {
    if (aiHost === undefined || aiSecret === undefined) {
      throw new Error('Set ai_host and ai_secret together.');
    }
    if (!/^[A-Za-z0-9._-]+$/.test(aiHost)) {
      throw new Error('ai_host must be a host name, without http:// or a port.');
    }
    options.ai = { url: new URL(`http://${aiHost}:8099`), secret: aiSecret };
  }

  const host = getString('smtp_host');
  const port = get('smtp_port');
  const from = getString('smtp_from');
  if (host !== undefined || port !== undefined || from !== undefined) {
    if (host === undefined || port === undefined || from === undefined) {
      throw new Error('Set smtp_host, smtp_port and smtp_from together.');
    }
    if (typeof port !== 'number' || !Number.isInteger(port) || port < 1 || port > 65535) {
      throw new Error('smtp_port must be a port number.');
    }
    const security = get('smtp_security') ?? 'starttls';
    if (security !== 'tls' && security !== 'starttls' && security !== 'none') {
      throw new Error('smtp_security must be tls, starttls or none.');
    }
    options.smtp = { host, port, security, from };
    const username = getString('smtp_username');
    const password = getString('smtp_password');
    if (username !== undefined) {
      options.smtp.username = username;
    }
    if (password !== undefined) {
      options.smtp.password = password;
    }
  }
  return options;
}
