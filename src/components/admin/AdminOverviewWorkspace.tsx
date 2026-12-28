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
          : 'Unable to load store overview right now.',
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
      setNoticeBanner(`Delay update sent for order ${orderRef}.`);
      await loadOverview();
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : 'Unable to send the delay update.',
      );
    } finally {
      setSendingNoticeId(null);
    }
  };

  if (loading && !overview) {
    return (
      <div className="rounded-[14px] border border-[rgba(33,24,17,0.09)] bg-[#FFFDF9] p-8 text-[14px] text-[#766756]">
        Loading store overview...
      </div>
    );
  }

  const totalActionItems = overview
    ? overview.kpis.openSupportTickets +
      overview.kpis.openLateSuccessExceptions +
      overview.kpis.pendingReviewsCount
    : 0;

  return (
    <div className="space-y-6">
      {/* Page Title */}
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4 border-b border-[rgba(33,24,17,0.1)] pb-5">
        <div>
          <p className="text-[12.5px] font-normal text-[#8B5E2A]">
            Operations &middot; {overview?.dayKeyIst ?? 'Today (IST)'}
          </p>
          <h1 className="mt-1 font-display text-[32px] font-normal leading-[1.1] tracking-[-0.02em] text-[#211811]">
            Store overview
          </h1>
        </div>
        <div className="flex items-center gap-3">
          <StatusIndicator tone="nominal" label="INR · Mumbai (IST)" />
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
          className="rounded-[12px] border border-[#8F3426]/25 bg-[#FBF1EE] px-4 py-3 text-[13.5px] text-[#8F3426]"
        >
          {error}
        </div>
      )}

      {noticeBanner && (
        <div
          role="status"
          className="rounded-[12px] border border-[#2D523A]/25 bg-[#EEF4EF] px-4 py-3 text-[13.5px] text-[#2D523A] flex items-center gap-2"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{noticeBanner}</span>
        </div>
      )}

      {overview && (
        <>
          {/* 4-Card Live Summary Row */}
          <section
            aria-label="Store metrics"
            className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4"
          >
            <div className="rounded-[14px] border border-[rgba(33,24,17,0.09)] bg-[#FFFDF9] p-5 shadow-[var(--shadow-soft)]">
              <p className="text-[12.5px] text-[#766756]">Orders today</p>
              <p className="mt-2 font-mono tabular-nums text-[26px] font-medium text-[#211811]">
                {overview.kpis.todayOrdersCount}{' '}
                <span className="text-[13.5px] font-sans font-normal text-[#766756]">
                  of {overview.kpis.totalOrders} total
                </span>
              </p>
              <p className="mt-1 font-mono text-[12.5px] text-[#5C4C3D]">
                {formatInrMinor(overview.kpis.grossOrderVolumeMinor)} volume
              </p>
            </div>

            <div className="rounded-[14px] border border-[rgba(33,24,17,0.09)] bg-[#FFFDF9] p-5 shadow-[var(--shadow-soft)]">
              <p className="text-[12.5px] text-[#766756]">Stock alerts</p>
              <p
                className={`mt-2 font-mono tabular-nums text-[26px] font-medium ${
                  overview.kpis.overdueBackorderCount > 0
                    ? 'text-[#8F3426]'
                    : 'text-[#211811]'
                }`}
              >
                {overview.kpis.lowStockSkuCount}{' '}
                <span className="text-[13.5px] font-sans font-normal text-[#766756]">
                  low stock
                </span>
              </p>
              <p className="mt-1 text-[12.5px] text-[#5C4C3D]">
                {overview.kpis.overdueBackorderCount} overdue &middot;{' '}
                {overview.kpis.openBackorderCount} open backorders
              </p>
            </div>

            <div className="rounded-[14px] border border-[rgba(33,24,17,0.09)] bg-[#FFFDF9] p-5 shadow-[var(--shadow-soft)]">
              <p className="text-[12.5px] text-[#766756]">Needs review</p>
              <p className="mt-2 font-mono tabular-nums text-[26px] font-medium text-[#211811]">
                {totalActionItems}
              </p>
              <p className="mt-1 text-[12.5px] text-[#5C4C3D]">
                {overview.kpis.openSupportTickets} tickets &middot;{' '}
                {overview.kpis.openLateSuccessExceptions} payments &middot;{' '}
                {overview.kpis.pendingReviewsCount} reviews
              </p>
            </div>

            <div className="rounded-[14px] border border-[rgba(33,24,17,0.09)] bg-[#FFFDF9] p-5 shadow-[var(--shadow-soft)]">
              <p className="text-[12.5px] text-[#766756]">Tax &amp; guide AI</p>
              <p
                className={`mt-2 font-mono tabular-nums text-[22px] font-medium ${
                  overview.kpis.gstEnabled ? 'text-[#2D523A]' : 'text-[#8B5E2A]'
                }`}
              >
                GST {overview.kpis.gstEnabled ? 'active' : 'off'}
              </p>
              <p className="mt-1 text-[12.5px] text-[#5C4C3D]">
                AI guide {overview.kpis.aiEnabled ? 'on' : 'paused'} &middot;{' '}
                <span className="font-mono">
                  {formatInrMinor(overview.kpis.aiSpentTodayMinor)}
                </span>{' '}
                spent today
              </p>
            </div>
          </section>

          {/* Overdue Backorders */}
          <section className="rounded-[14px] border border-[rgba(33,24,17,0.09)] bg-[#FFFDF9] shadow-[var(--shadow-soft)] overflow-hidden">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-[rgba(33,24,17,0.08)] px-5 py-4">
              <div className="flex items-center gap-2.5">
                <AlertTriangle
                  className={`h-4 w-4 shrink-0 ${
                    overview.delayedBackorders.length > 0
                      ? 'text-[#8F3426]'
                      : 'text-[#8B5E2A]'
                  }`}
                />
                <div>
                  <h2 className="text-[14.5px] font-medium text-[#211811]">
                    Overdue backorders
                  </h2>
                  <p className="text-[12.5px] text-[#766756]">
                    Items past their estimated restock date that need a customer update.
                  </p>
                </div>
              </div>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => onSelectModule('inventory')}
              >
                Open inventory
              </Button>
            </div>

            {overview.delayedBackorders.length === 0 ? (
              <div className="px-5 py-7 text-center">
                <p className="text-[14px] font-medium text-[#211811]">
                  All backorders are on schedule
                </p>
                <p className="mt-1 text-[13px] text-[#766756] max-w-md mx-auto">
                  {overview.openBackorders.length > 0
                    ? `${overview.openBackorders.length} active backorder(s) are within their expected restock window.`
                    : 'Any item that passes its estimated restock date will appear here with a one-click delay notice.'}
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[rgba(33,24,17,0.08)] bg-[#FAF4EC] text-[12px] font-medium text-[#766756]">
                      <th className="py-2.5 px-5 whitespace-nowrap">Order</th>
                      <th className="py-2.5 px-4 whitespace-nowrap">Item &amp; SKU</th>
                      <th className="py-2.5 px-4 whitespace-nowrap">Est. restock</th>
                      <th className="py-2.5 px-4 text-right whitespace-nowrap">Qty</th>
                      <th className="py-2.5 px-4 whitespace-nowrap">Status</th>
                      <th className="py-2.5 px-5 text-right whitespace-nowrap">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[rgba(33,24,17,0.07)] text-[13.5px]">
                    {overview.delayedBackorders.map((bo) => (
                      <tr key={bo.id} className="hover:bg-[#FAF4EC]/60">
                        <td className="py-3 px-5 font-mono text-[12.5px] font-medium text-[#211811] whitespace-nowrap">
                          {bo.orderRef}
                        </td>
                        <td className="py-3 px-4">
                          <p className="font-medium text-[#211811]">{bo.productTitle}</p>
                          <p className="font-mono text-[12px] text-[#766756]">{bo.sku}</p>
                        </td>
                        <td className="py-3 px-4 font-mono text-[12.5px] text-[#8F3426] whitespace-nowrap">
                          {bo.promisedRestockDateIst}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-[#211811]">
                          {bo.remainingNeededQty}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          {bo.delayNotifiedAt ? (
                            <StatusIndicator tone="nominal" label="Update sent" />
                          ) : (
                            <StatusIndicator tone="alert" label="Needs update" />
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
                                  ? 'Resend update'
                                  : 'Send update'}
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

          {/* 2-Column Live Watch: Low Stock + Recent Orders */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {/* Catalogue & Low-Stock Summary */}
            <section className="rounded-[14px] border border-[rgba(33,24,17,0.09)] bg-[#FFFDF9] shadow-[var(--shadow-soft)] overflow-hidden flex flex-col">
              <div className="flex items-center justify-between gap-3 border-b border-[rgba(33,24,17,0.08)] px-5 py-4">
                <div className="flex items-center gap-2">
                  <Package className="h-4 w-4 text-[#8B5E2A]" />
                  <h2 className="text-[14.5px] font-medium text-[#211811]">
                    Catalogue &amp; low stock
                  </h2>
                </div>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => onSelectModule('catalogue')}
                >
                  Open catalogue
                </Button>
              </div>

              <div className="grid grid-cols-3 divide-x divide-[rgba(33,24,17,0.08)] border-b border-[rgba(33,24,17,0.08)] bg-[#FAF4EC] text-center">
                <div className="py-3 px-2">
                  <p className="font-mono text-[17px] font-medium text-[#211811]">
                    {overview.catalogSummary.activeProducts}
                  </p>
                  <p className="text-[12px] text-[#766756]">
                    Products ({overview.catalogSummary.draftProducts} draft)
                  </p>
                </div>
                <div className="py-3 px-2">
                  <p className="font-mono text-[17px] font-medium text-[#211811]">
                    {overview.catalogSummary.activeCollections}
                  </p>
                  <p className="text-[12px] text-[#766756]">
                    Collections &middot; {overview.catalogSummary.activeBundles} sets
                  </p>
                </div>
                <div className="py-3 px-2">
                  <p className="font-mono text-[17px] font-medium text-[#211811]">
                    {overview.catalogSummary.publishedArticles}
                  </p>
                  <p className="text-[12px] text-[#766756]">
                    Journal notes
                  </p>
                </div>
              </div>

              <div className="flex-1">
                {overview.lowStockUnits.length === 0 ? (
                  <div className="px-5 py-7 text-center">
                    <p className="text-[14px] font-medium text-[#2D523A]">
                      All active items are comfortably stocked
                    </p>
                    <p className="mt-1 text-[13px] text-[#766756]">
                      {overview.catalogSummary.sellableUnits} variants tracked across your catalogue.
                    </p>
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-[rgba(33,24,17,0.08)] bg-[#FAF4EC]/60 text-[12px] font-medium text-[#766756]">
                          <th className="py-2 px-4">SKU</th>
                          <th className="py-2 px-3">Item</th>
                          <th className="py-2 px-4 text-right">Stock</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[rgba(33,24,17,0.07)] text-[13px]">
                        {overview.lowStockUnits.map((unit) => (
                          <tr key={unit.sellableUnitId}>
                            <td className="py-2.5 px-4 font-mono text-[12px] text-[#524334] whitespace-nowrap">
                              {unit.sku}
                            </td>
                            <td className="py-2.5 px-3 text-[#211811]">
                              {unit.productTitle}{' '}
                              <span className="text-[#766756]">({unit.variantLabel})</span>
                            </td>
                            <td className="py-2.5 px-4 text-right font-mono font-medium text-[#8B5E2A] whitespace-nowrap">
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

            {/* Recent Orders */}
            <section className="rounded-[14px] border border-[rgba(33,24,17,0.09)] bg-[#FFFDF9] shadow-[var(--shadow-soft)] overflow-hidden flex flex-col">
              <div className="flex items-center justify-between gap-3 border-b border-[rgba(33,24,17,0.08)] px-5 py-4">
                <div>
                  <h2 className="text-[14.5px] font-medium text-[#211811]">
                    Recent orders
                  </h2>
                  <p className="text-[12.5px] text-[#766756]">
                    Live orders placed through checkout
                  </p>
                </div>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => onSelectModule('orders')}
                >
                  All orders
                </Button>
              </div>

              {overview.recentOrders.length === 0 ? (
                <div className="px-5 py-9 text-center flex-1 flex flex-col justify-center">
                  <p className="text-[14px] font-medium text-[#211811]">
                    No orders yet
                  </p>
                  <p className="mt-1 text-[13px] text-[#766756] max-w-xs mx-auto">
                    Orders placed through checkout appear here with dispatch dates and INR totals.
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-[rgba(33,24,17,0.08)] bg-[#FAF4EC]/60 text-[12px] font-medium text-[#766756]">
                        <th className="py-2 px-4">Order</th>
                        <th className="py-2 px-3">Status</th>
                        <th className="py-2 px-3">Dispatch</th>
                        <th className="py-2 px-4 text-right">Total</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[rgba(33,24,17,0.07)] text-[13px]">
                      {overview.recentOrders.map((ord) => (
                        <tr key={ord.orderNumber} className="hover:bg-[#FAF4EC]/60">
                          <td className="py-2.5 px-4 font-mono font-medium text-[#211811] whitespace-nowrap">
                            {ord.orderNumber}
                            {ord.isGiftOrder && (
                              <span className="ml-1.5 text-[11px] font-sans text-[#8B5E2A]">
                                Gift
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-[#524334]">{ord.status}</td>
                          <td className="py-2.5 px-3 font-mono text-[#766756] whitespace-nowrap">
                            {ord.estimatedDispatchDateIst}
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono tabular-nums text-[#211811] whitespace-nowrap">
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

          {/* Store Readiness Checklist */}
          <section className="rounded-[14px] border border-[rgba(33,24,17,0.09)] bg-[#FFFDF9] shadow-[var(--shadow-soft)] overflow-hidden">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-[rgba(33,24,17,0.08)] px-5 py-4">
              <div className="flex items-center gap-2.5">
                <ShieldCheck className="h-4 w-4 text-[#2D523A] shrink-0" />
                <div>
                  <h2 className="text-[14.5px] font-medium text-[#211811]">
                    Store readiness
                  </h2>
                  <p className="text-[12.5px] text-[#766756]">
                    Live checks across security, catalogue, tax settings, and connected services.
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-3">
                <span className="font-mono text-[12.5px] font-medium text-[#211811]">
                  {overview.readinessScore.passed} / {overview.readinessScore.total} ready
                </span>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => onSelectModule('reports-exports')}
                >
                  Exports
                </Button>
              </div>
            </div>

            <div className="divide-y divide-[rgba(33,24,17,0.07)]">
              {overview.readinessChecklist.map((item) => (
                <div
                  key={item.id}
                  className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-[#FAF4EC]/50 transition-colors"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    {item.status === 'pass' ? (
                      <CheckCircle2 className="h-4 w-4 text-[#2D523A] shrink-0 mt-0.5" />
                    ) : (
                      <AlertTriangle className="h-4 w-4 text-[#8B5E2A] shrink-0 mt-0.5" />
                    )}
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-baseline gap-2">
                        <p className="text-[14px] font-medium text-[#211811]">{item.title}</p>
                        <span className="text-[12px] text-[#8B5E2A]">{item.category}</span>
                      </div>
                      <p className="mt-0.5 text-[13px] text-[#5C4C3D]">{item.detail}</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onSelectModule(item.actionModuleSlug)}
                    className="inline-flex items-center gap-1 text-[13px] font-medium text-[#211811] hover:text-[#8B5E2A] transition-colors shrink-0 self-end sm:self-center cursor-pointer"
                  >
                    <span>Open</span>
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
