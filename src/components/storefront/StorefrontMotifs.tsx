import { useState, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { Eye, Heart, Plus } from 'lucide-react';
import type { SeedProduct, SeedVariant } from '../../data/seed-catalog-preview.ts';
import { formatInrMinor } from '../../lib/format-inr.ts';

/**
 * Format net weight in grams consistently with thousands separators (e.g. "1,180 g").
 */
export function formatWeightGrams(grams: number): string {
  return `${Math.round(grams).toLocaleString('en-IN')} g`;
}

/**
 * Didone Editorial Wordmark: pure Bodoni Moda roman wordmark, zero icon clutter, zero radii.
 */
export function ChintamaniWordmark({ dark = false }: { dark?: boolean }) {
  return (
    <span
      className={`font-display text-[24px] font-semibold leading-none tracking-[-0.02em] whitespace-nowrap shrink-0 ${
        dark ? 'text-[var(--plaster)]' : 'text-[var(--ink)]'
      }`}
    >
      Chintamani
    </span>
  );
}

/**
 * Editorial small-caps metrology furniture line (10.5px, +0.18em tracking, weight 500).
 */
export function FoundryHallmark({
  children,
  dark = false,
  className = '',
}: {
  children: ReactNode;
  dark?: boolean;
  className?: string;
}) {
  return (
    <span
      className={`inline-flex items-center gap-2 ed-furniture tabular-nums ${
        dark ? 'text-[var(--sage)]' : 'text-[var(--muted)]'
      } ${className}`}
    >
      <span className={`hallmark-dot ${dark ? 'hallmark-dot--dark' : ''}`} aria-hidden="true" />
      <span>{children}</span>
    </span>
  );
}

/**
 * Resilient editorial image frame with zero-broken-image plaster/paper fallback.
 */
export function EditorialImage({
  src,
  alt,
  fallbackTitle,
  className = '',
  loading = 'lazy',
  'data-developed': dataDeveloped,
}: {
  src: string;
  alt: string;
  fallbackTitle: string;
  className?: string;
  loading?: 'eager' | 'lazy';
  'data-developed'?: 'true' | 'false';
}) {
  const [failed, setFailed] = useState(false);

  if (failed || !src) {
    return (
      <div
        role="img"
        aria-label={alt}
        className={`flex flex-col items-center justify-center bg-[var(--paper-2)] text-center p-6 ${className}`}
      >
        <p className="font-display text-[16px] font-medium text-[var(--black)]">{fallbackTitle}</p>
        <p className="mt-1 ed-furniture text-[var(--muted)]">CHINTAMANI INDIA</p>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      loading={loading}
      referrerPolicy="no-referrer"
      data-developed={dataDeveloped}
      onError={() => setFailed(true)}
      className={className}
    />
  );
}

export type LuxButtonVariant = 'primary' | 'secondary' | 'ghost' | 'accent';
export type LuxButtonSize = 'sm' | 'md' | 'lg';

function buttonVariantClass(variant: LuxButtonVariant): string {
  if (variant === 'secondary') return 'btn--secondary';
  if (variant === 'ghost') return 'btn--ghost';
  if (variant === 'accent') return 'btn--pink';
  return 'btn--primary';
}

function buttonSizeClass(size: LuxButtonSize): string {
  if (size === 'sm') return 'btn--sm';
  if (size === 'lg') return 'btn--lg';
  return '';
}

/**
 * Sharp zero-radius Didone button primitive.
 */
export function LuxButton({
  variant = 'primary',
  size = 'md',
  className = '',
  type = 'button',
  children,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: LuxButtonVariant;
  size?: LuxButtonSize;
  children: ReactNode;
}) {
  return (
    <button
      type={type}
      className={`btn ${buttonVariantClass(variant)} ${buttonSizeClass(size)} ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
}

/**
 * Didone Editorial Product Card for /shop and collection catalogues:
 * - Plaster ground (#F7F7F4), hairline rules, zero radii, zero shadows
 * - Bodoni Moda titles + italic subtitles + dusty pink prices (#EF6F79)
 */
export function StorefrontProductCard({
  product,
  isWishlisted,
  onOpen,
  onQuickAdd,
  onQuickView,
  onToggleWishlist,
}: {
  product: SeedProduct;
  isWishlisted: boolean;
  onOpen: () => void;
  onQuickAdd: (variant?: SeedVariant) => void;
  onQuickView?: () => void;
  onToggleWishlist: () => void;
}) {
  const [selectedIdx, setSelectedIdx] = useState(0);
  const activeVariant = product.variants[selectedIdx] ?? product.variants[0];
  const isOut = activeVariant.stockState === 'out_of_stock';
  const isBackorder = activeVariant.stockState === 'backorderable';

  return (
    <article className="ts-card ts-card--linked flex flex-col justify-between">
      <div>
        <div className="relative aspect-[4/3] w-full bg-[var(--paper-1)] overflow-hidden border-b border-[var(--line)]">
          <button
            type="button"
            onClick={onOpen}
            aria-label={`View ${product.title}`}
            className="block h-full w-full cursor-pointer"
          >
            <EditorialImage
              src={product.image}
              alt={product.imageAlt}
              fallbackTitle={product.title}
              className="h-full w-full object-cover"
            />
          </button>

          <div className="absolute top-3 right-3 flex items-center gap-1.5">
            {onQuickView && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onQuickView();
                }}
                aria-label={`Quick view ${product.title}`}
                className="h-9 w-9 inline-flex items-center justify-center bg-[var(--plaster)] border border-[var(--line)] text-[var(--black)] hover:border-[var(--black)] transition-colors cursor-pointer"
              >
                <Eye className="h-4 w-4" strokeWidth={1.35} />
              </button>
            )}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onToggleWishlist();
              }}
              aria-label={
                isWishlisted
                  ? `Remove ${product.title} from saved objects`
                  : `Save ${product.title} to wishlist`
              }
              aria-pressed={isWishlisted}
              className="h-9 w-9 inline-flex items-center justify-center bg-[var(--plaster)] border border-[var(--line)] text-[var(--black)] hover:border-[var(--black)] transition-colors cursor-pointer"
            >
              <Heart
                strokeWidth={1.35}
                className={`h-4 w-4 ${
                  isWishlisted
                    ? 'fill-[var(--gold-antique)] text-[var(--gold-antique)]'
                    : 'text-current'
                }`}
              />
            </button>
          </div>
        </div>

        <div className="p-5 space-y-3">
          <div className="flex items-center justify-between gap-2 ed-furniture text-[var(--muted)]">
            <span className="truncate">{product.categoryName}</span>
            <span
              className={`shrink-0 ${
                isBackorder
                  ? 'text-[var(--gold-antique)]'
                  : isOut
                    ? 'text-[#9E3A33]'
                    : 'text-[var(--navy)]'
              }`}
            >
              {isBackorder ? 'BACKORDER' : isOut ? 'SOLD OUT' : 'IN STOCK'}
            </span>
          </div>

          <h3 className="font-display text-[22px] font-semibold leading-[1.2] tracking-[-0.015em] text-[var(--ink)]">
            <button
              type="button"
              onClick={onOpen}
              className="text-left hover:text-[var(--gold-antique)] transition-colors cursor-pointer"
            >
              {product.title}
            </button>
          </h3>

          <p className="font-sans text-[14px] leading-[1.55] text-[var(--ink-soft)] line-clamp-2">
            {product.subtitle.replace(/\.$/, '')}
          </p>

          {product.variants.length > 1 && (
            <div
              className="pt-1 flex flex-wrap items-center gap-2"
              role="group"
              aria-label={`Select size for ${product.title}`}
            >
              {product.variants.map((variant, idx) => {
                const active = idx === selectedIdx;
                const shortLabel = variant.label.split('·')[0].trim();
                return (
                  <button
                    key={variant.id}
                    type="button"
                    onClick={() => setSelectedIdx(idx)}
                    aria-pressed={active}
                    className={`h-8 px-3 ed-furniture border transition-colors cursor-pointer ${
                      active
                        ? 'border-[var(--ink)] bg-[var(--ink)] text-[var(--plaster)]'
                        : 'border-[var(--line)] bg-transparent text-[var(--ink-soft)] hover:border-[var(--ink)] hover:text-[var(--ink)]'
                    }`}
                  >
                    {shortLabel}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      <div className="px-5 pb-5 pt-4 border-t border-[var(--line)] flex items-center justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <p className="font-mono tabular-nums text-[16px] font-medium leading-none text-[var(--gold-antique)]">
            {formatInrMinor(activeVariant.mrpMinor)}
          </p>
          <FoundryHallmark className="truncate font-mono">
            {formatWeightGrams(activeVariant.weightGrams)} · INCL. GST
          </FoundryHallmark>
        </div>

        <button
          type="button"
          disabled={isOut}
          onClick={() => onQuickAdd(activeVariant)}
          className="btn btn--primary btn--sm"
        >
          <Plus className="h-3.5 w-3.5" strokeWidth={1.5} />
          <span>{isBackorder ? 'Reserve' : 'Add'}</span>
        </button>
      </div>
    </article>
  );
}
