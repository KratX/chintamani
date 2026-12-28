import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ArrowRight } from 'lucide-react';
import {
  computeChapterScrollState,
  computeWordHighlightCount,
} from '../../lib/taste-motion.ts';
import { usePrefersReducedMotion } from '../motion/AnimePrimitives.tsx';
import { EditorialImage } from '../storefront/StorefrontMotifs.tsx';

/**
 * Taste-Skill 2.5 Hero Display Headline:
 * Rises line-by-line out of overflow masks once on load (700ms, 80ms stagger).
 */
export function TasteHeroHeadline({
  id,
  lines,
  className = '',
}: {
  id?: string;
  lines: ReactNode[];
  className?: string;
}) {
  return (
    <h1 id={id} className={className}>
      {lines.map((line, index) => (
        <span key={index} className="block ts-line-mask pb-[0.08em] -mb-[0.08em]">
          <span
            className="ts-line-inner"
            style={{ animationDelay: `${index * 80}ms` }}
          >
            {line}
          </span>
        </span>
      ))}
    </h1>
  );
}

export interface CraftChapter {
  id: string;
  title: string;
  material: string;
  spec: string;
  summary: string;
  image: string;
  imageAlt: string;
  actionLabel: string;
  path: string;
}

/**
 * Taste-Skill 2.5 Dealt Moment #1: Photo Chapters (sticky scrubbed photograph sequence).
 * Desktop scrolls seamlessly across full-width craft chapters with a bottom-left detail sheet.
 * Respects prefers-reduced-motion and renders a clean interactive chapter switcher on mobile.
 */
