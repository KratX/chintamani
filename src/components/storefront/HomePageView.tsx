import { useEffect, useRef, type CSSProperties } from 'react';
import {
  EDITORIAL_HERO_MULTIPLY_IMAGE,
  EDITORIAL_STRIP_REVEAL_IMAGE,
  type SeedProduct,
  type SeedVariant,
} from '../../data/seed-catalog-preview.ts';
import {
  computeScrollProgress,
  computeStageProgress,
  computeWordmarkFontSize,
} from '../../lib/editorial-choreography.ts';
import { SplitWords } from '../editorial/EditorialMotion.tsx';
import { EditorialDiptychSection } from './EditorialDiptychSection.tsx';
import { EditorialProductShowcase } from './EditorialProductShowcase.tsx';
import { useSeoHead } from './JournalAndPolicyViews.tsx';

export interface HomePageViewProps {
  categories: Array<{ id: string; slug: string; name: string; description: string }>;
  products: SeedProduct[];
  wishlistKeys: Set<string>;
  onNavigate: (path: string) => void;
  onQuickAdd: (product: SeedProduct, variant?: SeedVariant) => void;
  onQuickView: (product: SeedProduct) => void;
  onToggleWishlist: (productIdOrSlug: string, productTitle?: string) => void;
  onOpenSearch: () => void;
  onOpenCraftGuide: () => void;
}

const HOUSE_NAME = 'Chintamani';

const STATEMENT_COLUMNS = [
  {
    label: 'Heavy-gauge sand casting.',
    body: 'Poured in hand-rammed Moradabad molds without synthetic varnish, carrying steady altar ballast from 340 g to 1,180 g.',
  },
  {
    label: 'Natural Himalayan seed.',
    body: 'Five-mukhi Rudraksha inspected groove by groove and knotted by hand between every bead on unbleached cotton cord.',
  },
  {
    label: 'Published Indian metrology.',
    body: 'Net gram weights, millimeter dimensions, HSN codes, and GST-inclusive INR figures printed openly before checkout.',
  },
];

const EDITORIAL_FAQ = [
  {
    q: 'How should unlacquered Moradabad brass be cleaned at home?',
    a: 'Wash cooled brass in warm water with mild soap and dry immediately with a soft cotton cloth. Daily oil lighting deepens the natural antique patina; rub lightly with tamarind paste or lemon and salt whenever you prefer a brighter sheen.',
  },
  {
    q: 'When do orders leave Mumbai, and what does Pan-India delivery cost?',
    a: 'Orders placed Monday to Saturday before 2:00 PM IST dispatch the same working day from our Mumbai studio. Pan-India shipping is complimentary above ₹1,499; standard parcels carry a flat ₹99 courier fee verified by 6-digit PIN.',
  },
  {
    q: 'Are net gram weights, millimeter dimensions, and GST included upfront?',
    a: 'Yes. Every edition lists its bench-verified weight in grams, exact outer geometry in millimeters, country of origin, and final tax-inclusive INR figure before you open the bag or checkout.',
  },
  {
    q: 'What if a brass lamp or hammered thali arrives damaged in transit?',
    a: 'Every piece travels plastic-free inside partitioned double-walled kraft cartons. Share photographs within 48 hours of delivery from your account or order tracker for a ₹0 replacement dispatch.',
  },
  {
    q: 'How are the 108-bead Rudraksha malas strung and cared for?',
    a: 'Each five-mukhi seed is hand-knotted individually on unbleached braided cotton cord finished with a raw silk tassel. Remove before bathing or applying oils, wipe gently with a dry cloth, and rest in the included cotton pouch.',
  },
];

