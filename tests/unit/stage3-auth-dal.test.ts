import assert from 'node:assert/strict';
import http from 'node:http';
import test from 'node:test';
import { InMemoryRateLimiter } from '../../src/adapters/rate-limiter.ts';
import { MockSmsProvider } from '../../src/adapters/sms-provider.ts';
import { CustomerDataAccessLayer } from '../../src/dal/customer-dal.ts';
import {
  decryptSecret,
  encryptSecret,
  generateTotpCode,
  generateTotpSecretBase32,
  hashPassword,
  normalizeIndianPhone,
  verifyPassword,
  verifyTotpCode,
} from '../../src/lib/crypto-auth.ts';
import { parseEnv } from '../../src/lib/env.ts';
import { AuthService, AuthServiceError } from '../../src/services/auth-service.ts';
import { InMemoryAuthStore } from '../../src/services/auth-store.ts';
import { createApp } from '../../server.ts';

function buildTestAuthHarness(clockRef?: { nowMs: number }) {
  const clock = clockRef ?? { nowMs: Date.UTC(2026, 10, 28, 10, 0, 0) };
  const store = new InMemoryAuthStore();
  const rateLimiter = new InMemoryRateLimiter();
  const smsProvider = new MockSmsProvider(true);
  const env = parseEnv({
    NODE_ENV: 'test',
    APP_ENV: 'test',
    BETTER_AUTH_SECRET: 'test-secret-for-chintamani-auth-unit-suite-32-chars',
    SMS_PROVIDER: 'mock',
  });
  const authService = new AuthService({
    store,
    rateLimiter,
    smsProvider,
    env,
    now: () => new Date(clock.nowMs),
  });
  const dal = new CustomerDataAccessLayer(store);
  return { clock, store, rateLimiter, smsProvider, env, authService, dal };
}

test('normalizeIndianPhone canonicalizes valid +91 mobile numbers and rejects invalid ones', () => {
  assert.equal(normalizeIndianPhone('9876543210'), '+919876543210');
  assert.equal(normalizeIndianPhone('+91 98765-43210'), '+919876543210');
  assert.equal(normalizeIndianPhone('09876543210'), '+919876543210');
  assert.equal(normalizeIndianPhone('919876543210'), '+919876543210');

  assert.throws(() => normalizeIndianPhone('5123456789'), /valid 10-digit Indian mobile/i);
  assert.throws(() => normalizeIndianPhone('+1 415 555 0100'), /valid 10-digit Indian mobile/i);
  assert.throws(() => normalizeIndianPhone('98765'), /valid 10-digit Indian mobile/i);
});

test('scrypt password hashing uses unique salts and verifies accurately', () => {
  const hash1 = hashPassword('SacredCraft#2026');
  const hash2 = hashPassword('SacredCraft#2026');

  assert.notEqual(hash1, hash2);
  assert.equal(verifyPassword('SacredCraft#2026', hash1), true);
  assert.equal(verifyPassword('WrongPassword#2026', hash1), false);
});

test('AES-256-GCM secret encryption and RFC 6238 TOTP verification work with skew tolerance', () => {
  const secret = generateTotpSecretBase32();
  const encrypted = encryptSecret(secret, 'unit-test-master-secret');
  assert.notEqual(encrypted, secret);
  assert.equal(decryptSecret(encrypted, 'unit-test-master-secret'), secret);

  const baseTime = Date.UTC(2026, 10, 28, 12, 0, 0);
  const currentCode = generateTotpCode(secret, baseTime);
  const prevWindowCode = generateTotpCode(secret, baseTime - 30_000);
  const expiredWindowCode = generateTotpCode(secret, baseTime - 90_000);

  assert.equal(verifyTotpCode(secret, currentCode, baseTime), true);
  assert.equal(verifyTotpCode(secret, prevWindowCode, baseTime), true);
  assert.equal(verifyTotpCode(secret, expiredWindowCode, baseTime), false);
  assert.equal(verifyTotpCode(secret, '00000a', baseTime), false);
});

