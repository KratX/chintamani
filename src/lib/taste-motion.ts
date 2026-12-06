/**
 * Pure scroll-progress calculation utilities for Taste-Skill 2.5 moments:
 * - Photo Chapters (scrubbed sticky photograph sequence)
 * - Word Highlight (statement illuminating word-by-word on scroll)
 */

export interface ChapterScrollState {
  activeIndex: number;
  chapterProgress: number;
  overallProgress: number;
}

export function clampProgress(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(1, value));
}

/**
 * Given a sticky wrapper's top offset relative to viewport, its scrollable travel distance
 * (`rect.height - viewportHeight`), and the total chapter count, returns the active chapter index
 * and local progress within the active chapter transition.
 */
export function computeChapterScrollState(
  wrapperTopPx: number,
  wrapperHeightPx: number,
  viewportHeightPx: number,
  chapterCount: number,
): ChapterScrollState {
  const safeCount = Math.max(1, Math.floor(chapterCount));
  const travelPx = Math.max(1, wrapperHeightPx - viewportHeightPx);
  const overallProgress = clampProgress(-wrapperTopPx / travelPx);

  if (safeCount === 1) {
    return { activeIndex: 0, chapterProgress: overallProgress, overallProgress };
  }

  const scaled = overallProgress * safeCount;
  const activeIndex = Math.min(safeCount - 1, Math.floor(scaled));
  const chapterProgress = clampProgress(scaled - activeIndex);

  return {
    activeIndex,
    chapterProgress,
    overallProgress,
  };
}

/**
 * Computes how many words should be illuminated inside a Word Highlight statement section
 * as it passes through the reading band of the viewport.
 */
export function computeWordHighlightCount(
  sectionTopPx: number,
  sectionHeightPx: number,
  viewportHeightPx: number,
  totalWords: number,
): number {
  const safeTotal = Math.max(0, Math.floor(totalWords));
  if (safeTotal === 0) return 0;

  // Start illuminating as soon as section enters lower 82% of viewport; finish by 22% from top
  const startY = viewportHeightPx * 0.82;
  const endY = Math.min(viewportHeightPx * 0.22, -(sectionHeightPx * 0.15));
  const span = Math.max(1, startY - endY);
  const progress = clampProgress((startY - sectionTopPx) / span);

  // Keep at least the first phrase legible so the section never looks dimmed-out on arrival
  const minVisible = Math.min(safeTotal, 4);
  return Math.max(minVisible, Math.round(progress * safeTotal));
}
