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
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3 border-b border-[#E3D8C8] pb-5">
        <div>
          <p className="text-[12.5px] font-normal text-[#8B5E2A]">
            Customer Care
          </p>
          <h1 className="mt-1.5 font-display text-[32px] font-normal leading-[1.1] tracking-[-0.02em] text-[#211811]">
            Reviews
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
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 rounded-[14px] border border-[#E3D8C8] bg-[#FFFDF9] divide-y sm:divide-y-0 sm:divide-x divide-[#DFD6C7]">
        <div className="p-5">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6E5F4E]">
            Total Reviews
          </p>
          <p className="mt-2 font-mono tabular-nums text-2xl font-medium text-[#211811]">
            {summary.total}
          </p>
          <p className="mt-1 text-xs text-[#6E5F4E]">Zero synthetic seed reviews</p>
        </div>
        <div className="p-5">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6E5F4E]">
            Pending Moderation
          </p>
          <p className="mt-2 font-mono tabular-nums text-2xl font-medium text-[#B45309]">
            {summary.pendingModeration}
          </p>
          <p className="mt-1 text-xs text-[#6E5F4E]">Hidden until custodian approval</p>
        </div>
        <div className="p-5">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6E5F4E]">
            Approved &amp; Live
          </p>
          <p className="mt-2 font-mono tabular-nums text-2xl font-medium text-[#2D523A]">
            {summary.approved}
          </p>
          <p className="mt-1 text-xs text-[#6E5F4E]">Published on storefront PDPs</p>
        </div>
        <div className="p-5">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6E5F4E]">
            Rejected
          </p>
          <p className="mt-2 font-mono tabular-nums text-2xl font-medium text-[#8F3426]">
            {summary.rejected}
          </p>
          <p className="mt-1 text-xs text-[#6E5F4E]">Audited and withheld from public</p>
        </div>
      </section>

      {errorMsg && (
        <div className="border-l-2 border-[#8F3426] bg-[#FBF1EE] px-4 py-3 text-sm text-[#8F3426]">
          {errorMsg}
        </div>
      )}
      {noticeMsg && (
        <div className="border-l-2 border-[#2D5A3D] bg-[#EEF4EF] px-4 py-3 text-sm text-[#2D523A]">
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
                ? 'border-[#211811] bg-[#F9F0EC] text-[#211811]'
                : 'border-[#E3D8C8] bg-white text-[#6E5F4E] hover:border-[#9A6B2F]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="rounded-[14px] border border-[#E3D8C8] bg-[#FFFDF9] p-8 text-sm text-[#6E5F4E]">
          Loading verified reviews queue...
        </div>
      ) : filteredReviews.length === 0 ? (
        <div className="border border-dashed border-[#C6B9A6] bg-white p-10 text-center space-y-2">
          <p className="text-sm font-semibold text-[#211811]">
            No reviews in this moderation filter.
          </p>
          <p className="mx-auto max-w-lg text-xs text-[#6E5F4E]">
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
                className="rounded-[14px] border border-[#E3D8C8] bg-[#FFFDF9] p-6 space-y-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#EAE0D3] pb-3.5">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center gap-0.5">
                        {[1, 2, 3, 4, 5].map((star) => (
                          <Star
                            key={star}
                            className={`h-3.5 w-3.5 ${
                              star <= review.rating
                                ? 'fill-[#9A6B2F] text-[#8B5E2A]'
                                : 'text-[#DFD6C7]'
                            }`}
                          />
                        ))}
                      </span>
                      <span className="font-mono text-xs font-semibold text-[#211811]">
                        {review.rating}/5
                      </span>
                      <span className="text-xs text-[#6E5F4E]">
                        &middot; {review.productTitle} (
                        <span className="font-mono">{review.productSlug}</span>)
                      </span>
                    </div>
                    <p className="text-xs text-[#6E5F4E]">
                      Patron: <strong className="text-[#211811]">{review.authorDisplayName}</strong>{' '}
                      &middot; Verified Order:{' '}
                      <span className="font-mono text-[#2D523A] font-medium">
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
                  <h2 className="text-base font-semibold text-[#211811]">{review.title}</h2>
                  <p className="text-sm leading-relaxed text-[#524334] whitespace-pre-line">
                    {review.body}
                  </p>
                </div>

                {review.moderationReason && (
                  <p className="text-xs text-[#6E5F4E] bg-[#FAF4EC] border border-[#EAE0D3] px-3 py-2">
                    <strong>Last Moderation Note:</strong> {review.moderationReason}
                    {review.moderatedAt ? ` (${review.moderatedAt.slice(0, 16).replace('T', ' ')})` : ''}
                  </p>
                )}

                <div className="flex flex-col sm:flex-row sm:items-end gap-3 border-t border-[#EAE0D3] pt-4">
                  <div className="flex-1">
                    <label
                      htmlFor={`mod-reason-${review.id}`}
                      className="block text-[10px] font-semibold uppercase tracking-[0.14em] text-[#6E5F4E]"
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
                      className="mt-1 w-full border border-[#C6B9A6] bg-[#FAF4EC] px-3 py-2 text-xs text-[#211811] focus:border-[#211811] focus:bg-white focus:outline-none"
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
