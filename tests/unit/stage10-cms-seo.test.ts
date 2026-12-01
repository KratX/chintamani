import assert from 'node:assert/strict';
import http from 'node:http';
import test from 'node:test';
import { createApp } from '../../server.ts';
import {
  bumpPolicyVersionLabel,
  estimateReadingMinutes,
  generateRobotsTxt,
  generateSitemapXml,
  parseEditorialTextToCmsDoc,
  sanitizeCmsDocument,
  validateRedirectRule,
} from '../../src/domain/cms-seo.ts';
import { generateTotpCode } from '../../src/lib/crypto-auth.ts';
import { InMemoryAuthStore } from '../../src/services/auth-store.ts';
import { CatalogStore } from '../../src/services/catalog-store.ts';

function startTestServer() {
  const authStore = new InMemoryAuthStore();
  const catalogStore = new CatalogStore();
  const app = createApp({ authStore, catalogStore });

  return new Promise<{
    baseUrl: string;
    close: () => Promise<void>;
  }>((resolve) => {
    const server = http.createServer(app);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      assert.ok(addr && typeof addr === 'object');
      resolve({
        baseUrl: `http://127.0.0.1:${addr.port}`,
        close: () =>
          new Promise((done) => {
            server.closeAllConnections?.();
            server.close(() => done());
          }),
      });
    });
  });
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

  return { token: bootJson.data.token, unverifiedToken: loginJson.data.token };
}

test('Stage 10 Domain: sanitizeCmsDocument strips dangerous HTML/schemes and parses structured editorial blocks', () => {
  const parsed = parseEditorialTextToCmsDoc(
    '## Brass Cleaning\n\nUse warm water <script>alert(1)</script> and tamarind.\n\n- Dry with cotton\n- Avoid javascript:void(0) lacquer\n\n> Keep lamps clean.',
  );

  assert.equal(parsed.blocks.length, 4);
  assert.equal(parsed.blocks[0].type, 'heading');
  assert.equal(parsed.blocks[1].type, 'paragraph');
  if (parsed.blocks[1].type === 'paragraph') {
    assert.equal(parsed.blocks[1].text.includes('<script>'), false);
    assert.equal(parsed.blocks[1].text.includes('tamarind'), true);
  }
  assert.equal(parsed.blocks[2].type, 'bulletList');
  if (parsed.blocks[2].type === 'bulletList') {
    assert.equal(parsed.blocks[2].items[1].includes('javascript:'), false);
  }
  assert.equal(parsed.blocks[3].type, 'quote');
  assert.equal(estimateReadingMinutes(parsed), 1);

  // Unknown block types dropped cleanly
  const filtered = sanitizeCmsDocument({
    blocks: [
      { type: 'rawHtml', html: '<img src=x onerror=alert(1)>' },
      { type: 'paragraph', text: 'Safe paragraph.' },
    ],
  });
  assert.equal(filtered.blocks.length, 1);
  assert.equal(filtered.blocks[0].type, 'paragraph');
  assert.equal(bumpPolicyVersionLabel('v1.0'), 'v1.1');
  assert.equal(bumpPolicyVersionLabel('v1.9'), 'v1.10');
});

test('Stage 10 Domain: validateRedirectRule blocks open redirects, protected routes, self-redirects, and multi-hop loops', () => {
  // Open redirect blocked
  assert.equal(
    validateRedirectRule({
      sourcePath: '/old-promo',
      targetPath: 'https://evil.example/phish',
      statusCode: 301,
      existingRules: [],
    }).valid,
    false,
  );

  // Protocol-relative redirect blocked
  assert.equal(
    validateRedirectRule({
      sourcePath: '/old-promo',
      targetPath: '//evil.example/phish',
      statusCode: 301,
      existingRules: [],
    }).valid,
    false,
  );

  // Protected /admin source path blocked
  assert.equal(
    validateRedirectRule({
      sourcePath: '/admin/orders',
      targetPath: '/shop',
      statusCode: 301,
      existingRules: [],
    }).valid,
    false,
  );

  // Self-redirect blocked
  assert.equal(
    validateRedirectRule({
      sourcePath: '/diya',
      targetPath: '/diya',
      statusCode: 301,
      existingRules: [],
    }).valid,
    false,
  );

  // Multi-hop loop (A -> B exists; B -> A blocked)
  assert.equal(
    validateRedirectRule({
      sourcePath: '/b',
      targetPath: '/a',
      statusCode: 301,
      existingRules: [{ sourcePath: '/a', targetPath: '/b', isActive: true }],
    }).valid,
    false,
  );

  // Valid internal redirect succeeds
  const ok = validateRedirectRule({
    sourcePath: '/legacy-mala/',
    targetPath: '/shop?category=rudraksha-mala',
    statusCode: 301,
    existingRules: [],
  });
  assert.equal(ok.valid, true);
  assert.equal(ok.sourcePath, '/legacy-mala');
  assert.equal(ok.targetPath, '/shop?category=rudraksha-mala');
});

