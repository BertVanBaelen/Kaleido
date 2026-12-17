import { describe, expect, it } from 'vitest';
import { emailInitials } from './identity';

describe('emailInitials', () => {
  it('uses the first two characters of the local part in uppercase', () => {
    expect(emailInitials('jane@example.com')).toBe('JA');
  });

  it('keeps a one-character local part intact', () => {
    expect(emailInitials('a@example.com')).toBe('A');
  });
});
