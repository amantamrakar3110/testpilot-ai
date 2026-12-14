import { describe, expect, it } from '@jest/globals';
import { redactSensitiveData } from '../src/config/logger';
import { decryptSecret, encryptSecret } from '../src/utils/crypto';

describe('Crypto & Secret Redaction', () => {
  it('encrypts and decrypts secrets symmetrically with AES-256-GCM', () => {
    const original = 'ghp_superSecretTokenValue123456';
    const encrypted = encryptSecret(original);
    expect(encrypted).not.toContain(original);
    expect(encrypted.split(':')).toHaveLength(3);
    expect(decryptSecret(encrypted)).toBe(original);
  });

  it('redacts sensitive headers and tokens from objects and strings', () => {
    const redacted = redactSensitiveData({
      authorization: 'Bearer eyJhbGciOiJIUzI1NiJ9.abc.def',
      nested: { xApiKey: 'sk-1234567890abcdef', info: 'Bearer mySecretToken123' }
    }) as Record<string, unknown>;

    expect(redacted.authorization).toBe('[REDACTED]');
    expect((redacted.nested as Record<string, unknown>).info).toBe('Bearer [REDACTED]');
    expect((redacted.nested as Record<string, unknown>).xApiKey).toBe('[REDACTED_TOKEN]');
  });
});
