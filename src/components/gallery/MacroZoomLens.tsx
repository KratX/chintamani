import { useRef, useState, type MouseEvent } from 'react';
import { Lock, ZoomIn, ZoomOut } from 'lucide-react';
import { computeMacroLensPosition, type MacroLensCoords } from '../../lib/gallery-interactions.ts';
import { usePrefersReducedMotion } from '../motion/AnimePrimitives.tsx';

/**
 * Optical surface loupe for inspecting brass casting patina, Rudraksha mukhi grooves,
 * and engraved copper lines. Renders with zero caption underneath per Taste-Skill House Rule 1.
 */
export function MacroZoomLens({
  src,
  alt,
  zoomFactor = 2.35,
  className = '',
}: {
  src: string;
  alt: string;
  caption?: string;
  zoomFactor?: number;
  className?: string;
}) {
  const frameRef = useRef<HTMLDivElement | null>(null);
  const reduced = usePrefersReducedMotion();
  const [imgFailed, setImgFailed] = useState(false);
  const [hovering, setHovering] = useState(false);
  const [locked, setLocked] = useState(false);
  const [coords, setCoords] = useState<MacroLensCoords>({
    xPercent: 50,
    yPercent: 50,
    lensX: 160,
    lensY: 160,
  });

  const lensActive = !imgFailed && (hovering || locked);

  const handleMouseMove = (event: MouseEvent<HTMLDivElement>) => {
    if (locked || imgFailed || !frameRef.current) return;
    const rect = frameRef.current.getBoundingClientRect();
    setCoords(computeMacroLensPosition(event.clientX, event.clientY, rect, 88));
  };

  return (
    <div
      ref={frameRef}
      data-visual=""
      onMouseEnter={() => setHovering(true)}
      onMouseLeave={() => setHovering(false)}
      onMouseMove={handleMouseMove}
      className={`relative aspect-[4/3] w-full rounded-[var(--r-lg)] bg-[var(--g-alt)] border border-[var(--line)] overflow-hidden select-none cursor-crosshair ${className}`}
    >
      {imgFailed ? (
        <div className="flex h-full w-full flex-col items-center justify-center bg-[var(--g-alt)] p-8 text-center">
          <p className="font-display text-[20px] text-[var(--ink)]">{alt}</p>
        </div>
      ) : (
        <>
          <img
            src={src}
            alt={alt}
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="h-full w-full object-cover"
          />

          {lensActive && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute z-10 h-44 w-44 rounded-full border border-[var(--ink)]/30 bg-[var(--card)] shadow-[0_14px_36px_rgba(34,38,31,0.22)] overflow-hidden"
              style={{
                transform: `translate3d(${coords.lensX - 88}px, ${coords.lensY - 88}px, 0)`,
                transition: reduced ? 'none' : 'transform 45ms linear',
                backgroundImage: `url("${src}")`,
                backgroundRepeat: 'no-repeat',
                backgroundSize: `${zoomFactor * 100}%`,
                backgroundPosition: `${coords.xPercent}% ${coords.yPercent}%`,
              }}
            />
          )}
        </>
      )}

      {!imgFailed && (
        <button
          type="button"
          onClick={() => setLocked((prev) => !prev)}
          aria-pressed={locked}
          aria-label={locked ? 'Unlock surface magnification' : 'Lock surface magnification'}
          className="absolute bottom-4 right-4 z-20 min-h-[40px] px-3.5 rounded-[var(--r-btn)] inline-flex items-center gap-2 bg-[var(--card)] border border-[var(--line)] text-[13px] font-medium text-[var(--ink)] hover:border-[var(--ink)] transition-colors cursor-pointer"
        >
          {locked ? (
            <>
              <Lock className="h-3.5 w-3.5 text-[var(--action)]" />
              <span>Locked {zoomFactor.toFixed(1)}×</span>
            </>
          ) : lensActive ? (
            <>
              <ZoomOut className="h-3.5 w-3.5 text-[var(--action)]" />
              <span>Lock {zoomFactor.toFixed(1)}×</span>
            </>
          ) : (
            <>
              <ZoomIn className="h-3.5 w-3.5 text-[var(--muted)]" />
              <span>Magnify surface</span>
            </>
          )}
        </button>
      )}
    </div>
  );
}
