/**
 * Shared math & timing helpers mirroring the exact Oat & Ember reel choreography,
 * adapted to Chintamani's molten-brass casting narrative.
 */

export const clamp = (v: number, lo: number, hi: number): number =>
  Math.max(lo, Math.min(hi, v));

export const seg = (t: number, a: number, b: number): number =>
  b === a ? (t >= b ? 1 : 0) : clamp((t - a) / (b - a), 0, 1);

export const smooth = (t: number): number => t * t * (3 - 2 * t);

export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

export const eout = (t: number): number => 1 - Math.pow(1 - t, 3);

export const eio = (t: number): number =>
  t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;

export function knot(t: number, pairs: ReadonlyArray<readonly [number, number]>): number {
  if (t <= pairs[0][0]) return pairs[0][1];
  for (let i = 1; i < pairs.length; i++) {
    if (t <= pairs[i][0]) {
      const [t0, v0] = pairs[i - 1];
      const [t1, v1] = pairs[i];
      return lerp(v0, v1, (t - t0) / Math.max(1e-6, t1 - t0));
    }
  }
  return pairs[pairs.length - 1][1];
}

/** Deterministic seeded LCG (seed 7) so every load paints the exact same droplets. */
export function makeSeededRng(seed = 7): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
}

/** Splash ring radius knots (time in seconds -> share of half-diagonal) */
export const SPLASH_RING_KNOTS: ReadonlyArray<readonly [number, number]> = [
  [1.16, 0.157],
  [1.24, 0.383],
  [1.32, 0.436],
  [1.4, 0.523],
  [1.48, 0.575],
  [1.56, 0.784],
  [1.64, 0.871],
  [1.8, 1.08],
  [2.05, 1.4],
];

/** Reel time (3.94 -> 6.94) to stage progress (0 -> 1) knots */
export const REEL_TO_STAGE_KNOTS: ReadonlyArray<readonly [number, number]> = [
  [3.94, 0.0],
  [4.5, 0.08],
  [5.3, 0.38],
  [5.6, 0.54],
  [5.8, 0.68],
  [6.05, 0.8],
  [6.94, 1.0],
];

/** Circle reveal radius knots (reel time 8.30 -> 9.00 -> share of viewport width) */
export const CIRCLE_RADIUS_KNOTS: ReadonlyArray<readonly [number, number]> = [
  [8.3, 0],
  [8.38, 0.09],
  [8.5, 0.12],
  [8.62, 0.2],
  [8.74, 0.32],
  [8.86, 0.45],
];

/**
 * Draw the glossy 4-band liquid metal look (molten antique brass) along an open or closed ribbon.
 */
export function drawGlossyBrassRibbon(
  ctx: CanvasRenderingContext2D,
  points: ReadonlyArray<{ x: number; y: number; nx: number; ny: number; w: number }>,
  closed: boolean,
  maxWidth: number,
  alpha: number,
): void {
  if (points.length < 2 || alpha <= 0.004) return;
  const bands: ReadonlyArray<{ scale: number; shift: number; color: string; shadow?: boolean }> = [
    { scale: 1.0, shift: 0.0, color: '#6E4618', shadow: true },
    { scale: 0.86, shift: -0.03, color: '#B88435' },
    { scale: 0.5, shift: -0.1, color: '#E3B662' },
    { scale: 0.14, shift: -0.24, color: 'rgba(255, 244, 214, 0.94)' },
  ];

  ctx.save();
  ctx.globalAlpha = clamp(alpha, 0, 1);

  for (const band of bands) {
    ctx.save();
    if (band.shadow) {
      ctx.shadowColor = 'rgba(0, 0, 0, 0.38)';
      ctx.shadowBlur = Math.max(2, 0.35 * maxWidth);
    }
    ctx.fillStyle = band.color;
    ctx.beginPath();

    // Outer edge forward
    for (let i = 0; i < points.length; i++) {
      const p = points[i];
      const d = p.w * (0.5 * band.scale + band.shift);
      const px = p.x + p.nx * d;
      const py = p.y + p.ny * d;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    if (closed) ctx.closePath();

    // Inner edge backward
    const startIdx = closed ? 0 : points.length - 1;
    if (closed) {
      for (let i = 0; i < points.length; i++) {
        const p = points[i];
        const d = p.w * (-0.5 * band.scale + band.shift);
        const px = p.x + p.nx * d;
        const py = p.y + p.ny * d;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill('evenodd');
    } else {
      for (let i = startIdx; i >= 0; i--) {
        const p = points[i];
        const d = p.w * (-0.5 * band.scale + band.shift);
        ctx.lineTo(p.x + p.nx * d, p.y + p.ny * d);
      }
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  ctx.restore();
}

export function drawBrassBlob(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  angle: number,
  alpha = 1,
): void {
  if (size <= 0.4 || alpha <= 0.01) return;
  ctx.save();
  ctx.globalAlpha = clamp(alpha, 0, 1);
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.fillStyle = '#C6903C';
  ctx.beginPath();
  ctx.ellipse(0, 0, size * 1.35, size, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255, 244, 214, 0.88)';
  ctx.beginPath();
  ctx.arc(-0.3 * size, -0.32 * size, 0.28 * size, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}
