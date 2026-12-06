import assert from 'node:assert/strict';
import http from 'node:http';
import test from 'node:test';
import {
  buildImageKitTransformedUrl,
  createB2PresignedUrl,
  createImageKitUploadSignature,
  validatePrivateObjectKey,
} from '../../src/adapters/media-adapters.ts';
import { InMemoryRateLimiter } from '../../src/adapters/rate-limiter.ts';
import { MockSmsProvider } from '../../src/adapters/sms-provider.ts';
import {
  computeTrigramSimilarity,
  exportCatalogToCsv,
  parseCatalogImportCsv,
  sanitizeCsvCellForExport,
} from '../../src/domain/catalog-search-csv.ts';
import { generateTotpCode } from '../../src/lib/crypto-auth.ts';
import { InMemoryAuthStore } from '../../src/services/auth-store.ts';
import { CatalogStore } from '../../src/services/catalog-store.ts';
import { createApp } from '../../server.ts';

test('Draft category and draft products stay strictly excluded from public catalogue and fuzzy search', () => {
  const store = new CatalogStore();

  const publicCats = store.listPublicCategories();
  assert.equal(publicCats.length, 4);
  assert.ok(!publicCats.some((c) => c.slug === 'temple-home-decor'));

  // Searching directly for the draft product title never returns the draft item publicly
  const draftQuery = store.searchPublicProducts({ query: 'Teak Mandir Arch' });
  assert.ok(!draftQuery.some((p) => p.slug === 'hand-carved-teak-mandir-arch'));
  assert.equal(store.searchPublicProducts({ query: 'Teak' }).length, 0);

  // Direct slug lookup for draft product returns null
  assert.equal(store.getPublicProductBySlug('hand-carved-teak-mandir-arch'), null);

  // Fuzzy typo query "rudraksh" matches Panchmukhi Rudraksha Japa Mala
  assert.ok(computeTrigramSimilarity('rudraksh', 'rudraksha') > 0.5);
  const fuzzyMatches = store.searchPublicProducts({ query: 'rudraksh' });
  assert.ok(fuzzyMatches.length >= 1);
  assert.ok(fuzzyMatches.some((p) => p.slug === 'panchmukhi-rudraksha-japa-mala'));
});

test('CSV export neutralizes spreadsheet formula injection and CSV import supports dryRun and strict validation', () => {
  assert.equal(sanitizeCsvCellForExport('=CMD|" /C calc"!A0'), '"\'=CMD|"" /C calc""!A0"');
  assert.equal(sanitizeCsvCellForExport('+1+1'), "'+1+1");
  assert.equal(sanitizeCsvCellForExport('@SUM(A1:A2)'), "'@SUM(A1:A2)");

  const csv = exportCatalogToCsv([
    {
      sku: 'CHIN-TEST-01',
      productSlug: 'test-brass-bell',
      title: '=HYPERLINK("http://evil")',
      categorySlug: 'brass-diya',
      variantLabel: 'Standard',
      mrpMinor: 89900,
      stockState: 'in_stock',
      availableQty: 10,
      status: 'active',
      hsnCode: '83062990',
      gstRateBps: 1200,
    },
  ]);
  assert.ok(csv.includes('"\'=HYPERLINK(""http://evil"")"'));

  // Import validation catches bad MRP floats, invalid HSN, and unknown category
  const badCsv = [
    'sku,product_slug,title,category_slug,variant_label,mrp_minor,stock_state,available_qty,status,hsn_code,gst_rate_bps',
    'CHIN-BAD-01,bad-item,Bad Item,unknown-cat,Std,1499.50,in_stock,5,active,12,1200',
  ].join('\n');

  const parsedBad = parseCatalogImportCsv(badCsv, new Set(['brass-diya']));
  assert.equal(parsedBad.validRows.length, 0);
  assert.ok(parsedBad.errors.some((e) => e.field === 'category_slug'));
  assert.ok(parsedBad.errors.some((e) => e.field === 'mrp_minor'));
  assert.ok(parsedBad.errors.some((e) => e.field === 'hsn_code'));

  // Dry-run does not mutate store; commit creates new SKU and updates existing SKU
  const store = new CatalogStore();
  const validCsv = [
    'sku,product_slug,title,category_slug,variant_label,mrp_minor,stock_state,available_qty,status,hsn_code,gst_rate_bps',
    'CHIN-DIYA-BR-11,hand-cast-sandhya-brass-diya,Hand-Cast Brass Sandhya Diya,brass-diya,11 cm Daily Altar Diya,129900,in_stock,45,active,83062990,1200',
    'CHIN-BELL-BR-01,temple-garuda-brass-bell,Temple Garuda Brass Bell,brass-diya,14 cm Hand Bell,159900,in_stock,20,active,83061000,1200',
  ].join('\n');

  const dry = store.importCsv(validCsv, true);
  assert.equal(dry.applied, false);
  assert.equal(dry.createdCount, 1);
  assert.equal(dry.updatedCount, 1);
  assert.equal(store.getPublicProductBySlug('temple-garuda-brass-bell'), null);

  const applied = store.importCsv(validCsv, false);
  assert.equal(applied.applied, true);
  assert.equal(applied.createdCount, 1);
  assert.equal(applied.updatedCount, 1);
  const createdBell = store.getPublicProductBySlug('temple-garuda-brass-bell');
  assert.ok(createdBell);
  assert.equal(createdBell.variants[0].mrpMinor, 159900);
});

