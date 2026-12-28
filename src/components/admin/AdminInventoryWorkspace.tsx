import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  ArrowDownToLine,
  Clock,
  PackageCheck,
  RefreshCw,
  SlidersHorizontal,
} from 'lucide-react';
import { ApiClientError } from '../../lib/auth-client.ts';
import { commerceApi, type AdminInventoryOverviewDto } from '../../lib/commerce-client.ts';
import { Button, StatusIndicator } from '../ui/Primitives.tsx';

export interface AdminInventoryWorkspaceProps {
  authToken: string;
}

export function AdminInventoryWorkspace({ authToken }: AdminInventoryWorkspaceProps) {
  const [overview, setOverview] = useState<AdminInventoryOverviewDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Stock Adjustment form state
  const [activeAction, setActiveAction] = useState<'none' | 'adjust' | 'restock'>('none');
  const [selectedUnitId, setSelectedUnitId] = useState('');
  const [deltaQty, setDeltaQty] = useState('5');
  const [restockQty, setRestockQty] = useState('10');
  const [reason, setReason] = useState('');

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const data = await commerceApi.getAdminInventoryOverview(authToken);
      setOverview(data);
      if (!selectedUnitId && data.units.length > 0) {
        setSelectedUnitId(data.units[0].sellableUnitId);
      }
    } catch (err) {
      setErrorMsg(
        err instanceof ApiClientError ? err.message : 'Unable to load inventory ledger.',
      );
    } finally {
      setLoading(false);
    }
  }, [authToken, selectedUnitId]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const handleAdjustStock = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedUnitId) return;
    setBusy(true);
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      const parsedDelta = Number.parseInt(deltaQty, 10);
      await commerceApi.adjustStock(authToken, {
        sellableUnitId: selectedUnitId,
        deltaQty: parsedDelta,
        reason,
      });
      setReason('');
      setActiveAction('none');
      setNoticeMsg('Owner stock adjustment recorded in double-entry ledger.');
      await loadOverview();
    } catch (err) {
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Stock adjustment failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleReceiveRestock = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedUnitId) return;
    setBusy(true);
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      const parsedQty = Number.parseInt(restockQty, 10);
      const res = await commerceApi.receiveRestockBatch(authToken, {
        sellableUnitId: selectedUnitId,
        receivedQty: parsedQty,
        reason,
      });
      setReason('');
      setActiveAction('none');
      setNoticeMsg(
        `Restock received: ${res.fifoSummary.totalAllocatedToBackorders} allocated FIFO to backorders, ${res.fifoSummary.surplusForPublicSale} added to public sellable stock.`,
      );
      await loadOverview();
    } catch (err) {
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Restock batch failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleExpireReservations = async () => {
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await commerceApi.expireStaleReservations(authToken);
      setNoticeMsg(`Released ${res.expiredCount} expired 15-minute checkout reservation(s).`);
      await loadOverview();
    } catch (err) {
      setErrorMsg(
        err instanceof ApiClientError ? err.message : 'Could not sweep stale reservations.',
      );
    } finally {
      setBusy(false);
    }
  };

  const handleNotifyDelay = async (backorderId: string) => {
    setBusy(true);
    setErrorMsg(null);
    try {
      const updated = await commerceApi.notifyBackorderDelay(authToken, backorderId);
      setNoticeMsg(`Recorded honest delay update for ${updated.orderRef}.`);
      await loadOverview();
    } catch (err) {
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Could not record delay update.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3 border-b border-[#E3D8C8] pb-5">
        <div>
          <p className="text-[12.5px] font-normal text-[#8B5E2A]">
            Stock &amp; backorders
          </p>
          <h1 className="mt-1.5 font-display text-[32px] font-normal leading-[1.1] tracking-[-0.02em] text-[#211811]">
            Inventory
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            onClick={() =>
              setActiveAction((prev) => (prev === 'adjust' ? 'none' : 'adjust'))
            }
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            Adjust Stock
          </Button>
          <Button
            variant="primary"
            size="sm"
            onClick={() =>
              setActiveAction((prev) => (prev === 'restock' ? 'none' : 'restock'))
            }
          >
            <ArrowDownToLine className="h-3.5 w-3.5" />
            Receive Restock (FIFO)
          </Button>
        </div>
      </div>

      {errorMsg && (
        <div className="border border-[#B91C1C]/30 bg-[#FBF1EE] px-4 py-3 text-xs text-[#8F3426]">
          {errorMsg}
        </div>
      )}
      {noticeMsg && (
        <div className="border border-[#2D5A3D]/30 bg-[#EEF4EF] px-4 py-3 text-xs text-[#2D523A]">
          {noticeMsg}
        </div>
      )}

      {/* Flat 4-Column Stat Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 rounded-[14px] border border-[#E3D8C8] bg-[#FFFDF9] divide-y sm:divide-y-0 sm:divide-x divide-[#DFD6C7]">
        <div className="p-5">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6E5F4E]">
            Total Physical On-Hand
          </p>
          <p className="mt-2 font-mono tabular-nums text-2xl font-medium text-[#211811]">
            {overview?.summary.totalOnHand ?? '—'}
          </p>
          <p className="mt-1 text-xs text-[#6E5F4E]">
            {overview?.summary.lowStockSkuCount ?? 0} SKU(s) at or below threshold
          </p>
        </div>

        <div className="p-5">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6E5F4E]">
            15-Min Checkout Holds
          </p>
          <p className="mt-2 font-mono tabular-nums text-2xl font-medium text-[#211811]">
            {overview?.summary.totalReserved ?? 0}
          </p>
          <p className="mt-1 text-xs text-[#6E5F4E]">
            {overview?.activeReservations.length ?? 0} active sorted-lock hold(s)
          </p>
        </div>

        <div className="p-5">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6E5F4E]">
            Committed to Orders
          </p>
          <p className="mt-2 font-mono tabular-nums text-2xl font-medium text-[#211811]">
            {overview?.summary.totalCommitted ?? 0}
          </p>
          <p className="mt-1 text-xs text-[#6E5F4E]">Awaiting dispatch scan</p>
        </div>

        <div className="p-5">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6E5F4E]">
            Overdue Backorders
          </p>
          <p
            className={`mt-2 font-mono tabular-nums text-2xl font-medium ${
              (overview?.summary.overdueBackorderCount ?? 0) > 0
                ? 'text-[#B91C1C]'
                : 'text-[#2D523A]'
            }`}
          >
            {overview?.summary.overdueBackorderCount ?? 0}
          </p>
          <p className="mt-1 text-xs text-[#6E5F4E]">
            {overview?.summary.openBackorderCount ?? 0} open in FIFO queue
          </p>
        </div>
      </section>

      {/* Inline Owner Adjustment Form */}
      {activeAction === 'adjust' && overview && (
        <form
          onSubmit={handleAdjustStock}
          className="border border-[#9A6B2F] bg-white p-5 space-y-4"
        >
          <div className="flex items-center justify-between">
            <h2 className="font-sans text-sm font-semibold text-[#211811]">
              Owner Stock Count Adjustment (Audited)
            </h2>
            <button
              type="button"
              onClick={() => setActiveAction('none')}
              className="text-xs text-[#6E5F4E] hover:text-[#211811] cursor-pointer"
            >
              Cancel
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <label className="block text-xs">
              <span className="font-medium text-[#524334]">Sellable Unit (SKU)</span>
              <select
                value={selectedUnitId}
                onChange={(e) => setSelectedUnitId(e.target.value)}
                className="mt-1 w-full rounded-[10px] border border-[#E3D8C8] bg-[#FAF4EC] px-3 py-2 text-xs text-[#211811]"
              >
                {overview.units.map((u) => (
                  <option key={u.sellableUnitId} value={u.sellableUnitId}>
                    {u.sku} — {u.productTitle} ({u.variantLabel})
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-xs">
              <span className="font-medium text-[#524334]">Delta Qty (+ add / - deduct)</span>
              <input
                type="number"
                required
                value={deltaQty}
                onChange={(e) => setDeltaQty(e.target.value)}
                className="mt-1 w-full rounded-[10px] rounded-[14px] border border-[#E3D8C8] bg-[#FFFDF9] px-3 py-2 font-mono text-xs text-[#211811]"
              />
            </label>
            <label className="block text-xs">
              <span className="font-medium text-[#524334]">Audit Reason (required)</span>
              <input
                type="text"
                required
                minLength={3}
                placeholder="e.g., Physical cycle count reconciliation"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                className="mt-1 w-full rounded-[10px] rounded-[14px] border border-[#E3D8C8] bg-[#FFFDF9] px-3 py-2 text-xs text-[#211811]"
              />
            </label>
          </div>
          <div className="flex justify-end">
            <Button type="submit" variant="primary" size="sm" disabled={busy}>
              Commit Stock Adjustment
            </Button>
          </div>
        </form>
      )}

      {/* Inline Receive Artisan Restock Batch (FIFO) Form */}
      {activeAction === 'restock' && overview && (
        <form
          onSubmit={handleReceiveRestock}
          className="border border-[#2D5A3D] bg-white p-5 space-y-4"
        >
          <div className="flex items-center justify-between">
            <h2 className="font-sans text-sm font-semibold text-[#211811]">
              Receive Artisan Restock Batch (Auto-Allocates FIFO Backorders First)
            </h2>
            <button
              type="button"
              onClick={() => setActiveAction('none')}
              className="text-xs text-[#6E5F4E] hover:text-[#211811] cursor-pointer"
            >
              Cancel
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <label className="block text-xs">
              <span className="font-medium text-[#524334]">Sellable Unit (SKU)</span>
              <select
                value={selectedUnitId}
                onChange={(e) => setSelectedUnitId(e.target.value)}
                className="mt-1 w-full rounded-[10px] border border-[#E3D8C8] bg-[#FAF4EC] px-3 py-2 text-xs text-[#211811]"
              >
                {overview.units.map((u) => (
                  <option key={u.sellableUnitId} value={u.sellableUnitId}>
                    {u.sku} — {u.productTitle} (Backordered: {u.backordered})
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-xs">
              <span className="font-medium text-[#524334]">Units Received</span>
              <input
                type="number"
                required
                min={1}
                value={restockQty}
                onChange={(e) => setRestockQty(e.target.value)}
                className="mt-1 w-full rounded-[10px] rounded-[14px] border border-[#E3D8C8] bg-[#FFFDF9] px-3 py-2 font-mono text-xs text-[#211811]"
              />
            </label>
            <label className="block text-xs">
              <span className="font-medium text-[#524334]">Artisan Batch Reference</span>
              <input
                type="text"
                required
                minLength={3}
                placeholder="e.g., Moradabad Brass Batch #14"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                className="mt-1 w-full rounded-[10px] rounded-[14px] border border-[#E3D8C8] bg-[#FFFDF9] px-3 py-2 text-xs text-[#211811]"
              />
            </label>
          </div>
          <div className="flex justify-end">
            <Button type="submit" variant="primary" size="sm" disabled={busy}>
              Receive Batch &amp; Run FIFO Allocation
            </Button>
          </div>
        </form>
      )}

      {/* Delayed Backorders Alert Queue */}
      <section className="rounded-[14px] border border-[#E3D8C8] bg-[#FFFDF9] overflow-hidden">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 border-b border-[#EAE0D3] px-5 py-4">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-[#B45309] shrink-0" />
            <h2 className="font-sans text-sm font-semibold text-[#211811]">
              Delayed Backorders Alert Queue (FIFO)
            </h2>
          </div>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => void handleExpireReservations()}
            disabled={busy}
          >
            <Clock className="h-3.5 w-3.5" />
            Sweep Expired 15m Holds
          </Button>
        </div>

        {overview && overview.backorders.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#E3D8C8] bg-[#FAF4EC] text-[11px] font-semibold uppercase tracking-[0.12em] text-[#6E5F4E]">
                  <th className="py-2.5 px-5">Order Ref</th>
                  <th className="py-2.5 px-4">SKU &amp; Item</th>
                  <th className="py-2.5 px-4 text-right">Allocated / Req</th>
                  <th className="py-2.5 px-4">Promised Restock (IST)</th>
                  <th className="py-2.5 px-4">Status</th>
                  <th className="py-2.5 px-5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EAE0D3]">
                {overview.backorders.map((b) => (
                  <tr key={b.id} className={b.isOverdue ? 'bg-[#FBF1EE]/60' : ''}>
                    <td className="py-3 px-5 font-mono font-medium text-[#211811]">
                      {b.orderRef}
                    </td>
                    <td className="py-3 px-4">
                      <span className="font-mono text-[#211811]">{b.sku}</span>
                      <span className="block text-[#6E5F4E]">{b.productTitle}</span>
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums">
                      {b.allocatedQty} / {b.requestedQty}
                    </td>
                    <td className="py-3 px-4 font-mono">{b.promisedRestockDateIst}</td>
                    <td className="py-3 px-4">
                      <StatusIndicator
                        tone={
                          b.status === 'allocated'
                            ? 'nominal'
                            : b.isOverdue
                              ? 'alert'
                              : 'warning'
                        }
                        label={
                          b.status === 'allocated'
                            ? 'Allocated'
                            : b.isOverdue
                              ? 'Overdue'
                              : 'Queued FIFO'
                        }
                      />
                    </td>
                    <td className="py-3 px-5 text-right">
                      {b.isOverdue && (
                        <Button
                          variant="secondary"
                          size="sm"
                          disabled={busy}
                          onClick={() => void handleNotifyDelay(b.id)}
                        >
                          {b.delayNotifiedAt ? 'Resend Delay Update' : 'Log Delay Update'}
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="px-5 py-7 text-center text-xs text-[#6E5F4E]">
            No open or overdue backorders in the FIFO queue. When prepaid backorders arrive, incoming restock batches allocate oldest-first automatically.
          </div>
        )}
      </section>

      {/* Canonical sellable_units Stock Table */}
      <section className="rounded-[14px] border border-[#E3D8C8] bg-[#FFFDF9] overflow-hidden">
        <div className="flex items-center justify-between border-b border-[#EAE0D3] px-5 py-4">
          <div className="flex items-center gap-2">
            <PackageCheck className="h-4 w-4 text-[#2D523A]" />
            <h2 className="font-sans text-sm font-semibold text-[#211811]">
              Canonical <span className="font-mono">sellable_units</span> Stock Balances
            </h2>
          </div>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => void loadOverview()}
            disabled={loading}
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </Button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-[#E3D8C8] bg-[#FAF4EC] text-[11px] font-semibold uppercase tracking-[0.12em] text-[#6E5F4E]">
                <th className="py-2.5 px-5">SKU / Product</th>
                <th className="py-2.5 px-3 text-right">On-Hand</th>
                <th className="py-2.5 px-3 text-right">Reserved (15m)</th>
                <th className="py-2.5 px-3 text-right">Committed</th>
                <th className="py-2.5 px-3 text-right">Sellable</th>
                <th className="py-2.5 px-3 text-right">Backordered</th>
                <th className="py-2.5 px-5 text-right">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EAE0D3]">
              {(overview?.units ?? []).map((u) => (
                <tr key={u.sellableUnitId} className="hover:bg-[#FAF4EC]">
                  <td className="py-3 px-5">
                    <span className="font-mono font-medium text-[#211811]">{u.sku}</span>
                    <span className="block text-[#6E5F4E]">
                      {u.productTitle} &middot; {u.variantLabel}
                    </span>
                  </td>
                  <td className="py-3 px-3 text-right font-mono tabular-nums">{u.onHand}</td>
                  <td className="py-3 px-3 text-right font-mono tabular-nums text-[#8B5E2A]">
                    {u.reserved}
                  </td>
                  <td className="py-3 px-3 text-right font-mono tabular-nums">{u.committed}</td>
                  <td className="py-3 px-3 text-right font-mono tabular-nums font-semibold text-[#211811]">
                    {u.availableToSell}
                  </td>
                  <td className="py-3 px-3 text-right font-mono tabular-nums text-[#B45309]">
                    {u.backordered}
                  </td>
                  <td className="py-3 px-5 text-right">
                    <StatusIndicator
                      tone={
                        u.availableToSell === 0
                          ? 'warning'
                          : u.isLowStock
                            ? 'warning'
                            : 'nominal'
                      }
                      label={
                        u.availableToSell === 0
                          ? u.stockState === 'backorder'
                            ? 'Backorder Open'
                            : 'Out of Stock'
                          : u.isLowStock
                            ? 'Low Stock'
                            : 'Healthy'
                      }
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Append-Only Double-Entry Ledger */}
      <section className="rounded-[14px] border border-[#E3D8C8] bg-[#FFFDF9] overflow-hidden">
        <div className="border-b border-[#EAE0D3] px-5 py-4">
          <h2 className="font-sans text-sm font-semibold text-[#211811]">
            Recent Double-Entry Ledger Movements
          </h2>
          <p className="text-xs text-[#6E5F4E]">
            Append-only audit trail across checkout reservations, owner adjustments, and FIFO restock batches.
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-[#E3D8C8] bg-[#FAF4EC] text-[11px] font-semibold uppercase tracking-[0.12em] text-[#6E5F4E]">
                <th className="py-2.5 px-5">Timestamp</th>
                <th className="py-2.5 px-4">SKU</th>
                <th className="py-2.5 px-4">Transition</th>
                <th className="py-2.5 px-4 font-mono">Deltas (OH / Res / Com / BO)</th>
                <th className="py-2.5 px-5">Reason</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EAE0D3]">
              {(overview?.recentLedger ?? []).map((entry) => (
                <tr key={entry.id}>
                  <td className="py-2.5 px-5 font-mono text-[#6E5F4E] whitespace-nowrap">
                    {entry.createdAt.slice(0, 19).replace('T', ' ')}
                  </td>
                  <td className="py-2.5 px-4 font-mono text-[#211811] whitespace-nowrap">
                    {entry.sku}
                  </td>
                  <td className="py-2.5 px-4 font-mono text-[#211811] whitespace-nowrap">
                    {entry.kind}
                  </td>
                  <td className="py-2.5 px-4 font-mono tabular-nums whitespace-nowrap">
                    {entry.deltaOnHand >= 0 ? `+${entry.deltaOnHand}` : entry.deltaOnHand} /{' '}
                    {entry.deltaReserved >= 0 ? `+${entry.deltaReserved}` : entry.deltaReserved} /{' '}
                    {entry.deltaCommitted >= 0 ? `+${entry.deltaCommitted}` : entry.deltaCommitted} /{' '}
                    {entry.deltaBackordered >= 0
                      ? `+${entry.deltaBackordered}`
                      : entry.deltaBackordered}
                  </td>
                  <td className="py-2.5 px-5 text-[#524334]">{entry.reason}</td>
                </tr>
              ))}
              {(!overview || overview.recentLedger.length === 0) && (
                <tr>
                  <td colSpan={5} className="py-6 px-5 text-center text-[#6E5F4E]">
                    No inventory ledger entries recorded yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
