import { describe, expect, it } from 'vitest';
import { signOutDisposition } from './signOut';

describe('signOutDisposition', () => {
  it('accepts a successful sign-out response', () => {
    expect(signOutDisposition(new Response(null, { status: 204 }), true)).toBe('success');
  });

  it('treats a 401 as success only for local sign-out', () => {
    const response = new Response(null, { status: 401 });
    expect(signOutDisposition(response, false)).toBe('success');
    expect(signOutDisposition(response, true)).toBe('reauthenticate');
  });

  it('rejects other unsuccessful or missing responses', () => {
    expect(signOutDisposition(new Response(null, { status: 403 }), true)).toBe('error');
    expect(signOutDisposition(undefined, true)).toBe('error');
  });
});
