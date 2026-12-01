import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { CheckCircle2, ShieldCheck, Star, ThumbsUp } from 'lucide-react';
import { ApiClientError } from '../../lib/auth-client.ts';
import {
  supportReviewApi,
  type ProductReviewsResponseDto,
} from '../../lib/support-review-client.ts';
import { Button, StatusIndicator } from '../ui/Primitives.tsx';

export interface ProductReviewsSectionProps {
  productSlug: string;
  productTitle: string;
  authToken: string | null;
  onOpenAuthModal: () => void;
}

function StarRow({ rating, size = 'sm' }: { rating: number; size?: 'sm' | 'md' }) {
  const cls = size === 'md' ? 'h-4 w-4' : 'h-3.5 w-3.5';
  const rounded = Math.round(rating);
  return (
    <span
      className="inline-flex items-center gap-0.5"
      aria-label={`${rating} out of 5 stars`}
    >
      {[1, 2, 3, 4, 5].map((star) => (
        <Star
          key={star}
          className={`${cls} ${
            star <= rounded
              ? 'fill-[#9A6B2F] text-[#9A6B2F]'
              : 'text-[#DFD6C7]'
          }`}
        />
      ))}
    </span>
  );
}

export function ProductReviewsSection({
  productSlug,
  productTitle,
  authToken,
  onOpenAuthModal,
}: ProductReviewsSectionProps) {
  const [data, setData] = useState<ProductReviewsResponseDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);

  // Review composer state
  const [selectedOrderNumber, setSelectedOrderNumber] = useState('');
  const [rating, setRating] = useState(5);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [votingReviewId, setVotingReviewId] = useState<string | null>(null);

  const loadReviews = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await supportReviewApi.getProductReviews(productSlug, authToken);
      setData(res);
      if (res.eligibleOrders.length > 0) {
        setSelectedOrderNumber((prev) =>
          res.eligibleOrders.some((o) => o.orderNumber === prev)
            ? prev
            : res.eligibleOrders[0].orderNumber,
        );
      } else {
        setSelectedOrderNumber('');
      }
    } catch (err) {
      setErrorMsg(
        err instanceof ApiClientError ? err.message : 'Unable to load verified reviews.',
      );
    } finally {
      setLoading(false);
    }
  }, [productSlug, authToken]);

  useEffect(() => {
    void loadReviews();
  }, [loadReviews]);

  const handleSubmitReview = async (e: FormEvent) => {
    e.preventDefault();
    if (!authToken) {
      onOpenAuthModal();
      return;
    }
    setSubmitting(true);
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      await supportReviewApi.submitProductReview(authToken, productSlug, {
        orderNumber: selectedOrderNumber || undefined,
        rating,
        title,
        body,
      });
      setTitle('');
      setBody('');
      setRating(5);
      setNoticeMsg(
        'Thank you. Your verified-purchase review has been submitted for custodian moderation before publication.',
      );
      await loadReviews();
    } catch (err) {
      setErrorMsg(
        err instanceof ApiClientError
          ? err.message
          : 'Unable to submit your review. Please try again.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleHelpful = async (reviewId: string) => {
    if (!authToken) {
      onOpenAuthModal();
      return;
    }
    setVotingReviewId(reviewId);
    setErrorMsg(null);
    try {
      const { review } = await supportReviewApi.toggleReviewHelpful(authToken, reviewId);
      setData((prev) =>
        prev
          ? {
              ...prev,
              reviews: prev.reviews.map((item) => (item.id === review.id ? review : item)),
            }
          : prev,
      );
    } catch (err) {
      setErrorMsg(
        err instanceof ApiClientError ? err.message : 'Unable to record helpful vote.',
      );
    } finally {
      setVotingReviewId(null);
    }
  };

  const summary = data?.summary;
  const approvedReviews = data?.reviews ?? [];
  const eligibleOrders = data?.eligibleOrders ?? [];
  const pendingReviews = data?.viewerPendingReviews ?? [];

  return (
    <section
      aria-labelledby="verified-reviews-heading"
      className="mt-16 border-t border-[#DFD6C7] pt-12 space-y-8"
    >
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#9A6B2F]">
            Verified-Purchase Ledger &middot; Zero Synthetic Ratings
          </p>
          <h2
            id="verified-reviews-heading"
            className="mt-1.5 font-display text-3xl font-semibold text-[#1C1714]"
          >
            Patron Reviews
          </h2>
        </div>
        <StatusIndicator
          tone="nominal"
          label={
            summary && summary.totalApproved > 0
              ? `${summary.totalApproved} Verified Review${summary.totalApproved === 1 ? '' : 's'}`
              : 'Delivered Orders Only'
          }
        />
      </div>

      {errorMsg && (
        <div className="border-l-2 border-[#991B1B] bg-[#FEF2F2] px-4 py-3 text-sm text-[#991B1B]">
          {errorMsg}
        </div>
      )}
      {noticeMsg && (
        <div className="border-l-2 border-[#2D5A3D] bg-[#F2F7F4] px-4 py-3 text-sm text-[#2D5A3D]">
          {noticeMsg}
        </div>
      )}

      {loading ? (
        <div className="border border-[#DFD6C7] bg-white p-8 text-sm text-[#5A4F47]">
          Loading verified reviews for {productTitle}...
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Left Column: Honest Rating Summary + Composer */}
          <div className="lg:col-span-4 space-y-6">
            <div className="border border-[#DFD6C7] bg-white p-6 space-y-4">
              {summary && summary.totalApproved > 0 && summary.averageRating !== null ? (
                <>
                  <div className="flex items-baseline justify-between gap-4 border-b border-[#E6DDD0] pb-4">
                    <div>
                      <p className="font-mono tabular-nums text-4xl font-semibold text-[#1C1714]">
                        {summary.averageRating.toFixed(1)}
                      </p>
                      <div className="mt-1">
                        <StarRow rating={summary.averageRating} size="md" />
                      </div>
                    </div>
                    <div className="text-right">
                      <p className="text-xs font-medium text-[#1C1714]">
                        {summary.totalApproved} verified patron
                        {summary.totalApproved === 1 ? '' : 's'}
                      </p>
                      <p className="text-[11px] text-[#5A4F47]">100% delivered orders</p>
                    </div>
                  </div>

                  <div className="space-y-2">
                    {([5, 4, 3, 2, 1] as const).map((star) => {
                      const count = summary.distribution[star];
                      const pct =
                        summary.totalApproved > 0
                          ? Math.round((count / summary.totalApproved) * 100)
                          : 0;
                      return (
                        <div key={star} className="flex items-center gap-2.5 text-xs">
                          <span className="w-8 font-mono tabular-nums text-[#3E352F]">
                            {star} ★
                          </span>
                          <div className="flex-1 h-2 bg-[#F3ECE1] overflow-hidden">
                            <div
                              className="h-full bg-[#9A6B2F]"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                          <span className="w-7 text-right font-mono tabular-nums text-[#5A4F47]">
                            {count}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </>
              ) : (
                <div className="space-y-2.5">
                  <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.14em] text-[#5A4F47]">
                    <ShieldCheck className="h-4 w-4 text-[#2D5A3D]" />
                    <span>No Verified Reviews Yet</span>
                  </div>
                  <p className="text-sm leading-relaxed text-[#3E352F]">
                    CHINTAMANI never publishes pre-seeded or synthetic star ratings. Reviews appear
                    here only after an order containing this piece is delivered and moderated.
                  </p>
                </div>
              )}

              {!authToken && (
                <div className="border-t border-[#E6DDD0] pt-4 space-y-2">
                  <p className="text-xs text-[#5A4F47]">
                    Received this piece? Sign in to verify your delivered order and share your
                    review.
                  </p>
                  <Button variant="secondary" size="sm" onClick={onOpenAuthModal}>
                    Sign In to Review
                  </Button>
                </div>
              )}

              {authToken && eligibleOrders.length === 0 && pendingReviews.length === 0 && (
                <p className="border-t border-[#E6DDD0] pt-4 text-xs text-[#5A4F47]">
                  Review submission unlocks automatically once your order containing{' '}
                  <strong className="text-[#1C1714]">{productTitle}</strong> is marked delivered.
                </p>
              )}
            </div>

            {/* Viewer's Pending Moderation Notice */}
            {pendingReviews.length > 0 && (
              <div className="border border-[#DFD6C7] bg-[#FAF7F2] p-5 space-y-2">
                <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#B45309]">
                  Awaiting Custodian Moderation
                </p>
                {pendingReviews.map((pr) => (
                  <div key={pr.id} className="space-y-1 text-xs text-[#3E352F]">
                    <p className="font-semibold text-[#1C1714]">
                      &ldquo;{pr.title}&rdquo; ({pr.rating}/5)
                    </p>
                    <p className="text-[#5A4F47]">
                      Order <span className="font-mono">{pr.orderNumber}</span> &middot; Submitted
                      for verification before appearing publicly.
                    </p>
                  </div>
                ))}
              </div>
            )}

            {/* Verified-Purchase Review Composer */}
            {authToken && eligibleOrders.length > 0 && (
              <form
                onSubmit={handleSubmitReview}
                className="border border-[#DFD6C7] bg-white p-6 space-y-4"
              >
                <div className="border-b border-[#E6DDD0] pb-3">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#2D5A3D]">
                    Verified Delivery Unlocked
                  </p>
                  <h3 className="mt-1 font-display text-xl font-semibold text-[#1C1714]">
                    Write Your Review
                  </h3>
                </div>

                {eligibleOrders.length > 1 && (
                  <div>
                    <label
                      htmlFor="review-order-select"
                      className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-[#5A4F47]"
                    >
                      Delivered Order
                    </label>
                    <select
                      id="review-order-select"
                      value={selectedOrderNumber}
                      onChange={(e) => setSelectedOrderNumber(e.target.value)}
                      className="mt-1 w-full border border-[#C6B9A6] bg-[#FAF7F2] px-3 py-2 font-mono text-xs text-[#1C1714] focus:border-[#7C2D12] focus:bg-white focus:outline-none"
                    >
                      {eligibleOrders.map((ord) => (
                        <option key={ord.orderId} value={ord.orderNumber}>
                          {ord.orderNumber}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div>
                  <span className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-[#5A4F47]">
                    Rating ({rating} / 5)
                  </span>
                  <div className="mt-1.5 flex items-center gap-1.5">
                    {[1, 2, 3, 4, 5].map((star) => (
                      <button
                        key={star}
                        type="button"
                        aria-label={`Rate ${star} out of 5 stars`}
                        onClick={() => setRating(star)}
                        className="p-1 cursor-pointer"
                      >
                        <Star
                          className={`h-5 w-5 transition-colors ${
                            star <= rating
                              ? 'fill-[#9A6B2F] text-[#9A6B2F]'
                              : 'text-[#C6B9A6] hover:text-[#9A6B2F]'
                          }`}
                        />
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="review-headline-input"
                    className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-[#5A4F47]"
                  >
                    Headline
                  </label>
                  <input
                    id="review-headline-input"
                    type="text"
                    required
                    minLength={3}
                    maxLength={120}
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="e.g. Heavy brass casting and clean finish"
                    className="mt-1 w-full border border-[#C6B9A6] bg-[#FAF7F2] px-3 py-2 text-sm text-[#1C1714] focus:border-[#7C2D12] focus:bg-white focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="review-body-input"
                    className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-[#5A4F47]"
                  >
                    Your Impressions
                  </label>
                  <textarea
                    id="review-body-input"
                    required
                    minLength={10}
                    maxLength={1500}
                    rows={4}
                    value={body}
                    onChange={(e) => setBody(e.target.value)}
                    placeholder="Share weight, finish, packaging care, or how it fits your home altar..."
                    className="mt-1 w-full border border-[#C6B9A6] bg-[#FAF7F2] px-3 py-2 text-sm text-[#1C1714] focus:border-[#7C2D12] focus:bg-white focus:outline-none"
                  />
                </div>

                <Button
                  type="submit"
                  variant="primary"
                  size="md"
                  className="w-full"
                  disabled={submitting}
                >
                  {submitting ? 'Submitting Review...' : 'Submit Verified Review'}
                </Button>
              </form>
            )}
          </div>

          {/* Right Column: Approved Reviews Feed */}
          <div className="lg:col-span-8">
            {approvedReviews.length === 0 ? (
              <div className="border border-dashed border-[#C6B9A6] bg-white p-10 text-center space-y-2">
                <p className="font-display text-2xl font-semibold text-[#1C1714]">
                  First Verified Reflection Awaited
                </p>
                <p className="mx-auto max-w-md text-sm text-[#5A4F47]">
                  Once patrons receive {productTitle} and their review passes custodian approval,
                  their authentic feedback will be listed here with their verified order reference.
                </p>
              </div>
            ) : (
              <ul className="border border-[#DFD6C7] bg-white divide-y divide-[#E6DDD0]">
                {approvedReviews.map((review) => (
                  <li key={review.id} className="p-6 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <StarRow rating={review.rating} />
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#2D5A3D]">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Verified Purchase
                        </span>
                      </div>
                      <span className="font-mono text-[11px] text-[#786B60]">
                        {review.createdAt.slice(0, 10)}
                      </span>
                    </div>

                    <div>
                      <h3 className="text-base font-semibold text-[#1C1714]">{review.title}</h3>
                      <p className="mt-1.5 text-sm leading-relaxed text-[#3E352F] whitespace-pre-line">
                        {review.body}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#F3ECE1] text-xs text-[#5A4F47]">
                      <span>
                        <strong className="text-[#1C1714]">{review.authorDisplayName}</strong>{' '}
                        &middot; Order{' '}
                        <span className="font-mono text-[#3E352F]">{review.orderNumber}</span>
                      </span>

                      <button
                        type="button"
                        disabled={votingReviewId === review.id}
                        onClick={() => void handleToggleHelpful(review.id)}
                        className={`inline-flex items-center gap-1.5 border px-2.5 py-1 text-xs transition-colors cursor-pointer ${
                          review.viewerVotedHelpful
                            ? 'border-[#7C2D12] bg-[#F9F0EC] text-[#7C2D12] font-medium'
                            : 'border-[#DFD6C7] bg-[#FAF7F2] text-[#3E352F] hover:border-[#9A6B2F]'
                        }`}
                      >
                        <ThumbsUp className="h-3 w-3" />
                        <span>Helpful</span>
                        <span className="font-mono tabular-nums">({review.helpfulCount})</span>
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
