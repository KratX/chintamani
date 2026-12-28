/**
 * Exact cubic-bezier solver, interruptible channel tween queue, and browser alpha
 * cutout cleaner (corner flood-fill + 2px erode + 1px feather + tight auto-crop)
 * for Chintamani's four-scene pinned-object story.
 */

export type BezierCurve = (x: number) => number;

export function cubicBezier(x1: number, y1: number, x2: number, y2: number): BezierCurve {
  const cx = 3 * x1;
  const bx = 3 * (x2 - x1) - cx;
  const ax = 1 - cx - bx;
  const cy = 3 * y1;
  const by = 3 * (y2 - y1) - cy;
  const ay = 1 - cy - by;

  const sampleX = (t: number) => ((ax * t + bx) * t + cx) * t;
  const sampleY = (t: number) => ((ay * t + by) * t + cy) * t;
  const sampleDX = (t: number) => (3 * ax * t + 2 * bx) * t + cx;

  return (x: number) => {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    let t = x;
    for (let i = 0; i < 6; i++) {
      const err = sampleX(t) - x;
      const dx = sampleDX(t);
      if (Math.abs(err) < 1e-5) return sampleY(t);
      if (Math.abs(dx) < 1e-6) break;
      t -= err / dx;
    }
    let lo = 0;
    let hi = 1;
    t = x;
    for (let i = 0; i < 12; i++) {
      const v = sampleX(t);
      if (v < x) lo = t;
      else hi = t;
      t = (lo + hi) * 0.5;
    }
    return sampleY(t);
  };
}

/** Exact fitted curves from the four-scene story brief */
export const E_INTRO = cubicBezier(0.5, 0, 0, 1);
export const EJ = cubicBezier(0.3, 0, 0.05, 1);
export const EP = cubicBezier(0.3, 0, 0.15, 1);
export const EF = cubicBezier(0.25, 0.1, 0.25, 1);
export const EY = cubicBezier(0.5, 0, 0.1, 1);

export interface TweenSegment {
  from: number;
  to: number;
  start: number;
  delay: number;
  dur: number;
  ease: BezierCurve;
}

export class ScalarChannel {
  value: number;
  private seg: TweenSegment | null = null;

  constructor(initial: number) {
    this.value = initial;
  }

  snap(v: number) {
    this.value = v;
    this.seg = null;
  }

  to(target: number, dur: number, ease: BezierCurve, now: number, delay = 0) {
    if (dur <= 0) {
      this.snap(target);
      return;
    }
    this.seg = {
      from: this.value,
      to: target,
      start: now,
      delay,
      dur,
      ease,
    };
  }

  step(now: number): boolean {
    if (!this.seg) return false;
    const elapsed = now - this.seg.start - this.seg.delay;
    if (elapsed <= 0) return true;
    const t = Math.min(1, elapsed / this.seg.dur);
    this.value = this.seg.from + (this.seg.to - this.seg.from) * this.seg.ease(t);
    if (t >= 1) {
      this.value = this.seg.to;
      this.seg = null;
      return false;
    }
    return true;
  }
}

export interface CleanCutoutResult {
  url: string;
  width: number;
  height: number;
  aspect: number; // height / width
  isObjectUrl: boolean;
}

/**
 * Removes a pure white studio background via corner flood-fill (preserving bright specular
 * highlights *inside* the brass object!), erodes the alpha 2px with a 4-neighbour minimum filter,
 * feathers 1px, auto-crops tightly to the subject bounding box, and returns a WebP object URL.
 */
