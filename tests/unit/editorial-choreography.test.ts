import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clamp01,
  computeActiveCompositionRow,
  computeCardParallaxOffset,
  computeHorizontalTrackOffset,
  computeRevealCaptionOpacity,
  computeRevealHeadlineOpacity,
  computeScrollProgress,
  computeScrollTargetForCard,
  computeStageProgress,
  computeWordmarkFontSize,
  filterAndSortShopProducts,
  getLookbookPlateLayout,
  selectShowcaseEditions,
  splitWordsWithDelays,
} from '../../src/lib/editorial-choreography.ts';

test('clamp01 bounds finite and non-finite inputs to [0, 1]', () => {
  assert.equal(clamp01(-0.5), 0);
  assert.equal(clamp01(0), 0);
  assert.equal(clamp01(0.42), 0.42);
  assert.equal(clamp01(1.8), 1);
  assert.equal(clamp01(Number.NaN), 0);
});

test('computeStageProgress maps pinned stage scroll geometry linearly to [0, 1]', () => {
  // 300svh stage at 900px viewport -> 2700px tall, 1800px travel
  assert.equal(computeStageProgress(200, 2700, 900), 0);
  assert.equal(computeStageProgress(0, 2700, 900), 0);
  assert.equal(computeStageProgress(-900, 2700, 900), 0.5);
  assert.equal(computeStageProgress(-1800, 2700, 900), 1);
  assert.equal(computeStageProgress(-2400, 2700, 900), 1);
});

test('computeScrollProgress computes overall page progress for pink hairline rail', () => {
  assert.equal(computeScrollProgress(0, 5000, 1000), 0);
  assert.equal(computeScrollProgress(2000, 5000, 1000), 0.5);
  assert.equal(computeScrollProgress(4000, 5000, 1000), 1);
  assert.equal(computeScrollProgress(100, 800, 1000), 0);
});

test('computeActiveCompositionRow lights four rows cumulatively via floor(p * 4)', () => {
  assert.equal(computeActiveCompositionRow(0, 4), 0);
  assert.equal(computeActiveCompositionRow(0.24, 4), 0);
  assert.equal(computeActiveCompositionRow(0.25, 4), 1);
  assert.equal(computeActiveCompositionRow(0.5, 4), 2);
  assert.equal(computeActiveCompositionRow(0.75, 4), 3);
  assert.equal(computeActiveCompositionRow(1, 4), 3);
});

test('computeWordmarkFontSize produces exact character-count Cormorant Garamond sizing expression', () => {
  assert.equal(
    computeWordmarkFontSize(10),
    'min(clamp(3.5rem, 34vw, 20rem), calc(88vw / (10 * 0.55)))',
  );
  assert.equal(
    computeWordmarkFontSize(5),
    'min(clamp(3.5rem, 34vw, 20rem), calc(88vw / (5 * 0.55)))',
  );
});

test('Stage 2 caption remains hidden until 45% reveal and headline fades out near completion', () => {
  assert.equal(computeRevealCaptionOpacity(0), 0);
  assert.equal(computeRevealCaptionOpacity(0.45), 0);
  assert.ok(computeRevealCaptionOpacity(0.6) > 0.5);
  assert.equal(computeRevealCaptionOpacity(0.9), 1);

  assert.equal(computeRevealHeadlineOpacity(0.3), 1);
  assert.ok(computeRevealHeadlineOpacity(0.8) < 0.5);
  assert.equal(computeRevealHeadlineOpacity(0.96), 0);
});

test('splitWordsWithDelays assigns exact 38ms incremental stagger per word', () => {
  const tokens = splitWordsWithDelays('Cast in solid brass', 40, 38);
  assert.equal(tokens.length, 4);
  assert.deepEqual(
    tokens.map((t) => [t.word, t.delayMs]),
    [
      ['Cast', 40],
      ['in', 78],
      ['solid', 116],
      ['brass', 154],
    ],
  );
});

test('computeHorizontalTrackOffset maps runway progress cleanly and clamps zero overflow', () => {
  assert.equal(computeHorizontalTrackOffset(0, 2600, 1440), 0);
  assert.equal(computeHorizontalTrackOffset(0.5, 2600, 1440), -580);
  assert.equal(computeHorizontalTrackOffset(1, 2600, 1440), -1160);
  assert.equal(computeHorizontalTrackOffset(0.7, 1200, 1440), 0);
});

test('computeCardParallaxOffset returns signed clamped depth offsets across runway cards', () => {
  assert.equal(computeCardParallaxOffset(0, 4, 0), 0);
  assert.equal(computeCardParallaxOffset(1, 4, 0), 1);
  assert.equal(computeCardParallaxOffset(3, 4, 0), 1.5);
  assert.equal(computeCardParallaxOffset(2, 4, 1), -1);
  assert.equal(computeCardParallaxOffset(0, 1, 0.5), 0);
});

test('computeScrollTargetForCard maps card index to exact vertical scrollY inside sticky runway', () => {
  assert.equal(computeScrollTargetForCard(2000, 3000, 1000, 0, 5), 2000);
  assert.equal(computeScrollTargetForCard(2000, 3000, 1000, 2, 5), 3000);
  assert.equal(computeScrollTargetForCard(2000, 3000, 1000, 4, 5), 4000);
});