test('Stage 10 Domain: XML Sitemap & Robots.txt escape entities and disallow private routes', () => {
  const xml = generateSitemapXml({
    baseUrl: 'https://chintamani.in/',
    productSlugs: [{ slug: 'hand-cast-sandhya-brass-diya', updatedAt: '2026-02-01T00:00:00Z' }],
    articleSlugs: [{ slug: 'caring-for-hand-cast-moradabad-brass', updatedAt: '2026-02-02T00:00:00Z' }],
    policySlugs: [{ slug: 'order-finality', updatedAt: '2026-01-01T00:00:00Z' }],
  });
  assert.match(xml, /<loc>https:\/\/chintamani\.in\/product\/hand-cast-sandhya-brass-diya<\/loc>/);
  assert.match(xml, /<loc>https:\/\/chintamani\.in\/journal\/caring-for-hand-cast-moradabad-brass<\/loc>/);
  assert.match(xml, /<loc>https:\/\/chintamani\.in\/policies\/order-finality<\/loc>/);
  assert.equal(xml.includes('/admin'), false);

  const robots = generateRobotsTxt('https://chintamani.in');
  assert.match(robots, /Disallow: \/admin/);
  assert.match(robots, /Disallow: \/api\//);
  assert.match(robots, /Sitemap: https:\/\/chintamani\.in\/sitemap\.xml/);
});

test('Stage 10 HTTP: Journal isolation, revision rollback, versioned policies, 301/302 redirect middleware, sitemap & admin MFA', async () => {
  const ctx = await startTestServer();
  try {
    const admin = await bootstrapAdminWithMfa(ctx.baseUrl);

    // 1. Public journal returns published articles only; draft returns 404
    const journalRes = await fetch(`${ctx.baseUrl}/api/v1/cms/journal`);
    assert.equal(journalRes.status, 200);
    const journalJson = (await journalRes.json()) as {
      data: { articles: Array<{ slug: string; status: string }> };
    };
    assert.ok(journalJson.data.articles.length >= 2);
    assert.equal(
      journalJson.data.articles.some((a) => a.slug === 'preparing-a-calm-griha-pravesh-altar'),
      false,
    );

    const draftFetchRes = await fetch(
      `${ctx.baseUrl}/api/v1/cms/journal/preparing-a-calm-griha-pravesh-altar`,
    );
    assert.equal(draftFetchRes.status, 404);

    // 2. /sitemap.xml excludes drafts & /admin, includes active products & published articles
    const sitemapRes = await fetch(`${ctx.baseUrl}/sitemap.xml`);
    assert.equal(sitemapRes.status, 200);
    assert.match(sitemapRes.headers.get('content-type') ?? '', /application\/xml/i);
    const sitemapBody = await sitemapRes.text();
    assert.equal(sitemapBody.includes('/product/hand-cast-sandhya-brass-diya'), true);
    assert.equal(sitemapBody.includes('/journal/caring-for-hand-cast-moradabad-brass'), true);
    assert.equal(sitemapBody.includes('preparing-a-calm-griha-pravesh-altar'), false);
    assert.equal(sitemapBody.includes('/admin'), false);

    // 3. /robots.txt disallows /admin and declares Sitemap
    const robotsRes = await fetch(`${ctx.baseUrl}/robots.txt`);
    assert.equal(robotsRes.status, 200);
    const robotsBody = await robotsRes.text();
    assert.match(robotsBody, /Disallow: \/admin/);
    assert.match(robotsBody, /Sitemap: .*\/sitemap\.xml/);

    // 4. Server-side HTTP 301 Redirect middleware executes seeded redirect
    const seededRedirRes = await fetch(`${ctx.baseUrl}/sandhya-diya`, { redirect: 'manual' });
    assert.equal(seededRedirRes.status, 301);
    assert.equal(
      seededRedirRes.headers.get('location'),
      '/product/hand-cast-sandhya-brass-diya',
    );
    await seededRedirRes.text();

    // 5. Unverified Admin MFA blocked from CMS & SEO routes
    const unverifiedRes = await fetch(`${ctx.baseUrl}/api/v1/admin/cms/articles`, {
      headers: {
        'X-Requested-With': 'CHINTAMANI-SPA',
        Authorization: `Bearer ${admin.unverifiedToken}`,
      },
    });
    assert.equal(unverifiedRes.status, 403);

    // 6. Owner Admin creates article (v1), updates (v2), and rolls back to v1 (v3)
    const createArtRes = await fetch(`${ctx.baseUrl}/api/v1/admin/cms/articles`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'CHINTAMANI-SPA',
        Authorization: `Bearer ${admin.token}`,
      },
      body: JSON.stringify({
        slug: 'monsoon-copper-kavach-care',
        title: 'Monsoon Copper Kavach Care',
        category: 'brass_care',
        status: 'published',
        excerpt: 'Keeping solid copper kavach surfaces clean during coastal monsoons.',
        contentDoc: {
          type: 'doc',
          version: 1,
          blocks: [
            { type: 'paragraph', text: 'Original v1 paragraph <script>evil()</script>.' },
          ],
        },
      }),
    });
    assert.equal(createArtRes.status, 201);
    const createdArt = (
      (await createArtRes.json()) as {
        data: { article: { id: string; currentRevisionNumber: number; contentDoc: { blocks: Array<{ text?: string }> } } };
      }
    ).data.article;
    assert.equal(createdArt.currentRevisionNumber, 1);
    assert.equal(createdArt.contentDoc.blocks[0].text?.includes('<script>'), false);

    const updateArtRes = await fetch(
      `${ctx.baseUrl}/api/v1/admin/cms/articles/${encodeURIComponent(createdArt.id)}`,
      {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'CHINTAMANI-SPA',
          Authorization: `Bearer ${admin.token}`,
        },
        body: JSON.stringify({
          title: 'Monsoon Copper Care — Revised Edition',
          contentDoc: {
            type: 'doc',
            version: 1,
            blocks: [{ type: 'paragraph', text: 'Edited v2 paragraph.' }],
          },
          changeSummary: 'Edited title and paragraph',
        }),
      },
    );
    assert.equal(updateArtRes.status, 200);

    const rollbackRes = await fetch(
      `${ctx.baseUrl}/api/v1/admin/cms/articles/${encodeURIComponent(createdArt.id)}/rollback`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'CHINTAMANI-SPA',
          Authorization: `Bearer ${admin.token}`,
        },
        body: JSON.stringify({
          targetRevisionNumber: 1,
          reason: 'Restore concise v1 copy',
        }),
      },
    );
    assert.equal(rollbackRes.status, 200);
    const rolledBack = (
      (await rollbackRes.json()) as {
        data: { article: { title: string; currentRevisionNumber: number } };
      }
    ).data.article;
    assert.equal(rolledBack.currentRevisionNumber, 3);
    assert.equal(rolledBack.title, 'Monsoon Copper Kavach Care');

    // 7. Policy version auto-bump (v1.0 -> v1.1) reflected publicly
    const updatePolRes = await fetch(`${ctx.baseUrl}/api/v1/admin/cms/policies/order-finality`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'CHINTAMANI-SPA',
        Authorization: `Bearer ${admin.token}`,
      },
      body: JSON.stringify({
        summary: 'Updated finality notice with 48-hour transit damage window.',
        contentDoc: {
          type: 'doc',
          version: 1,
          blocks: [{ type: 'paragraph', text: 'All orders are final once confirmed.' }],
        },
        reason: 'Clarified 48-hour photo window',
      }),
    });
    assert.equal(updatePolRes.status, 200);
    const updatedPol = (
      (await updatePolRes.json()) as { data: { policy: { versionLabel: string } } }
    ).data.policy;
    assert.equal(updatedPol.versionLabel, 'v1.1');

    // 8. Homepage ceiling rejects > 4 featured products
    const hpTooManyRes = await fetch(`${ctx.baseUrl}/api/v1/admin/cms/homepage`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'CHINTAMANI-SPA',
        Authorization: `Bearer ${admin.token}`,
      },
      body: JSON.stringify({
        featuredProductSlugs: ['a', 'b', 'c', 'd', 'e'],
      }),
    });
    assert.equal(hpTooManyRes.status, 400);

    // 9. Open redirect rejected (400), valid 302 redirect executes immediately
    const openRedirRes = await fetch(`${ctx.baseUrl}/api/v1/admin/seo/redirects`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'CHINTAMANI-SPA',
        Authorization: `Bearer ${admin.token}`,
      },
      body: JSON.stringify({
        sourcePath: '/phish-test',
        targetPath: 'https://evil.example',
        statusCode: 301,
        reason: 'Must be blocked',
      }),
    });
    assert.equal(openRedirRes.status, 400);

    const createRedirRes = await fetch(`${ctx.baseUrl}/api/v1/admin/seo/redirects`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'CHINTAMANI-SPA',
        Authorization: `Bearer ${admin.token}`,
      },
      body: JSON.stringify({
        sourcePath: '/diwali-diyas',
        targetPath: '/shop?category=brass-diya',
        statusCode: 302,
        reason: 'Seasonal campaign vanity route',
      }),
    });
    assert.equal(createRedirRes.status, 201);

    const live302Res = await fetch(`${ctx.baseUrl}/diwali-diyas`, { redirect: 'manual' });
    assert.equal(live302Res.status, 302);
    assert.equal(live302Res.headers.get('location'), '/shop?category=brass-diya');
    await live302Res.text();
  } finally {
    await ctx.close();
  }
});
