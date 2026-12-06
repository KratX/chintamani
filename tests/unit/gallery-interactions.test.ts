import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  computeMacroLensPosition,
  computeMagneticOffset,
  computeShippingProgress,
  filterCommandEntries,
  FREE_SHIPPING_THRESHOLD_MINOR,
  tokenizeFormattedNumber,
  type CommandSearchEntry,
} from '../../src/lib/gallery-interactions.ts';

describe('gallery-interactions pure logic', () => {
  it('computes free shipping progress accurately across boundary values', () => {
    const empty = computeShippingProgress(0);
    assert.equal(empty.percent, 0);
    assert.equal(empty.remainingMinor, FREE_SHIPPING_THRESHOLD_MINOR);
    assert.equal(empty.unlocked, false);

    const halfway = computeShippingProgress(75000, 150000);
    assert.equal(halfway.percent, 50);
    assert.equal(halfway.remainingMinor, 75000);
    assert.equal(halfway.unlocked, false);

    const unlocked = computeShippingProgress(220000, 149900);
    assert.equal(unlocked.percent, 100);
    assert.equal(unlocked.remainingMinor, 0);
    assert.equal(unlocked.unlocked, true);

    const negative = computeShippingProgress(-5000, 149900);
    assert.equal(negative.currentMinor, 0);
    assert.equal(negative.percent, 0);
  });

  it('ranks exact and prefix matches higher in CommandSearchPalette filtering', () => {
    const entries: CommandSearchEntry[] = [
      {
        id: 'journal-brass',
        group: 'Journal',
        title: 'Care for Sand-Cast Brass',
        subtitle: 'Foundry notes',
        path: '/journal/care-for-brass',
        keywords: 'brass patina diya',
      },
      {
        id: 'obj-diya',
        group: 'Objects',
        title: 'Sandhya Heavy Brass Diya',
        subtitle: 'Moradabad Brass',
        path: '/product/sandhya-heavy-brass-diya',
        keywords: 'diya brass lamp',
        priceMinor: 185000,
      },
      {
        id: 'obj-mala',
        group: 'Objects',
        title: 'Panchmukhi Rudraksha Japa Mala',
        subtitle: 'Nepal Rudraksha',
        path: '/product/panchmukhi-rudraksha-japa-mala',
        keywords: 'rudraksha mala beads',
        priceMinor: 245000,
      },
    ];

    assert.equal(filterCommandEntries(entries, '').length, 3);

    const brassMatches = filterCommandEntries(entries, 'brass');
    assert.equal(brassMatches.length, 2);
    assert.equal(brassMatches[0].id, 'obj-diya');

    const multiToken = filterCommandEntries(entries, 'nepal mala');
    assert.equal(multiToken.length, 1);
    assert.equal(multiToken[0].id, 'obj-mala');

    assert.equal(filterCommandEntries(entries, 'nonexistent-xyz').length, 0);
  });

  it('clamps MacroZoomLens coordinates inside container bounds', () => {
    const rect = { left: 100, top: 200, width: 400, height: 300 };

    const center = computeMacroLensPosition(300, 350, rect, 80);
    assert.equal(center.xPercent, 50);
    assert.equal(center.yPercent, 50);
    assert.equal(center.lensX, 200);
    assert.equal(center.lensY, 150);

    const outOfBounds = computeMacroLensPosition(0, 9999, rect, 80);
    assert.equal(outOfBounds.xPercent, 0);
    assert.equal(outOfBounds.yPercent, 100);
    assert.equal(outOfBounds.lensX, 40);
    assert.equal(outOfBounds.lensY, 260);
  });

  it('caps MagneticButton pointer pull to maxPullPx', () => {
    const rect = { left: 100, top: 100, width: 200, height: 50 };

    const center = computeMagneticOffset(200, 125, rect, 6);
    assert.deepEqual(center, { x: 0, y: 0 });

    const farRightBottom = computeMagneticOffset(900, 900, rect, 5);
    assert.deepEqual(farRightBottom, { x: 5, y: 5 });

    const farLeftTop = computeMagneticOffset(-50, -50, rect, 5);
    assert.deepEqual(farLeftTop, { x: -5, y: -5 });
  });

  it('tokenizes formatted INR strings into digits and non-digit symbols', () => {
    const tokens = tokenizeFormattedNumber('₹1,850');
    assert.equal(tokens.length, 6);
    assert.equal(tokens[0].char, '₹');
    assert.equal(tokens[0].isDigit, false);
    assert.equal(tokens[1].char, '1');
    assert.equal(tokens[1].isDigit, true);
    assert.equal(tokens[2].char, ',');
    assert.equal(tokens[2].isDigit, false);
    assert.equal(tokens[5].char, '0');
    assert.equal(tokens[5].isDigit, true);
  });
});
