import { useEffect, useRef } from 'react';
import { AU_PLATE_05_SANCTUM } from '../../data/seed-catalog-preview.ts';
import {
  SPLASH_RING_KNOTS,
  clamp,
  drawBrassBlob,
  drawGlossyBrassRibbon,
  knot,
  lerp,
  makeSeededRng,
  seg,
  smooth,
} from '../../lib/spiral-choreography.ts';

export interface ChintamaniSplashProps {
  /** Fired once as the molten brass ring opens past t > 1.16s so the page entrance starts immediately */
  onRevealStart: () => void;
  /** Fired at t >= 2.05s once the splash unmounts and scroll unlocks */
  onComplete: () => void;
}

const TOTAL_SECONDS = 2.05;
const PHI0 = -Math.PI / 2 - 0.7;
const U0 = -1.2;
const UEND = 3.05 * Math.PI + 0.4;

/**
 * Act 0 — 2.05 s Molten-Brass Spiral Splash Reveal.
 * Exact Oat & Ember physics & timing re-themed for Chintamani:
 *  - 0.00–0.25s: a glossy amber molten-brass drop comes into focus over deep bronze-espresso (#1A130D)
 *  - 0.42–1.18s: a molten brass stream spirals inward around the drop into a tight gleaming ring
 *  - 0.95–1.40s: the outer tail detaches into 12 falling golden droplets
 *  - 1.16–2.05s: the molten ring bursts outward with 34 flying drops, cutting out the center to reveal the storefront
 */
