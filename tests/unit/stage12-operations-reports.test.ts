import assert from 'node:assert/strict';
import http from 'node:http';
import test from 'node:test';
import { createApp } from '../../server.ts';
import {
  buildCsvDocument,
  buildInventoryValuationCsv,
  buildLaunchReadinessChecklist,
  formatPaiseToDecimalInr,
  sanitizeCsvCell,
} from '../../src/domain/operations-reports.ts';
import { generateTotpCode } from '../../src/lib/crypto-auth.ts';
import { InMemoryAuthStore } from '../../src/services/auth-store.ts';
import { CatalogStore } from '../../src/services/catalog-store.ts';
import { CommerceStore } from '../../src/services/commerce-store.ts';
import { EventPipelineStore } from '../../src/adapters/kafka-qstash-pipeline.ts';
import { getEnv } from '../../src/lib/env.ts';

async function startTestServer(app: ReturnType<typeof createApp>) {
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') {
    throw new Error('Failed to bind test server');
  }
  const baseUrl = `http://127.0.0.1:${address.port}`;
  const close = async () => {
    server.closeAllConnections?.();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  };
  return { baseUrl, close };
}

async function bootstrapAdminWithMfa(baseUrl: string): Promise<{
  token: string;
  unverifiedToken: string;
}> {
  const bootRes = await fetch(`${baseUrl}/api/v1/auth/admin/bootstrap`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'CHINTAMANI-SPA' },
    body: JSON.stringify({
      email: 'owner@chintamani.in',
      password: 'SacredOwnerPassword#2026!',
      name: 'Chintamani Custodian',
    }),
  });
  assert.equal(bootRes.status, 201);
  const bootJson = (await bootRes.json()) as {
    data: { token: string; mfaSetup: { secretBase32: string } };
  };

  const loginRes = await fetch(`${baseUrl}/api/v1/auth/admin/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'CHINTAMANI-SPA' },
    body: JSON.stringify({
      email: 'owner@chintamani.in',
      password: 'SacredOwnerPassword#2026!',
    }),
  });
  assert.equal(loginRes.status, 200);
  const loginJson = (await loginRes.json()) as { data: { token: string } };

  const totpCode = generateTotpCode(bootJson.data.mfaSetup.secretBase32);
  const verifyRes = await fetch(`${baseUrl}/api/v1/auth/admin/mfa/verify`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Requested-With': 'CHINTAMANI-SPA',
      Authorization: `Bearer ${bootJson.data.token}`,
    },
    body: JSON.stringify({ totpCode }),
  });
  assert.equal(verifyRes.status, 200);
  await verifyRes.text();

  return { token: bootJson.data.token, unverifiedToken: loginJson.data.token };
}

// ============================================================================
// Pure Domain Unit Tests: OWASP CSV Formula Neutralization & Launch Checklist
// ============================================================================

test('Stage 12 Domain: sanitizeCsvCell neutralizes OWASP formula injection payloads and escapes RFC 4180', () => {
  assert.equal(sanitizeCsvCell('=SUM(A1:A10)'), "'=SUM(A1:A10)");
  assert.equal(sanitizeCsvCell('+cmd|\' /C calc\'!A0'), "'+cmd|' /C calc'!A0");
  assert.equal(sanitizeCsvCell('-1+1'), "'-1+1");
  assert.equal(sanitizeCsvCell('@IMPORTXML("https://evil.example","/")'), '"\'@IMPORTXML(""https://evil.example"",""/"")"');
  assert.equal(sanitizeCsvCell('  =HYPERLINK("https://evil.example")'), '"\'  =HYPERLINK(""https://evil.example"")"');
  assert.equal(sanitizeCsvCell('\t=2+2'), "'\t=2+2");
  assert.equal(sanitizeCsvCell('Brass, "Heavy" Diya'), '"Brass, ""Heavy"" Diya"');
  assert.equal(sanitizeCsvCell('1499.00'), '1499.00');
  assert.equal(sanitizeCsvCell(null), '');
  assert.equal(formatPaiseToDecimalInr(149900), '1499.00');
  assert.equal(formatPaiseToDecimalInr(505), '5.05');
});

test('Stage 12 Domain: buildCsvDocument and buildInventoryValuationCsv produce deterministic SHA-256 and valuations', () => {
  const doc = buildCsvDocument(['Name', 'Formula'], [['Aarti', '=1+1']]);
  assert.equal(doc.rowCount, 1);
  assert.equal(doc.sha256.length, 64);
  assert.ok(doc.csvText.includes("Aarti,'=1+1"));

  const invCsv = buildInventoryValuationCsv([
    {
      sellableUnitId: 'su-diya-11cm',
      sku: 'CHIN-DIYA-BR-11',
      productId: 'prod-brass-diya',
      productTitle: 'Hand-Cast Brass Sandhya Diya',
      variantLabel: '11 cm Daily Altar Diya',
      mrpMinor: 124900,
      stockState: 'in_stock',
      onHand: 10,
      reserved: 2,
      committed: 1,
      availableToSell: 7,
      backordered: 0,
      incoming: 0,
      lowStockThreshold: 5,
      isLowStock: false,
    },
  ]);

  assert.equal(invCsv.rowCount, 1);
  assert.ok(invCsv.csvText.includes('CHIN-DIYA-BR-11'));
  assert.ok(invCsv.csvText.includes('12490.00,1249000,OK'));
});

test('Stage 12 Domain: buildLaunchReadinessChecklist flags GST off and overdue backorders honestly', () => {
  const checks = buildLaunchReadinessChecklist({
    activeCategoryCount: 4,
    draftCategoryCount: 1,
    activeProductCount: 4,
    gstEnabled: false,
    gstin: null,
    overdueBackorderCount: 2,
    openLateSuccessExceptions: 0,
    dlqOpenCount: 0,
    aiEnabled: false,
    aiEvalRunPresent: true,
    aiEvalPassedAll: true,
    databaseConfigured: false,
    redisConfigured: false,
    paymentProvider: 'sandbox',
    smsProvider: 'console',
    privateStorageConfigured: false,
  });

  const gstCheck = checks.find((c) => c.id === 'gst-accountant-gate');
  const boCheck = checks.find((c) => c.id === 'backorder-reconciliation-queue');
  const aiCheck = checks.find((c) => c.id === 'grounded-ai-safety');
  assert.equal(gstCheck?.status, 'attention');
  assert.equal(boCheck?.status, 'attention');
  assert.equal(aiCheck?.status, 'pass');
});

// ============================================================================
// Express HTTP Integration Tests: Live Overview, Delay Notice, Async CSVs,
// Live Collections & Security Headers
// ============================================================================

test('Stage 12 HTTP: MFA protection, live overview + 1-click delay notice, async formula-safe CSV download, collections & security headers', async () => {
  const authStore = new InMemoryAuthStore();
  const catalogStore = new CatalogStore();
  const commerceStore = new CommerceStore(catalogStore);
  const eventPipeline = new EventPipelineStore({ env: getEnv() });

  // Register a real overdue backorder so we can test 1-click Honest Delay Notice end-to-end
  const overdueBo = commerceStore.placeBackorder({
    orderRef: 'CHM-2026-DELAY-01',
    sellableUnitId: 'su-rud-7mm',
    customerLabel: 'Meera Joshi',
    requestedQty: 2,
    promisedRestockDateIst: '2026-01-10',
    actorId: 'system-test',
  });

  const app = createApp({ authStore, catalogStore, commerceStore, eventPipeline });
  const { baseUrl, close } = await startTestServer(app);

  try {
    // 1. Security headers verified on health endpoint
    const healthRes = await fetch(`${baseUrl}/api/v1/health`);
    assert.equal(healthRes.status, 200);
    assert.equal(
      healthRes.headers.get('referrer-policy'),
      'strict-origin-when-cross-origin',
    );
    assert.equal(healthRes.headers.get('x-content-type-options'), 'nosniff');
    assert.ok(healthRes.headers.get('permissions-policy')?.includes('camera=()'));
    await healthRes.text();

    // 2. Unauthenticated request blocked on admin overview & exports
    const unauthOverview = await fetch(`${baseUrl}/api/v1/admin/overview`, {
      headers: { 'X-Requested-With': 'CHINTAMANI-SPA' },
    });
    assert.equal(unauthOverview.status, 401);
    await unauthOverview.text();

    // 3. Authenticate Owner Admin with TOTP MFA and verify unverified token is rejected with 403
    const { token: ownerToken, unverifiedToken } = await bootstrapAdminWithMfa(baseUrl);
    const noMfaOverview = await fetch(`${baseUrl}/api/v1/admin/overview`, {
      headers: {
        Authorization: `Bearer ${unverifiedToken}`,
        'X-Requested-With': 'CHINTAMANI-SPA',
      },
    });
    assert.equal(noMfaOverview.status, 403);
    await noMfaOverview.text();

    // 4. Live Overview returns real overdue backorder and zero fabricated orders
    const overviewRes = await fetch(`${baseUrl}/api/v1/admin/overview`, {
      headers: {
        Authorization: `Bearer ${ownerToken}`,
        'X-Requested-With': 'CHINTAMANI-SPA',
      },
    });
    assert.equal(overviewRes.status, 200);
    const overviewJson = (await overviewRes.json()) as {
      ok: true;
      data: {
        kpis: { totalOrders: number; overdueBackorderCount: number };
        delayedBackorders: Array<{ id: string; orderRef: string; delayNotifiedAt: string | null }>;
        readinessChecklist: Array<{ id: string }>;
      };
    };
    assert.equal(overviewJson.data.kpis.totalOrders, 0);
    assert.equal(overviewJson.data.kpis.overdueBackorderCount, 1);
    assert.equal(overviewJson.data.delayedBackorders[0]?.id, overdueBo.id);
    assert.ok(overviewJson.data.readinessChecklist.length >= 6);

    // 5. 1-Click Honest Delay Notice updates backorder, emits zero-PII Kafka event, and writes audit_events
    const noticeRes = await fetch(
      `${baseUrl}/api/v1/admin/overview/backorders/${overdueBo.id}/delay-notice`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${ownerToken}`,
          'X-Requested-With': 'CHINTAMANI-SPA',
        },
      },
    );
    assert.equal(noticeRes.status, 200);
    const noticeJson = (await noticeRes.json()) as {
      ok: true;
      data: { backorder: { delayNotifiedAt: string | null } };
    };
    assert.ok(noticeJson.data.backorder.delayNotifiedAt);

    const pipelineSnap = eventPipeline.getPipelineOverview();
    const delayOutbox = pipelineSnap.recentOutbox.find(
      (e) => e.eventType === 'backorder.delay_notice_sent',
    );
    assert.ok(delayOutbox, 'Expected zero-PII backorder.delay_notice_sent outbox event');
    assert.equal(JSON.stringify(delayOutbox.payloadJson).includes('Meera Joshi'), false);

    // 6. Queue Async CSV Inventory Valuation Export -> 202 Accepted -> Download with audit
    const enqueueRes = await fetch(`${baseUrl}/api/v1/admin/reports/exports`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${ownerToken}`,
        'X-Requested-With': 'CHINTAMANI-SPA',
      },
      body: JSON.stringify({ reportType: 'inventory_valuation' }),
    });
    assert.equal(enqueueRes.status, 202);
    const enqueueJson = (await enqueueRes.json()) as {
      ok: true;
      data: { job: { id: string; status: string } };
    };
    const jobId = enqueueJson.data.job.id;

    // Wait briefly for setImmediate worker to complete
    await new Promise((r) => setTimeout(r, 60));

    const downloadRes = await fetch(
      `${baseUrl}/api/v1/admin/reports/exports/${jobId}/download`,
      {
        headers: {
          Authorization: `Bearer ${ownerToken}`,
          'X-Requested-With': 'CHINTAMANI-SPA',
        },
      },
    );
    assert.equal(downloadRes.status, 200);
    assert.ok(downloadRes.headers.get('content-type')?.includes('text/csv'));
    assert.ok(downloadRes.headers.get('content-disposition')?.includes('attachment; filename='));
    assert.equal(downloadRes.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(downloadRes.headers.get('x-export-sha256')?.length, 64);
    const csvText = await downloadRes.text();
    assert.ok(csvText.includes('CHIN-DIYA-BR-11'));
    assert.ok(csvText.includes('On-Hand Valuation Paise'));

    // Verify immutable audit events for delay notice + export queued + export downloaded
    const audits = await authStore.listRecentAuditEvents(20);
    const actions = new Set(audits.map((a) => a.action));
    assert.ok(actions.has('BACKORDER_DELAY_NOTICE_SENT'));
    assert.ok(actions.has('REPORT_EXPORT_QUEUED'));
    assert.ok(actions.has('REPORT_EXPORT_DOWNLOADED'));

    // 7. Live Collections Manager: reject draft products, create active collection, toggle to draft
    const badColRes = await fetch(`${baseUrl}/api/v1/admin/catalog/collections`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${ownerToken}`,
        'X-Requested-With': 'CHINTAMANI-SPA',
      },
      body: JSON.stringify({
        slug: 'draft-leak-attempt',
        title: 'Draft Leak Attempt',
        description: 'Should be blocked by active-only invariant.',
        status: 'active',
        productSlugs: ['hand-carved-teak-mandir-arch'],
      }),
    });
    assert.equal(badColRes.status, 400);
    await badColRes.text();

    const createColRes = await fetch(`${baseUrl}/api/v1/admin/catalog/collections`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${ownerToken}`,
        'X-Requested-With': 'CHINTAMANI-SPA',
      },
      body: JSON.stringify({
        slug: 'diwali-deepam-edit',
        title: 'Diwali Deepam Edit',
        description: 'Solid brass lamps and ceremonial thalis for festive lighting.',
        status: 'active',
        productSlugs: ['hand-cast-sandhya-brass-diya', 'complete-brass-puja-thali-set'],
      }),
    });
    assert.equal(createColRes.status, 201);
    const createColJson = (await createColRes.json()) as {
      ok: true;
      data: { id: string; slug: string; status: string };
    };

    const pubCols1 = await fetch(`${baseUrl}/api/v1/catalog/collections`);
    const pubColsJson1 = (await pubCols1.json()) as {
      ok: true;
      data: { collections: Array<{ slug: string }> };
    };
    assert.ok(pubColsJson1.data.collections.some((c) => c.slug === 'diwali-deepam-edit'));

    // Verify /sitemap.xml includes active collections and /robots.txt disallows /track
    const sitemapActiveRes = await fetch(`${baseUrl}/sitemap.xml`);
    assert.equal(sitemapActiveRes.status, 200);
    const sitemapActiveXml = await sitemapActiveRes.text();
    assert.equal(sitemapActiveXml.includes('/collections/daily-sandhya-essentials'), true);
    assert.equal(sitemapActiveXml.includes('/collections/diwali-deepam-edit'), true);

    const robotsRes = await fetch(`${baseUrl}/robots.txt`);
    assert.equal(robotsRes.status, 200);
    const robotsTxt = await robotsRes.text();
    assert.match(robotsTxt, /Disallow: \/track/);

    const toggleRes = await fetch(
      `${baseUrl}/api/v1/admin/catalog/collections/${createColJson.data.id}`,
      {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${ownerToken}`,
          'X-Requested-With': 'CHINTAMANI-SPA',
        },
        body: JSON.stringify({ status: 'draft' }),
      },
    );
    assert.equal(toggleRes.status, 200);
    await toggleRes.text();

    const pubCols2 = await fetch(`${baseUrl}/api/v1/catalog/collections`);
    const pubColsJson2 = (await pubCols2.json()) as {
      ok: true;
      data: { collections: Array<{ slug: string }> };
    };
    assert.equal(
      pubColsJson2.data.collections.some((c) => c.slug === 'diwali-deepam-edit'),
      false,
    );

    const sitemapDraftRes = await fetch(`${baseUrl}/sitemap.xml`);
    assert.equal(sitemapDraftRes.status, 200);
    const sitemapDraftXml = await sitemapDraftRes.text();
    assert.equal(sitemapDraftXml.includes('/collections/diwali-deepam-edit'), false);
  } finally {
    await close();
  }
});
