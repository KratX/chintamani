import { useCallback, useEffect, useMemo, useState } from 'react';
import { CheckCircle2, RefreshCw, Star, XCircle } from 'lucide-react';
import type { ReviewModerationStatus } from '../../domain/support-reviews.ts';
import { ApiClientError } from '../../lib/auth-client.ts';
import { supportReviewApi } from '../../lib/support-review-client.ts';
import type { ProductReviewDto } from '../../services/support-review-store.ts';
import { Button, StatusIndicator, type SemanticTone } from '../ui/Primitives.tsx';

export interface AdminReviewsWorkspaceProps {
  authToken: string;
}

function reviewTone(status: ReviewModerationStatus): SemanticTone {
  switch (status) {
    case 'approved':
      return 'nominal';
    case 'pending_moderation':
      return 'warning';
    case 'rejected':
      return 'alert';
  }
}

export function AdminReviewsWorkspace({ authToken }: AdminReviewsWorkspaceProps) {
  const [reviews, setReviews] = useState<ProductReviewDto[]>([]);
  const [summary, setSummary] = useState({
    total: 0,
    pendingModeration: 0,
    approved: 0,
    rejected: 0,
  });
  const [filterStatus, setFilterStatus] = useState<'all' | ReviewModerationStatus>('all');
  const [reasonById, setReasonById] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);

  const loadReviews = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await supportReviewApi.listAdminReviews(authToken);
      setReviews(res.reviews);
      setSummary(res.summary);
    } catch (err) {
      setErrorMsg(
        err instanceof ApiClientError ? err.message : 'Unable to load reviews moderation queue.',
      );
    } finally {
      setLoading(false);
    }
  }, [authToken]);

  useEffect(() => {
    void loadReviews();
  }, [loadReviews]);

  const filteredReviews = useMemo(() => {
    if (filterStatus === 'all') return reviews;
    return reviews.filter((r) => r.status === filterStatus);
  }, [reviews, filterStatus]);

  const handleModerate = async (reviewId: string, decision: 'approved' | 'rejected') => {
    const reason = (
      reasonById[reviewId] ??
      (decision === 'approved'
        ? 'Verified delivered purchase — authentic craft review approved.'
        : 'Does not meet community authenticity guidelines.')
    ).trim();

    if (reason.length < 3) {
      setErrorMsg('Please provide a short audit reason (at least 3 characters).');
      return;
    }

    setBusyId(reviewId);
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      await supportReviewApi.moderateAdminReview(authToken, reviewId, {
        decision,
        reason,
      });
      setNoticeMsg(
        decision === 'approved'
          ? 'Review approved and published to the storefront product page.'
          : 'Review rejected and kept hidden from public storefront pages.',
      );
      await loadReviews();
    } catch (err) {
      setErrorMsg(
        err instanceof ApiClientError ? err.message : 'Unable to save moderation decision.',
      );
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3 border-b border-[#DFD6C7] pb-5">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#9A6B2F]">
            Customer Care &middot; Stage 9
          </p>
          <h1 className="mt-1.5 font-display text-3xl font-semibold text-[#1C1714]">
            Verified Reviews Moderation
          </h1>
        </div>
        <div className="flex items-center gap-2.5">
          <StatusIndicator tone="nominal" label="Delivered-Purchase Gated" />
          <Button variant="secondary" size="sm" onClick={() => void loadReviews()}>
            <RefreshCw className="h-3.5 w-3.5" />
            <span>Refresh</span>
          </Button>
        </div>
      </div>

      {/* Flat Single-Elevation 4-Column Stat Grid */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 border border-[#DFD6C7] bg-white divide-y sm:divide-y-0 sm:divide-x divide-[#DFD6C7]">
        <div className="p-5">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#5A4F47]">
            Total Reviews
          </p>
          <p className="mt-2 font-mono tabular-nums text-2xl font-medium text-[#1C1714]">
            {summary.total}
          </p>
          <p className="mt-1 text-xs text-[#5A4F47]">Zero synthetic seed reviews</p>
        </div>
        <div className="p-5">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#5A4F47]">
            Pending Moderation
          </p>
          <p className="mt-2 font-mono tabular-nums text-2xl font-medium text-[#B45309]">
            {summary.pendingModeration}
          </p>
          <p className="mt-1 text-xs text-[#5A4F47]">Hidden until custodian approval</p>
        </div>
        <div className="p-5">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#5A4F47]">
            Approved &amp; Live
          </p>
          <p className="mt-2 font-mono tabular-nums text-2xl font-medium text-[#2D5A3D]">
            {summary.approved}
          </p>
          <p className="mt-1 text-xs text-[#5A4F47]">Published on storefront PDPs</p>
        </div>
        <div className="p-5">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#5A4F47]">
            Rejected
          </p>
          <p className="mt-2 font-mono tabular-nums text-2xl font-medium text-[#991B1B]">
            {summary.rejected}
          </p>
          <p className="mt-1 text-xs text-[#5A4F47]">Audited and withheld from public</p>
        </div>
      </section>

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

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center gap-2">
        {(
          [
            { key: 'all', label: `All (${summary.total})` },
            { key: 'pending_moderation', label: `Pending (${summary.pendingModeration})` },
            { key: 'approved', label: `Approved (${summary.approved})` },
            { key: 'rejected', label: `Rejected (${summary.rejected})` },
          ] as const
        ).map((tab) => (
          <button
            key={tab.key}
            type="button"
            onClick={() => setFilterStatus(tab.key)}
            className={`px-3.5 py-2 text-xs font-medium border transition-colors cursor-pointer ${
              filterStatus === tab.key
                ? 'border-[#7C2D12] bg-[#F9F0EC] text-[#7C2D12]'
                : 'border-[#DFD6C7] bg-white text-[#5A4F47] hover:border-[#9A6B2F]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="border border-[#DFD6C7] bg-white p-8 text-sm text-[#5A4F47]">
          Loading verified reviews queue...
        </div>
      ) : filteredReviews.length === 0 ? (
        <div className="border border-dashed border-[#C6B9A6] bg-white p-10 text-center space-y-2">
          <p className="text-sm font-semibold text-[#1C1714]">
            No reviews in this moderation filter.
          </p>
          <p className="mx-auto max-w-lg text-xs text-[#5A4F47]">
            Reviews are strictly gated to delivered customer orders and always land in Pending
            Moderation before publishing to public product pages.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {filteredReviews.map((review) => {
            const isBusy = busyId === review.id;
            return (
              <article
                key={review.id}
                className="border border-[#DFD6C7] bg-white p-6 space-y-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#E6DDD0] pb-3.5">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center gap-0.5">
                        {[1, 2, 3, 4, 5].map((star) => (
                          <Star
                            key={star}
                            className={`h-3.5 w-3.5 ${
                              star <= review.rating
                                ? 'fill-[#9A6B2F] text-[#9A6B2F]'
                                : 'text-[#DFD6C7]'
                            }`}
                          />
                        ))}
                      </span>
                      <span className="font-mono text-xs font-semibold text-[#1C1714]">
                        {review.rating}/5
                      </span>
                      <span className="text-xs text-[#5A4F47]">
                        &middot; {review.productTitle} (
                        <span className="font-mono">{review.productSlug}</span>)
                      </span>
                    </div>
                    <p className="text-xs text-[#5A4F47]">
                      Patron: <strong className="text-[#1C1714]">{review.authorDisplayName}</strong>{' '}
                      &middot; Verified Order:{' '}
                      <span className="font-mono text-[#2D5A3D] font-medium">
                        {review.orderNumber}
                      </span>{' '}
                      &middot; Helpful Votes:{' '}
                      <span className="font-mono">{review.helpfulCount}</span>
                    </p>
                  </div>
                  <StatusIndicator
                    tone={reviewTone(review.status)}
                    label={review.status.replace(/_/g, ' ')}
                  />
                </div>

                <div className="space-y-1.5">
                  <h2 className="text-base font-semibold text-[#1C1714]">{review.title}</h2>
                  <p className="text-sm leading-relaxed text-[#3E352F] whitespace-pre-line">
                    {review.body}
                  </p>
                </div>

                {review.moderationReason && (
                  <p className="text-xs text-[#5A4F47] bg-[#FAF7F2] border border-[#E6DDD0] px-3 py-2">
                    <strong>Last Moderation Note:</strong> {review.moderationReason}
                    {review.moderatedAt ? ` (${review.moderatedAt.slice(0, 16).replace('T', ' ')})` : ''}
                  </p>
                )}

                <div className="flex flex-col sm:flex-row sm:items-end gap-3 border-t border-[#E6DDD0] pt-4">
                  <div className="flex-1">
                    <label
                      htmlFor={`mod-reason-${review.id}`}
                      className="block text-[10px] font-semibold uppercase tracking-[0.14em] text-[#5A4F47]"
                    >
                      Audit Moderation Reason
                    </label>
                    <input
                      id={`mod-reason-${review.id}`}
                      type="text"
                      value={
                        reasonById[review.id] ??
                        'Verified delivered purchase — authentic craft review.'
                      }
                      onChange={(e) =>
                        setReasonById((prev) => ({ ...prev, [review.id]: e.target.value }))
                      }
                      className="mt-1 w-full border border-[#C6B9A6] bg-[#FAF7F2] px-3 py-2 text-xs text-[#1C1714] focus:border-[#7C2D12] focus:bg-white focus:outline-none"
                    />
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <Button
                      variant="primary"
                      size="sm"
                      disabled={isBusy}
                      onClick={() => void handleModerate(review.id, 'approved')}
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      <span>Approve</span>
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={isBusy}
                      onClick={() => void handleModerate(review.id, 'rejected')}
                    >
                      <XCircle className="h-3.5 w-3.5" />
                      <span>Reject</span>
                    </Button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