export function ChintamaniSplash({ onRevealStart, onComplete }: ChintamaniSplashProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const revealedRef = useRef(false);
  const finishedRef = useRef(false);
  const onRevealRef = useRef(onRevealStart);
  const onCompleteRef = useRef(onComplete);
  onRevealRef.current = onRevealStart;
  onCompleteRef.current = onComplete;

  useEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const scrolled = typeof window !== 'undefined' && window.scrollY > 20;

    if (prefersReduced || scrolled) {
      if (!revealedRef.current) {
        revealedRef.current = true;
        onRevealRef.current();
      }
      if (!finishedRef.current) {
        finishedRef.current = true;
        onCompleteRef.current();
      }
      return;
    }

    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      onRevealRef.current();
      onCompleteRef.current();
      return;
    }

    // Lock scroll while the 2.05 s reveal plays
    const prevOverflow = document.documentElement.style.overflow;
    document.documentElement.style.overflow = 'hidden';

    // Load studio still to refract inside the central molten brass drop
    const stillImg = new Image();
    let stillLoaded = false;
    stillImg.onload = () => {
      stillLoaded = true;
    };
    stillImg.src = AU_PLATE_05_SANCTUM;

    // Seeded LCG particles (seed 7 — identical every load)
    const rnd = makeSeededRng(7);
    const tailDrops = Array.from({ length: 12 }, () => ({
      u: rnd() * 1.4,
      v: 0.3 + rnd() * 0.7,
      s: 0.05 + rnd() * 0.08,
      j: rnd() - 0.5,
    }));
    const ringDrops = Array.from({ length: 34 }, () => ({
      a: rnd() * Math.PI * 2,
      v: 0.25 + rnd() * 0.6,
      s: 0.06 + rnd() * 0.12,
      d: rnd() * 0.25,
    }));

    const darkLayer = document.createElement('canvas');
    const darkCtx = darkLayer.getContext('2d');

    let rafId = 0;
    let startTime = 0;
    let firstFramePainted = false;

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const W = window.innerWidth;
      const H = window.innerHeight;
      canvas.width = Math.max(1, Math.round(W * dpr));
      canvas.height = Math.max(1, Math.round(H * dpr));
      darkLayer.width = canvas.width;
      darkLayer.height = canvas.height;
      return { W, H, dpr };
    };

    const drawFrame = (now: number) => {
      if (!startTime) startTime = now;
      const t = (now - startTime) / 1000;

      if (!firstFramePainted) {
        firstFramePainted = true;
        canvas.style.backgroundColor = 'transparent';
      }

      if (t > 1.16 && !revealedRef.current) {
        revealedRef.current = true;
        onRevealRef.current();
      }

      const { W, H, dpr } = resize();
      const cx = W / 2;
      const cy = H / 2;
      const diag = Math.hypot(W, H) / 2;
      const Rd = Math.min(Math.max(W * 0.06, Math.min(W, H) * 0.09), Math.min(W, H) * 0.11);

      const R = t < 1.16 ? 1.5 * Rd : Math.max(1.5 * Rd, knot(t, SPLASH_RING_KNOTS) * diag);
      const ringW =
        t < 1.16 ? 0 : lerp(0.5 * Rd, diag * lerp(0.12, 0.19, seg(t, 1.24, 1.9)), seg(t, 1.16, 1.24));
      const S = R / (1.5 * Rd);

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);

      // 1. Dark bronze-espresso backdrop with radial vignette + cutout hole opening at 1.16s
      const bgA = 1 - smooth(seg(t, 1.22, 1.55));
      if (bgA > 0.005 && darkCtx) {
        darkCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
        darkCtx.clearRect(0, 0, W, H);
        darkCtx.globalCompositeOperation = 'source-over';
        darkCtx.fillStyle = '#1A130D';
        darkCtx.fillRect(0, 0, W, H);

        const vig = darkCtx.createRadialGradient(cx, cy, 0.3 * diag, cx, cy, diag);
        vig.addColorStop(0, 'rgba(47, 34, 23, 0.12)');
        vig.addColorStop(1, 'rgba(10, 7, 4, 0.42)');
        darkCtx.fillStyle = vig;
        darkCtx.fillRect(0, 0, W, H);

        if (t >= 1.16) {
          const cutR = Math.max(0, R - ringW * 0.3);
          darkCtx.globalCompositeOperation = 'destination-out';
          darkCtx.fillStyle = '#000';
          darkCtx.beginPath();
          darkCtx.arc(cx, cy, cutR, 0, Math.PI * 2);
          darkCtx.fill();
        }

        darkCtx.globalCompositeOperation = 'destination-out';
        darkCtx.fillStyle = `rgba(0,0,0,${1 - bgA})`;
        darkCtx.fillRect(0, 0, W, H);

        ctx.drawImage(darkLayer, 0, 0, W, H);
      }

      // 2. Central molten antique-brass drop (0.00 -> 1.26s)
      const dropA = smooth(seg(t, 0, 0.25)) * (1 - smooth(seg(t, 1.16, 1.26)));
      if (dropA > 0.01) {
        ctx.save();
        ctx.globalAlpha = dropA;
        if (t < 0.25) {
          ctx.filter = `blur(${((1 - t / 0.25) * 10).toFixed(1)}px)`;
        }
        ctx.beginPath();
        ctx.arc(cx, cy, Rd, 0, Math.PI * 2);
        ctx.clip();

        ctx.fillStyle = '#C99640';
        ctx.fillRect(cx - Rd, cy - Rd, Rd * 2, Rd * 2);

        if (stillLoaded) {
          ctx.save();
          ctx.globalAlpha = 0.72 * dropA;
          const imgH = 2.5 * Rd;
          const imgW = imgH * (stillImg.naturalWidth / Math.max(1, stillImg.naturalHeight));
          ctx.drawImage(stillImg, cx - 0.5 * imgW, cy - 0.5 * imgH, imgW, imgH);
          ctx.restore();
        }

        const shade = ctx.createRadialGradient(
          cx - 0.3 * Rd,
          cy - 0.35 * Rd,
          0.1 * Rd,
          cx,
          cy,
          Rd,
        );
        shade.addColorStop(0, 'rgba(255, 224, 156, 0.32)');
        shade.addColorStop(0.75, 'rgba(196, 142, 56, 0.36)');
        shade.addColorStop(1, 'rgba(116, 68, 22, 0.78)');
        ctx.fillStyle = shade;
        ctx.fillRect(cx - Rd, cy - Rd, Rd * 2, Rd * 2);
        ctx.restore();

        // Crisp rim highlight (zero glow)
        ctx.save();
        ctx.globalAlpha = 0.82 * dropA;
        ctx.strokeStyle = 'rgba(255, 238, 198, 0.76)';
        ctx.lineWidth = Math.max(1, 0.04 * Rd);
        ctx.beginPath();
        ctx.arc(cx, cy, Rd * 0.96, 0.95 * Math.PI, 1.6 * Math.PI);
        ctx.stroke();
        ctx.restore();
      }

      // 3. Spiral molten-brass stream winding inward around the drop
      const spR = (u: number) => Rd * (1.45 + 3.4 * Math.exp(-u / 1.5)) * S;
      const spW = (u: number, head: number, tailU: number, thick: number) => {
        const base = Rd * (0.16 + 0.4 * smooth(clamp((u - 0.8 * Math.PI - 0.4) / (1.6 * Math.PI), 0, 1)));
        const tailTaper = tailU > U0 ? smooth(clamp((u - tailU) / 0.5, 0, 1)) : 1;
        const headTaper = 0.75 + 0.25 * smooth(clamp((head - u) / 0.25, 0, 1));
        return base * thick * Math.pow(S, 0.55) * Math.max(0.35, tailTaper * headTaper);
      };

      const streamA = 1 - smooth(seg(t, 1.24, 1.5));
      if (streamA > 0.01) {
        const head =
          t < 0.42
            ? U0
            : t < 0.52
              ? lerp(U0, 0, seg(t, 0.42, 0.52))
              : UEND * Math.pow(seg(t, 0.52, 1.18), 1.1);
        const tailU = lerp(U0, 1.1 * Math.PI + 0.4, smooth(seg(t, 0.95, 1.35)));
        const thick = 1 + 0.55 * seg(t, 1.0, 1.2);

        if (head > tailU + 0.08) {
          const steps = Math.max(10, Math.ceil((head - tailU) / 0.03));
          const rawPts: Array<{ x: number; y: number; w: number }> = [];
          let maxW = 0;
          for (let i = 0; i <= steps; i++) {
            const u = lerp(tailU, head, i / steps);
            const phi = PHI0 - u;
            const r = spR(u);
            const w = spW(u, head, tailU, thick);
            if (w > maxW) maxW = w;
            rawPts.push({ x: cx + Math.cos(phi) * r, y: cy + Math.sin(phi) * r, w });
          }

          const ribbonPts = rawPts.map((pt, i) => {
            const prev = rawPts[Math.max(0, i - 1)];
            const next = rawPts[Math.min(rawPts.length - 1, i + 1)];
            const dx = next.x - prev.x;
            const dy = next.y - prev.y;
            const len = Math.hypot(dx, dy) || 1;
            return { x: pt.x, y: pt.y, nx: -dy / len, ny: dx / len, w: pt.w };
          });

          drawGlossyBrassRibbon(ctx, ribbonPts, false, maxW, streamA);

          const tip = ribbonPts[ribbonPts.length - 1];
          drawBrassBlob(ctx, tip.x, tip.y, tip.w * 0.55, Math.atan2(tip.nx, -tip.ny), streamA);
        }
      }

      // 4. Twelve tail droplets detaching from the outer spiral
      const tailK = seg(t, 0.95, 1.5);
      if (tailK > 0 && tailK < 1) {
        for (const td of tailDrops) {
          const a = PHI0 - td.u + 0.3 * td.j;
          const r = spR(td.u) + Rd * td.v * 2.5 * tailK;
          const x = cx + Math.cos(a) * r;
          const y = cy + Math.sin(a) * r + 1.6 * Rd * tailK * tailK;
          const sz = Rd * td.s * (1 - 0.6 * tailK);
          drawBrassBlob(ctx, x, y, sz, a + Math.PI / 2, 1 - tailK * 0.7);
        }
      }

      // 5. Expanding molten-brass burst ring (from 1.12s)
      const ringA = smooth(seg(t, 1.12, 1.16));
      if (ringA > 0.01) {
        const samples = 140;
        const pts: Array<{ x: number; y: number; nx: number; ny: number; w: number }> = [];
        let maxW = 0;
        const baseW = Math.max(0.5 * Rd, ringW);
        for (let i = 0; i < samples; i++) {
          const phi = (i / samples) * Math.PI * 2;
          const r = R * (1 + 0.05 * Math.sin(3 * phi + 5 * t) + 0.025 * Math.sin(5 * phi - 3.2 * t));
          const w = baseW * (1 + 0.22 * Math.sin(2 * phi + 1.3 + 2 * t));
          if (w > maxW) maxW = w;
          pts.push({
            x: cx + Math.cos(phi) * r,
            y: cy + Math.sin(phi) * r,
            nx: Math.cos(phi),
            ny: Math.sin(phi),
            w,
          });
        }
        drawGlossyBrassRibbon(ctx, pts, true, maxW, ringA);
      }

      // 6. Thirty-four ring droplets flying outward past screen edge
      for (const rd of ringDrops) {
        const k = clamp((t - 1.2 - 0.5 * rd.d) / 0.7, 0, 1);
        if (k <= 0 || k >= 1) continue;
        const r = R + ringW * 0.5 + diag * rd.v * k * 0.6;
        const x = cx + Math.cos(rd.a) * r;
        const y = cy + Math.sin(rd.a) * r;
        const sz = Rd * rd.s * (1 - 0.5 * k) * Math.pow(S, 0.3);
        drawBrassBlob(ctx, x, y, sz, rd.a, 1 - k * 0.45);
      }

      if (t >= TOTAL_SECONDS) {
        document.documentElement.style.overflow = prevOverflow;
        if (!revealedRef.current) {
          revealedRef.current = true;
          onRevealRef.current();
        }
        if (!finishedRef.current) {
          finishedRef.current = true;
          onCompleteRef.current();
        }
        return;
      }

      rafId = window.requestAnimationFrame(drawFrame);
    };

    rafId = window.requestAnimationFrame(drawFrame);

    return () => {
      window.cancelAnimationFrame(rafId);
      document.documentElement.style.overflow = prevOverflow;
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      id="splash"
      aria-hidden="true"
      className="fixed inset-0 z-[100] w-full h-full pointer-events-none"
      style={{ backgroundColor: '#1A130D' }}
    />
  );
}
