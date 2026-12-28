import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { CheckCircle2, Star, ThumbsUp } from 'lucide-react';
import { ApiClientError } from '../../lib/auth-client.ts';
import {
  supportReviewApi,
  type ProductReviewsResponseDto,
} from '../../lib/support-review-client.ts';
import { LuxButton } from './StorefrontMotifs.tsx';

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
    <span className="inline-flex items-center gap-0.5" aria-label={`${rating} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((star) => (
        <Star
          key={star}
          className={`${cls} ${
            star <= rounded ? 'fill-[var(--action)] text-[var(--action)]' : 'text-[var(--line-strong)]'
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
        'Your verified-purchase review has been submitted for moderation before publication.',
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
    <div aria-labelledby="verified-reviews-heading" className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-2">
        <h2
          id="verified-reviews-heading"
          className="font-display text-[28px] font-normal text-[var(--ink)]"
        >
          Verified buyer reviews
        </h2>
        <p className="text-[14px] text-[var(--muted)]">
          {summary && summary.totalApproved > 0
            ? `${summary.totalApproved} verified ${summary.totalApproved === 1 ? 'review' : 'reviews'} from delivered orders`
            : 'Published strictly from verified delivered orders'}
        </p>
      </div>

      {errorMsg && (
        <div className="rounded-[12px] border border-[#8F3426]/25 bg-[#FBF1EE] px-4 py-3 text-[14px] text-[#8F3426]">
          {errorMsg}
        </div>
      )}
      {noticeMsg && (
        <div className="rounded-[12px] border border-[#2D523A]/25 bg-[#EEF4EF] px-4 py-3 text-[14px] text-[#2D523A]">
          {noticeMsg}
        </div>
      )}

      {loading ? (
        <div className="py-8 text-[15px] text-[var(--muted)]">Loading verified reviews...</div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <div className="lg:col-span-4 space-y-5">
            <div className="ts-card p-6 space-y-4">
              {summary && summary.totalApproved > 0 && summary.averageRating !== null ? (
                <>
                  <div className="flex items-baseline justify-between gap-4 border-b border-[var(--line)] pb-4">
                    <div>
                      <p className="font-mono tabular-nums text-[32px] font-medium text-[var(--ink)]">
                        {summary.averageRating.toFixed(1)}
                      </p>
                      <div className="mt-1">
                        <StarRow rating={summary.averageRating} size="md" />
                      </div>
                    </div>
                    <div className="text-right">
                      <p className="text-[14px] font-medium text-[var(--ink)]">
                        {summary.totalApproved} verified{' '}
                        {summary.totalApproved === 1 ? 'buyer' : 'buyers'}
                      </p>
                      <p className="text-[13px] text-[var(--muted)]">Delivered orders only</p>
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
                        <div key={star} className="flex items-center gap-2.5 text-[13px]">
                          <span className="w-6 font-mono tabular-nums text-[var(--muted)]">
                            {star}
                          </span>
                          <div className="flex-1 h-2 rounded-full bg-[var(--g-alt)] overflow-hidden">
                            <div
                              className="h-full bg-[var(--action)]"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                          <span className="w-6 text-right font-mono tabular-nums text-[var(--muted)]">
                            {count}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </>
              ) : (
                <div className="space-y-2">
                  <p className="text-[16px] font-medium text-[var(--ink)]">No reviews yet</p>
                  <p className="text-[15px] leading-[1.55] text-[var(--ink-soft)]">
                    Reviews appear here only after a delivered order is verified.
                  </p>
                </div>
              )}

              {!authToken && (
                <div className="border-t border-[var(--line)] pt-4 space-y-3">
                  <p className="text-[14px] text-[var(--muted)]">
                    Received this piece? Sign in to verify your delivered order and write a review.
                  </p>
                  <LuxButton variant="secondary" size="sm" onClick={onOpenAuthModal}>
                    Sign in to review
                  </LuxButton>
                </div>
              )}

              {authToken && eligibleOrders.length === 0 && pendingReviews.length === 0 && (
                <p className="border-t border-[var(--line)] pt-4 text-[14px] text-[var(--muted)]">
                  Review submission unlocks once your order containing{' '}
                  <strong className="font-medium text-[var(--ink)]">{productTitle}</strong> is
                  delivered.
                </p>
              )}
            </div>

            {pendingReviews.length > 0 && (
              <div className="rounded-[var(--r-lg)] border border-[var(--line)] bg-[var(--g-alt)] p-5 space-y-2">
                <p className="text-[13px] font-medium text-[var(--action)]">Pending moderation</p>
                {pendingReviews.map((pr) => (
                  <div key={pr.id} className="space-y-1 text-[14px] text-[var(--ink-soft)]">
                    <p className="font-medium text-[var(--ink)]">
                      &ldquo;{pr.title}&rdquo; ({pr.rating}/5)
                    </p>
                    <p className="text-[var(--muted)]">
                      Order <span className="font-mono">{pr.orderNumber}</span>
                    </p>
                  </div>
                ))}
              </div>
            )}

            {authToken && eligibleOrders.length > 0 && (
              <form onSubmit={handleSubmitReview} className="ts-card p-6 space-y-4">
                <div className="border-b border-[var(--line)] pb-3">
                  <h3 className="font-display text-[22px] font-normal text-[var(--ink)]">
                    Write a review
                  </h3>
                </div>

                {eligibleOrders.length > 1 && (
                  <div>
                    <label
                      htmlFor="review-order-select"
                      className="block text-[13px] font-medium text-[var(--muted)]"
                    >
                      Delivered order
                    </label>
                    <select
                      id="review-order-select"
                      value={selectedOrderNumber}
                      onChange={(e) => setSelectedOrderNumber(e.target.value)}
                      className="mt-1.5 w-full min-h-[44px] rounded-[var(--r-btn)] border border-[var(--line-strong)] bg-[var(--g-main)] px-3 font-mono text-[14px] text-[var(--ink)]"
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
                  <span className="block text-[13px] font-medium text-[var(--muted)]">
                    Rating ({rating} / 5)
                  </span>
                  <div className="mt-1.5 flex items-center gap-1.5">
                    {[1, 2, 3, 4, 5].map((star) => (
                      <button
                        key={star}
                        type="button"
                        aria-label={`Rate ${star} out of 5 stars`}
                        onClick={() => setRating(star)}
                        className="p-1.5 cursor-pointer"
                      >
                        <Star
                          className={`h-5 w-5 ${
                            star <= rating
                              ? 'fill-[var(--action)] text-[var(--action)]'
                              : 'text-[var(--line-strong)] hover:text-[var(--action)]'
                          }`}
                        />
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="review-headline-input"
                    className="block text-[13px] font-medium text-[var(--muted)]"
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
                    placeholder="Heavy brass casting and clean finish"
                    className="mt-1.5 w-full min-h-[44px] rounded-[var(--r-btn)] border border-[var(--line-strong)] bg-[var(--g-main)] px-3.5 text-[15px] text-[var(--ink)]"
                  />
                </div>

                <div>
                  <label
                    htmlFor="review-body-input"
                    className="block text-[13px] font-medium text-[var(--muted)]"
                  >
                    Notes
                  </label>
                  <textarea
                    id="review-body-input"
                    required
                    minLength={10}
                    maxLength={1500}
                    rows={4}
                    value={body}
                    onChange={(e) => setBody(e.target.value)}
                    placeholder="Share weight, finish, packaging, or how it fits your altar..."
                    className="mt-1.5 w-full rounded-[var(--r-btn)] border border-[var(--line-strong)] bg-[var(--g-main)] p-3.5 text-[15px] text-[var(--ink)]"
                  />
                </div>

                <LuxButton
                  type="submit"
                  variant="primary"
                  size="md"
                  className="w-full"
                  disabled={submitting}
                >
                  {submitting ? 'Submitting...' : 'Submit verified review'}
                </LuxButton>
              </form>
            )}
          </div>

          <div className="lg:col-span-8">
            {approvedReviews.length === 0 ? (
              <div className="py-12 px-6 border-t border-[var(--line)] lg:border-t-0 lg:border-l text-center space-y-2">
                <p className="font-display text-[22px] font-normal text-[var(--ink)]">
                  No verified reviews posted yet
                </p>
                <p className="mx-auto max-w-md text-[14.5px] text-[var(--muted)]">
                  Once delivered orders for {productTitle} are verified, buyer notes appear here
                  with their order reference.
                </p>
              </div>
            ) : (
              <ul className="ts-card divide-y divide-[var(--line)]">
                {approvedReviews.map((review) => (
                  <li key={review.id} className="p-6 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <StarRow rating={review.rating} />
                        <span className="inline-flex items-center gap-1 text-[13px] font-medium text-[var(--action)]">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Verified purchase
                        </span>
                      </div>
                      <span className="font-mono text-[13px] text-[var(--muted)]">
                        {review.createdAt.slice(0, 10)}
                      </span>
                    </div>

                    <div>
                      <h3 className="text-[17px] font-medium text-[var(--ink)]">{review.title}</h3>
                      <p className="mt-1.5 text-[16px] leading-[1.6] text-[var(--ink-soft)] whitespace-pre-line">
                        {review.body}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-[var(--line)] text-[14px] text-[var(--muted)]">
                      <span>
                        <strong className="font-medium text-[var(--ink)]">
                          {review.authorDisplayName}
                        </strong>{' '}
                        · Order <span className="font-mono text-[var(--ink)]">{review.orderNumber}</span>
                      </span>

                      <button
                        type="button"
                        disabled={votingReviewId === review.id}
                        onClick={() => void handleToggleHelpful(review.id)}
                        className={`min-h-[36px] inline-flex items-center gap-1.5 rounded-full border px-3.5 text-[13px] transition-colors cursor-pointer ${
                          review.viewerVotedHelpful
                            ? 'border-[#2D523A] bg-[#EEF4EF] text-[#2D523A] font-medium'
                            : 'border-[rgba(33,24,17,0.14)] bg-[#FAF4EC] text-[#2A2118] hover:border-[#211811]'
                        }`}
                      >
                        <ThumbsUp className="h-3.5 w-3.5" />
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
    </div>
  );
}
