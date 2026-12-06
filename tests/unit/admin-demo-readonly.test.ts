import assert from 'node:assert/strict';
import http from 'node:http';
import test from 'node:test';
import { InMemoryRateLimiter } from '../../src/adapters/rate-limiter.ts';
import { MockSmsProvider } from '../../src/adapters/sms-provider.ts';
import { CustomerDataAccessLayer } from '../../src/dal/customer-dal.ts';
import { parseEnv } from '../../src/lib/env.ts';
import { AuthService, AuthServiceError } from '../../src/services/auth-service.ts';
import { InMemoryAuthStore } from '../../src/services/auth-store.ts';
import { createApp } from '../../server.ts';

test('AuthService + DAL enforce ephemeral TTL, revocation, and PII redaction for demo_viewer', async () => {
  const clock = { nowMs: Date.UTC(2026, 11, 5, 10, 0, 0) };
  const store = new InMemoryAuthStore();
  const rateLimiter = new InMemoryRateLimiter();
  const smsProvider = new MockSmsProvider(true);
  const env = parseEnv({
    NODE_ENV: 'test',
    APP_ENV: 'test',
    BETTER_AUTH_SECRET: 'test-secret-for-chintamani-demo-viewer-suite-32-chars',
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

  // Bootstrap real owner so we verify owner PII is never exposed to demo_viewer
  await authService.bootstrapOwnerAdmin(
    {
      name: 'Private Founder',
      email: 'private.founder@chintamani.in',
      password: 'FounderVeryStrongPassword!2026',
    },
    { ipAddress: '127.0.0.1', correlationId: 'corr-owner-boot' },
  );

  const demo = await authService.createDemoViewerSession({
    ipAddress: '127.0.0.1',
    correlationId: 'corr-demo-1',
  });

  assert.equal(demo.user.role, 'demo_viewer');
  assert.equal(demo.readOnly, true);
  assert.equal(demo.mfaVerified, false);

  const ctx = await authService.resolveSession(demo.token);
  assert.ok(ctx);
  assert.equal(ctx.role, 'demo_viewer');

  // Security overview is sanitized for demo_viewer (no private owner email / recovery codes)
  const overview = await dal.getAdminSecurityOverview(ctx);
  assert.equal(overview.owner.email, null);
  assert.equal(overview.mfa.remainingRecoveryCodes, 0);

  // Customer account DAL strictly blocks demo_viewer
  await assert.rejects(
    () => dal.getOwnProfile(ctx),
    (err: unknown) => err instanceof AuthServiceError && err.statusCode === 403,
  );

  // Expiration after 2h TTL invalidates the ephemeral token
  clock.nowMs += 2 * 60 * 60 * 1000 + 1000;
  const expiredCtx = await authService.resolveSession(demo.token);
  assert.equal(expiredCtx, null);

  // Explicit logout revokes active demo_viewer token immediately
  const demo2 = await authService.createDemoViewerSession({
    ipAddress: '127.0.0.1',
    correlationId: 'corr-demo-2',
  });
  assert.ok(await authService.resolveSession(demo2.token));
  await authService.logoutSession(demo2.token, null, {
    ipAddress: '127.0.0.1',
    correlationId: 'corr-demo-logout',
  });
  assert.equal(await authService.resolveSession(demo2.token), null);
});

test('HTTP API allows read-only admin GETs for demo_viewer and blocks all writes, downloads, and customer routes', async () => {
  const store = new InMemoryAuthStore();
  const rateLimiter = new InMemoryRateLimiter();
  const smsProvider = new MockSmsProvider(true);
  const app = createApp({ authStore: store, rateLimiter, smsProvider });

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const baseUrl = `http://127.0.0.1:${address.port}`;

  const spaHeaders = (token?: string): Record<string, string> => ({
    'Content-Type': 'application/json',
    'X-Requested-With': 'CHINTAMANI-SPA',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  });

  try {
    // Seed a real owner first to ensure demo viewer never sees owner private email
    const bootRes = await fetch(`${baseUrl}/api/v1/auth/admin/bootstrap`, {
      method: 'POST',
      headers: spaHeaders(),
      body: JSON.stringify({
        name: 'Real Owner',
        email: 'secret-owner@chintamani.in',
        password: 'RealOwnerPassword!2026',
      }),
    });
    assert.equal(bootRes.status, 201);

    // 1) Demo session endpoint enforces SPA/Origin protection
    const noHeaderDemo = await fetch(`${baseUrl}/api/v1/auth/admin/demo-session`, {
      method: 'POST',
    });
    assert.equal(noHeaderDemo.status, 403);

    // 2) Create read-only demo_viewer session
    const demoRes = await fetch(`${baseUrl}/api/v1/auth/admin/demo-session`, {
      method: 'POST',
      headers: spaHeaders(),
    });
    assert.equal(demoRes.status, 200);
    const demoPayload = (await demoRes.json()) as {
      ok: boolean;
      data: {
        token: string;
        user: { role: string };
        readOnly: boolean;
      };
    };
    assert.equal(demoPayload.ok, true);
    assert.equal(demoPayload.data.user.role, 'demo_viewer');
    assert.equal(demoPayload.data.readOnly, true);
    const demoToken = demoPayload.data.token;

    // 3) Read-only GET requests across admin modules succeed
    for (const readPath of [
      '/api/v1/admin/overview',
      '/api/v1/admin/inventory/overview',
      '/api/v1/admin/orders',
      '/api/v1/admin/gst/overview',
      '/api/v1/admin/pipeline/overview',
      '/api/v1/admin/reports/exports',
      '/api/v1/admin/security/overview',
    ]) {
      const res = await fetch(`${baseUrl}${readPath}`, {
        headers: spaHeaders(demoToken),
      });
      assert.equal(res.status, 200, `Expected 200 on ${readPath}, got ${res.status}`);
    }

    // Verify security overview omits private owner email and recovery codes
    const secRes = await fetch(`${baseUrl}/api/v1/admin/security/overview`, {
      headers: spaHeaders(demoToken),
    });
    const secJson = (await secRes.json()) as {
      data: { owner: { email: string | null }; mfa: { remainingRecoveryCodes: number } };
    };
    assert.equal(secJson.data.owner.email, null);
    assert.equal(secJson.data.mfa.remainingRecoveryCodes, 0);

    // 4) ALL mutating admin requests are strictly rejected with 403 FORBIDDEN
    const blockedWrites: Array<{ method: string; path: string; body?: Record<string, unknown> }> = [
      {
        method: 'POST',
        path: '/api/v1/admin/cms/articles',
        body: { title: 'Blocked Article', slug: 'blocked-article' },
      },
      {
        method: 'POST',
        path: '/api/v1/admin/promotions',
        body: { code: 'HACK99', title: 'Blocked Promo' },
      },
      {
        method: 'PATCH',
        path: '/api/v1/admin/cms/homepage',
        body: { heroHeadline: 'Defaced' },
      },
      {
        method: 'PATCH',
        path: '/api/v1/admin/ai/governance',
        body: { killSwitchEnabled: true },
      },
      {
        method: 'POST',
        path: '/api/v1/admin/reports/exports',
        body: { reportType: 'orders', dateFrom: '2026-01-01', dateTo: '2026-12-31' },
      },
      {
        method: 'POST',
        path: '/api/v1/auth/admin/reauth',
        body: { password: 'RealOwnerPassword!2026', totpCode: '123456' },
      },
    ];

    for (const reqSpec of blockedWrites) {
      const res = await fetch(`${baseUrl}${reqSpec.path}`, {
        method: reqSpec.method,
        headers: spaHeaders(demoToken),
        body: reqSpec.body ? JSON.stringify(reqSpec.body) : undefined,
      });
      assert.equal(
        res.status,
        403,
        `Expected 403 on ${reqSpec.method} ${reqSpec.path}, got ${res.status}`,
      );
    }

    // 5) Audited export download and customer account routes are also blocked with 403
    const downloadRes = await fetch(
      `${baseUrl}/api/v1/admin/reports/exports/fake-export-id/download`,
      { headers: spaHeaders(demoToken) },
    );
    assert.equal(downloadRes.status, 403);

    const profileRes = await fetch(`${baseUrl}/api/v1/account/profile`, {
      headers: spaHeaders(demoToken),
    });
    assert.equal(profileRes.status, 403);

    const addrRes = await fetch(`${baseUrl}/api/v1/account/addresses`, {
      headers: spaHeaders(demoToken),
    });
    assert.equal(addrRes.status, 403);

    // 6) Logout revokes the ephemeral demo session cleanly
    const logoutRes = await fetch(`${baseUrl}/api/v1/auth/logout`, {
      method: 'POST',
      headers: spaHeaders(demoToken),
    });
    assert.equal(logoutRes.status, 200);

    const postLogoutOverview = await fetch(`${baseUrl}/api/v1/admin/overview`, {
      headers: spaHeaders(demoToken),
    });
    assert.equal(postLogoutOverview.status, 401);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
