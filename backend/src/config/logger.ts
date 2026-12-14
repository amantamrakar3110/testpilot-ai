const SECRET_KEYS = new Set([
  'password',
  'passwordhash',
  'authorization',
  'x-api-key',
  'token',
  'accesstoken',
  'refreshtoken',
  'secret',
  'openai_api_key',
  'githubtoken',
  'encryptedtoken'
]);

export function redactSensitiveData(value: unknown): unknown {
  if (value === null || value === undefined) return value;
  if (typeof value === 'string') {
    return value
      .replace(/Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi, 'Bearer [REDACTED]')
      .replace(/(sk-[A-Za-z0-9]{10,}|ghp_[A-Za-z0-9]{10,}|github_pat_[A-Za-z0-9_]{10,})/g, '[REDACTED_TOKEN]');
  }
  if (Array.isArray(value)) {
    return value.map((item) => redactSensitiveData(item));
  }
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (SECRET_KEYS.has(k.toLowerCase())) {
        out[k] = '[REDACTED]';
      } else {
        out[k] = redactSensitiveData(v);
      }
    }
    return out;
  }
  return value;
}

function formatLog(level: string, message: string, meta?: Record<string, unknown>): string {
  const payload = {
    timestamp: new Date().toISOString(),
    level,
    message,
    ...(meta ? { meta: redactSensitiveData(meta) } : {})
  };
  return JSON.stringify(payload);
}

export const logger = {
  info(message: string, meta?: Record<string, unknown>) {
    if (process.env.NODE_ENV !== 'test') {
      console.log(formatLog('INFO', message, meta));
    }
  },
  warn(message: string, meta?: Record<string, unknown>) {
    if (process.env.NODE_ENV !== 'test') {
      console.warn(formatLog('WARN', message, meta));
    }
  },
  error(message: string, meta?: Record<string, unknown>) {
    console.error(formatLog('ERROR', message, meta));
  }
};
