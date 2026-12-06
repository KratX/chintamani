import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowRight, Check, ShoppingBag, X } from 'lucide-react';
import type { SeedProduct, SeedVariant } from '../../data/seed-catalog-preview.ts';
import { usePrefersReducedMotion } from '../motion/AnimePrimitives.tsx';
import {
  EditorialImage,
  FoundryHallmark,
  LuxButton,
  formatWeightGrams,
} from '../storefront/StorefrontMotifs.tsx';
import { SlidingInrPrice } from './SlidingNumber.tsx';

export function ProductQuickViewModal({
  product,
  onClose,
  onAddToBag,
  onNavigateProduct,
}: {
  product: SeedProduct | null;
  onClose: () => void;
  onAddToBag: (product: SeedProduct, variant: SeedVariant, quantity: number) => void;
  onNavigateProduct: (slug: string) => void;
}) {
  const [selectedVariantId, setSelectedVariantId] = useState<string>('');
  const reduced = usePrefersReducedMotion();

  useEffect(() => {
    if (product) {
      setSelectedVariantId(product.variants[0]?.id ?? '');
    }
  }, [product]);

  useEffect(() => {
    if (!product) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [product, onClose]);

  const variant =
    product?.variants.find((v) => v.id === selectedVariantId) ?? product?.variants[0] ?? null;

  return (
    <AnimatePresence>
      {product && variant && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: reduced ? 0 : 0.16 }}
          className="fixed inset-0 z-50 bg-[#161513]/55 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label={`Quick view: ${product.title}`}
          onClick={(e) => {
            if (e.target === e.currentTarget) onClose();
          }}
        >
          <motion.div
            initial={reduced ? undefined : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduced ? undefined : { opacity: 0, y: 6 }}
            transition={{ duration: reduced ? 0 : 0.2, ease: [0.22, 1, 0.36, 1] }}
            className="w-full max-w-3xl rounded-[var(--r-lg)] bg-[var(--card)] border border-[var(--line-strong)] shadow-[0_16px_48px_rgba(22,21,19,0.22)] grid grid-cols-1 md:grid-cols-12 overflow-hidden"
          >
            <div className="md:col-span-6 bg-[var(--g-alt)] border-b md:border-b-0 md:border-r border-[var(--line)]">
              <div className="aspect-[4/3] md:aspect-auto md:h-full w-full overflow-hidden">
                <EditorialImage
                  src={product.image}
                  alt={product.imageAlt}
                  fallbackTitle={product.title}
                  className="h-full w-full object-cover"
                />
              </div>
            </div>

            <div className="md:col-span-6 p-6 sm:p-8 flex flex-col justify-between gap-6">
              <div className="space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="space-y-1">
                    <p className="text-[13px] font-medium text-[var(--muted)]">
                      {product.categoryName} · {variant.sku}
                    </p>
                    <h2 className="font-display text-[26px] font-normal leading-[1.15] text-[var(--ink)]">
                      {product.title}
                    </h2>
                  </div>
                  <button
                    type="button"
                    onClick={onClose}
                    aria-label="Close quick view"
                    className="h-10 w-10 rounded-[var(--r-btn)] inline-flex items-center justify-center text-[var(--muted)] hover:text-[var(--ink)] cursor-pointer"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <div className="flex items-baseline gap-2.5 border-b border-[var(--line)] pb-4">
                  <SlidingInrPrice
                    minorPaise={variant.mrpMinor}
                    className="text-[22px] font-medium text-[var(--ink)]"
                  />
                  <span className="text-[13px] text-[var(--muted)]">Incl. of all taxes</span>
                </div>

                <p className="text-[16px] leading-[1.55] text-[var(--ink-soft)]">
                  {product.materialSummary}
                </p>

                <div className="space-y-2">
                  <p className="text-[13px] font-medium text-[var(--muted)]">Size and weight</p>
                  <div className="grid grid-cols-1 gap-2">
                    {product.variants.map((v) => {
                      const active = v.id === variant.id;
                      return (
                        <button
                          key={v.id}
                          type="button"
                          onClick={() => setSelectedVariantId(v.id)}
                          className={`min-h-[44px] flex items-center justify-between gap-3 px-4 py-2.5 rounded-[var(--r-btn)] text-left text-[14px] border transition-colors cursor-pointer ${
                            active
                              ? 'border-[var(--ink)] bg-[var(--g-main)] text-[var(--ink)]'
                              : 'border-[var(--line)] bg-[var(--card)] text-[var(--muted)] hover:border-[var(--line-strong)]'
                          }`}
                        >
                          <span className="inline-flex items-center gap-2 font-medium">
                            {active && <Check className="h-4 w-4 text-[var(--action)]" />}
                            {v.label}
                          </span>
                          <span className="font-mono tabular-nums text-[var(--ink)]">
                            {formatWeightGrams(v.weightGrams)}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="pt-1">
                  <FoundryHallmark>{variant.dimensionsMm}</FoundryHallmark>
                </div>
              </div>

              <div className="space-y-3 pt-4 border-t border-[var(--line)]">
                <LuxButton
                  variant="primary"
                  size="lg"
                  disabled={variant.stockState === 'out_of_stock'}
                  onClick={() => {
                    onAddToBag(product, variant, 1);
                    onClose();
                  }}
                  className="w-full"
                >
                  <ShoppingBag className="h-4 w-4" />
                  <span>
                    {variant.stockState === 'out_of_stock'
                      ? 'Out of stock'
                      : variant.stockState === 'backorderable'
                        ? 'Reserve backorder'
                        : 'Add to bag'}
                  </span>
                </LuxButton>

                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onNavigateProduct(product.slug);
                  }}
                  className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 text-[14px] font-medium text-[var(--ink)] hover:text-[var(--action)] transition-colors cursor-pointer"
                >
                  <span>Open full product page</span>
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