test('Phone OTP enforces 60s resend cooldown, SMS-pumping rate limits, and 5-attempt lockout', async () => {
  const { clock, smsProvider, authService } = buildTestAuthHarness();
  const meta = { ipAddress: '103.21.244.10', correlationId: 'corr-otp-1' };

  // 1st OTP request succeeds
  const first = await authService.requestPhoneOtp('9876543210', meta);
  assert.equal(first.phoneE164, '+919876543210');
  const otp1 = smsProvider.getLastOtpForPhone('+919876543210');
  assert.ok(otp1 && /^\d{6}$/.test(otp1));

  // Immediate resend blocked by 60s cooldown
  await assert.rejects(
    () => authService.requestPhoneOtp('9876543210', meta),
    (err: unknown) => err instanceof AuthServiceError && err.code === 'OTP_COOLDOWN_ACTIVE',
  );

  // Advance past 60s -> 2nd and 3rd succeed, 4th hits SMS-pumping per-phone cap (3 / 10min)
  clock.nowMs += 65_000;
  await authService.requestPhoneOtp('9876543210', meta);
  clock.nowMs += 65_000;
  await authService.requestPhoneOtp('9876543210', meta);
  clock.nowMs += 65_000;
  await assert.rejects(
    () => authService.requestPhoneOtp('9876543210', meta),
    (err: unknown) =>
      err instanceof AuthServiceError && err.statusCode === 429 && err.code === 'OTP_PHONE_RATE_LIMITED',
  );

  // Test 5 wrong OTP guesses trigger lockout on a fresh number
  await authService.requestPhoneOtp('9811122233', meta);
  for (let i = 0; i < 5; i++) {
    await assert.rejects(
      () => authService.verifyPhoneOtp({ phone: '9811122233', code: '000000' }, meta),
      (err: unknown) => err instanceof AuthServiceError && err.code === 'OTP_INVALID',
    );
  }
  await assert.rejects(
    () => authService.verifyPhoneOtp({ phone: '9811122233', code: '000000' }, meta),
    (err: unknown) =>
      err instanceof AuthServiceError &&
      err.statusCode === 429 &&
      err.code === 'OTP_MAX_ATTEMPTS_EXCEEDED',
  );
});

test('Phone OTP verification signs in customer and revoking session invalidates token', async () => {
  const { smsProvider, authService } = buildTestAuthHarness();
  const meta = { ipAddress: '103.21.244.11' };

  await authService.requestPhoneOtp('+91 98200 11223', meta);
  const otp = smsProvider.getLastOtpForPhone('+919820011223')!;

  const verified = await authService.verifyPhoneOtp(
    { phone: '+91 98200 11223', code: otp, name: 'Ananya Deshmukh' },
    meta,
  );
  assert.equal(verified.user.role, 'customer');
  assert.equal(verified.user.phoneE164, '+919820011223');

  const resolved = await authService.resolveSession(verified.token);
  assert.ok(resolved);
  assert.equal(resolved.userId, verified.user.id);

  await authService.logoutSession(verified.token, resolved, meta);
  assert.equal(await authService.resolveSession(verified.token), null);
});