export function PhotoChaptersSection({
  chapters,
  onNavigate,
}: {
  chapters: CraftChapter[];
  onNavigate: (path: string) => void;
}) {
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const reduced = usePrefersReducedMotion();
  const [activeIndex, setActiveIndex] = useState(0);
  const [manualOverride, setManualOverride] = useState(false);

  useEffect(() => {
    if (reduced || chapters.length <= 1) return;

    let rafId = 0;
    const syncScroll = () => {
      rafId = 0;
      const el = wrapperRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      // Only scrub when section is actively pinning on desktop widths
      if (window.innerWidth < 1024) return;
      const state = computeChapterScrollState(
        rect.top,
        rect.height,
        window.innerHeight,
        chapters.length,
      );
      if (rect.top <= 40 && rect.bottom >= window.innerHeight - 40) {
        setManualOverride(false);
        setActiveIndex(state.activeIndex);
      }
    };

    const onScroll = () => {
      if (!rafId) {
        rafId = window.requestAnimationFrame(syncScroll);
      }
    };

    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [chapters.length, reduced]);

  const activeChapter = chapters[activeIndex] ?? chapters[0];
  if (!activeChapter) return null;

  const jumpToChapter = (index: number) => {
    setManualOverride(true);
    setActiveIndex(index);
    const el = wrapperRef.current;
    if (!el || reduced || window.innerWidth < 1024 || chapters.length <= 1) return;
    const rect = el.getBoundingClientRect();
    const docTop = window.scrollY + rect.top;
    const travel = Math.max(0, rect.height - window.innerHeight);
    const targetY = docTop + (travel * (index + 0.15)) / chapters.length;
    window.scrollTo({ top: targetY, behavior: 'smooth' });
  };

  return (
    <section
      aria-labelledby="craft-chapters-heading"
      className="bg-[var(--g-main)] border-b border-[var(--line)]"
    >
      <div
        ref={wrapperRef}
        className={reduced ? '' : 'lg:min-h-[260svh]'}
      >
        <div
          className={
            reduced
              ? 'py-[var(--padt)]'
              : 'lg:sticky lg:top-[var(--nav)] lg:min-h-[calc(100svh-var(--nav))] py-[var(--padt)] lg:py-10 flex flex-col justify-center'
          }
        >
          <div className="wrap space-y-6">
            {/* Section Head Row */}
            <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-4">
              <div className="space-y-2 max-w-2xl">
                <h2
                  id="craft-chapters-heading"
                  className="font-display text-[32px] sm:text-[42px] leading-[1.08] tracking-[-0.025em] text-[var(--ink)]"
                >
                  Four materials, four workshops
                </h2>
                <p className="text-[16px] leading-[1.6] text-[var(--muted)]">
                  Sand-cast Moradabad brass, Himalayan five-mukhi Rudraksha, hammered alloy plates,
                  and solid copper cut without chemical lacquer.
                </p>
              </div>

              {/* Chapter selector tabs (44px tap targets) */}
              <div
                className="flex flex-wrap items-center gap-2"
                role="tablist"
                aria-label="Material chapters"
              >
                {chapters.map((chapter, idx) => {
                  const selected = idx === activeIndex;
                  return (
                    <button
                      key={chapter.id}
                      type="button"
                      role="tab"
                      aria-selected={selected}
                      onClick={() => jumpToChapter(idx)}
                      className={`min-h-[44px] px-4 rounded-[var(--r-btn)] border text-[14px] font-medium transition-colors cursor-pointer ${
                        selected
                          ? 'bg-[var(--ink)] border-[var(--ink)] text-[var(--g-main)]'
                          : 'bg-[var(--card)] border-[var(--line)] text-[var(--ink)] hover:border-[var(--line-strong)]'
                      }`}
                    >
                      0{idx + 1} · {chapter.material}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Full-Width Chapter Photograph Stage + Solid Detail Card */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
              <div
                data-visual=""
                className="lg:col-span-8 relative rounded-[var(--r-lg)] overflow-hidden bg-[var(--g-alt)] border border-[var(--line)] aspect-[16/10] lg:aspect-auto lg:min-h-[480px]"
              >
                {chapters.map((chapter, idx) => {
                  const isCurrent = idx === activeIndex;
                  return (
                    <div
                      key={chapter.id}
                      aria-hidden={!isCurrent}
                      className={`absolute inset-0 transition-opacity duration-500 ${
                        isCurrent ? 'opacity-100 z-10' : 'opacity-0 z-0 pointer-events-none'
                      }`}
                    >
                      <EditorialImage
                        src={chapter.image}
                        alt={chapter.imageAlt}
                        fallbackTitle={chapter.title}
                        loading={idx === 0 ? 'eager' : 'lazy'}
                        className="h-full w-full object-cover"
                      />
                    </div>
                  );
                })}
              </div>

              <div className="lg:col-span-4 rounded-[var(--r-lg)] bg-[var(--card)] border border-[var(--line)] p-6 sm:p-8 flex flex-col justify-between gap-6">
                <div className="space-y-4">
                  <div className="flex items-center justify-between gap-2 text-[13px] font-medium text-[var(--muted)]">
                    <span>{activeChapter.material}</span>
                    <span className="font-mono tabular-nums" data-manual={manualOverride ? '1' : '0'}>
                      0{activeIndex + 1} / 0{chapters.length}
                    </span>
                  </div>

                  <h3 className="font-display text-[28px] leading-[1.14] tracking-[-0.02em] text-[var(--ink)]">
                    {activeChapter.title}
                  </h3>

                  <p className="text-[16px] leading-[1.6] text-[var(--ink-soft)]">
                    {activeChapter.summary}
                  </p>
                </div>

                <div className="space-y-5 border-t border-[var(--line)] pt-5">
                  <div className="flex items-baseline justify-between gap-4">
                    <span className="text-[13px] font-medium text-[var(--muted)]">
                      Published weight &amp; size
                    </span>
                    <span className="font-mono tabular-nums text-[14px] font-medium text-[var(--ink)]">
                      {activeChapter.spec}
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() => onNavigate(activeChapter.path)}
                    className="btn btn--primary w-full"
                  >
                    <span>{activeChapter.actionLabel}</span>
                    <ArrowRight className="h-4 w-4" />
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

/**
 * Taste-Skill 2.5 Dealt Moment #2: Word Highlight Statement on contrasting dark band (--g-dark).
 * Words illuminate in clay-white ink as the reader scrolls through the section.
 */
export function WordHighlightSection({
  statement,
  facts,
}: {
  statement: string;
  facts?: Array<{ label: string; value: string }>;
}) {
  const sectionRef = useRef<HTMLElement | null>(null);
  const reduced = usePrefersReducedMotion();
  const words = useMemo(() => statement.trim().split(/\s+/), [statement]);
  const [litCount, setLitCount] = useState<number>(reduced ? words.length : Math.min(words.length, 6));

  useEffect(() => {
    if (reduced) {
      setLitCount(words.length);
      return;
    }

    let rafId = 0;
    const sync = () => {
      rafId = 0;
      const el = sectionRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      setLitCount(
        computeWordHighlightCount(rect.top, rect.height, window.innerHeight, words.length),
      );
    };

    const onScroll = () => {
      if (!rafId) rafId = window.requestAnimationFrame(sync);
    };

    sync();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [reduced, words.length]);

  return (
    <section
      ref={sectionRef}
      aria-label="Workshop specification standard"
      className="bg-[var(--g-dark)] text-[var(--g-main)] min-h-[78svh] lg:min-h-[100svh] flex items-center py-[var(--padt)]"
    >
      <div className="wrap space-y-12">
        <p className="text-[13px] font-normal tracking-[0.02em] text-[#D6B07A]">
          Workshop weights and dispatch standard
        </p>

        <h2 className="font-display text-[32px] sm:text-[46px] lg:text-[54px] font-normal leading-[1.12] tracking-[-0.025em] max-w-[24ch]">
          {words.map((word, idx) => {
            const lit = reduced || idx < litCount;
            return (
              <span
                key={`${word}-${idx}`}
                className="inline-block mr-[0.26em] transition-colors duration-200"
                style={{
                  color: lit ? '#F6EEE2' : 'rgba(246, 238, 226, 0.28)',
                }}
              >
                {word}
              </span>
            );
          })}
        </h2>

        {facts && facts.length > 0 && (
          <dl className="grid grid-cols-1 sm:grid-cols-3 gap-6 border-t border-[rgba(246,238,226,0.14)] pt-8">
            {facts.map((fact) => (
              <div key={fact.label} className="space-y-1.5">
                <dt className="text-[13px] font-normal text-[#CBBCAE]">{fact.label}</dt>
                <dd className="font-mono tabular-nums text-[20px] text-[#E4CFAF]">{fact.value}</dd>
              </div>
            ))}
          </dl>
        )}
      </div>
    </section>
  );
}

/**
 * Taste-Skill 2.5 Film Develop Frame (picture-develops):
 * Gently settles saturation & contrast as the frame enters the viewport once.
 */
export function PictureDevelopsFrame({
  src,
  alt,
  fallbackTitle,
  className = '',
}: {
  src: string;
  alt: string;
  fallbackTitle: string;
  className?: string;
}) {
  const frameRef = useRef<HTMLDivElement | null>(null);
  const reduced = usePrefersReducedMotion();
  const [developed, setDeveloped] = useState(reduced);

  useEffect(() => {
    if (reduced) {
      setDeveloped(true);
      return;
    }
    const el = frameRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      setDeveloped(true);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setDeveloped(true);
          observer.disconnect();
        }
      },
      { threshold: 0.2 },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [reduced]);

  return (
    <div
      ref={frameRef}
      data-visual=""
      className={`rounded-[var(--r-lg)] overflow-hidden bg-[var(--g-alt)] border border-[var(--line)] ${className}`}
    >
      <EditorialImage
        src={src}
        alt={alt}
        fallbackTitle={fallbackTitle}
        className={`h-full w-full object-cover ts-film-img`}
        data-developed={developed ? 'true' : 'false'}
      />
    </div>
  );
}
