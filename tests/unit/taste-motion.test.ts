import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clampProgress,
  computeChapterScrollState,
  computeWordHighlightCount,
} from '../../src/lib/taste-motion.ts';

test('clampProgress constrains non-finite and out-of-range inputs', () => {
  assert.equal(clampProgress(-0.5), 0);
  assert.equal(clampProgress(1.8), 1);
  assert.equal(clampProgress(Number.NaN), 0);
  assert.equal(clampProgress(0.42), 0.42);
});

test('computeChapterScrollState advances cleanly across 4 chapters', () => {
  // Wrapper is 3600px tall in a 900px viewport -> 2700px travel
  const start = computeChapterScrollState(120, 3600, 900, 4);
  assert.equal(start.activeIndex, 0);
  assert.equal(start.overallProgress, 0);

  const second = computeChapterScrollState(-750, 3600, 900, 4);
  assert.equal(second.activeIndex, 1);

  const third = computeChapterScrollState(-1500, 3600, 900, 4);
  assert.equal(third.activeIndex, 2);

  const end = computeChapterScrollState(-2700, 3600, 900, 4);
  assert.equal(end.activeIndex, 3);
  assert.equal(end.overallProgress, 1);
});

test('computeWordHighlightCount keeps opening words legible and completes at end of scroll', () => {
  const words = 28;
  const early = computeWordHighlightCount(900, 900, 900, words);
  assert.equal(early, 4);

  const mid = computeWordHighlightCount(300, 900, 900, words);
  assert.ok(mid > 10 && mid < words);

  const done = computeWordHighlightCount(-200, 900, 900, words);
  assert.equal(done, words);
});