test('Owner Admin one-time bootstrap locks permanently, enforces MFA, and burns recovery codes once', async () => {
  const { clock, authService, dal } = buildTestAuthHarness();
  const meta = { ipAddress: '103.21.244.12', correlationId: 'corr-owner-1' };

  // 1) First-run bootstrap succeeds and issues MFA-pending session + TOTP secret + 8 recovery codes
  const boot = await authService.bootstrapOwnerAdmin(
    {
      name: 'CHINTAMANI Founder',
      email: 'owner@chintamani.in',
      password: 'VeryStrongOwnerPass!2026',
    },
    meta,
  );
  assert.equal(boot.user.role, 'owner_admin');
  assert.equal(boot.mfaVerified, false);
  assert.equal(boot.mfaSetup.recoveryCodes.length, 8);

  // 2) Second bootstrap attempt is permanently locked (409)
  await assert.rejects(
    () =>
      authService.bootstrapOwnerAdmin(
        {
          name: 'Attacker',
          email: 'attacker@example.com',
          password: 'AnotherStrongPassword!2026',
        },
        meta,
      ),
    (err: unknown) => err instanceof AuthServiceError && err.code === 'ADMIN_ALREADY_CLAIMED',
  );

  // 3) Before MFA verification, Owner DAL access is rejected with 403 MFA_REQUIRED
  const pendingCtx = await authService.resolveSession(boot.token);
  assert.ok(pendingCtx && !pendingCtx.mfaVerified);
  await assert.rejects(
    () => dal.getAdminSecurityOverview(pendingCtx),
    (err: unknown) => err instanceof AuthServiceError && err.code === 'MFA_REQUIRED',
  );

  // 4) Verify with valid 6-digit TOTP code -> unlocks Admin Security Overview & audit log
  const totp = generateTotpCode(boot.mfaSetup.secretBase32, clock.nowMs);
  const mfaRes = await authService.verifyOwnerMfa(pendingCtx, { totpCode: totp }, meta);
  assert.equal(mfaRes.mfaVerified, true);
  assert.equal(mfaRes.verifiedVia, 'totp');

  const verifiedCtx = await authService.resolveSession(boot.token);
  assert.ok(verifiedCtx && verifiedCtx.mfaVerified);
  const overview = await dal.getAdminSecurityOverview(verifiedCtx);
  assert.equal(overview.mfa.enabled, true);
  assert.ok(overview.recentAuditEvents.some((e) => e.action === 'OWNER_ADMIN_BOOTSTRAPPED'));
  assert.ok(overview.recentAuditEvents.some((e) => e.action === 'OWNER_MFA_VERIFIED_TOTP'));

  // 5) Recovery code works on fresh sign-in and cannot be reused a second time
  const secondLogin = await authService.loginOwnerAdmin(
    { email: 'owner@chintamani.in', password: 'VeryStrongOwnerPass!2026' },
    meta,
  );
  const secondPendingCtx = (await authService.resolveSession(secondLogin.token))!;
  const recoveryCode = boot.mfaSetup.recoveryCodes[0];
  const recRes = await authService.verifyOwnerMfa(secondPendingCtx, { recoveryCode }, meta);
  assert.equal(recRes.verifiedVia, 'recovery_code');
  assert.equal(recRes.remainingRecoveryCodes, 7);

  // Reusing same recovery code fails
  await assert.rejects(
    () => authService.verifyOwnerMfa(secondPendingCtx, { recoveryCode }, meta),
    (err: unknown) => err instanceof AuthServiceError && err.code === 'INVALID_MFA_CODE',
  );
});