test('ImageKit HMAC-SHA1 signing and Backblaze B2 SigV4 presigning enforce strict key and TTL boundaries', () => {
  const ikAuth = createImageKitUploadSignature(
    {
      publicKey: 'public_test_key',
      privateKey: 'private_test_secret_never_exposed',
      urlEndpoint: 'https://ik.imagekit.io/chintamani',
    },
    { folder: '/chintamani/products', token: 'fixed-token', nowEpochSeconds: 1700000000, ttlSeconds: 300 },
  );
  assert.equal(ikAuth.expire, 1700000300);
  assert.equal(ikAuth.signature.length, 40);
  assert.ok(!JSON.stringify(ikAuth).includes('private_test_secret_never_exposed'));

  const cdnUrl = buildImageKitTransformedUrl(
    'https://ik.imagekit.io/chintamani/',
    '/products/diya.jpg',
    { width: 800, quality: 85 },
  );
  assert.equal(cdnUrl, 'https://ik.imagekit.io/chintamani/tr:w-800,q-85,f-auto/products/diya.jpg');

  // B2 private key confinement blocks path traversal and unauthorized prefixes
  assert.equal(validatePrivateObjectKey('invoices/2026/INV-0001.pdf'), 'invoices/2026/INV-0001.pdf');
  assert.throws(() => validatePrivateObjectKey('invoices/../secrets/keys.txt'), /path traversal/i);
  assert.throws(() => validatePrivateObjectKey('public/banner.jpg'), /must start with/i);

  // B2 SigV4 presigned URL caps expiry at 300s and includes AWS4 signature without leaking secret
  const presigned = createB2PresignedUrl(
    {
      endpoint: 'https://s3.us-west-004.backblazeb2.com',
      region: 'us-west-004',
      bucketName: 'chintamani-private',
      accessKeyId: '004testkeyid',
      secretAccessKey: 'K004superSecretKeyNeverExposed',
    },
    {
      method: 'GET',
      objectKey: 'invoices/2026/INV-0001.pdf',
      expiresInSeconds: 9999, // must clamp to 300
      now: new Date('2026-11-28T10:00:00.000Z'),
    },
  );
  assert.equal(presigned.expiresInSeconds, 300);
  assert.ok(presigned.url.includes('X-Amz-Algorithm=AWS4-HMAC-SHA256'));
  assert.ok(presigned.url.includes('X-Amz-Expires=300'));
  assert.ok(presigned.url.includes('X-Amz-Signature='));
  assert.ok(!presigned.url.includes('K004superSecretKeyNeverExposed'));
});