test('selectShowcaseEditions prioritizes spotlight editions and guarantees strictly unique images', () => {
  const sample = [
    { id: '1', slug: 'alpha-item', categorySlug: 'brass-diya', image: '/a.jpg' },
    { id: '2', slug: 'fluted-hammered-antique-brass-urli', categorySlug: 'puja-thali-set', image: '/urli.jpg' },
    { id: '3', slug: 'mysore-sandalwood-108-japa-mala', categorySlug: 'rudraksha-mala', image: '/mala.jpg' },
    { id: '4', slug: 'dup-diya', categorySlug: 'brass-diya', image: '/a.jpg' },
    { id: '5', slug: 'beta-diya', categorySlug: 'brass-diya', image: '/b.jpg' },
    { id: '6', slug: 'gamma-diya', categorySlug: 'brass-diya', image: '/c.jpg' },
    { id: '7', slug: 'delta-amulet', categorySlug: 'hindu-amulet', image: '/d.jpg' },
    { id: '8', slug: 'epsilon-thali', categorySlug: 'puja-thali-set', image: '/e.jpg' },
    { id: '9', slug: 'zeta-diya', categorySlug: 'brass-diya', image: '/f.jpg' },
  ];

  const all = selectShowcaseEditions(sample, 'all', 8, 6);
  assert.equal(all.length, 8);
  assert.equal(all[0].slug, 'fluted-hammered-antique-brass-urli');
  assert.equal(all[1].slug, 'mysore-sandalwood-108-japa-mala');
  assert.equal(new Set(all.map((p) => p.image)).size, 8);

  const brassOnly = selectShowcaseEditions(sample, 'brass-diya', 8, 6);
  assert.equal(brassOnly.length, 4);
  assert.equal(new Set(brassOnly.map((p) => p.image)).size, 4);
});

test('filterAndSortShopProducts filters by category, query, stock and sorts by price or gram weight', () => {
  const items = [
    {
      id: 'p1',
      slug: 'copper-kalash',
      title: 'Hammered Pure Copper Kalash',
      subtitle: 'Dimple-hammered ritual water vessel',
      categorySlug: 'puja-thali-set',
      categoryName: 'Puja Thali Set',
      materialSummary: 'Pure unlacquered copper',
      occasionTags: ['Daily Puja'],
      variants: [{ mrpMinor: 169900, weightGrams: 310, stockState: 'in_stock' }],
    },
    {
      id: 'p2',
      slug: 'heavy-brass-urli',
      title: 'Fluted Antique Brass Urli',
      subtitle: 'Hand-beaten solid brass water basin',
      categorySlug: 'puja-thali-set',
      categoryName: 'Puja Thali Set',
      materialSummary: 'Moradabad sand-cast brass',
      occasionTags: ['Griha Pravesh'],
      variants: [{ mrpMinor: 399900, weightGrams: 1180, stockState: 'backorderable' }],
    },
    {
      id: 'p3',
      slug: 'sandhya-diya',
      title: 'Cast Solid Brass Sandhya Diya',
      subtitle: 'Heavy-base hammered oil lamp',
      categorySlug: 'brass-diya',
      categoryName: 'Brass Diya',
      materialSummary: 'Solid unlacquered brass',
      occasionTags: ['Daily Sandhya'],
      variants: [{ mrpMinor: 129000, weightGrams: 420, stockState: 'in_stock' }],
    },
  ];

  assert.equal(
    filterAndSortShopProducts(items, {
      category: 'puja-thali-set',
      searchQuery: '',
      inStockOnly: false,
      sortBy: 'featured',
    }).length,
    2,
  );

  assert.deepEqual(
    filterAndSortShopProducts(items, {
      category: 'all',
      searchQuery: '',
      inStockOnly: true,
      sortBy: 'price_asc',
    }).map((p) => p.slug),
    ['sandhya-diya', 'copper-kalash'],
  );

  assert.deepEqual(
    filterAndSortShopProducts(items, {
      category: 'all',
      searchQuery: 'brass',
      inStockOnly: false,
      sortBy: 'weight_desc',
    }).map((p) => p.slug),
    ['heavy-brass-urli', 'sandhya-diya'],
  );
});

test('getLookbookPlateLayout produces balanced 12-col editorial magazine cadence and 4-col compact wall', () => {
  const editorialCycle = Array.from({ length: 7 }, (_, i) => getLookbookPlateLayout(i, 'editorial'));
  assert.equal(editorialCycle[0].colSpanClass.includes('lg:col-span-7'), true);
  assert.equal(editorialCycle[0].isFeatured, true);
  assert.equal(editorialCycle[1].colSpanClass.includes('lg:col-span-5'), true);
  assert.equal(editorialCycle[2].colSpanClass.includes('lg:col-span-4'), true);
  assert.equal(editorialCycle[3].colSpanClass.includes('lg:col-span-4'), true);
  assert.equal(editorialCycle[4].colSpanClass.includes('lg:col-span-4'), true);
  assert.equal(editorialCycle[5].colSpanClass.includes('lg:col-span-5'), true);
  assert.equal(editorialCycle[6].colSpanClass.includes('lg:col-span-7'), true);
  assert.equal(editorialCycle[6].isFeatured, true);

  // Repeating cycle wraps cleanly at index 7
  assert.deepEqual(getLookbookPlateLayout(7, 'editorial'), editorialCycle[0]);

  const compact = getLookbookPlateLayout(0, 'compact');
  assert.equal(compact.colSpanClass.includes('lg:col-span-3'), true);
  assert.equal(compact.isFeatured, false);
});


