import dns from 'dns/promises';
import net from 'net';
import { env } from '../config/env';
import { AppError } from './appError';

const BLOCKED_HOSTNAMES = new Set([
  'metadata.google.internal',
  'metadata',
  '169.254.169.254',
  'metadata.azure.internal',
  'instance-data'
]);

function ipv4ToInt(ip: string): number {
  const parts = ip.split('.').map(Number);
  return ((parts[0] << 24) | (parts[1] << 16) | (parts[2] << 8) | parts[3]) >>> 0;
}

function inCidr4(ip: string, base: string, maskBits: number): boolean {
  const mask = maskBits === 0 ? 0 : (~0 << (32 - maskBits)) >>> 0;
  return (ipv4ToInt(ip) & mask) === (ipv4ToInt(base) & mask);
}

export function isPrivateOrReservedIp(ip: string): boolean {
  const normalized = ip.toLowerCase().replace(/^::ffff:/, '');
  const version = net.isIP(normalized);

  if (version === 4) {
    return (
      inCidr4(normalized, '0.0.0.0', 8) ||
      inCidr4(normalized, '10.0.0.0', 8) ||
      inCidr4(normalized, '100.64.0.0', 10) ||
      inCidr4(normalized, '127.0.0.0', 8) ||
      inCidr4(normalized, '169.254.0.0', 16) ||
      inCidr4(normalized, '172.16.0.0', 12) ||
      inCidr4(normalized, '192.0.0.0', 24) ||
      inCidr4(normalized, '192.168.0.0', 16) ||
      inCidr4(normalized, '198.18.0.0', 15) ||
      inCidr4(normalized, '224.0.0.0', 4) ||
      inCidr4(normalized, '240.0.0.0', 4)
    );
  }

  if (version === 6) {
    if (normalized === '::' || normalized === '::1') return true;
    if (normalized.startsWith('fc') || normalized.startsWith('fd')) return true; // Unique local
    if (normalized.startsWith('fe8') || normalized.startsWith('fe9') || normalized.startsWith('fea') || normalized.startsWith('feb')) {
      return true; // Link-local fe80::/10
    }
    if (normalized.startsWith('ff')) return true; // Multicast
    return false;
  }

  return true;
}

export async function assertSafeExternalUrl(rawUrl: string): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new AppError('Invalid URL format', 400, 'INVALID_URL');
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new AppError('Only http:// and https:// URLs are allowed', 400, 'UNSAFE_PROTOCOL');
  }

  if (parsed.username || parsed.password) {
    throw new AppError('URLs with embedded credentials are not allowed', 400, 'UNSAFE_URL');
  }

  const hostname = parsed.hostname.toLowerCase();
  if (BLOCKED_HOSTNAMES.has(hostname)) {
    throw new AppError('Access to cloud metadata or restricted endpoints is blocked', 403, 'SSRF_BLOCKED');
  }

  const isLocalHostName = hostname === 'localhost' || hostname.endsWith('.localhost') || hostname === '127.0.0.1' || hostname === '::1';
  if (isLocalHostName) {
    if (env.allowLocalhostTarget) {
      return parsed;
    }
    throw new AppError('Localhost and loopback targets are blocked by SSRF policy', 403, 'SSRF_BLOCKED');
  }

  if (net.isIP(hostname)) {
    if (isPrivateOrReservedIp(hostname)) {
      throw new AppError('Private or reserved IP addresses are blocked by SSRF policy', 403, 'SSRF_BLOCKED');
    }
    return parsed;
  }

  // Resolve DNS to prevent DNS rebinding / internal domain resolution
  try {
    const records = await dns.lookup(hostname, { all: true });
    if (!records || records.length === 0) {
      throw new AppError(`Unable to resolve hostname: ${hostname}`, 400, 'DNS_RESOLUTION_FAILED');
    }
    for (const record of records) {
      if (isPrivateOrReservedIp(record.address)) {
        throw new AppError(
          `Target hostname ${hostname} resolves to a blocked internal/private IP`,
          403,
          'SSRF_BLOCKED'
        );
      }
    }
  } catch (err) {
    if (err instanceof AppError) throw err;
    throw new AppError(`Hostname resolution failed for ${hostname}`, 400, 'DNS_RESOLUTION_FAILED');
  }

  return parsed;
}