test('HTTP API isolates public catalogue, guards admin mutations with MFA, and records audit trails', async () => {
  const authStore = new InMemoryAuthStore();
  const catalogStore = new CatalogStore();
  const rateLimiter = new InMemoryRateLimiter();
  const smsProvider = new MockSmsProvider(true);
  const app = createApp({ authStore, catalogStore, rateLimiter, smsProvider });

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  assert.ok(addr && typeof addr !== 'string');
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  const spaHeaders = (token?: string): Record<string, string> => ({
    'Content-Type': 'application/json',
    'X-Requested-With': 'CHINTAMANI-SPA',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  });

  try {
    // 1) Public storefront endpoints exclude draft items and return active ritual bundles
    const pubCatsRes = await fetch(`${baseUrl}/api/v1/catalog/categories`);
    assert.equal(pubCatsRes.status, 200);
    const pubCats = ((await pubCatsRes.json()) as { data: { categories: Array<{ slug: string }> } }).data.categories;
    assert.equal(pubCats.length, 4);

    const draftPdpRes = await fetch(`${baseUrl}/api/v1/catalog/products/hand-carved-teak-mandir-arch`);
    assert.equal(draftPdpRes.status, 404);

    const fuzzyRes = await fetch(`${baseUrl}/api/v1/catalog/products?q=rudraksh`);
    assert.equal(fuzzyRes.status, 200);
    const fuzzyBody = (await fuzzyRes.json()) as { data: { products: Array<{ slug: string }> } };
    assert.equal(fuzzyBody.data.products[0]?.slug, 'panchmukhi-rudraksha-japa-mala');

    // 2) Unauthenticated request to admin catalog is blocked (401)
    const unauthAdmin = await fetch(`${baseUrl}/api/v1/admin/catalog/overview`);
    assert.equal(unauthAdmin.status, 401);

    // 3) Bootstrap Owner Admin + verify TOTP MFA
    const bootRes = await fetch(`${baseUrl}/api/v1/auth/admin/bootstrap`, {
      method: 'POST',
      headers: spaHeaders(),
      body: JSON.stringify({
        name: 'CHINTAMANI Owner',
        email: 'owner@chintamani.in',
        password: 'OwnerCatalogPassword!2026',
      }),
    });
    const bootJson = (await bootRes.json()) as {
      data: { token: string; mfaSetup: { secretBase32: string } };
    };
    const ownerToken = bootJson.data.token;

    const totp = generateTotpCode(bootJson.data.mfaSetup.secretBase32);
    const mfaRes = await fetch(`${baseUrl}/api/v1/auth/admin/mfa/verify`, {
      method: 'POST',
      headers: spaHeaders(ownerToken),
      body: JSON.stringify({ totpCode: totp }),
    });
    assert.equal(mfaRes.status, 200);

    // 4) Owner creates a valid ritual bundle mapped to real sellable_units
    const bundleRes = await fetch(`${baseUrl}/api/v1/admin/catalog/bundles`, {
      method: 'POST',
      headers: spaHeaders(ownerToken),
      body: JSON.stringify({
        slug: 'shivaratri-devotion-set',
        title: 'Shivaratri Devotion Set',
        subtitle: 'Panchmukhi Rudraksha Mala paired with Pure Copper Kavach',
        bundleType: 'fixed',
        status: 'active',
        priceMinor: 229900,
        occasionTags: ['Shivaratri'],
        components: [
          { sellableUnitId: 'su-rud-8mm', quantity: 1 },
          { sellableUnitId: 'su-amul-copper', quantity: 1 },
        ],
      }),
    });
    assert.equal(bundleRes.status, 201);

    // 5) Bundle with phantom sellable_unit is rejected (400)
    const badBundleRes = await fetch(`${baseUrl}/api/v1/admin/catalog/bundles`, {
      method: 'POST',
      headers: spaHeaders(ownerToken),
      body: JSON.stringify({
        slug: 'phantom-bundle',
        title: 'Phantom Bundle',
        bundleType: 'fixed',
        status: 'active',
        priceMinor: 199900,
        components: [
          { sellableUnitId: 'su-does-not-exist', quantity: 1 },
          { sellableUnitId: 'su-rud-8mm', quantity: 1 },
        ],
      }),
    });
    assert.equal(badBundleRes.status, 400);

    // 6) Verify audit trail recorded bundle creation
    const auditRes = await fetch(`${baseUrl}/api/v1/admin/security/overview`, {
      headers: spaHeaders(ownerToken),
    });
    const auditJson = (await auditRes.json()) as {
      data: { recentAuditEvents: Array<{ action: string }> };
    };
    assert.ok(auditJson.data.recentAuditEvents.some((e) => e.action === 'CATALOG_BUNDLE_CREATED'));
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
