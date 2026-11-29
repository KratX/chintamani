import type { Response } from 'express';

export type ApiErrorCode =
  | 'VALIDATION_ERROR'
  | 'UNAUTHENTICATED'
  | 'FORBIDDEN'
  | 'ORIGIN_CHECK_FAILED'
  | 'MFA_REQUIRED'
  | 'REAUTH_REQUIRED'
  | 'INVALID_CREDENTIALS'
  | 'INVALID_MFA_CODE'
  | 'MFA_NOT_ENROLLED'
  | 'OTP_COOLDOWN_ACTIVE'
  | 'OTP_INVALID'
  | 'OTP_EXPIRED'
  | 'OTP_NOT_FOUND'
  | 'OTP_MAX_ATTEMPTS_EXCEEDED'
  | 'OTP_PHONE_RATE_LIMITED'
  | 'OTP_IP_RATE_LIMITED'
  | 'ADMIN_ALREADY_CLAIMED'
  | 'ADMIN_BOOTSTRAP_LOCKED'
  | 'EMAIL_ALREADY_REGISTERED'
  | 'PHONE_ALREADY_REGISTERED'
  | 'NOT_FOUND'
  | 'CONFLICT'
  | 'IDEMPOTENCY_CONFLICT'
  | 'QUOTE_EXPIRED'
  | 'PRICE_CHANGED'
  | 'ITEM_UNAVAILABLE'
  | 'PIN_UNSERVICEABLE'
  | 'PROMOTION_INELIGIBLE'
  | 'COD_NOT_ELIGIBLE'
  | 'PAYMENT_PENDING'
  | 'PAYMENT_REQUIRES_RECONCILIATION'
  | 'RATE_LIMITED'
  | 'INTEGRATION_UNAVAILABLE'
  | 'INTERNAL_ERROR';

export interface ApiSuccessEnvelope<T> {
  ok: true;
  data: T;
  correlationId: string;
}

export interface ApiErrorEnvelope {
  ok: false;
  error: {
    code: ApiErrorCode;
    message: string;
    details?: unknown;
  };
  correlationId: string;
}

export function buildSuccessEnvelope<T>(data: T, correlationId: string): ApiSuccessEnvelope<T> {
  return {
    ok: true,
    data,
    correlationId,
  };
}

export function buildErrorEnvelope(
  code: ApiErrorCode,
  message: string,
  correlationId: string,
  details?: unknown,
): ApiErrorEnvelope {
  return {
    ok: false,
    error: details === undefined ? { code, message } : { code, message, details },
    correlationId,
  };
}

export function sendSuccess<T>(res: Response, status: number, data: T, correlationId: string): void {
  res.status(status).json(buildSuccessEnvelope(data, correlationId));
}

export function sendError(
  res: Response,
  status: number,
  code: ApiErrorCode,
  message: string,
  correlationId: string,
  details?: unknown,
): void {
  res.status(status).json(buildErrorEnvelope(code, message, correlationId, details));
}
