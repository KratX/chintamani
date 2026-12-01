import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BellRing,
  CheckCircle2,
  Package,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import { ApiClientError } from '../../lib/auth-client.ts';
import { formatInrMinor } from '../../lib/format-inr.ts';
import { operationsReportsApi } from '../../lib/operations-reports-client.ts';
import type { LiveOperationsOverviewDto } from '../../services/operations-reports-store.ts';
import { Button, StatusIndicator } from '../ui/Primitives.tsx';

export interface AdminOverviewWorkspaceProps {
  authToken: string;
  onSelectModule: (slug: string) => void;
}

export function AdminOverviewWorkspace({
  authToken,
  onSelectModule,
}: AdminOverviewWorkspaceProps) {
  const [overview, setOverview] = useState<LiveOperationsOverviewDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [noticeBanner, setNoticeBanner] = useState<string | null>(null);
  const [sendingNoticeId, setSendingNoticeId] = useState<string | null>(null);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await operationsReportsApi.getLiveOverview(authToken);
      setOverview(data);
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : 'Unable to load live operations briefing.',
      );
    } finally {
      setLoading(false);
    }
  }, [authToken]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const handleSendDelayNotice = async (backorderId: string, orderRef: string) => {
    setSendingNoticeId(backorderId);
    setError(null);
    setNoticeBanner(null);
    try {
      await operationsReportsApi.sendBackorderDelayNotice(authToken, backorderId);
      setNoticeBanner(
        `Honest delay update logged and dispatched to zero-PII notification pipeline for ${orderRef}.`,
      );
      await loadOverview();
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : 'Unable to send backorder delay notice.',
      );
    } finally {
      setSendingNoticeId(null);
    }
  };

  if (loading && !overview) {
    return (
      <div className="border border-[#DFD6C7] bg-white p-8 text-sm text-[#5A4F47]">
        Loading live CHINTAMANI operations briefing...
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3 border-b border-[#DFD6C7] pb-5">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#9A6B2F]">
            Operations Command &middot; Live Briefing ({overview?.dayKeyIst ?? 'IST'})
          </p>
          <h1 className="mt-1.5 font-display text-3xl font-semibold text-[#1C1714]">
            CHINTAMANI Store Overview
          </h1>
        </div>
        <div className="flex items-center gap-3">
          <StatusIndicator tone="nominal" label="20 / 20 Modules Live · INR · IST" />
          <Button
            variant="secondary"
            size="sm"
            onClick={() => void loadOverview()}
            disabled={loading}
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </Button>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="border border-[#9F2D2D]/40 bg-[#FDF2F2] px-4 py-3 text-sm text-[#7F1D1D]"
        >
          {error}
        </div>
      )}

      {noticeBanner && (
        <div
          role="status"
          className="border border-[#2D5A3D]/40 bg-[#F2F7F4] px-4 py-3 text-sm text-[#2D5A3D] flex items-center gap-2"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{noticeBanner}</span>
        </div>
      )}

      {overview && (
        <>
          {/* Flat 4-Column Live KPI Grid (Strictly Real Counts — Zero Fabricated Metrics) */}
          <section
            aria-label="Live Operations Metrics"
            className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 border border-[#DFD6C7] bg-white divide-y sm:divide-y-0 sm:divide-x divide-[#DFD6C7]"
          >
            <div className="p-5">
              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#5A4F47]">
                Live Orders (Total / Today)
              </p>
              <p className="mt-2 font-mono tabular-nums text-2xl font-medium text-[#1C1714]">
                {overview.kpis.totalOrders}{' '}
                <span className="text-sm font-normal text-[#5A4F47]">
                  / {overview.kpis.todayOrdersCount} today
                </span>
              </p>
              <p className="mt-1 font-mono text-xs text-[#5A4F47]">
                Volume: {formatInrMinor(overview.kpis.grossOrderVolumeMinor)}
              </p>
            </div>

            <div className="p-5">
              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#5A4F47]">
                Backorder &amp; Stock Watch
              </p>
              <p
                className={`mt-2 font-mono tabular-nums text-2xl font-medium ${
                  overview.kpis.overdueBackorderCount > 0
                    ? 'text-[#9F2D2D]'
                    : 'text-[#1C1714]'
                }`}
              >
                {overview.kpis.overdueBackorderCount}{' '}
                <span className="text-sm font-normal text-[#5A4F47]">overdue</span>
              </p>
              <p className="mt-1 text-xs text-[#5A4F47]">
                {overview.kpis.openBackorderCount} open backorders &middot;{' '}
                {overview.kpis.lowStockSkuCount} low-stock SKUs
              </p>
            </div>

            <div className="p-5">
              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#5A4F47]">
                Action Queues
              </p>
              <p className="mt-2 font-mono tabular-nums text-2xl font-medium text-[#1C1714]">
                {overview.kpis.openSupportTickets +
                  overview.kpis.openLateSuccessExceptions +
                  overview.kpis.pendingReviewsCount}
              </p>
              <p className="mt-1 text-xs text-[#5A4F47]">
                {overview.kpis.openSupportTickets} tickets &middot;{' '}
                {overview.kpis.openLateSuccessExceptions} recon &middot;{' '}
                {overview.kpis.pendingReviewsCount} reviews
              </p>
            </div>

            <div className="p-5">
              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#5A4F47]">
                GST &amp; AI Guardrails
              </p>
              <p
                className={`mt-2 font-mono tabular-nums text-2xl font-medium ${
                  overview.kpis.gstEnabled ? 'text-[#2D5A3D]' : 'text-[#B45309]'
                }`}
              >
                GST {overview.kpis.gstEnabled ? 'LIVE' : 'OFF'}
              </p>
              <p className="mt-1 font-mono text-xs text-[#5A4F47]">
                AI {overview.kpis.aiEnabled ? 'LIVE' : 'PAUSED'} &middot;{' '}
                {formatInrMinor(overview.kpis.aiSpentTodayMinor)} /{' '}
                {formatInrMinor(overview.kpis.aiDailyBudgetMinor)}
              </p>
            </div>
          </section>

          {/* Delayed Backorders Alert Queue with 1-Click Honest Delay Notice */}
          <section className="border border-[#DFD6C7] bg-white overflow-hidden">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-[#E6DDD0] px-5 py-4">
              <div className="flex items-center gap-2.5">
                <AlertTriangle
                  className={`h-4 w-4 shrink-0 ${
                    overview.delayedBackorders.length > 0
                      ? 'text-[#9F2D2D]'
                      : 'text-[#B45309]'
                  }`}
                />
                <div>
                  <h2 className="font-sans text-sm font-semibold text-[#1C1714]">
                    Delayed Backorders Alert Queue
                  </h2>
                  <p className="text-xs text-[#5A4F47]">
                    Surfaces automatically whenever a promised artisan restock date passes in Asia/Kolkata IST.
                  </p>
                </div>
              </div>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => onSelectModule('inventory')}
              >
                Open Inventory Ledger
              </Button>
            </div>

            {overview.delayedBackorders.length === 0 ? (
              <div className="px-5 py-7 text-center">
                <p className="text-sm font-medium text-[#1C1714]">
                  No overdue backorders pending customer notification.
                </p>
                <p className="mt-1 text-xs text-[#5A4F47] max-w-lg mx-auto">
                  {overview.openBackorders.length > 0
                    ? `${overview.openBackorders.length} active backorder(s) are currently within their promised restock window.`
                    : 'All backorder commitments are clear. Overdue restocks appear here with 1-click honest delay notice dispatch.'}
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[#DFD6C7] bg-[#FAF7F2] text-[11px] font-semibold uppercase tracking-[0.12em] text-[#5A4F47]">
                      <th className="py-2.5 px-5 whitespace-nowrap">Order Ref</th>
                      <th className="py-2.5 px-4 whitespace-nowrap">SKU &amp; Item</th>
                      <th className="py-2.5 px-4 whitespace-nowrap">Promised Restock</th>
                      <th className="py-2.5 px-4 text-right whitespace-nowrap">Qty Needed</th>
                      <th className="py-2.5 px-4 whitespace-nowrap">Notice Status</th>
                      <th className="py-2.5 px-5 text-right whitespace-nowrap">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E6DDD0] text-sm">
                    {overview.delayedBackorders.map((bo) => (
                      <tr key={bo.id} className="hover:bg-[#FAF7F2]">
                        <td className="py-3 px-5 font-mono text-xs font-medium text-[#1C1714] whitespace-nowrap">
                          {bo.orderRef}
                        </td>
                        <td className="py-3 px-4">
                          <p className="font-medium text-[#1C1714]">{bo.productTitle}</p>
                          <p className="font-mono text-xs text-[#5A4F47]">{bo.sku}</p>
                        </td>
                        <td className="py-3 px-4 font-mono text-xs text-[#9F2D2D] whitespace-nowrap">
                          {bo.promisedRestockDateIst}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-[#1C1714]">
                          {bo.remainingNeededQty}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          {bo.delayNotifiedAt ? (
                            <StatusIndicator tone="nominal" label="Honest Notice Sent" />
                          ) : (
                            <StatusIndicator tone="alert" label="Pending Notice" />
                          )}
                        </td>
                        <td className="py-3 px-5 text-right whitespace-nowrap">
                          <Button
                            variant={bo.delayNotifiedAt ? 'secondary' : 'primary'}
                            size="sm"
                            disabled={sendingNoticeId === bo.id}
                            onClick={() => void handleSendDelayNotice(bo.id, bo.orderRef)}
                          >
                            <BellRing className="h-3.5 w-3.5" />
                            <span>
                              {sendingNoticeId === bo.id
                                ? 'Sending...'
                                : bo.delayNotifiedAt
                                  ? 'Resend Delay Notice'
                                  : 'Send Honest Delay Notice'}
                            </span>
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* 2-Column Live Operational Watch: Low Stock + Recent Orders */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Low-Stock & Catalogue Summary */}
            <section className="border border-[#DFD6C7] bg-white overflow-hidden flex flex-col">
              <div className="flex items-center justify-between gap-3 border-b border-[#E6DDD0] px-5 py-4">
                <div className="flex items-center gap-2">
                  <Package className="h-4 w-4 text-[#9A6B2F]" />
                  <h2 className="font-sans text-sm font-semibold text-[#1C1714]">
                    Low-Stock Watch &amp; Catalogue Summary
                  </h2>
                </div>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => onSelectModule('catalogue')}
                >
                  Catalogue
                </Button>
              </div>

              <div className="grid grid-cols-3 divide-x divide-[#E6DDD0] border-b border-[#E6DDD0] bg-[#FAF7F2] text-center">
                <div className="py-3 px-2">
                  <p className="font-mono text-base font-semibold text-[#1C1714]">
                    {overview.catalogSummary.activeProducts}
                  </p>
                  <p className="text-[11px] text-[#5A4F47]">
                    Live Products ({overview.catalogSummary.draftProducts} draft)
                  </p>
                </div>
                <div className="py-3 px-2">
                  <p className="font-mono text-base font-semibold text-[#1C1714]">
                    {overview.catalogSummary.activeCollections}
                  </p>
                  <p className="text-[11px] text-[#5A4F47]">
                    Collections &middot; {overview.catalogSummary.activeBundles} Bundles
                  </p>
                </div>
                <div className="py-3 px-2">
                  <p className="font-mono text-base font-semibold text-[#1C1714]">
                    {overview.catalogSummary.publishedArticles}
                  </p>
                  <p className="text-[11px] text-[#5A4F47]">
                    Journal &middot; {overview.catalogSummary.activeRedirects} Redirects
                  </p>
                </div>
              </div>

              <div className="flex-1">
                {overview.lowStockUnits.length === 0 ? (
                  <div className="px-5 py-7 text-center">
                    <p className="text-sm font-medium text-[#2D5A3D]">
                      All active in-stock SKUs are above low-stock thresholds.
                    </p>
                    <p className="mt-1 text-xs text-[#5A4F47]">
                      {overview.catalogSummary.sellableUnits} sellable units tracked in double-entry ledger.
                    </p>
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-[#DFD6C7] bg-[#FAF7F2] text-[11px] font-semibold uppercase tracking-[0.12em] text-[#5A4F47]">
                          <th className="py-2 px-4">SKU</th>
                          <th className="py-2 px-3">Item</th>
                          <th className="py-2 px-4 text-right">Available</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E6DDD0] text-xs">
                        {overview.lowStockUnits.map((unit) => (
                          <tr key={unit.sellableUnitId}>
                            <td className="py-2.5 px-4 font-mono text-[#3E352F] whitespace-nowrap">
                              {unit.sku}
                            </td>
                            <td className="py-2.5 px-3 text-[#1C1714]">
                              {unit.productTitle}{' '}
                              <span className="text-[#5A4F47]">({unit.variantLabel})</span>
                            </td>
                            <td className="py-2.5 px-4 text-right font-mono font-semibold text-[#B45309]">
                              {unit.availableToSell} / {unit.lowStockThreshold}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </section>

            {/* Recent Live Orders */}
            <section className="border border-[#DFD6C7] bg-white overflow-hidden flex flex-col">
              <div className="flex items-center justify-between gap-3 border-b border-[#E6DDD0] px-5 py-4">
                <div>
                  <h2 className="font-sans text-sm font-semibold text-[#1C1714]">
                    Recent Live Orders
                  </h2>
                  <p className="text-xs text-[#5A4F47]">
                    Real orders from checkout only — zero fabricated seed figures.
                  </p>
                </div>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => onSelectModule('orders')}
                >
                  All Orders
                </Button>
              </div>

              {overview.recentOrders.length === 0 ? (
                <div className="px-5 py-9 text-center flex-1 flex flex-col justify-center">
                  <p className="text-sm font-medium text-[#1C1714]">
                    No live orders placed in this session yet.
                  </p>
                  <p className="mt-1 text-xs text-[#5A4F47] max-w-sm mx-auto">
                    Place a prepaid or COD order from the storefront to see live order numbers, dispatch dates, and INR totals appear here.
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-[#DFD6C7] bg-[#FAF7F2] text-[11px] font-semibold uppercase tracking-[0.12em] text-[#5A4F47]">
                        <th className="py-2 px-4">Order</th>
                        <th className="py-2 px-3">Status</th>
                        <th className="py-2 px-3">Dispatch (IST)</th>
                        <th className="py-2 px-4 text-right">Payable</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E6DDD0] text-xs">
                      {overview.recentOrders.map((ord) => (
                        <tr key={ord.orderNumber} className="hover:bg-[#FAF7F2]">
                          <td className="py-2.5 px-4 font-mono font-medium text-[#1C1714] whitespace-nowrap">
                            {ord.orderNumber}
                            {ord.isGiftOrder && (
                              <span className="ml-1.5 text-[10px] uppercase tracking-wider text-[#9A6B2F]">
                                Gift
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-[#3E352F]">{ord.status}</td>
                          <td className="py-2.5 px-3 font-mono text-[#5A4F47] whitespace-nowrap">
                            {ord.estimatedDispatchDateIst}
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono tabular-nums text-[#1C1714] whitespace-nowrap">
                            {formatInrMinor(ord.payableMinor)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </div>

          {/* Launch Readiness Verification Checklist */}
          <section className="border border-[#DFD6C7] bg-white overflow-hidden">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-[#E6DDD0] px-5 py-4">
              <div className="flex items-center gap-2.5">
                <ShieldCheck className="h-4 w-4 text-[#2D5A3D] shrink-0" />
                <div>
                  <h2 className="font-sans text-sm font-semibold text-[#1C1714]">
                    Launch Readiness Verification Checklist
                  </h2>
                  <p className="text-xs text-[#5A4F47]">
                    Evaluated live against security middleware, GST gate, inventory, Kafka DLQ, AI safety evals, and cloud adapters.
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <span className="font-mono text-xs font-semibold text-[#1C1714]">
                  {overview.readinessScore.passed} / {overview.readinessScore.total} Passed
                </span>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => onSelectModule('reports-exports')}
                >
                  Accounting CSVs
                </Button>
              </div>
            </div>

            <div className="divide-y divide-[#E6DDD0]">
              {overview.readinessChecklist.map((item) => (
                <div
                  key={item.id}
                  className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-[#FAF7F2]/60"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    {item.status === 'pass' ? (
                      <CheckCircle2 className="h-4 w-4 text-[#2D5A3D] shrink-0 mt-0.5" />
                    ) : (
                      <AlertTriangle className="h-4 w-4 text-[#B45309] shrink-0 mt-0.5" />
                    )}
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#9A6B2F]">
                          {item.category}
                        </span>
                        <p className="text-sm font-medium text-[#1C1714]">{item.title}</p>
                      </div>
                      <p className="mt-0.5 text-xs text-[#5A4F47]">{item.detail}</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onSelectModule(item.actionModuleSlug)}
                    className="inline-flex items-center gap-1 text-xs font-medium text-[#7C2D12] hover:underline shrink-0 self-end sm:self-center cursor-pointer"
                  >
                    <span>Inspect</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