export function HomePageView({
  categories,
  products,
  wishlistKeys,
  onNavigate,
  onQuickAdd,
  onQuickView,
  onToggleWishlist,
  onOpenSearch,
  onOpenCraftGuide,
}: HomePageViewProps) {
  useSeoHead({
    title: 'Chintamani — Cast Brass & Ritual Objects',
    description:
      'Sand-cast solid brass oil lamps, hand-knotted 108-bead Rudraksha malas, hammered puja thalis, and engraved copper pendants made in India with published gram weights and tax-inclusive INR pricing.',
    canonicalPath: '/',
  });

  const stage1Ref = useRef<HTMLElement | null>(null);
  const stage2Ref = useRef<HTMLElement | null>(null);

  // Single rAF-throttled scroll handler writing CSS custom properties across pinned stages
  useEffect(() => {
    let rafId = 0;
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const updateFrame = () => {
      rafId = 0;
      const vh = window.innerHeight || 900;
      const docHeight = document.documentElement.scrollHeight || vh;
      const scrollY = window.scrollY || window.pageYOffset || 0;

      const globalP = computeScrollProgress(scrollY, docHeight, vh);
      document.documentElement.style.setProperty('--scroll-progress', globalP.toFixed(4));

      if (prefersReduced) {
        return;
      }

      if (stage1Ref.current) {
        const rect = stage1Ref.current.getBoundingClientRect();
        const p1 = computeStageProgress(rect.top, rect.height, vh);
        stage1Ref.current.style.setProperty('--p', p1.toFixed(4));
      }

      if (stage2Ref.current) {
        const rect = stage2Ref.current.getBoundingClientRect();
        const p2 = computeStageProgress(rect.top, rect.height, vh);
        stage2Ref.current.style.setProperty('--p', p2.toFixed(4));
      }
    };

    const schedule = () => {
      if (rafId !== 0) return;
      rafId = window.requestAnimationFrame(updateFrame);
    };

    // Initial synchronous paint
    updateFrame();

    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule, { passive: true });

    return () => {
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
      if (rafId !== 0) {
        window.cancelAnimationFrame(rafId);
      }
      document.documentElement.style.setProperty('--scroll-progress', '0');
    };
  }, []);

  const wordmarkFontSize = computeWordmarkFontSize(HOUSE_NAME.length);

  const scrollToStatement = () => {
    const target = document.getElementById('house-statement');
    if (target) {
      target.scrollIntoView({ behavior: 'smooth' });
    }
  };

  return (
    <div className="bg-[var(--plaster)] text-[var(--black)]">
      {/* ====================================================================
          PINNED STAGE 1 (300svh) — MULTIPLY-BLENDED PHOTOGRAPHIC HERO
          ==================================================================== */}
      <section
        ref={stage1Ref}
        aria-label="Chintamani house introduction"
        className="ed-stage-hero"
        data-testid="stage-hero"
        style={{ '--p': '0' } as CSSProperties}
      >
        <div className="ed-stage-hero__pin">
          {/* Poster Type Block: Caveat Brush pink overline (Script Moment 1) + Bodoni 600 Wordmark */}
          <div className="ed-hero-type">
            <p
              data-rev="in"
              className="ed-script ed-script--tilt-left ed-hero-overline"
              style={{ '--d': '40ms' } as CSSProperties}
            >
              Cast in Moradabad, weighed by hand
            </p>
            <h1
              className="ed-hero-wordmark"
              style={{ fontSize: wordmarkFontSize }}
            >
              {HOUSE_NAME}
            </h1>
          </div>

          {/* High-key Still-Life Photograph in mix-blend-mode: multiply
              so the Bodoni letterforms read as printed directly into the vessels & plaster */}
          <img
            src={EDITORIAL_HERO_MULTIPLY_IMAGE}
            alt="Sculptural unlacquered solid brass oil lamps, hammered brass vessel, and coiled natural Rudraksha mala resting on sunlit pale plaster"
            loading="eager"
            fetchPriority="high"
            referrerPolicy="no-referrer"
            className="ed-hero-photo"
          />

          {/* Three darker mono straps pinned across the base (darker navy ink so they never wash out) */}
          <div className="ed-hero-straps">
            <div className="wrap ed-hero-straps__grid">
              <p
                data-rev="in"
                className="ed-hero-strap"
                style={{ '--d': '60ms' } as CSSProperties}
              >
                NO. 01 — MORADABAD &amp; JAIPUR FOUNDRIES
              </p>
              <p
                data-rev="in"
                className="ed-hero-strap md:text-center"
                style={{ '--d': '120ms' } as CSSProperties}
              >
                PUBLISHED GRAM WEIGHTS · TAX-INCLUSIVE INR
              </p>
              <div
                data-rev="in"
                className="md:text-right"
                style={{ '--d': '180ms' } as CSSProperties}
              >
                <button
                  type="button"
                  onClick={scrollToStatement}
                  className="ed-hero-strap ts-link cursor-pointer"
                >
                  SCROLL TO ENTER THE ARCHIVE ↓
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ====================================================================
          INTERLEAVED BAND 1 — BLUSH STATEMENT BAND (#F3D6DC)
          ==================================================================== */}
      <section
        id="house-statement"
        aria-labelledby="statement-heading"
        className="ed-band-blush"
      >
        <div className="wrap space-y-12 sm:space-y-16">
          <p
            data-rev=""
            className="ed-furniture text-[var(--navy)]"
            style={{ '--d': '40ms' } as CSSProperties}
          >
            THE HOUSE — CAST BRASS &amp; RITUAL OBJECTS
          </p>

          <h2 id="statement-heading" className="ed-statement">
            <SplitWords
              baseDelayMs={60}
              stepMs={38}
              segments={[
                { text: 'Every lamp is poured in heavy brass,' },
                { text: 'weighed on the bench before packing,', italic: true },
                { text: 'and left' },
                {
                  text: 'never lacquered',
                  script: true,
                  className: 'ed-script--tilt-soft text-[1.08em] px-1',
                },
                { text: 'so daily oil light deepens its rim.' },
              ]}
            />
          </h2>

          <div className="border-t border-[var(--line-strong)] pt-10 grid grid-cols-1 md:grid-cols-3 gap-8 lg:gap-12">
            {STATEMENT_COLUMNS.map((col, idx) => (
              <div
                key={col.label}
                data-rev=""
                className="space-y-3"
                style={{ '--d': `${70 + idx * 80}ms` } as CSSProperties}
              >
                <p className="font-sans text-[15px] leading-[1.68] text-[var(--ink-soft)]">
                  <strong className="font-semibold text-[var(--ink)]">{col.label} </strong>
                  <SplitWords text={col.body} baseDelayMs={100 + idx * 70} stepMs={38} />
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ====================================================================
          PINNED STAGE 2 (320svh) — BOTTOM-UP CLIP-PATH IMAGE REVEAL
          ==================================================================== */}
      <section
        ref={stage2Ref}
        aria-label="Foundry craft reveal"
        className="ed-stage-reveal"
        data-testid="stage-reveal"
        style={{ '--p': '0' } as CSSProperties}
      >
        <div className="ed-stage-reveal__pin">
          <div className="ed-reveal-photo-layer">
            <img
              src={EDITORIAL_STRIP_REVEAL_IMAGE}
              alt="Hand-hammered solid brass puja thali plate, kumkum katoris, cotton wicks, and carved wooden casting flask in afternoon sunlight"
              loading="eager"
              referrerPolicy="no-referrer"
              className="ed-reveal-photo"
            />
          </div>

          <div className="ed-reveal-headline-wrap">
            <h2 className="ed-reveal-headline">
              Hand-beaten brass, <em className="italic font-normal">still warm</em> from the bench
            </h2>
          </div>

          <div className="ed-reveal-caption" data-testid="stage-reveal-caption">
            <p className="ed-furniture text-[var(--sage)] mb-2">
              FOUNDRY PLATE 02 — MORADABAD ATELIER
            </p>
            <p className="text-[15px] leading-[1.55] text-[var(--plaster)]">
              <SplitWords
                immediate
                text="A 260 mm hammered brass thali resting beside carved teak sand-casting flasks and hand-rolled cotton wicks in oblique afternoon light."
                baseDelayMs={0}
                stepMs={38}
              />
            </p>
          </div>
        </div>
      </section>

      {/* ====================================================================
          INTERLEAVED BAND 2 — SCROLL-CHOREOGRAPHED HORIZONTAL PRODUCT SHOWCASE
          ==================================================================== */}
      <EditorialProductShowcase
        categories={categories}
        products={products}
        wishlistKeys={wishlistKeys}
        onNavigate={onNavigate}
        onQuickAdd={onQuickAdd}
        onQuickView={onQuickView}
        onToggleWishlist={onToggleWishlist}
        onOpenSearch={onOpenSearch}
      />

      {/* ====================================================================
          SECTION 5 — MINIMALIST GSAP EDITORIAL DIPTYCH (OBSIDIAN BRONZE)
          ==================================================================== */}
      <EditorialDiptychSection onNavigate={onNavigate} />

      {/* ====================================================================
          INTERLEAVED BAND 3 — BLUSH FAQ BAND (#F5D9DF)
          ==================================================================== */}
      <section aria-labelledby="faq-heading" className="ed-band-faq">
        <div className="wrap">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-start">
            <div className="lg:col-span-5 space-y-5">
              <p
                data-rev=""
                className="ed-furniture text-[var(--navy)]"
                style={{ '--d': '40ms' } as CSSProperties}
              >
                QUESTIONS, CARE &amp; DISPATCH
              </p>

              <h2
                id="faq-heading"
                className="text-[clamp(2rem,3.8vw,3.25rem)] leading-[1.08] tracking-[-0.03em] text-[var(--black)]"
              >
                <SplitWords
                  baseDelayMs={60}
                  stepMs={38}
                  segments={[
                    { text: 'Before you' },
                    { text: 'open the carton', italic: true },
                  ]}
                />
              </h2>

              {/* Script Moment #3 — third and final Caveat Brush pink rotated mark */}
              <p
                data-rev=""
                className="ed-script ed-script--tilt-right text-[clamp(1.45rem,2.4vw,2rem)]"
                style={{ '--d': '160ms' } as CSSProperties}
              >
                packed without plastic
              </p>

              <p className="text-[16px] leading-[1.65] text-[var(--ink-soft)] max-w-md">
                <SplitWords
                  baseDelayMs={180}
                  stepMs={38}
                  text="Every piece leaves our Mumbai studio in double-walled kraft paperboard with printed care notes and legal metrology declarations."
                />
              </p>

              <div
                data-rev=""
                className="pt-2 flex flex-wrap items-center gap-3"
                style={{ '--d': '240ms' } as CSSProperties}
              >
                <button
                  type="button"
                  onClick={() => onNavigate('/journal')}
                  className="btn btn--primary"
                >
                  Read Journal
                </button>
                <button
                  type="button"
                  onClick={onOpenCraftGuide}
                  className="btn btn--secondary"
                >
                  Open Craft Guide
                </button>
              </div>
            </div>

            {/* Native <details> rows with CSS-only hairline plus */}
            <div className="lg:col-span-7 ed-faq-list">
              {EDITORIAL_FAQ.map((item, idx) => (
                <details key={item.q} className="ed-faq-item">
                  <summary
                    data-rev=""
                    className="ed-faq-summary"
                    style={{ '--d': `${idx * 75}ms` } as CSSProperties}
                  >
                    <span>{item.q}</span>
                    <span className="ed-faq-plus" aria-hidden="true" />
                  </summary>
                  <div className="ed-faq-answer">
                    <p>{item.a}</p>
                  </div>
                </details>
              ))}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
