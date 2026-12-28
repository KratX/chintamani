import assert from 'node:assert/strict';
import test from 'node:test';
import { EXPANDED_CATALOG_SEEDS } from '../../src/data/expanded-catalog-items.ts';
import { CatalogStore } from '../../src/services/catalog-store.ts';

test('Expanded catalog adds exactly 60 valid non-duplicate items for 64 active public products', () => {
  assert.equal(EXPANDED_CATALOG_SEEDS.length, 60);

  const store = new CatalogStore();
  const publicCategories = store.listPublicCategories();
  assert.equal(publicCategories.length, 4);

  const publicProducts = store.searchPublicProducts({});
  assert.equal(publicProducts.length, 64);

  // Verify 16 balanced items in every active category (1 foundational + 15 expanded)
  for (const cat of publicCategories) {
    const inCat = store.searchPublicProducts({ categorySlug: cat.slug });
    assert.equal(
      inCat.length,
      16,
      `Expected 16 active products in category ${cat.slug}, got ${inCat.length}`,
    );
  }

  // Verify strict uniqueness across IDs, slugs, imageKeys, variant IDs, sellableUnitIds, and SKUs
  const productIds = new Set<string>();
  const productSlugs = new Set<string>();
  const imageKeys = new Set<string>();
  const variantIds = new Set<string>();
  const sellableUnitIds = new Set<string>();
  const skus = new Set<string>();

  for (const prod of publicProducts) {
    assert.ok(!productIds.has(prod.id), `Duplicate product id: ${prod.id}`);
    assert.ok(!productSlugs.has(prod.slug), `Duplicate product slug: ${prod.slug}`);
    assert.ok(!imageKeys.has(prod.imageKey), `Duplicate imageKey across products: ${prod.imageKey} on ${prod.id}`);
    productIds.add(prod.id);
    productSlugs.add(prod.slug);
    imageKeys.add(prod.imageKey);

    assert.ok(prod.title.trim().length > 3, `Invalid title on ${prod.id}`);
    assert.ok(prod.imageKey.trim().length > 0, `Missing imageKey on ${prod.id}`);
    assert.ok(prod.imageAlt.trim().length > 5, `Missing imageAlt on ${prod.id}`);
    assert.ok(prod.weightGrams > 0, `Invalid weightGrams on ${prod.id}`);
    assert.ok(prod.hsnCode.trim().length >= 6, `Invalid hsnCode on ${prod.id}`);
    assert.ok(prod.variants.length >= 1, `No variants on ${prod.id}`);

    for (const variant of prod.variants) {
      assert.ok(!variantIds.has(variant.id), `Duplicate variant id: ${variant.id}`);
      assert.ok(
        !sellableUnitIds.has(variant.sellableUnitId),
        `Duplicate sellableUnitId: ${variant.sellableUnitId}`,
      );
      assert.ok(!skus.has(variant.sku), `Duplicate SKU: ${variant.sku}`);
      variantIds.add(variant.id);
      sellableUnitIds.add(variant.sellableUnitId);
      skus.add(variant.sku);

      assert.ok(
        Number.isInteger(variant.mrpMinor) && variant.mrpMinor >= 50000,
        `Invalid mrpMinor on ${variant.sku}`,
      );
    }
  }

  assert.equal(imageKeys.size, 64, 'Every one of the 64 active products must have its own distinct imageKey');

  // Verify newly added hero elephant diya and existing items are searchable by name/craft keywords
  const elephantMatches = store.searchPublicProducts({ query: 'Elephant' });
  assert.ok(elephantMatches.some((p) => p.slug === 'royal-brass-elephant-diya'));

  const urliMatches = store.searchPublicProducts({ query: 'Urli' });
  assert.ok(urliMatches.some((p) => p.slug === 'fluted-hammered-antique-brass-urli'));

  const kalashMatches = store.searchPublicProducts({ query: 'Kalash' });
  assert.ok(kalashMatches.some((p) => p.slug === 'hand-hammered-pure-copper-kalash-achamani'));

  const bellMatches = store.searchPublicProducts({ query: 'Ghanti' });
  assert.ok(bellMatches.some((p) => p.slug === 'cast-brass-lotus-finial-temple-ghanti'));

  // Draft item remains strictly hidden from public catalog
  assert.equal(store.getPublicProductBySlug('hand-carved-teak-mandir-arch'), null);
});
