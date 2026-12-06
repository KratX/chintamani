import { useState, type FormEvent } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowRight, Check, Minus, Plus, ShoppingBag, Tag, Trash2, X } from 'lucide-react';
import { ApiClientError } from '../../lib/auth-client.ts';
import { formatInrMinor } from '../../lib/format-inr.ts';
import { computeShippingProgress } from '../../lib/gallery-interactions.ts';
import type { CartSummaryDto } from '../../services/commerce-store.ts';
import { SlidingCount, SlidingInrPrice } from '../gallery/SlidingNumber.tsx';
import { usePrefersReducedMotion } from '../motion/AnimePrimitives.tsx';
import { EditorialImage, LuxButton } from './StorefrontMotifs.tsx';
import type { BagLineItem } from './StorefrontShell.tsx';

export interface SilentConciergeBagDrawerProps {
  open: boolean;
  cart: CartSummaryDto | null;
  bagItems: BagLineItem[];
  onClose: () => void;
  onNavigate: (path: string) => void;
  onUpdateBagQty: (cartItemId: string, delta: number) => void;
  onRemoveBagItem: (cartItemId: string) => void;
  onApplyCoupon: (code: string | null) => Promise<void>;
}

export function SilentConciergeBagDrawer({
  open,
  cart,
  bagItems,
  onClose,
  onNavigate,
  onUpdateBagQty,
  onRemoveBagItem,
  onApplyCoupon,
}: SilentConciergeBagDrawerProps) {
  const [couponInput, setCouponInput] = useState('');
  const [couponBusy, setCouponBusy] = useState(false);
  const [couponError, setCouponError] = useState<string | null>(null);
  const reduced = usePrefersReducedMotion();

  const subtotalMinor =
    cart?.pricing.merchandiseSubtotalMinor ??
    bagItems.reduce((sum, item) => sum + item.unitPriceMinor * item.quantity, 0);
  const discountMinor = cart?.pricing.appliedOffer?.discountMinor ?? 0;
  const grandTotalMinor =
    cart?.pricing.estimatedTotalMinor ?? Math.max(0, subtotalMinor - discountMinor);
  const totalCount = bagItems.reduce((sum, item) => sum + item.quantity, 0);

  const shippingState = computeShippingProgress(
    subtotalMinor,
    cart?.pricing.freeShippingThresholdMinor,
  );

  const handleApplyCouponSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const cleaned = couponInput.trim().toUpperCase();
    if (!cleaned) return;
    setCouponBusy(true);
    setCouponError(null);
    try {
      await onApplyCoupon(cleaned);
      setCouponInput('');
    } catch (err) {
      setCouponError(
        err instanceof ApiClientError ? err.message : 'Unable to apply coupon code.',
      );
    } finally {
      setCouponBusy(false);
    }
  };

  const handleRemoveCoupon = async () => {
    setCouponBusy(true);
    setCouponError(null);
    try {
      await onApplyCoupon(null);
    } catch (err) {
      setCouponError(err instanceof ApiClientError ? err.message : 'Unable to remove coupon.');
    } finally {
      setCouponBusy(false);
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: reduced ? 0 : 0.18 }}
          className="fixed inset-0 z-50 flex justify-end bg-[#161513]/55"
          role="dialog"
          aria-modal="true"
          aria-label="Shopping Bag"
          onClick={(e) => {
            if (e.target === e.currentTarget) onClose();
          }}
        >
          <motion.aside
            initial={reduced ? undefined : { x: '100%' }}
            animate={{ x: 0 }}
            exit={reduced ? undefined : { x: '100%' }}
            transition={{ duration: reduced ? 0 : 0.26, ease: [0.22, 1, 0.36, 1] }}
            className="w-full max-w-md bg-[var(--g-main)] border-l border-[var(--line-strong)] h-full flex flex-col shadow-[0_16px_48px_rgba(22,21,19,0.22)]"
          >
            {/* Header */}
            <div className="flex items-center justify-between border-b border-[var(--line)] bg-[var(--card)] px-6 py-4">
              <div className="flex items-center gap-2">
                <ShoppingBag className="h-4 w-4 text-[var(--ink)]" strokeWidth={1.5} />
                <h2 className="font-display text-[20px] font-normal text-[var(--ink)]">
                  Shopping bag
                </h2>
                <SlidingCount
                  value={totalCount}
                  className="text-[13px] font-mono tabular-nums text-[var(--muted)] border-l border-[var(--line)] pl-2.5"
                />
              </div>
              <button
                type="button"
                aria-label="Close shopping bag"
                onClick={onClose}
                className="h-10 w-10 -mr-2 inline-flex items-center justify-center rounded-[var(--r-btn)] text-[var(--muted)] hover:text-[var(--ink)] hover:bg-[var(--g-main)] transition-colors cursor-pointer"
              >
                <X className="h-4 w-4" strokeWidth={1.5} />
              </button>
            </div>

            {/* Free-Shipping Progress Bar */}
            {bagItems.length > 0 && (
              <div className="bg-[var(--g-alt)] border-b border-[var(--line)] px-6 py-4 space-y-2">
                <div className="flex items-center justify-between gap-2 text-[13px]">
                  {shippingState.unlocked ? (
                    <span className="inline-flex items-center gap-1.5 font-medium text-[#16a34a]">
                      <Check className="h-4 w-4" strokeWidth={1.5} />
                      Complimentary pan-India shipping unlocked
                    </span>
                  ) : (
                    <span className="text-[var(--ink-soft)]">
                      Add{' '}
                      <SlidingInrPrice
                        minorPaise={shippingState.remainingMinor}
                        className="font-medium text-[var(--ink)]"
                      />{' '}
                      for complimentary shipping
                    </span>
                  )}
                  <span className="font-mono tabular-nums text-[13px] text-[var(--muted)]">
                    {shippingState.percent}%
                  </span>
                </div>
                <div className="h-1 w-full rounded-[2px] bg-[var(--line)] overflow-hidden">
                  <motion.div
                    initial={false}
                    animate={{ width: `${shippingState.percent}%` }}
                    transition={{ duration: reduced ? 0 : 0.28, ease: [0.22, 1, 0.36, 1] }}
                    className="h-full bg-[var(--accent)]"
                  />
                </div>
              </div>
            )}

            {/* Itemized Bag List */}
            <div className="flex-1 overflow-y-auto gallery-scroll px-6 py-5 space-y-4">
              {bagItems.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-center py-12 space-y-4">
                  <ShoppingBag className="h-7 w-7 text-[var(--muted)]" />
                  <div className="space-y-1.5">
                    <p className="font-display text-[26px] font-normal text-[var(--ink)]">
                      Your bag is empty
                    </p>
                    <p className="text-[16px] leading-[1.55] text-[var(--ink-soft)] max-w-xs">
                      Explore sand-cast brass lamps, knotted Rudraksha malas, and hammered puja sets.
                    </p>
                  </div>
                  <LuxButton
                    variant="primary"
                    size="md"
                    onClick={() => {
                      onClose();
                      onNavigate('/shop');
                    }}
                  >
                    Browse catalogue
                  </LuxButton>
                </div>
              ) : (
                <AnimatePresence initial={false}>
                  {bagItems.map((item) => (
                    <motion.div
                      key={item.cartItemId}
                      layout={!reduced}
                      initial={reduced ? undefined : { opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={reduced ? undefined : { opacity: 0, x: 24 }}
                      transition={{ duration: reduced ? 0 : 0.2 }}
                      className="flex gap-4 bg-[var(--card)] border border-[var(--line)] rounded-[var(--r-md)] p-4"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onNavigate(`/product/${item.productSlug}`);
                        }}
                        className="h-20 w-20 rounded-[var(--r-btn)] bg-[var(--g-alt)] border border-[var(--line)] overflow-hidden shrink-0 cursor-pointer"
                      >
                        <EditorialImage
                          src={item.image}
                          alt={item.productTitle}
                          fallbackTitle={item.productTitle}
                          className="h-full w-full object-cover"
                        />
                      </button>

                      <div className="flex-1 min-w-0 flex flex-col justify-between gap-2.5">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0 space-y-0.5">
                            <p className="text-[13px] text-[var(--muted)] truncate">
                              {item.categoryName}
                            </p>
                            <button
                              type="button"
                              onClick={() => {
                                onClose();
                                onNavigate(`/product/${item.productSlug}`);
                              }}
                              className="text-left font-display text-[17px] leading-snug text-[var(--ink)] hover:text-[var(--action)] transition-colors cursor-pointer line-clamp-1"
                            >
                              {item.productTitle}
                            </button>
                            <p className="text-[13px] text-[var(--ink-soft)] truncate">
                              {item.variantLabel}
                            </p>
                          </div>

                          <button
                            type="button"
                            aria-label={`Remove ${item.productTitle}`}
                            onClick={() => onRemoveBagItem(item.cartItemId)}
                            className="h-9 w-9 -mr-1.5 -mt-1 inline-flex items-center justify-center rounded-[var(--r-btn)] text-[var(--muted)] hover:text-[#9b2c2c] transition-colors cursor-pointer shrink-0"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>

                        <div className="flex items-center justify-between gap-2 pt-1">
                          <div className="inline-flex items-center rounded-[var(--r-btn)] border border-[var(--line-strong)] bg-[var(--g-main)] overflow-hidden">
                            <button
                              type="button"
                              aria-label={`Decrease quantity for ${item.productTitle}`}
                              onClick={() => onUpdateBagQty(item.cartItemId, -1)}
                              className="h-9 w-9 inline-flex items-center justify-center text-[var(--ink)] hover:bg-[var(--g-alt)] cursor-pointer"
                            >
                              <Minus className="h-3.5 w-3.5" />
                            </button>
                            <span className="w-8 text-center font-mono tabular-nums text-[14px] text-[var(--ink)]">
                              {item.quantity}
                            </span>
                            <button
                              type="button"
                              aria-label={`Increase quantity for ${item.productTitle}`}
                              onClick={() => onUpdateBagQty(item.cartItemId, 1)}
                              className="h-9 w-9 inline-flex items-center justify-center text-[var(--ink)] hover:bg-[var(--g-alt)] cursor-pointer"
                            >
                              <Plus className="h-3.5 w-3.5" />
                            </button>
                          </div>

                          <SlidingInrPrice
                            minorPaise={item.unitPriceMinor * item.quantity}
                            className="text-[15px] font-medium text-[var(--ink)]"
                          />
                        </div>
                      </div>
                    </motion.div>
                  ))}
                </AnimatePresence>
              )}
            </div>

            {/* Footer Totals & Checkout CTA */}
            {bagItems.length > 0 && (
              <div className="border-t border-[var(--line)] bg-[var(--card)] px-6 py-5 space-y-4">
                {/* Inline Coupon Row */}
                <div className="space-y-2">
                  {cart?.appliedCouponCode ? (
                    <div className="flex items-center justify-between rounded-[var(--r-btn)] bg-[#e5ede8] border border-[var(--action)]/30 px-3.5 py-2.5 text-[13px]">
                      <span className="inline-flex items-center gap-2 text-[var(--ink)] font-medium">
                        <Tag className="h-3.5 w-3.5 text-[var(--action)]" />
                        Code <span className="font-mono">{cart.appliedCouponCode}</span> applied
                      </span>
                      <button
                        type="button"
                        disabled={couponBusy}
                        onClick={handleRemoveCoupon}
                        className="text-[var(--muted)] hover:text-[var(--ink)] underline underline-offset-4 cursor-pointer"
                      >
                        Remove
                      </button>
                    </div>
                  ) : (
                    <form onSubmit={handleApplyCouponSubmit} className="flex gap-2">
                      <input
                        type="text"
                        value={couponInput}
                        onChange={(e) => setCouponInput(e.target.value)}
                        placeholder="Promo code (e.g. SANDHYA10)"
                        aria-label="Coupon code"
                        className="flex-1 min-h-[44px] rounded-[var(--r-btn)] border border-[var(--line-strong)] bg-[var(--g-main)] px-3.5 py-2 text-[14px] text-[var(--ink)] placeholder:text-[var(--muted)] focus:outline-none focus:border-[var(--action)] focus:bg-[var(--card)]"
                      />
                      <LuxButton
                        type="submit"
                        variant="secondary"
                        size="sm"
                        disabled={couponBusy || !couponInput.trim()}
                      >
                        Apply
                      </LuxButton>
                    </form>
                  )}
                  {couponError && <p className="text-[13px] text-[#9b2c2c]">{couponError}</p>}
                </div>

                {/* Rolling INR Breakdown */}
                <div className="space-y-2 text-[14px] border-t border-[var(--line)] pt-4">
                  <div className="flex items-center justify-between text-[var(--muted)]">
                    <span>Subtotal (Incl. GST)</span>
                    <SlidingInrPrice minorPaise={subtotalMinor} className="text-[var(--ink)]" />
                  </div>
                  {discountMinor > 0 && (
                    <div className="flex items-center justify-between text-[var(--action)]">
                      <span>Coupon savings</span>
                      <span className="font-mono tabular-nums">
                        −{formatInrMinor(discountMinor)}
                      </span>
                    </div>
                  )}
                  <div className="flex items-center justify-between text-[var(--muted)]">
                    <span>Shipping</span>
                    <span className="font-mono text-[13px] text-[var(--ink-soft)]">
                      {shippingState.unlocked ? 'Complimentary' : 'Calculated at checkout'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between pt-2.5 border-t border-[var(--line)] font-medium text-[var(--ink)]">
                    <span>Estimated total</span>
                    <SlidingInrPrice minorPaise={grandTotalMinor} className="text-[17px]" />
                  </div>
                </div>

                <LuxButton
                  variant="primary"
                  size="lg"
                  onClick={() => {
                    onClose();
                    onNavigate('/checkout');
                  }}
                  className="w-full"
                >
                  <span>Proceed to checkout</span>
                  <ArrowRight className="h-4 w-4" />
                </LuxButton>
              </div>
            )}
          </motion.aside>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