export async function prepareCleanCutout(
  src: string,
  options: {
    /** Allow subject to touch left edge (true for hand entering from left) */
    keepLeftEdge?: boolean;
    /** Higher threshold removes slightly off-white shadows cleanly (default 236) */
    whiteThreshold?: number;
    /** Also clear enclosed near-pure white gaps (e.g. inside a brass ear handle) */
    punchInteriorWhite?: boolean;
    /** Number of 1px 4-neighbour erosion passes (default 2; use 1 for delicate already-transparent PNGs) */
    erodePasses?: number;
  } = {},
): Promise<CleanCutoutResult> {
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.crossOrigin = 'anonymous';
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error(`Failed to load cutout: ${src}`));
    el.src = src;
  });

  const maxDim = 1024;
  const scale = Math.min(1, maxDim / Math.max(img.naturalWidth, img.naturalHeight));
  const w = Math.max(1, Math.round(img.naturalWidth * scale));
  const h = Math.max(1, Math.round(img.naturalHeight * scale));

  const work = document.createElement('canvas');
  work.width = w;
  work.height = h;
  const ctx = work.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    return { url: src, width: w, height: h, aspect: h / w, isObjectUrl: false };
  }

  ctx.drawImage(img, 0, 0, w, h);
  const imageData = ctx.getImageData(0, 0, w, h);
  const data = imageData.data;

  // Check if source already has meaningful transparency
  const cornerAlpha = data[3];
  const alreadyTransparent = cornerAlpha < 10;

  if (!alreadyTransparent) {
    const thr = options.whiteThreshold ?? 232;
    const isBgPixel = (idx: number) => {
      const i = idx * 4;
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      const spread = Math.max(r, g, b) - Math.min(r, g, b);
      return lum >= thr && spread < 26;
    };

    const visited = new Uint8Array(w * h);
    const queue = new Int32Array(w * h);
    let qHead = 0;
    let qTail = 0;

    const pushIfBg = (x: number, y: number) => {
      if (x < 0 || y < 0 || x >= w || y >= h) return;
      const idx = y * w + x;
      if (visited[idx]) return;
      if (isBgPixel(idx)) {
        visited[idx] = 1;
        queue[qTail++] = idx;
      }
    };

    // Seed from image perimeter (top, bottom, right, and left if not touching forearm)
    for (let x = 0; x < w; x++) {
      pushIfBg(x, 0);
      pushIfBg(x, h - 1);
    }
    for (let y = 0; y < h; y++) {
      pushIfBg(w - 1, y);
      pushIfBg(0, y);
    }

    while (qHead < qTail) {
      const idx = queue[qHead++];
      data[idx * 4 + 3] = 0;
      const x = idx % w;
      const y = (idx - x) / w;
      pushIfBg(x - 1, y);
      pushIfBg(x + 1, y);
      pushIfBg(x, y - 1);
      pushIfBg(x, y + 1);
    }

    if (options.punchInteriorWhite) {
      for (let idx = 0; idx < w * h; idx++) {
        const i = idx * 4;
        if (data[i + 3] === 0) continue;
        const r = data[i];
        const g = data[i + 1];
        const b = data[i + 2];
        const spread = Math.max(r, g, b) - Math.min(r, g, b);
        if (r >= 244 && g >= 244 && b >= 244 && spread <= 10) {
          data[i + 3] = 0;
        }
      }
    }
  }

  // Extract alpha buffer for 2x 4-neighbour minimum erosion + 1x feather
  let alpha = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) alpha[i] = data[i * 4 + 3];

  const erodePasses = options.erodePasses ?? (alreadyTransparent ? 1 : 2);
  for (let pass = 0; pass < erodePasses; pass++) {
    const next = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const idx = y * w + x;
        let m = alpha[idx];
        if (x > 0 && alpha[idx - 1] < m) m = alpha[idx - 1];
        if (x < w - 1 && alpha[idx + 1] < m) m = alpha[idx + 1];
        if (y > 0 && alpha[idx - w] < m) m = alpha[idx - w];
        if (y < h - 1 && alpha[idx + w] < m) m = alpha[idx + w];
        next[idx] = m;
      }
    }
    alpha = next;
  }

  const feathered = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = y * w + x;
      let sum = alpha[idx] * 4;
      let count = 4;
      if (x > 0) {
        sum += alpha[idx - 1];
        count++;
      }
      if (x < w - 1) {
        sum += alpha[idx + 1];
        count++;
      }
      if (y > 0) {
        sum += alpha[idx - w];
        count++;
      }
      if (y < h - 1) {
        sum += alpha[idx + w];
        count++;
      }
      feathered[idx] = Math.round(sum / count);
    }
  }

  // Find tight bounding box around non-transparent pixels
  let minX = w;
  let minY = h;
  let maxX = 0;
  let maxY = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = y * w + x;
      const a = feathered[idx];
      data[idx * 4 + 3] = a;
      if (a > 24) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  ctx.putImageData(imageData, 0, 0);

  if (options.keepLeftEdge) minX = 0;
  if (maxX <= minX || maxY <= minY) {
    return { url: src, width: w, height: h, aspect: h / w, isObjectUrl: false };
  }

  const cw = maxX - minX + 1;
  const ch = maxY - minY + 1;
  const out = document.createElement('canvas');
  out.width = cw;
  out.height = ch;
  const outCtx = out.getContext('2d');
  if (!outCtx) {
    return { url: src, width: w, height: h, aspect: h / w, isObjectUrl: false };
  }
  outCtx.drawImage(work, minX, minY, cw, ch, 0, 0, cw, ch);

  const blob = await new Promise<Blob | null>((resolve) =>
    out.toBlob((b) => resolve(b), 'image/webp', 0.92),
  );
  if (!blob) {
    return { url: src, width: cw, height: ch, aspect: ch / cw, isObjectUrl: false };
  }
  return {
    url: URL.createObjectURL(blob),
    width: cw,
    height: ch,
    aspect: ch / cw,
    isObjectUrl: true,
  };
}
