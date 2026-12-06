import { useEffect, useRef, useState } from 'react';
import { ArrowUpRight } from 'lucide-react';
import { animate } from 'animejs';
import { usePrefersReducedMotion } from '../motion/AnimePrimitives.tsx';

export interface LookbookPlate {
  id: string;
  title: string;
  material: string;
  origin: string;
  spec: string;
  description: string;
  image: string;
  imageAlt: string;
  path: string;
}

/**
 * 21st.dev Interactive Expandable Horizontal Gallery Lookbook.
 * Clicking or hovering a plate smoothly expands its architectural bay and
 * triggers an anime.js caption settle.
 */
export function InteractiveLookbook({
  plates,
  onNavigate,
}: {
  plates: LookbookPlate[];
  onNavigate: (path: string) => void;
}) {
  const [activeId, setActiveId] = useState<string>(plates[0]?.id ?? '');
  const activeCaptionRef = useRef<HTMLDivElement | null>(null);
  const reduced = usePrefersReducedMotion();

  useEffect(() => {
    if (reduced || !activeCaptionRef.current) return;
    animate(activeCaptionRef.current, {
      opacity: [0, 1],
      translateY: [10, 0],
      duration: 360,
      ease: 'outQuart',
    });
  }, [activeId, reduced]);

  const activePlate = plates.find((p) => p.id === activeId) ?? plates[0];

  return (
    <div className="space-y-5">
      {/* Desktop Interactive Expanding Bays */}
      <div className="hidden lg:flex h-[480px] w-full gap-3">
        {plates.map((plate) => {
          const isActive = plate.id === activeId;
          return (
            <button
              key={plate.id}
              type="button"
              onMouseEnter={() => setActiveId(plate.id)}
              onFocus={() => setActiveId(plate.id)}
              onClick={() => {
                if (isActive) {
                  onNavigate(plate.path);
                } else {
                  setActiveId(plate.id);
                }
              }}
              aria-expanded={isActive}
              aria-label={`${plate.title} — ${plate.material}`}
              className="group relative h-full overflow-hidden border border-[#E2E1D9] bg-[#EFEFE9] text-left cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#8C5A2B]"
              style={{
                flexGrow: isActive ? 3.4 : 1,
                flexBasis: 0,
                transition: reduced
                  ? 'none'
                  : 'flex-grow 520ms cubic-bezier(0.16, 1, 0.3, 1)',
              }}
            >
              <img
                src={plate.image}
                alt={plate.imageAlt}
                referrerPolicy="no-referrer"
                className="h-full w-full object-cover transition-transform duration-700 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:scale-[1.03]"
              />

              {/* Measured bottom scrim strictly for legible caption text */}
              <div
                aria-hidden="true"
                className={`absolute inset-x-0 bottom-0 transition-opacity duration-300 ${
                  isActive
                    ? 'h-56 bg-gradient-to-t from-[#161614]/88 via-[#161614]/45 to-transparent opacity-100'
                    : 'h-36 bg-gradient-to-t from-[#161614]/75 via-[#161614]/25 to-transparent opacity-90'
                }`}
              />

              {isActive ? (
                <div
                  ref={activeCaptionRef}
                  className="absolute inset-x-0 bottom-0 p-7 text-white flex items-end justify-between gap-6"
                >
                  <div className="max-w-lg space-y-2">
                    <p className="font-mono text-[11px] text-white/80">
                      {plate.origin} · {plate.spec}
                    </p>
                    <h3 className="font-display text-2xl font-normal tracking-tight text-white">
                      {plate.title}
                    </h3>
                    <p className="text-[13px] leading-relaxed text-white/85">
                      {plate.description}
                    </p>
                  </div>
                  <span className="inline-flex items-center gap-1.5 bg-white text-[#161614] px-3.5 py-2 text-xs font-medium whitespace-nowrap shrink-0">
                    Examine
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  </span>
                </div>
              ) : (
                <div className="absolute inset-x-0 bottom-0 p-4 text-white">
                  <p className="font-display text-base font-normal text-white truncate">
                    {plate.title}
                  </p>
                  <p className="text-[11px] text-white/75 truncate">{plate.material}</p>
                </div>
              )}
            </button>
          );
        })}
      </div>

      {/* Tablet & Mobile Clean Responsive Plate Switcher */}
      <div className="lg:hidden space-y-4">
        <div className="flex gap-2 overflow-x-auto gallery-scroll pb-1">
          {plates.map((plate) => {
            const isActive = plate.id === activeId;
            return (
              <button
                key={plate.id}
                type="button"
                onClick={() => setActiveId(plate.id)}
                className={`px-3.5 py-2 text-xs font-medium whitespace-nowrap shrink-0 border transition-colors cursor-pointer ${
                  isActive
                    ? 'bg-[#1C1B18] text-[#F7F7F4] border-[#1C1B18]'
                    : 'bg-white text-[#575650] border-[#E2E1D9]'
                }`}
              >
                {plate.title}
              </button>
            );
          })}
        </div>

        {activePlate && (
          <div className="border border-[#E2E1D9] bg-white">
            <div className="aspect-[16/10] w-full bg-[#EFEFE9] overflow-hidden">
              <img
                src={activePlate.image}
                alt={activePlate.imageAlt}
                referrerPolicy="no-referrer"
                className="h-full w-full object-cover"
              />
            </div>
            <div className="p-5 space-y-2.5">
              <p className="font-mono text-[11px] text-[#727068]">
                {activePlate.origin} · {activePlate.spec}
              </p>
              <h3 className="font-display text-2xl font-normal text-[#161614]">
                {activePlate.title}
              </h3>
              <p className="text-sm leading-relaxed text-[#575650]">{activePlate.description}</p>
              <button
                type="button"
                onClick={() => onNavigate(activePlate.path)}
                className="inline-flex items-center gap-1.5 pt-1 text-xs font-medium text-[#161614] underline decoration-[#8C5A2B] underline-offset-4 cursor-pointer"
              >
                Examine object
                <ArrowUpRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
