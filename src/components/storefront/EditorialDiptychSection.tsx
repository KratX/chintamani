import { useRef } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { useGSAP } from '@gsap/react';
import { ArrowRight } from 'lucide-react';
import { HERO_PHOTO_DARK_IMAGE } from '../../data/seed-catalog-preview.ts';

gsap.registerPlugin(ScrollTrigger);

export interface EditorialDiptychSectionProps {
  onNavigate: (path: string) => void;
}

/**
 * Minimalist Post-Showcase Editorial Diptych (Aesop / Loewe luxury rhythm) powered by GSAP + ScrollTrigger.
 * Intentionally uncluttered: one atmospheric dark-basalt photograph with scrubbed GSAP depth parallax
 * paired with generous obsidian whitespace, a drawn gold hairline rule, masked Cormorant Garamond
 * display lines, one concise gifting & craft paragraph, and a single understated CTA.
 */
export function EditorialDiptychSection({ onNavigate }: EditorialDiptychSectionProps) {
  const sectionRef = useRef<HTMLElement | null>(null);

  useGSAP(
    () => {
      const mm = gsap.matchMedia();

      mm.add('(prefers-reduced-motion: no-preference)', () => {
        // 1. Curtain clip-path reveal + calm scrubbed depth parallax on the photograph
        gsap.fromTo(
          '.ed-diptych__frame',
          { clipPath: 'inset(10% 0% 0% 0%)', opacity: 0.72 },
          {
            clipPath: 'inset(0% 0% 0% 0%)',
            opacity: 1,
            duration: 1.05,
            ease: 'power3.out',
            scrollTrigger: {
              trigger: sectionRef.current,
              start: 'top 82%',
              once: true,
            },
          },
        );

        gsap.fromTo(
          '.ed-diptych__img',
          { yPercent: -6, scale: 1.12 },
          {
            yPercent: 6,
            scale: 1.02,
            ease: 'none',
            scrollTrigger: {
              trigger: sectionRef.current,
              start: 'top bottom',
              end: 'bottom top',
              scrub: 0.85,
              invalidateOnRefresh: true,
            },
          },
        );

        // 2. Deliberate staggered typographic entrance on the right editorial column
        const tl = gsap.timeline({
          scrollTrigger: {
            trigger: sectionRef.current,
            start: 'top 76%',
            once: true,
          },
        });

        tl.from('.ed-diptych__eyebrow', {
          y: 16,
          opacity: 0,
          duration: 0.65,
          ease: 'power3.out',
        })
          .from(
            '.ed-diptych__line-inner',
            {
              yPercent: 108,
              duration: 0.9,
              stagger: 0.11,
              ease: 'power4.out',
            },
            '-=0.4',
          )
          .from(
            '.ed-diptych__rule',
            {
              scaleX: 0,
              duration: 0.8,
              ease: 'power3.inOut',
            },
            '-=0.55',
          )
          .from(
            '.ed-diptych__copy',
            {
              y: 18,
              opacity: 0,
              duration: 0.75,
              ease: 'power3.out',
            },
            '-=0.45',
          )
          .from(
            '.ed-diptych__cta',
            {
              y: 14,
              opacity: 0,
              duration: 0.65,
              ease: 'power3.out',
            },
            '-=0.45',
          );
      });

      return () => mm.revert();
    },
    { scope: sectionRef },
  );

  return (
    <section
      ref={sectionRef}
      id="atelier-diptych"
      aria-labelledby="diptych-heading"
      data-testid="atelier-diptych"
      className="ed-diptych"
    >
      <div className="wrap">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-16 items-center">
          {/* Left: Single Clean Full-Frame Editorial Photograph (Zero Overlays, GSAP Scrub Parallax) */}
          <div className="lg:col-span-7">
            <div className="ed-diptych__frame">
              <img
                src={HERO_PHOTO_DARK_IMAGE}
                alt="Hand-cast solid brass oil lamp and coiled five-mukhi Rudraksha mala resting on matte dark basalt in oblique evening light"
                loading="eager"
                referrerPolicy="no-referrer"
                className="ed-diptych__img"
              />
            </div>
          </div>

          {/* Right: Quiet Luxury Narrative + Drawn Gold Hairline + Single Understated CTA */}
          <div className="lg:col-span-5 max-w-[440px] space-y-7">
            <p className="ed-diptych__eyebrow ed-furniture text-[var(--gold-light)]">
              THE GIFTING ATELIER
            </p>

            <h2
              id="diptych-heading"
              className="font-display text-[clamp(2.35rem,4.2vw,3.85rem)] font-medium leading-[1.03] tracking-[-0.025em] text-[var(--plaster)]"
            >
              <span className="ed-diptych__line">
                <span className="ed-diptych__line-inner">Prepared for</span>
              </span>
              <span className="ed-diptych__line">
                <span className="ed-diptych__line-inner italic font-normal text-[var(--gold-light)]">
                  a quiet altar
                </span>
              </span>
            </h2>

            <div className="ed-diptych__rule" aria-hidden="true" />

            <p className="ed-diptych__copy font-sans text-[15.5px] leading-[1.72] text-[var(--ink-dark-soft)]">
              Each brass lamp and hand-knotted mala leaves our Mumbai studio weighed on the bench,
              wrapped plastic-free in heavy kraft board, and paired with cotton wicks for immediate
              evening lighting or housewarming gifting.
            </p>

            <div className="ed-diptych__cta pt-1">
              <button
                type="button"
                onClick={() => onNavigate('/collections/daily-sandhya-essentials')}
                className="btn btn--dark-secondary btn--lg group"
              >
                <span>Explore Daily Sandhya Edit</span>
                <ArrowRight
                  className="h-4 w-4 transition-transform duration-300 group-hover:translate-x-1"
                  strokeWidth={1.4}
                />
              </button>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