test('HTTP API + DAL enforces origin check, blocks cross-customer IDOR, and isolates Owner Admin routes', async () => {
  const store = new InMemoryAuthStore();
  const rateLimiter = new InMemoryRateLimiter();
  const smsProvider = new MockSmsProvider(true);
  const app = createApp({ authStore: store, rateLimiter, smsProvider });

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const baseUrl = `http://127.0.0.1:${address.port}`;

  try {
    // 1) Mutating request without X-Requested-With or matching Origin is blocked (403)
    const csrfRes = await fetch(`${baseUrl}/api/v1/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'No Header',
        email: 'noheader@example.com',
        password: 'Password1234!',
      }),
    });
    assert.equal(csrfRes.status, 403);

    const spaHeaders = (token?: string): Record<string, string> => ({
      'Content-Type': 'application/json',
      'X-Requested-With': 'CHINTAMANI-SPA',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    });

    // 2) Register Customer A and Customer B
    const regA = await fetch(`${baseUrl}/api/v1/auth/register`, {
      method: 'POST',
      headers: spaHeaders(),
      body: JSON.stringify({
        name: 'Customer A',
        email: 'customera@example.com',
        password: 'CustomerAPass!2026',
      }),
    });
    assert.equal(regA.status, 201);
    const tokenA = ((await regA.json()) as { data: { token: string } }).data.token;

    const regB = await fetch(`${baseUrl}/api/v1/auth/register`, {
      method: 'POST',
      headers: spaHeaders(),
      body: JSON.stringify({
        name: 'Customer B',
        email: 'customerb@example.com',
        password: 'CustomerBPass!2026',
      }),
    });
    assert.equal(regB.status, 201);
    const tokenB = ((await regB.json()) as { data: { token: string } }).data.token;

    // 3) Customer A creates an Indian address
    const addrRes = await fetch(`${baseUrl}/api/v1/account/addresses`, {
      method: 'POST',
      headers: spaHeaders(tokenA),
      body: JSON.stringify({
        label: 'Home',
        recipientName: 'Customer A',
        phone: '+91 98200 12345',
        line1: '14 Tulsi Lane, Dadar West',
        landmark: 'Near Siddhivinayak Temple',
        city: 'Mumbai',
        stateCode: 'MH',
        pinCode: '400028',
      }),
    });
    assert.equal(addrRes.status, 201);
    const addressA = ((await addrRes.json()) as { data: { id: string } }).data;

    // 4) IDOR Check: Customer B cannot read or delete Customer A's address UUID
    const idorRead = await fetch(`${baseUrl}/api/v1/account/addresses/${addressA.id}`, {
      headers: spaHeaders(tokenB),
    });
    assert.equal(idorRead.status, 403);

    const idorDelete = await fetch(`${baseUrl}/api/v1/account/addresses/${addressA.id}`, {
      method: 'DELETE',
      headers: spaHeaders(tokenB),
    });
    assert.equal(idorDelete.status, 403);

    // 5) RBAC Check: Customer A cannot access Owner Admin Security Overview
    const adminForbidden = await fetch(`${baseUrl}/api/v1/admin/security/overview`, {
      headers: spaHeaders(tokenA),
    });
    assert.equal(adminForbidden.status, 403);

    // 6) Owner Admin Bootstrap + MFA Verify unlocks Admin Security Overview
    const bootRes = await fetch(`${baseUrl}/api/v1/auth/admin/bootstrap`, {
      method: 'POST',
      headers: spaHeaders(),
      body: JSON.stringify({
        name: 'CHINTAMANI Owner',
        email: 'founder@chintamani.in',
        password: 'FounderSecurePassword!2026',
      }),
    });
    assert.equal(bootRes.status, 201);
    const bootJson = (await bootRes.json()) as {
      data: { token: string; mfaSetup: { secretBase32: string } };
    };

    // Before MFA -> 403 MFA_REQUIRED
    const preMfaAdmin = await fetch(`${baseUrl}/api/v1/admin/security/overview`, {
      headers: spaHeaders(bootJson.data.token),
    });
    assert.equal(preMfaAdmin.status, 403);

    // Verify TOTP -> 200 OK
    const liveTotp = generateTotpCode(bootJson.data.mfaSetup.secretBase32);
    const mfaVerify = await fetch(`${baseUrl}/api/v1/auth/admin/mfa/verify`, {
      method: 'POST',
      headers: spaHeaders(bootJson.data.token),
      body: JSON.stringify({ totpCode: liveTotp }),
    });
    assert.equal(mfaVerify.status, 200);

    const postMfaAdmin = await fetch(`${baseUrl}/api/v1/admin/security/overview`, {
      headers: spaHeaders(bootJson.data.token),
    });
    assert.equal(postMfaAdmin.status, 200);
    const overviewJson = (await postMfaAdmin.json()) as {
      data: { mfa: { enabled: boolean }; recentAuditEvents: unknown[] };
    };
    assert.equal(overviewJson.data.mfa.enabled, true);
    assert.ok(overviewJson.data.recentAuditEvents.length >= 2);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
