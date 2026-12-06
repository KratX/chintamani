export interface CommandSearchEntry {
  id: string;
  group: 'Objects' | 'Collections' | 'Journal' | 'Policies';
  title: string;
  subtitle: string;
  path: string;
  keywords: string;
  priceMinor?: number;
  image?: string;
}

export interface ShippingProgressState {
  thresholdMinor: number;
  currentMinor: number;
  remainingMinor: number;
  percent: number;
  unlocked: boolean;
}

export interface MacroLensCoords {
  xPercent: number;
  yPercent: number;
  lensX: number;
  lensY: number;
}

export interface MagneticOffset {
  x: number;
  y: number;
}

export const FREE_SHIPPING_THRESHOLD_MINOR = 149900;

/**
 * Computes free shipping bar progress and remaining INR paise safely.
 */
export function computeShippingProgress(
  subtotalMinor: number,
  thresholdMinor: number = FREE_SHIPPING_THRESHOLD_MINOR,
): ShippingProgressState {
  const safeThreshold = Math.max(1, thresholdMinor);
  const safeSubtotal = Math.max(0, subtotalMinor);
  const remainingMinor = Math.max(0, safeThreshold - safeSubtotal);
  const percent = Math.min(100, Math.round((safeSubtotal / safeThreshold) * 100));
  return {
    thresholdMinor: safeThreshold,
    currentMinor: safeSubtotal,
    remainingMinor,
    percent,
    unlocked: safeSubtotal >= safeThreshold,
  };
}

/**
 * Ranks and filters Command Palette entries across objects, collections, journal, and policies.
 */
export function filterCommandEntries(
  entries: readonly CommandSearchEntry[],
  rawQuery: string,
): CommandSearchEntry[] {
  const q = rawQuery.trim().toLowerCase();
  if (!q) {
    return [...entries];
  }

  const tokens = q.split(/\s+/).filter(Boolean);
  const scored: Array<{ entry: CommandSearchEntry; score: number }> = [];

  for (const entry of entries) {
    const titleLower = entry.title.toLowerCase();
    const subtitleLower = entry.subtitle.toLowerCase();
    const keywordsLower = entry.keywords.toLowerCase();
    const haystack = `${titleLower} ${subtitleLower} ${keywordsLower} ${entry.group.toLowerCase()}`;

    const allMatch = tokens.every((token) => haystack.includes(token));
    if (!allMatch) continue;

    let score = 10;
    if (titleLower === q) score += 100;
    else if (titleLower.startsWith(q)) score += 60;
    else if (titleLower.includes(q)) score += 35;

    if (entry.group === 'Objects') score += 12;
    if (subtitleLower.includes(q)) score += 10;

    scored.push({ entry, score });
  }

  scored.sort((a, b) => b.score - a.score || a.entry.title.localeCompare(b.entry.title));
  return scored.map((item) => item.entry);
}

/**
 * Clamps cursor coordinates inside an image container for the Macro Zoom Lens.
 */
export function computeMacroLensPosition(
  clientX: number,
  clientY: number,
  rect: { left: number; top: number; width: number; height: number },
  lensRadiusPx: number = 88,
): MacroLensCoords {
  const width = Math.max(1, rect.width);
  const height = Math.max(1, rect.height);
  const rawX = Math.min(width, Math.max(0, clientX - rect.left));
  const rawY = Math.min(height, Math.max(0, clientY - rect.top));

  const xPercent = Math.round((rawX / width) * 1000) / 10;
  const yPercent = Math.round((rawY / height) * 1000) / 10;

  const clampedX = Math.min(Math.max(lensRadiusPx * 0.5, rawX), Math.max(lensRadiusPx * 0.5, width - lensRadiusPx * 0.5));
  const clampedY = Math.min(Math.max(lensRadiusPx * 0.5, rawY), Math.max(lensRadiusPx * 0.5, height - lensRadiusPx * 0.5));

  return {
    xPercent,
    yPercent,
    lensX: Math.round(clampedX),
    lensY: Math.round(clampedY),
  };
}

/**
 * Computes damped magnetic pull offset capped to maxPullPx for tactile CTAs.
 */
export function computeMagneticOffset(
  clientX: number,
  clientY: number,
  rect: { left: number; top: number; width: number; height: number },
  maxPullPx: number = 6,
): MagneticOffset {
  const cx = rect.left + rect.width / 2;
  const cy = rect.top + rect.height / 2;
  const nx = Math.max(-1, Math.min(1, (clientX - cx) / Math.max(1, rect.width / 2)));
  const ny = Math.max(-1, Math.min(1, (clientY - cy) / Math.max(1, rect.height / 2)));
  return {
    x: Math.round(nx * maxPullPx * 10) / 10,
    y: Math.round(ny * maxPullPx * 10) / 10,
  };
}

/**
 * Splits a formatted INR string into renderable digit/symbol tokens for SlidingNumber.
 */
export function tokenizeFormattedNumber(formatted: string): Array<{ char: string; isDigit: boolean; index: number }> {
  return Array.from(formatted).map((char, index) => ({
    char,
    isDigit: char >= '0' && char <= '9',
    index,
  }));
}
