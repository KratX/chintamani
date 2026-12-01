import test from 'node:test';
import assert from 'node:assert/strict';
import { formatInrMinor, parseAppRoute } from '../../src/lib/format-inr.ts';
import { ADMIN_MODULES, ADMIN_MODULE_GROUPS, findAdminModule } from '../../src/data/admin-modules.ts';

test('formatInrMinor formats integer paise using Indian lakh/crore grouping', () => {
  assert.equal(formatInrMinor(0), '₹0');
  assert.equal(formatInrMinor(4900), '₹49');
  assert.equal(formatInrMinor(149900), '₹1,499');
  assert.equal(formatInrMinor(12499900), '₹1,24,999');
  assert.equal(formatInrMinor(249950), '₹2,499.50');
  assert.equal(formatInrMinor(-25000), '-₹250');
  assert.equal(formatInrMinor(10000, { alwaysShowPaise: true }), '₹100.00');
});

test('formatInrMinor rejects non-integer floats to prevent floating-point money bugs', () => {
  assert.throws(() => formatInrMinor(1499.5), /Expected integer paise value/);
});

test('parseAppRoute resolves Storefront, Collections, Track, PDP, Admin Console, Downloads, and 404 routes cleanly', () => {
  assert.deepEqual(parseAppRoute('/'), { view: 'storefront-home' });
  assert.deepEqual(parseAppRoute('/shop', '?category=brass-diya'), {
    view: 'storefront-shop',
    category: 'brass-diya',
  });
  assert.deepEqual(parseAppRoute('/collections/daily-sandhya-essentials'), {
    view: 'storefront-collection',
    slug: 'daily-sandhya-essentials',
  });
  assert.deepEqual(parseAppRoute('/product/cast-solid-brass-sandhya-diya'), {
    view: 'storefront-product',
    slug: 'cast-solid-brass-sandhya-diya',
  });
  assert.deepEqual(parseAppRoute('/track'), { view: 'storefront-track' });
  assert.deepEqual(parseAppRoute('/track', '?order=CHM-2026-0001'), {
    view: 'storefront-track',
    orderNumber: 'CHM-2026-0001',
  });
  assert.deepEqual(parseAppRoute('/admin'), { view: 'admin', moduleSlug: 'overview' });
  assert.deepEqual(parseAppRoute('/admin/cod-rto'), { view: 'admin', moduleSlug: 'cod-rto' });
  assert.deepEqual(parseAppRoute('/downloads'), { view: 'downloads' });
  assert.deepEqual(parseAppRoute('/unknown-path'), { view: 'not-found', path: '/unknown-path' });
});

test('ADMIN_MODULES exposes all 20 Blueprint v3.3 modules with unique slugs and valid groups', () => {
  assert.equal(ADMIN_MODULES.length, 20);

  const uniqueSlugs = new Set(ADMIN_MODULES.map((m) => m.slug));
  assert.equal(uniqueSlugs.size, 20);

  const allowedGroups = new Set(ADMIN_MODULE_GROUPS);
  for (const mod of ADMIN_MODULES) {
    assert.ok(allowedGroups.has(mod.group), `Unexpected group: ${mod.group}`);
    assert.ok(mod.keyInvariants.length >= 3, `Expected >= 3 invariants for ${mod.slug}`);
  }

  assert.equal(findAdminModule('inventory').slug, 'inventory');
  assert.equal(findAdminModule('nonexistent-slug').slug, 'overview');
});
