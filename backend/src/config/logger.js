import pino from 'pino';
import { getEnv } from './env.js';

const SENSITIVE_PATHS = [
  'req.headers.authorization',
  'req.headers.cookie',
  'res.headers["set-cookie"]',
  '*.password',
  '*.passwordHash',
  '*.uan',
  '*.uanEncrypted',
  '*.bankAccountNumber',
  '*.bankAccountEncrypted',
  '*.aadhaar',
  '*.aadhaarEncrypted',
  '*.pan',
  '*.panEncrypted',
  '*.accessToken',
  '*.refreshToken',
];

export function createLogger() {
  const env = getEnv();
  return pino({
    level: env.NODE_ENV === 'test' ? 'silent' : env.LOG_LEVEL,
    redact: {
      paths: SENSITIVE_PATHS,
      censor: '[REDACTED]',
    },
    formatters: {
      level(label) {
        return { level: label };
      },
    },
  });
}

export const logger = createLogger();
