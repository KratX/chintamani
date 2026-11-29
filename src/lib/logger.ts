import pino from 'pino';
import { getEnv } from './env.ts';

/**
 * Automatic redaction paths ensure secrets, OTPs, auth headers, and personal
 * customer fields can never leak into structured server logs.
 */
export const REDACTED_LOG_PATHS = [
  'req.headers.authorization',
  'req.headers.cookie',
  'req.headers["x-webhook-signature"]',
  'headers.authorization',
  'headers.cookie',
  'password',
  '*.password',
  'otp',
  '*.otp',
  'otpCode',
  '*.otpCode',
  'secret',
  '*.secret',
  'token',
  '*.token',
  'apiKey',
  '*.apiKey',
  'webhookSecret',
  '*.webhookSecret',
  'phone',
  '*.phone',
  'email',
  '*.email',
  'address',
  '*.address',
  'giftMessage',
  '*.giftMessage',
  'databaseUrl',
  '*.databaseUrl',
  'redisToken',
  '*.redisToken',
  'totpCode',
  '*.totpCode',
  'recoveryCode',
  '*.recoveryCode',
  'mfaSecret',
  '*.mfaSecret',
];

export function createLogger(level?: string) {
  const resolvedLevel = level ?? getEnv().LOG_LEVEL;
  return pino({
    level: resolvedLevel,
    base: {
      service: 'chintamani-commerce',
      env: getEnv().APP_ENV,
    },
    redact: {
      paths: REDACTED_LOG_PATHS,
      censor: '[REDACTED]',
    },
    timestamp: pino.stdTimeFunctions.isoTime,
  });
}

export const logger = createLogger();
