import type { RateLimiter } from '../adapters/rate-limiter.ts';
import type { SmsProvider } from '../adapters/sms-provider.ts';
import {
  buildOtpAuthUri,
  decryptSecret,
  encryptSecret,
  generateNumericOtp,
  generateOpaqueToken,
  generateRecoveryCodes,
  generateTotpSecretBase32,
  hashOtpCode,
  hashPassword,
  hashToken,
  normalizeEmail,
  normalizeIndianPhone,
  normalizeRecoveryCode,
  verifyOtpCode,
  verifyPassword,
  verifyTotpCode,
} from '../lib/crypto-auth.ts';
import type { ApiErrorCode } from '../lib/api-response.ts';
import type { AppEnv } from '../lib/env.ts';
import { adminAuth } from '../lib/firebase-admin.ts';
import firebaseConfig from '../../firebase-applet-config.json' with { type: 'json' };
import type { AuthStore, UserRecord, UserRole } from './auth-store.ts';

export class AuthServiceError extends Error {
  public readonly statusCode: number;
  public readonly code: ApiErrorCode;
  public readonly details?: Record<string, unknown>;

  constructor(
    statusCode: number,
    code: ApiErrorCode,
    message: string,
    details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = 'AuthServiceError';
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

export type SessionRole = UserRole | 'demo_viewer';

export interface AuthContext {
  sessionId: string;
  userId: string;
  role: SessionRole;
  name: string;
  email: string | null;
  phoneE164: string | null;
  mfaRequired: boolean;
  mfaVerified: boolean;
  mfaVerifiedAt: Date | null;
  reauthenticatedAt: Date | null;
  expiresAt: Date;
}

export interface RequestMeta {
  ipAddress: string;
  userAgent?: string;
  correlationId?: string;
}

const CUSTOMER_SESSION_TTL_MS = 14 * 24 * 60 * 60 * 1000; // 14 days
const OWNER_SESSION_TTL_MS = 8 * 60 * 60 * 1000; // 8 hours
const DEMO_VIEWER_SESSION_TTL_MS = 2 * 60 * 60 * 1000; // 2 hours
const MAX_DEMO_VIEWER_SESSIONS = 500;
const OTP_TTL_MS = 5 * 60 * 1000; // 5 minutes
const OTP_RESEND_COOLDOWN_MS = 60 * 1000; // 60 seconds
const OTP_MAX_ATTEMPTS = 5;
export const OWNER_REAUTH_WINDOW_MS = 15 * 60 * 1000; // 15-minute step-up window

interface DemoViewerSession {
  sessionId: string;
  tokenHash: string;
  expiresAt: Date;
}

export interface AuthServiceOptions {
  store: AuthStore;
  rateLimiter: RateLimiter;
  smsProvider: SmsProvider;
  env: AppEnv;
  now?: () => Date;
}

export class AuthService {
  private readonly store: AuthStore;
  private readonly rateLimiter: RateLimiter;
  private readonly smsProvider: SmsProvider;
  private readonly env: AppEnv;
  private readonly now: () => Date;
  private readonly demoSessions = new Map<string, DemoViewerSession>();

  constructor(options: AuthServiceOptions) {
    this.store = options.store;
    this.rateLimiter = options.rateLimiter;
    this.smsProvider = options.smsProvider;
    this.env = options.env;
    this.now = options.now ?? (() => new Date());
  }

  private toPublicUser(user: UserRecord) {
    return {
      id: user.id,
      role: user.role,
      name: user.name,
      email: user.email,
      emailVerified: user.emailVerified,
      phoneE164: user.phoneE164,
      phoneVerified: user.phoneVerified,
    };
  }

  private async issueSession(params: {
    user: UserRecord;
    mfaVerifiedAt: Date | null;
    reauthenticatedAt: Date | null;
    meta: RequestMeta;
  }) {
    const rawToken = generateOpaqueToken();
    const tokenHash = hashToken(rawToken);
    const ttlMs =
      params.user.role === 'owner_admin' ? OWNER_SESSION_TTL_MS : CUSTOMER_SESSION_TTL_MS;
    const expiresAt = new Date(this.now().getTime() + ttlMs);

    const session = await this.store.createSession({
      userId: params.user.id,
      tokenHash,
      roleSnapshot: params.user.role,
      mfaVerifiedAt: params.mfaVerifiedAt,
      reauthenticatedAt: params.reauthenticatedAt,
      ipAddress: params.meta.ipAddress,
      userAgent: params.meta.userAgent ?? null,
      expiresAt,
    });

    return {
      token: rawToken,
      session,
      user: this.toPublicUser(params.user),
      mfaRequired: params.user.role === 'owner_admin',
      mfaVerified: params.user.role !== 'owner_admin' || session.mfaVerifiedAt !== null,
    };
  }

  // ==========================================================================
  // 1. Customer Phone OTP (+91 India) with SMS-Pumping Defense
  // ==========================================================================

  async requestPhoneOtp(rawPhone: string, meta: RequestMeta) {
    let phoneE164: string;
    try {
      phoneE164 = normalizeIndianPhone(rawPhone);
    } catch (err) {
      throw new AuthServiceError(
        400,
        'VALIDATION_ERROR',
        err instanceof Error ? err.message : 'Invalid Indian mobile number.',
      );
    }

    // 1) IP-level SMS-pumping guard first (max 10 OTP requests / 10 min per client IP)
    const ipLimit = await this.rateLimiter.consume(`otp:ip:${meta.ipAddress}`, 10, 600);
    if (!ipLimit.allowed) {
      throw new AuthServiceError(
        429,
        'OTP_IP_RATE_LIMITED',
        'Too many OTP requests from your network. Please wait before trying again.',
        { retryAfterSeconds: ipLimit.retryAfterSeconds },
      );
    }

    // 2) Enforce 60s resend cooldown before consuming the phone's SMS quota
    const latest = await this.store.findLatestOtpChallenge(phoneE164, 'customer_login');
    const currentTime = this.now().getTime();
    if (latest && latest.consumedAt === null) {
      const elapsedMs = currentTime - latest.createdAt.getTime();
      if (elapsedMs < OTP_RESEND_COOLDOWN_MS) {
        const retryAfterSeconds = Math.ceil((OTP_RESEND_COOLDOWN_MS - elapsedMs) / 1000);
        throw new AuthServiceError(
          429,
          'OTP_COOLDOWN_ACTIVE',
          `Please wait ${retryAfterSeconds}s before requesting another OTP.`,
          { retryAfterSeconds },
        );
      }
    }

    // 3) Per-phone SMS-pumping cap (max 3 dispatched OTPs / 10 min per mobile number)
    const phoneLimit = await this.rateLimiter.consume(`otp:phone:${phoneE164}`, 3, 600);
    if (!phoneLimit.allowed) {
      throw new AuthServiceError(
        429,
        'OTP_PHONE_RATE_LIMITED',
        'Too many OTP requests for this mobile number. Please wait before trying again.',
        { retryAfterSeconds: phoneLimit.retryAfterSeconds },
      );
    }

    const otpCode = generateNumericOtp(6);
    const codeHash = hashOtpCode(phoneE164, otpCode, this.env.BETTER_AUTH_SECRET);
    const expiresAt = new Date(currentTime + OTP_TTL_MS);

    await this.store.createOtpChallenge({
      phoneE164,
      purpose: 'customer_login',
      codeHash,
      maxAttempts: OTP_MAX_ATTEMPTS,
      expiresAt,
      createdAt: new Date(currentTime),
    });

    const smsResult = await this.smsProvider.sendOtp({
      phoneE164,
      otpCode,
      purpose: 'customer_login',
      expiresInMinutes: 5,
    });

    return {
      phoneE164,
      expiresInSeconds: 300,
      cooldownSeconds: 60,
      smsProvider: smsResult.provider,
      ...(smsResult.devMockOtp ? { devMockOtp: smsResult.devMockOtp } : {}),
    };
  }

  async verifyPhoneOtp(input: { phone: string; code: string; name?: string }, meta: RequestMeta) {
    let phoneE164: string;
    try {
      phoneE164 = normalizeIndianPhone(input.phone);
    } catch (err) {
      throw new AuthServiceError(
        400,
        'VALIDATION_ERROR',
        err instanceof Error ? err.message : 'Invalid Indian mobile number.',
      );
    }

    const challenge = await this.store.findLatestOtpChallenge(phoneE164, 'customer_login');
    if (!challenge || challenge.consumedAt !== null) {
      throw new AuthServiceError(400, 'OTP_NOT_FOUND', 'No active OTP found. Please request a new code.');
    }

    if (challenge.expiresAt.getTime() <= this.now().getTime()) {
      throw new AuthServiceError(400, 'OTP_EXPIRED', 'This OTP has expired. Please request a new code.');
    }

    if (challenge.attempts >= challenge.maxAttempts) {
      throw new AuthServiceError(
        429,
        'OTP_MAX_ATTEMPTS_EXCEEDED',
        'Too many incorrect OTP entries. Please request a fresh code.',
      );
    }

    const valid = verifyOtpCode(
      phoneE164,
      input.code.trim(),
      challenge.codeHash,
      this.env.BETTER_AUTH_SECRET,
    );

    if (!valid) {
      const updated = await this.store.incrementOtpAttempts(challenge.id);
      const remaining = Math.max(0, challenge.maxAttempts - (updated?.attempts ?? challenge.attempts + 1));
      throw new AuthServiceError(
        401,
        'OTP_INVALID',
        remaining > 0
          ? `Incorrect OTP. ${remaining} attempt${remaining === 1 ? '' : 's'} remaining.`
          : 'Too many incorrect OTP entries. Please request a fresh code.',
        { remainingAttempts: remaining },
      );
    }

    await this.store.consumeOtpChallenge(challenge.id);

    let user = await this.store.findUserByPhone(phoneE164);
    if (!user) {
      const displayName = input.name?.trim() || `Devotee ${phoneE164.slice(-4)}`;
      user = await this.store.createUser({
        role: 'customer',
        name: displayName,
        phoneE164,
        phoneVerified: true,
      });
      await this.store.linkProviderAccount({
        userId: user.id,
        providerId: 'phone_otp',
        providerAccountId: phoneE164,
      });
    } else if (user.status !== 'active') {
      throw new AuthServiceError(403, 'FORBIDDEN', 'This account is currently unavailable.');
    }

    return this.issueSession({
      user,
      mfaVerifiedAt: null,
      reauthenticatedAt: this.now(),
      meta,
    });
  }

  // ==========================================================================
  // 2. Customer Email + Password & Google OAuth Status
  // ==========================================================================

  async registerCustomer(
    input: { name: string; email: string; password: string; phone?: string },
    meta: RequestMeta,
  ) {
    const email = normalizeEmail(input.email);
    const existing = await this.store.findUserByEmail(email);
    if (existing) {
      throw new AuthServiceError(
        409,
        'EMAIL_ALREADY_REGISTERED',
        'An account with this email already exists. Please sign in instead.',
      );
    }

    let phoneE164: string | null = null;
    if (input.phone && input.phone.trim().length > 0) {
      try {
        phoneE164 = normalizeIndianPhone(input.phone);
      } catch (err) {
        throw new AuthServiceError(
          400,
          'VALIDATION_ERROR',
          err instanceof Error ? err.message : 'Invalid Indian mobile number.',
        );
      }
      const phoneExists = await this.store.findUserByPhone(phoneE164);
      if (phoneExists) {
        throw new AuthServiceError(
          409,
          'PHONE_ALREADY_REGISTERED',
          'This mobile number is already linked to an account. Please sign in with Phone OTP.',
        );
      }
    }

    const passwordHash = hashPassword(input.password);
    const user = await this.store.createUser({
      role: 'customer',
      name: input.name.trim(),
      email,
      emailVerified: false,
      phoneE164,
      phoneVerified: false,
      passwordHash,
    });

    await this.store.linkProviderAccount({
      userId: user.id,
      providerId: 'credential',
      providerAccountId: email,
    });

    return this.issueSession({
      user,
      mfaVerifiedAt: null,
      reauthenticatedAt: this.now(),
      meta,
    });
  }

  async loginCustomer(input: { email: string; password: string }, meta: RequestMeta) {
    const email = normalizeEmail(input.email);
    const loginLimit = await this.rateLimiter.consume(
      `login:customer:${meta.ipAddress}:${email}`,
      10,
      900,
    );
    if (!loginLimit.allowed) {
      throw new AuthServiceError(
        429,
        'RATE_LIMITED',
        'Too many sign-in attempts. Please wait a few minutes and try again.',
        { retryAfterSeconds: loginLimit.retryAfterSeconds },
      );
    }

    const user = await this.store.findUserByEmail(email);
    // Keep customer login strictly scoped to customer accounts (never expose owner login here)
    if (
      !user ||
      user.role !== 'customer' ||
      user.status !== 'active' ||
      !user.passwordHash ||
      !verifyPassword(input.password, user.passwordHash)
    ) {
      throw new AuthServiceError(401, 'INVALID_CREDENTIALS', 'Invalid email or password.');
    }

    return this.issueSession({
      user,
      mfaVerifiedAt: null,
      reauthenticatedAt: this.now(),
      meta,
    });
  }

  getGoogleOAuthStatus() {
    const firebaseConfigured = Boolean(
      firebaseConfig.projectId &&
        firebaseConfig.projectId !== 'remixed-project-id' &&
        firebaseConfig.apiKey,
    );
    const configured =
      firebaseConfigured || Boolean(this.env.GOOGLE_CLIENT_ID && this.env.GOOGLE_CLIENT_SECRET);
    return {
      configured,
      provider: firebaseConfigured ? 'firebase_google' : 'oauth_legacy',
      callbackPath: '/api/v1/auth/google/firebase',
    };
  }

  async loginWithFirebaseGoogle(idToken: string, meta: RequestMeta) {
    const rateCheck = await this.rateLimiter.consume(`login:google:${meta.ipAddress}`, 20, 900);
    if (!rateCheck.allowed) {
      throw new AuthServiceError(
        429,
        'RATE_LIMITED',
        'Too many Google sign-in attempts. Please wait a few minutes and try again.',
        { retryAfterSeconds: rateCheck.retryAfterSeconds },
      );
    }

    let decoded;
    try {
      decoded = await adminAuth.verifyIdToken(idToken);
    } catch {
      throw new AuthServiceError(
        401,
        'INVALID_CREDENTIALS',
        'Google sign-in token could not be verified. Please try again.',
      );
    }

    const email = decoded.email ? normalizeEmail(decoded.email) : null;
    const displayName =
      (typeof decoded.name === 'string' && decoded.name.trim().length >= 2
        ? decoded.name.trim()
        : email?.split('@')[0]) ?? 'CHINTAMANI Patron';

    const user = await this.store.upsertFirebaseUser({
      uid: decoded.uid,
      email,
      name: displayName,
      emailVerified: Boolean(decoded.email_verified),
    });

    if (user.status !== 'active') {
      throw new AuthServiceError(403, 'FORBIDDEN', 'This account is currently inactive.');
    }

    await this.store.linkProviderAccount({
      userId: user.id,
      providerId: 'google',
      providerAccountId: decoded.uid,
    });

    return this.issueSession({
      user,
      mfaVerifiedAt: null,
      reauthenticatedAt: this.now(),
      meta,
    });
  }

  // ==========================================================================
  // 3. Private Owner Admin Bootstrap, Login, TOTP MFA & Step-Up Re-Auth
  // ==========================================================================

  private hasEnvOwnerCredentials(): boolean {
    return Boolean(this.env.OWNER_ADMIN_EMAIL && this.env.OWNER_ADMIN_PASSWORD);
  }

  async getAdminAuthStatus() {
    const owner = await this.store.findOwnerAdmin();
    const envConfigured = this.hasEnvOwnerCredentials();
    const claimed = Boolean(owner) || envConfigured;
    const mfaConfig = owner ? await this.store.getAdminMfaConfig(owner.id) : null;

    return {
      claimed,
      bootstrapAvailable: !claimed,
      envOverrideActive: envConfigured,
      mfaEnrolled: Boolean(mfaConfig?.enabled),
      storeBackend: this.store.backend,
      googleOAuthConfigured: this.getGoogleOAuthStatus().configured,
    };
  }

  /**
   * One-time first-run Owner Admin bootstrap / claim.
   * Atomically creates the single `owner_admin` account, hashes the password via scrypt,
   * provisions an AES-256-GCM encrypted TOTP secret + 8 hashed recovery codes, and locks forever.
   */
  async bootstrapOwnerAdmin(
    input: { name: string; email: string; password: string },
    meta: RequestMeta,
  ) {
    if (this.hasEnvOwnerCredentials()) {
      throw new AuthServiceError(
        403,
        'ADMIN_BOOTSTRAP_LOCKED',
        'Owner credentials are configured via server environment variables. Sign in directly.',
      );
    }

    const existingOwner = await this.store.findOwnerAdmin();
    if (existingOwner) {
      throw new AuthServiceError(
        409,
        'ADMIN_ALREADY_CLAIMED',
        'Owner Admin has already been claimed. Please sign in with your owner credentials.',
      );
    }

    if (input.password.length < 12) {
      throw new AuthServiceError(
        400,
        'VALIDATION_ERROR',
        'Owner Admin password must be at least 12 characters long.',
      );
    }

    const email = normalizeEmail(input.email);
    const existingEmailUser = await this.store.findUserByEmail(email);
    if (existingEmailUser) {
      throw new AuthServiceError(
        409,
        'EMAIL_ALREADY_REGISTERED',
        'Use a dedicated private email for the CHINTAMANI Owner Admin account.',
      );
    }

    const passwordHash = hashPassword(input.password);
    const owner = await this.store.createUser({
      role: 'owner_admin',
      name: input.name.trim(),
      email,
      emailVerified: true,
      passwordHash,
    });

    const totpSecretBase32 = generateTotpSecretBase32();
    const secretEncrypted = encryptSecret(totpSecretBase32, this.env.BETTER_AUTH_SECRET);
    const recoveryCodes = generateRecoveryCodes(8);
    const recoveryCodeHashes = recoveryCodes.map((code) => hashPassword(normalizeRecoveryCode(code)));

    await this.store.upsertAdminMfaConfig({
      userId: owner.id,
      secretEncrypted,
      enabled: true,
      recoveryCodeHashes,
      verifiedAt: null,
    });

    await this.store.appendAuditEvent({
      actorType: 'owner_admin',
      actorId: owner.id,
      action: 'OWNER_ADMIN_BOOTSTRAPPED',
      targetType: 'user',
      targetId: owner.id,
      reason: 'One-time first-run owner claim & MFA enrollment initiated',
      correlationId: meta.correlationId,
      metadata: { ipAddress: meta.ipAddress },
    });

    // Session starts in MFA-pending state until owner confirms their first 6-digit TOTP code!
    const issued = await this.issueSession({
      user: owner,
      mfaVerifiedAt: null,
      reauthenticatedAt: this.now(),
      meta,
    });

    const otpAuthUri = buildOtpAuthUri({
      issuer: this.env.ADMIN_MFA_ISSUER,
      accountEmail: email,
      secretBase32: totpSecretBase32,
    });

    return {
      ...issued,
      mfaSetup: {
        issuer: this.env.ADMIN_MFA_ISSUER,
        secretBase32: totpSecretBase32,
        otpAuthUri,
        recoveryCodes,
      },
    };
  }

  async loginOwnerAdmin(input: { email: string; password: string }, meta: RequestMeta) {
    const email = normalizeEmail(input.email);
    const limit = await this.rateLimiter.consume(`login:owner:${meta.ipAddress}`, 6, 900);
    if (!limit.allowed) {
      throw new AuthServiceError(
        429,
        'RATE_LIMITED',
        'Too many owner sign-in attempts. Please wait 15 minutes before retrying.',
        { retryAfterSeconds: limit.retryAfterSeconds },
      );
    }

    let owner = await this.store.findOwnerAdmin();
    let authenticatedViaEnv = false;

    if (this.hasEnvOwnerCredentials()) {
      const expectedEmail = normalizeEmail(this.env.OWNER_ADMIN_EMAIL!);
      const envPasswordMatch = input.password === this.env.OWNER_ADMIN_PASSWORD;
      if (email === expectedEmail && envPasswordMatch) {
        authenticatedViaEnv = true;
        if (!owner) {
          owner = await this.store.createUser({
            role: 'owner_admin',
            name: 'CHINTAMANI Owner',
            email: expectedEmail,
            emailVerified: true,
            passwordHash: hashPassword(this.env.OWNER_ADMIN_PASSWORD!),
          });
        }
      }
    }

    const passwordMatches =
      authenticatedViaEnv ||
      Boolean(
        owner &&
          owner.email === email &&
          owner.passwordHash &&
          verifyPassword(input.password, owner.passwordHash),
      );

    if (!owner || !passwordMatches) {
      await this.store.appendAuditEvent({
        actorType: 'system',
        actorId: 'auth-gate',
        action: 'OWNER_LOGIN_FAILED',
        targetType: 'owner_admin',
        targetId: 'owner',
        reason: 'Invalid owner email or password',
        correlationId: meta.correlationId,
        metadata: { ipAddress: meta.ipAddress },
      });
      throw new AuthServiceError(401, 'INVALID_CREDENTIALS', 'Invalid owner credentials.');
    }

    // Ensure MFA config exists (for env-configured first login, generate MFA enrollment secret)
    let mfaConfig = await this.store.getAdminMfaConfig(owner.id);
    let mfaSetup:
      | {
          issuer: string;
          secretBase32: string;
          otpAuthUri: string;
          recoveryCodes: string[];
        }
      | undefined;

    if (!mfaConfig) {
      const secretBase32 = generateTotpSecretBase32();
      const recoveryCodes = generateRecoveryCodes(8);
      mfaConfig = await this.store.upsertAdminMfaConfig({
        userId: owner.id,
        secretEncrypted: encryptSecret(secretBase32, this.env.BETTER_AUTH_SECRET),
        enabled: true,
        recoveryCodeHashes: recoveryCodes.map((c) => hashPassword(normalizeRecoveryCode(c))),
        verifiedAt: null,
      });
      mfaSetup = {
        issuer: this.env.ADMIN_MFA_ISSUER,
        secretBase32,
        otpAuthUri: buildOtpAuthUri({
          issuer: this.env.ADMIN_MFA_ISSUER,
          accountEmail: owner.email ?? email,
          secretBase32,
        }),
        recoveryCodes,
      };
    }

    await this.store.appendAuditEvent({
      actorType: 'owner_admin',
      actorId: owner.id,
      action: 'OWNER_PASSWORD_VERIFIED_MFA_PENDING',
      targetType: 'user',
      targetId: owner.id,
      reason: 'Password accepted; awaiting TOTP MFA verification',
      correlationId: meta.correlationId,
      metadata: { ipAddress: meta.ipAddress },
    });

    const issued = await this.issueSession({
      user: owner,
      mfaVerifiedAt: null,
      reauthenticatedAt: this.now(),
      meta,
    });

    return {
      ...issued,
      ...(mfaSetup ? { mfaSetup } : {}),
    };
  }

  async verifyOwnerMfa(
    authContext: AuthContext,
    input: { totpCode?: string; recoveryCode?: string },
    meta: RequestMeta,
  ) {
    if (authContext.role !== 'owner_admin') {
      throw new AuthServiceError(403, 'FORBIDDEN', 'Owner Admin access required.');
    }

    const mfaLimit = await this.rateLimiter.consume(`mfa:owner:${authContext.userId}`, 8, 600);
    if (!mfaLimit.allowed) {
      throw new AuthServiceError(
        429,
        'RATE_LIMITED',
        'Too many MFA attempts. Please wait before trying again.',
        { retryAfterSeconds: mfaLimit.retryAfterSeconds },
      );
    }

    const mfaConfig = await this.store.getAdminMfaConfig(authContext.userId);
    if (!mfaConfig || !mfaConfig.enabled) {
      throw new AuthServiceError(400, 'MFA_NOT_ENROLLED', 'Owner MFA configuration not found.');
    }

    let verifiedVia: 'totp' | 'recovery_code' | null = null;
    let remainingRecoveryCodes = mfaConfig.recoveryCodeHashes.length;

    if (input.totpCode && input.totpCode.trim().length > 0) {
      const secretBase32 = decryptSecret(mfaConfig.secretEncrypted, this.env.BETTER_AUTH_SECRET);
      if (verifyTotpCode(secretBase32, input.totpCode, this.now().getTime())) {
        verifiedVia = 'totp';
      }
    } else if (input.recoveryCode && input.recoveryCode.trim().length > 0) {
      const normalized = normalizeRecoveryCode(input.recoveryCode);
      const matchIndex = mfaConfig.recoveryCodeHashes.findIndex((h) =>
        verifyPassword(normalized, h),
      );
      if (matchIndex !== -1) {
        verifiedVia = 'recovery_code';
        const nextHashes = mfaConfig.recoveryCodeHashes.filter((_, idx) => idx !== matchIndex);
        remainingRecoveryCodes = nextHashes.length;
        await this.store.upsertAdminMfaConfig({
          ...mfaConfig,
          recoveryCodeHashes: nextHashes,
          verifiedAt: this.now(),
        });
      }
    }

    if (!verifiedVia) {
      await this.store.appendAuditEvent({
        actorType: 'owner_admin',
        actorId: authContext.userId,
        action: 'OWNER_MFA_FAILED',
        targetType: 'session',
        targetId: authContext.sessionId,
        reason: 'Invalid TOTP or recovery code',
        correlationId: meta.correlationId,
        metadata: { ipAddress: meta.ipAddress },
      });
      throw new AuthServiceError(401, 'INVALID_MFA_CODE', 'Invalid authenticator or recovery code.');
    }

    const verifiedAt = this.now();
    if (!mfaConfig.verifiedAt) {
      await this.store.upsertAdminMfaConfig({
        ...mfaConfig,
        verifiedAt,
      });
    }

    await this.store.updateSessionMfa(authContext.sessionId, {
      mfaVerifiedAt: verifiedAt,
      reauthenticatedAt: verifiedAt,
    });

    await this.store.appendAuditEvent({
      actorType: 'owner_admin',
      actorId: authContext.userId,
      action: verifiedVia === 'recovery_code' ? 'OWNER_MFA_VERIFIED_RECOVERY_CODE' : 'OWNER_MFA_VERIFIED_TOTP',
      targetType: 'session',
      targetId: authContext.sessionId,
      reason: `MFA verified via ${verifiedVia}`,
      correlationId: meta.correlationId,
      metadata: { remainingRecoveryCodes },
    });

    return {
      mfaVerified: true,
      verifiedVia,
      mfaVerifiedAt: verifiedAt.toISOString(),
      remainingRecoveryCodes,
    };
  }

  /**
   * Step-up re-authentication for high-risk Owner Admin actions (GST toggle, refunds, privacy exports).
   */
  async reauthenticateOwner(
    authContext: AuthContext,
    input: { password: string; totpCode: string },
    meta: RequestMeta,
  ) {
    if (authContext.role !== 'owner_admin' || !authContext.mfaVerified) {
      throw new AuthServiceError(403, 'MFA_REQUIRED', 'Verified Owner Admin session required.');
    }

    const owner = await this.store.findUserById(authContext.userId);
    const passwordValid = Boolean(
      owner &&
        ((this.hasEnvOwnerCredentials() && input.password === this.env.OWNER_ADMIN_PASSWORD) ||
          (owner.passwordHash && verifyPassword(input.password, owner.passwordHash))),
    );
    if (!passwordValid) {
      throw new AuthServiceError(401, 'INVALID_CREDENTIALS', 'Re-authentication password incorrect.');
    }

    const mfaConfig = await this.store.getAdminMfaConfig(authContext.userId);
    if (!mfaConfig) {
      throw new AuthServiceError(400, 'MFA_NOT_ENROLLED', 'Owner MFA configuration not found.');
    }

    const secretBase32 = decryptSecret(mfaConfig.secretEncrypted, this.env.BETTER_AUTH_SECRET);
    if (!verifyTotpCode(secretBase32, input.totpCode, this.now().getTime())) {
      throw new AuthServiceError(401, 'INVALID_MFA_CODE', 'Re-authentication TOTP code incorrect.');
    }

    const now = this.now();
    await this.store.updateSessionMfa(authContext.sessionId, { reauthenticatedAt: now });
    await this.store.appendAuditEvent({
      actorType: 'owner_admin',
      actorId: authContext.userId,
      action: 'OWNER_STEP_UP_REAUTHENTICATED',
      targetType: 'session',
      targetId: authContext.sessionId,
      reason: 'Step-up verification completed for sensitive action window',
      correlationId: meta.correlationId,
    });

    return {
      reauthenticatedAt: now.toISOString(),
      validForMinutes: 15,
    };
  }

  /**
   * Issues an ephemeral, strictly read-only portfolio viewer session for exploring the
   * Owner Admin Console without exposing credentials or allowing any state mutations.
   */
  async createDemoViewerSession(meta: RequestMeta) {
    const limit = await this.rateLimiter.consume(`admin-demo:${meta.ipAddress}`, 30, 60);
    if (!limit.allowed) {
      throw new AuthServiceError(
        429,
        'RATE_LIMITED',
        'Too many demo preview requests. Please wait a moment and try again.',
        { retryAfterSeconds: limit.retryAfterSeconds },
      );
    }

    const now = this.now();
    // Prune expired entries first, then enforce a strict upper bound on in-memory sessions
    for (const [key, entry] of this.demoSessions.entries()) {
      if (entry.expiresAt.getTime() <= now.getTime()) {
        this.demoSessions.delete(key);
      }
    }
    while (this.demoSessions.size >= MAX_DEMO_VIEWER_SESSIONS) {
      const oldestKey = this.demoSessions.keys().next().value;
      if (!oldestKey) break;
      this.demoSessions.delete(oldestKey);
    }

    const rawToken = generateOpaqueToken();
    const tokenHash = hashToken(rawToken);
    const sessionId = `demo_${tokenHash.slice(0, 16)}`;
    const expiresAt = new Date(now.getTime() + DEMO_VIEWER_SESSION_TTL_MS);

    this.demoSessions.set(tokenHash, {
      sessionId,
      tokenHash,
      expiresAt,
    });

    return {
      token: rawToken,
      user: {
        id: 'portfolio-demo-viewer',
        role: 'demo_viewer' as const,
        name: 'Portfolio Reviewer',
        email: null,
        phoneE164: null,
      },
      mfaRequired: false,
      mfaVerified: false,
      readOnly: true,
      expiresAt,
    };
  }

  // ==========================================================================
  // 4. Session Resolution & Revocation
  // ==========================================================================

  async resolveSession(rawBearerToken: string): Promise<AuthContext | null> {
    if (!rawBearerToken || rawBearerToken.trim().length < 16) return null;
    const tokenHash = hashToken(rawBearerToken.trim());

    const demoSession = this.demoSessions.get(tokenHash);
    if (demoSession) {
      if (demoSession.expiresAt.getTime() <= this.now().getTime()) {
        this.demoSessions.delete(tokenHash);
        return null;
      }
      return {
        sessionId: demoSession.sessionId,
        userId: 'portfolio-demo-viewer',
        role: 'demo_viewer',
        name: 'Portfolio Reviewer',
        email: null,
        phoneE164: null,
        mfaRequired: false,
        mfaVerified: false,
        mfaVerifiedAt: null,
        reauthenticatedAt: null,
        expiresAt: demoSession.expiresAt,
      };
    }

    const session = await this.store.findActiveSessionByTokenHash(tokenHash, this.now());
    if (!session) return null;

    const user = await this.store.findUserById(session.userId);
    if (!user || user.status !== 'active') return null;

    return {
      sessionId: session.id,
      userId: user.id,
      role: user.role,
      name: user.name,
      email: user.email,
      phoneE164: user.phoneE164,
      mfaRequired: user.role === 'owner_admin',
      mfaVerified: user.role !== 'owner_admin' || session.mfaVerifiedAt !== null,
      mfaVerifiedAt: session.mfaVerifiedAt,
      reauthenticatedAt: session.reauthenticatedAt,
      expiresAt: session.expiresAt,
    };
  }

  async logoutSession(rawBearerToken: string, authContext?: AuthContext | null, meta?: RequestMeta) {
    if (rawBearerToken) {
      const tokenHash = hashToken(rawBearerToken);
      if (this.demoSessions.delete(tokenHash)) {
        return;
      }
      await this.store.revokeSessionByTokenHash(tokenHash);
    }
    if (authContext?.role === 'owner_admin') {
      await this.store.appendAuditEvent({
        actorType: 'owner_admin',
        actorId: authContext.userId,
        action: 'OWNER_SIGNED_OUT',
        targetType: 'session',
        targetId: authContext.sessionId,
        correlationId: meta?.correlationId,
      });
    }
  }

  async logoutAllSessions(authContext: AuthContext, meta?: RequestMeta) {
    const revokedCount = await this.store.revokeAllSessionsForUser(authContext.userId);
    if (authContext.role === 'owner_admin') {
      await this.store.appendAuditEvent({
        actorType: 'owner_admin',
        actorId: authContext.userId,
        action: 'OWNER_REVOKED_ALL_SESSIONS',
        targetType: 'user',
        targetId: authContext.userId,
        reason: `Revoked ${revokedCount} active session(s)`,
        correlationId: meta?.correlationId,
      });
    }
    return { revokedCount };
  }
}
