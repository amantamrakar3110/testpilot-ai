import { describe, expect, it } from '@jest/globals';
import { assertSafeExternalUrl, isPrivateOrReservedIp } from '../src/utils/ssrfGuard';

describe('SSRF Protection Guard', () => {
  it('identifies private, loopback, and metadata IPs', () => {
    expect(isPrivateOrReservedIp('127.0.0.1')).toBe(true);
    expect(isPrivateOrReservedIp('10.0.0.5')).toBe(true);
    expect(isPrivateOrReservedIp('172.16.0.1')).toBe(true);
    expect(isPrivateOrReservedIp('192.168.1.10')).toBe(true);
    expect(isPrivateOrReservedIp('169.254.169.254')).toBe(true);
    expect(isPrivateOrReservedIp('::1')).toBe(true);
    expect(isPrivateOrReservedIp('8.8.8.8')).toBe(false);
  });

  it('blocks non-http protocols and cloud metadata endpoints', async () => {
    await expect(assertSafeExternalUrl('file:///etc/passwd')).rejects.toThrow(/http/i);
    await expect(assertSafeExternalUrl('http://169.254.169.254/latest/meta-data')).rejects.toThrow();
    await expect(assertSafeExternalUrl('http://metadata.google.internal/computeMetadata/v1/')).rejects.toThrow();
    await expect(assertSafeExternalUrl('http://127.0.0.1:5000')).rejects.toThrow();
    await expect(assertSafeExternalUrl('http://192.168.1.1')).rejects.toThrow();
  });
});
