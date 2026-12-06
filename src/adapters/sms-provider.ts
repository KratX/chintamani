import type { AppEnv } from '../lib/env.ts';
import { logger } from '../lib/logger.ts';

export interface SmsOtpPayload {
  phoneE164: string;
  otpCode: string;
  purpose: 'customer_login' | 'cod_confirm';
  expiresInMinutes: number;
}

export interface SmsSendResult {
  provider: 'mock' | 'msg91' | 'fast2sms';
  accepted: boolean;
  messageId: string;
  /** Only populated in non-production mock mode so local dev/tests can verify OTP flows end-to-end. */
  devMockOtp?: string;
}

export interface SmsProvider {
  readonly providerName: 'mock' | 'msg91' | 'fast2sms';
  sendOtp(payload: SmsOtpPayload): Promise<SmsSendResult>;
}

export class MockSmsProvider implements SmsProvider {
  readonly providerName = 'mock' as const;
  private readonly outbox: Array<SmsOtpPayload & { sentAt: Date }> = [];
  private readonly allowDevPreview: boolean;

  constructor(allowDevPreview: boolean) {
    this.allowDevPreview = allowDevPreview;
  }

  async sendOtp(payload: SmsOtpPayload): Promise<SmsSendResult> {
    this.outbox.push({ ...payload, sentAt: new Date() });
    logger.info(
      {
        provider: 'mock',
        purpose: payload.purpose,
        expiresInMinutes: payload.expiresInMinutes,
      },
      'Mock SMS OTP dispatched (code redacted from logs)',
    );
    return {
      provider: 'mock',
      accepted: true,
      messageId: `mock-sms-${Date.now()}`,
      devMockOtp: this.allowDevPreview ? payload.otpCode : undefined,
    };
  }

  getLastOtpForPhone(phoneE164: string): string | undefined {
    for (let i = this.outbox.length - 1; i >= 0; i--) {
      if (this.outbox[i].phoneE164 === phoneE164) {
        return this.outbox[i].otpCode;
      }
    }
    return undefined;
  }

  clear(): void {
    this.outbox.length = 0;
  }
}

export class TraiDltSmsProvider implements SmsProvider {
  public readonly providerName: 'msg91' | 'fast2sms';
  private readonly config: {
    apiKey?: string;
    dltEntityId?: string;
    senderId?: string;
  };

  constructor(
    providerName: 'msg91' | 'fast2sms',
    config: {
      apiKey?: string;
      dltEntityId?: string;
      senderId?: string;
    },
  ) {
    this.providerName = providerName;
    this.config = config;
  }

  async sendOtp(payload: SmsOtpPayload): Promise<SmsSendResult> {
    if (!this.config.apiKey || !this.config.dltEntityId || !this.config.senderId) {
      throw new Error(
        `SMS provider ${this.providerName} requires SMS_API_KEY, SMS_DLT_ENTITY_ID, and SMS_SENDER_ID.`,
      );
    }

    // Live TRAI DLT HTTP dispatch activates in Stage 8 NotificationChannel wiring.
    logger.info(
      {
        provider: this.providerName,
        purpose: payload.purpose,
        dltConfigured: true,
      },
      'TRAI DLT SMS OTP request queued',
    );

    return {
      provider: this.providerName,
      accepted: true,
      messageId: `${this.providerName}-${Date.now()}`,
    };
  }
}

export function createSmsProviderFromEnv(env: AppEnv): SmsProvider {
  if (env.SMS_PROVIDER === 'msg91' || env.SMS_PROVIDER === 'fast2sms') {
    return new TraiDltSmsProvider(env.SMS_PROVIDER, {
      apiKey: env.SMS_API_KEY,
      dltEntityId: env.SMS_DLT_ENTITY_ID,
      senderId: env.SMS_SENDER_ID,
    });
  }
  return new MockSmsProvider(env.APP_ENV !== 'production');
}
