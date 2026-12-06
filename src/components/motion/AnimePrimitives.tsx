import { useEffect, useRef, useState, type ReactNode } from 'react';
import { animate, createScope, onScroll, splitText, stagger } from 'animejs';

/**
 * Tracks OS-level prefers-reduced-motion reactively so every anime.js and motion
 * interaction honors user accessibility settings immediately.
 */
export function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return false;
    }
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = (event: MediaQueryListEvent) => setReduced(event.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  return reduced;
}

/**
 * anime.js v5 masked editorial word reveal using splitText + createScope.
 * Keeps DOM immediately readable for SSR/screen readers and reverts cleanly on unmount.
 */
export function AnimeSplitHeadline({
  as: Tag = 'h1',
  text,
  className = '',
  delay = 40,
}: {
  as?: 'h1' | 'h2' | 'h3';
  text: string;
  className?: string;
  delay?: number;
}) {
  const headingRef = useRef<HTMLHeadingElement | null>(null);
  const reduced = usePrefersReducedMotion();

  useEffect(() => {
    const el = headingRef.current;
    if (!el || reduced) return;

    let splitter: ReturnType<typeof splitText> | null = null;
    const scope = createScope({ root: el }).add(() => {
      splitter = splitText(el, {
        words: { wrap: 'clip' },
        accessible: true,
      });

      if (splitter.words && splitter.words.length > 0) {
        animate(splitter.words, {
          translateY: ['105%', '0%'],
          opacity: [0, 1],
          duration: 680,
          delay: stagger(36, { start: delay }),
          ease: 'outExpo',
        });
      }
    });

    return () => {
      try {
        splitter?.revert();
      } catch {
        // Ignore cleanup edge cases if node already detached
      }
      scope.revert();
    };
  }, [text, delay, reduced]);

  return (
    <Tag ref={headingRef} className={className}>
      {text}
    </Tag>
  );
}

/**
 * Scroll-linked architectural section reveal powered by anime.js v5 onScroll + createScope.
 * Content remains mounted and accessible at zero latency; entrance animates compositor-only
 * translateY and opacity when entering the viewport.
 */
export function AnimeScrollReveal({
  children,
  className = '',
  distance = 22,
  delay = 0,
}: {
  children: ReactNode;
  className?: string;
  distance?: number;
  delay?: number;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const reduced = usePrefersReducedMotion();

  useEffect(() => {
    const el = containerRef.current;
    if (!el || reduced) return;

    const scope = createScope({ root: el }).add(() => {
      animate(el, {
        opacity: [0, 1],
        translateY: [distance, 0],
        duration: 620,
        delay,
        ease: 'outQuart',
        autoplay: onScroll({
          target: el,
          enter: 'bottom-=40 top',
          leave: 'top bottom',
          repeat: false,
        }),
      });
    });

    return () => {
      scope.revert();
    };
  }, [distance, delay, reduced]);

  return (
    <div ref={containerRef} className={className}>
      {children}
    </div>
  );
}

/**
 * Staggered entrance wave for product grids, lookbook cards, or filtered catalog lists.
 * Re-triggers smoothly whenever `triggerKey` changes (e.g., category tab or sort change).
 */
export function AnimeStaggerGrid({
  children,
  triggerKey,
  className = '',
  itemSelector = '[data-stagger-item]',
  staggerMs = 45,
}: {
  children: ReactNode;
  triggerKey: string | number;
  className?: string;
  itemSelector?: string;
  staggerMs?: number;
}) {
  const gridRef = useRef<HTMLDivElement | null>(null);
  const reduced = usePrefersReducedMotion();

  useEffect(() => {
    const el = gridRef.current;
    if (!el || reduced) return;

    const items = el.querySelectorAll<HTMLElement>(itemSelector);
    if (items.length === 0) return;

    const scope = createScope({ root: el }).add(() => {
      animate(items, {
        opacity: [0, 1],
        translateY: [16, 0],
        duration: 480,
        delay: stagger(staggerMs),
        ease: 'outQuart',
      });
    });

    return () => {
      scope.revert();
    };
  }, [triggerKey, itemSelector, staggerMs, reduced]);

  return (
    <div ref={gridRef} className={className}>
      {children}
    </div>
  );
}

/**
 * Subtle compositor-only vertical parallax frame driven by anime.js v5 scroll sync.
 */
export function AnimeParallaxFrame({
  children,
  className = '',
  shiftPx = 18,
}: {
  children: ReactNode;
  className?: string;
  shiftPx?: number;
}) {
  const outerRef = useRef<HTMLDivElement | null>(null);
  const innerRef = useRef<HTMLDivElement | null>(null);
  const reduced = usePrefersReducedMotion();

  useEffect(() => {
    const outer = outerRef.current;
    const inner = innerRef.current;
    if (!outer || !inner || reduced) return;

    const scope = createScope({ root: outer }).add(() => {
      animate(inner, {
        translateY: [-shiftPx, shiftPx],
        ease: 'linear',
        autoplay: onScroll({
          target: outer,
          enter: 'bottom top',
          leave: 'top bottom',
          sync: 0.4,
        }),
      });
    });

    return () => {
      scope.revert();
    };
  }, [shiftPx, reduced]);

  return (
    <div ref={outerRef} className={`overflow-hidden ${className}`}>
      <div ref={innerRef} className="h-full w-full will-change-transform">
        {children}
      </div>
    </div>
  );
}

/**
 * Razor-thin scroll reading progress rail mounted cleanly below the sticky top bar.
 */
export function AnimeScrollProgressRail() {
  const barRef = useRef<HTMLDivElement | null>(null);
  const reduced = usePrefersReducedMotion();

  useEffect(() => {
    const bar = barRef.current;
    if (!bar) return;

    const update = () => {
      const docHeight = document.documentElement.scrollHeight - window.innerHeight;
      const ratio = docHeight > 0 ? Math.min(1, Math.max(0, window.scrollY / docHeight)) : 0;
      bar.style.transform = `scaleX(${ratio})`;
    };

    update();
    window.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update, { passive: true });
    return () => {
      window.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
    };
  }, [reduced]);

  return (
    <div
      className="fixed top-16 left-0 right-0 z-30 h-[2px] bg-transparent pointer-events-none"
      aria-hidden="true"
    >
      <div
        ref={barRef}
        className="h-full w-full origin-left bg-[#8C5A2B] will-change-transform"
        style={{ transform: 'scaleX(0)' }}
      />
    </div>
  );
}

/**
 * Fires a crisp sub-180ms compositor tactile pulse on an interactive target element
 * (e.g., bag count increment, wishlist save, or swatch selection).
 */
export function triggerTactilePulse(target: HTMLElement | null) {
  if (!target) return;
  if (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  ) {
    return;
  }
  animate(target, {
    scale: [1, 1.08, 1],
    duration: 210,
    ease: 'outQuad',
  });
}
