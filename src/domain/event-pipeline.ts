/**
 * Stage 8 — Pure Zero-PII Kafka Topic Registry, Payload Scrubber / Guard,
 * and Granular Consent Policy Evaluator (Master Blueprint v3.3).
 *
 * Security Invariants:
 * 1. Aiven Free Kafka topics carry STRICTLY zero PII (only opaque UUIDs,
 *    order numbers, SKUs, timestamps, and enum status codes).
 * 2. Any attempt to enqueue email addresses, Indian mobile numbers, street
 *    addresses, recipient names, GSTINs, OTPs, or tokens throws PiiLeakBlockedError
 *    BEFORE leaving the application process.
 * 3. Transactional updates stay strictly separated from WhatsApp Utility and
 *    Promotional marketing opt-ins.
 */

export const KAFKA_TOPICS = [
  'commerce.orders',
  'commerce.payments',
  'commerce.inventory',
  'commerce.notifications',
  'commerce.dlq',
] as const;

export type KafkaTopicName = (typeof KAFKA_TOPICS)[number];

export class PiiLeakBlockedError extends Error {
  public readonly violationPath: string;
  public readonly reason: string;

  constructor(violationPath: string, reason: string) {
    super(`Zero-PII Kafka guard blocked payload at "${violationPath}": ${reason}`);
    this.name = 'PiiLeakBlockedError';
    this.violationPath = violationPath;
    this.reason = reason;
  }
}

const FORBIDDEN_PII_KEYS = new Set([
  'email',
  'emailaddress',
  'phone',
  'phonee164',
  'mobile',
  'mobilenumber',
  'name',
  'fullname',
  'recipientname',
  'sendername',
  'customername',
  'address',
  'line1',
  'line2',
  'landmark',
  'street',
  'shippingaddress',
  'billingaddress',
  'gstin',
  'pan',
  'password',
  'passwordhash',
  'otp',
  'otpcode',
  'token',
  'accesstoken',
  'secret',
  'giftmessage',
  'message',
  'ip',
  'ipaddress',
]);

const EMAIL_PATTERN = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i;
const INDIAN_PHONE_PATTERN = /(?:\+91[\s-]?|(?<!\d))[6-9]\d{9}(?!\d)/;
const GSTIN_VALUE_PATTERN = /\b[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]\b/;

function normalizeKey(key: string): string {
  return key.toLowerCase().replace(/[^a-z0-9]/g, '');
}

/**
 * Recursively asserts that a Kafka event payload contains zero PII keys or values.
 * Throws PiiLeakBlockedError on any violation.
 */
export function assertZeroPiiPayload(
  payload: Record<string, unknown>,
  basePath = 'payload',
): void {
  const visited = new Set<unknown>();

  function walk(node: unknown, currentPath: string): void {
    if (node === null || node === undefined) return;
    if (typeof node === 'string') {
      if (EMAIL_PATTERN.test(node)) {
        throw new PiiLeakBlockedError(currentPath, 'contains an email address pattern');
      }
      if (INDIAN_PHONE_PATTERN.test(node)) {
        throw new PiiLeakBlockedError(currentPath, 'contains an Indian mobile number pattern');
      }
      if (GSTIN_VALUE_PATTERN.test(node)) {
        throw new PiiLeakBlockedError(currentPath, 'contains a GSTIN tax identifier');
      }
      return;
    }
    if (typeof node !== 'object') return;
    if (visited.has(node)) {
      throw new PiiLeakBlockedError(currentPath, 'contains circular object reference');
    }
    visited.add(node);

    if (Array.isArray(node)) {
      for (let i = 0; i < node.length; i++) {
        walk(node[i], `${currentPath}[${i}]`);
      }
      return;
    }

    for (const [key, value] of Object.entries(node as Record<string, unknown>)) {
      const normalized = normalizeKey(key);
      const nextPath = `${currentPath}.${key}`;
      if (FORBIDDEN_PII_KEYS.has(normalized)) {
        throw new PiiLeakBlockedError(
          nextPath,
          `forbidden PII field name "${key}" is never allowed in Kafka events`,
        );
      }
      walk(value, nextPath);
    }
  }

  walk(payload, basePath);
}

// ============================================================================
// Granular Consent Policy Evaluator (DPDP-aligned)
// ============================================================================

export type NotificationChannelType = 'resend_email' | 'whatsapp_utility' | 'trai_dlt_sms';
export type NotificationCategory = 'transactional' | 'utility' | 'promotional';

export interface CustomerConsentFlags {
  emailTransactional: boolean;
  whatsappUtility: boolean;
  emailPromotional: boolean;
  whatsappPromotional: boolean;
  analyticsCookies: boolean;
}

export const DEFAULT_CUSTOMER_CONSENTS: CustomerConsentFlags = {
  emailTransactional: true,
  whatsappUtility: false,
  emailPromotional: false,
  whatsappPromotional: false,
  analyticsCookies: false,
};

export function canDispatchNotification(input: {
  channel: NotificationChannelType;
  category: NotificationCategory;
  consents: CustomerConsentFlags;
}): { allowed: boolean; reason: string } {
  const { channel, category, consents } = input;

  if (category === 'transactional') {
    if (channel === 'resend_email' || channel === 'trai_dlt_sms') {
      return {
        allowed: true,
        reason: 'Transactional order/OTP notifications permitted under contract fulfilment.',
      };
    }
    // WhatsApp even for order updates requires explicit utility consent
    if (consents.whatsappUtility) {
      return { allowed: true, reason: 'WhatsApp Utility consent active.' };
    }
    return {
      allowed: false,
      reason: 'Customer has not opted in to WhatsApp Utility updates.',
    };
  }

  if (category === 'utility') {
    if (channel === 'whatsapp_utility') {
      return consents.whatsappUtility
        ? { allowed: true, reason: 'WhatsApp Utility opt-in confirmed.' }
        : { allowed: false, reason: 'Suppressed: WhatsApp Utility opt-in is OFF.' };
    }
    return { allowed: true, reason: 'Utility email/SMS update permitted.' };
  }

  // Promotional messages strictly require channel-specific explicit marketing opt-in
  if (channel === 'resend_email') {
    return consents.emailPromotional
      ? { allowed: true, reason: 'Promotional email opt-in confirmed.' }
      : { allowed: false, reason: 'Suppressed: Promotional Email opt-in is OFF.' };
  }
  if (channel === 'whatsapp_utility') {
    return consents.whatsappPromotional
      ? { allowed: true, reason: 'Promotional WhatsApp opt-in confirmed.' }
      : { allowed: false, reason: 'Suppressed: Promotional WhatsApp opt-in is OFF.' };
  }
  return {
    allowed: false,
    reason: 'Suppressed: Promotional SMS is disabled under TRAI DLT transactional-only policy.',
  };
}

export function maskEmailForLog(email: string): string {
  const clean = email.trim();
  const at = clean.indexOf('@');
  if (at <= 1) return '***@***';
  return `${clean.slice(0, 2)}•••${clean.slice(at)}`;
}

export function maskPhoneForLog(phoneE164: string): string {
  const clean = phoneE164.trim();
  if (clean.length < 6) return '+91••••••';
  return `${clean.slice(0, 5)}••••${clean.slice(-2)}`;
}
