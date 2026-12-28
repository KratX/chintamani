import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Download, Gift, Package, RefreshCw, Truck } from 'lucide-react';
import { ApiClientError } from '../../lib/auth-client.ts';
import { formatInrMinor } from '../../lib/format-inr.ts';
import { downloadOrderPdfDocument, orderApi } from '../../lib/order-client.ts';
import { formatIstShortDate } from '../../lib/shipping-client.ts';
import type { OrderDto } from '../../services/order-store.ts';
import { Button, StatusIndicator } from '../ui/Primitives.tsx';

export interface AdminOrdersWorkspaceProps {
  authToken: string;
}

export function AdminOrdersWorkspace({ authToken }: AdminOrdersWorkspaceProps) {
  const [orders, setOrders] = useState<OrderDto[]>([]);
  const [selectedOrderNumber, setSelectedOrderNumber] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);

  // Fulfilment form state
  const [nextStatus, setNextStatus] = useState<'confirmed' | 'packed' | 'dispatched' | 'delivered'>('packed');
  const [shareTrackingLink, setShareTrackingLink] = useState(false);
  const [courierName, setCourierName] = useState('');
  const [awbNumber, setAwbNumber] = useState('');
  const [trackingUrl, setTrackingUrl] = useState('');
  const [savingFulfilment, setSavingFulfilment] = useState(false);

  // Linked ₹0 replacement order state
  const [replacementReason, setReplacementReason] = useState('');
  const [creatingReplacement, setCreatingReplacement] = useState(false);

  const loadOrders = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await orderApi.listAdminOrders(authToken);
      setOrders(res.orders);
      if (res.orders.length > 0 && !selectedOrderNumber) {
        setSelectedOrderNumber(res.orders[0].orderNumber);
      }
    } catch (err) {
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Unable to load orders.');
    } finally {
      setLoading(false);
    }
  }, [authToken, selectedOrderNumber]);

  useEffect(() => {
    void loadOrders();
  }, [loadOrders]);

  const selectedOrder = orders.find((o) => o.orderNumber === selectedOrderNumber) ?? orders[0] ?? null;

  useEffect(() => {
    if (!selectedOrder) return;
    if (
      selectedOrder.status === 'confirmed' ||
      selectedOrder.status === 'packed' ||
      selectedOrder.status === 'dispatched' ||
      selectedOrder.status === 'delivered'
    ) {
      setNextStatus(selectedOrder.status);
    } else {
      setNextStatus('confirmed');
    }
    setShareTrackingLink(selectedOrder.shareTrackingLink);
    setCourierName(selectedOrder.courierName ?? '');
    setAwbNumber(selectedOrder.awbNumber ?? '');
    setTrackingUrl(selectedOrder.trackingUrl ?? '');
  }, [selectedOrder?.orderNumber, selectedOrder?.updatedAt]);

  const handleSaveFulfilment = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedOrder) return;
    setSavingFulfilment(true);
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      const { order } = await orderApi.updateAdminOrderFulfilment(
        authToken,
        selectedOrder.orderNumber,
        {
          status: nextStatus,
          shareTrackingLink,
          courierName: courierName.trim() || null,
          awbNumber: awbNumber.trim() || null,
          trackingUrl: trackingUrl.trim() || null,
        },
      );
      setOrders((prev) => prev.map((o) => (o.orderNumber === order.orderNumber ? order : o)));
      setNoticeMsg(`Updated ${order.orderNumber} fulfilment to ${order.status}.`);
    } catch (err) {
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Failed to update fulfilment.');
    } finally {
      setSavingFulfilment(false);
    }
  };

  const handleCreateReplacement = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedOrder || !replacementReason.trim()) return;
    setCreatingReplacement(true);
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      const { order } = await orderApi.createReplacementOrder(
        authToken,
        selectedOrder.orderNumber,
        replacementReason.trim(),
      );
      setOrders((prev) => [order, ...prev]);
      setSelectedOrderNumber(order.orderNumber);
      setReplacementReason('');
      setNoticeMsg(
        `Created linked ₹0 Replacement Order ${order.orderNumber} (Parent: ${selectedOrder.orderNumber}).`,
      );
    } catch (err) {
      setErrorMsg(
        err instanceof ApiClientError ? err.message : 'Failed to create replacement order.',
      );
    } finally {
      setCreatingReplacement(false);
    }
  };

  const handleDownloadPdf = async (orderNumber: string, docType: 'invoice' | 'gift_slip' | 'credit_note') => {
    setErrorMsg(null);
    try {
      await downloadOrderPdfDocument({ orderNumber, docType, token: authToken });
    } catch (err) {
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Failed to download PDF.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3 border-b border-[#E3D8C8] pb-5">
        <div>
          <p className="text-[12.5px] font-normal text-[#8B5E2A]">
            Operations &middot; Orders
          </p>
          <h1 className="mt-1.5 font-display text-[32px] font-normal leading-[1.1] tracking-[-0.02em] text-[#211811]">
            Orders
          </h1>
        </div>
        <div className="flex items-center gap-2.5">
          <StatusIndicator tone="nominal" label={`${orders.length} Orders`} />
          <Button variant="secondary" size="sm" onClick={() => void loadOrders()}>
            <RefreshCw className="h-3.5 w-3.5" />
            <span>Refresh</span>
          </Button>
        </div>
      </div>

      {errorMsg && (
        <div className="border border-[#DC2626] bg-[#FBF1EE] px-4 py-3 text-xs text-[#8F3426]">
          {errorMsg}
        </div>
      )}
      {noticeMsg && (
        <div className="border border-[#2D5A3D] bg-[#F4F8F5] px-4 py-3 text-xs text-[#2D523A]">
          {noticeMsg}
        </div>
      )}

      {loading ? (
        <p className="text-xs text-[#6E5F4E]">Loading order ledger...</p>
      ) : orders.length === 0 ? (
        <section className="rounded-[14px] border border-[#E3D8C8] bg-[#FFFDF9] p-8 text-center space-y-2">
          <Package className="mx-auto h-7 w-7 text-[#8B5E2A]" />
          <p className="text-sm font-semibold text-[#211811]">No orders placed yet.</p>
          <p className="text-xs text-[#6E5F4E]">
            Complete a checkout flow on the storefront to inspect single-parcel fulfilment, optional
            tracking toggles, PDFs, and linked ₹0 replacements here.
          </p>
        </section>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          {/* Orders Table */}
          <section className="xl:col-span-7 rounded-[14px] border border-[#E3D8C8] bg-[#FFFDF9] overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#E3D8C8] bg-[#FAF4EC] text-[11px] font-semibold uppercase tracking-[0.12em] text-[#6E5F4E]">
                    <th className="py-2.5 px-4">Order</th>
                    <th className="py-2.5 px-3">Recipient / PIN</th>
                    <th className="py-2.5 px-3">Status</th>
                    <th className="py-2.5 px-4 text-right">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EAE0D3] text-xs">
                  {orders.map((ord) => {
                    const isSelected = selectedOrder?.orderNumber === ord.orderNumber;
                    return (
                      <tr
                        key={ord.id}
                        onClick={() => setSelectedOrderNumber(ord.orderNumber)}
                        className={`cursor-pointer transition-colors ${
                          isSelected ? 'bg-[#F9F0EC]' : 'hover:bg-[#FAF4EC]'
                        }`}
                      >
                        <td className="py-3 px-4">
                          <p className="font-mono font-semibold text-[#211811]">
                            {ord.orderNumber}
                          </p>
                          <p className="text-[11px] text-[#6E5F4E]">
                            {ord.paymentMethod.replace(/_/g, ' ')}
                            {ord.isGiftOrder ? ' · Gift' : ''}
                            {ord.parentOrderNumber ? ` · Repl. of ${ord.parentOrderNumber}` : ''}
                          </p>
                        </td>
                        <td className="py-3 px-3">
                          <p className="font-medium text-[#211811]">
                            {ord.shippingAddress.recipientName}
                          </p>
                          <p className="font-mono text-[11px] text-[#6E5F4E]">
                            {ord.shippingAddress.city} {ord.shippingAddress.pinCode}
                          </p>
                        </td>
                        <td className="py-3 px-3">
                          <StatusIndicator
                            tone={
                              ord.status === 'delivered' || ord.status === 'confirmed'
                                ? 'nominal'
                                : ord.status === 'requires_reconciliation' ||
                                    ord.status.startsWith('rto_')
                                  ? 'alert'
                                  : 'warning'
                            }
                            label={ord.status.replace(/_/g, ' ')}
                          />
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums font-medium text-[#211811]">
                          {formatInrMinor(ord.payableMinor)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>

          {/* Selected Order Detail & Fulfilment Controls */}
          {selectedOrder && (
            <section className="xl:col-span-5 rounded-[14px] border border-[#E3D8C8] bg-[#FFFDF9] p-5 space-y-5">
              <div className="border-b border-[#EAE0D3] pb-3">
                <p className="font-mono text-sm font-semibold text-[#211811]">
                  {selectedOrder.orderNumber}
                </p>
                <p className="text-xs text-[#6E5F4E]">
                  Est. Dispatch: {formatIstShortDate(selectedOrder.estimatedDispatchDateIst)}{' '}
                  &middot; Payment: {selectedOrder.paymentStatus}
                </p>
              </div>

              {/* PDF Documents */}
              <div className="flex flex-wrap gap-2">
                {selectedOrder.invoiceNumber && (
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => void handleDownloadPdf(selectedOrder.orderNumber, 'invoice')}
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>Invoice PDF</span>
                  </Button>
                )}
                {selectedOrder.isGiftOrder && (
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => void handleDownloadPdf(selectedOrder.orderNumber, 'gift_slip')}
                  >
                    <Gift className="h-3.5 w-3.5" />
                    <span>Price-Free Gift Slip</span>
                  </Button>
                )}
                {selectedOrder.creditNoteNumber && (
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => void handleDownloadPdf(selectedOrder.orderNumber, 'credit_note')}
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>Credit Note PDF</span>
                  </Button>
                )}
              </div>

              {/* Single-Parcel Fulfilment & Optional Tracking Toggle */}
              <form
                onSubmit={handleSaveFulfilment}
                className="border-t border-[#EAE0D3] pt-4 space-y-3 text-xs"
              >
                <p className="flex items-center gap-1.5 font-semibold uppercase tracking-[0.14em] text-[#524334]">
                  <Truck className="h-3.5 w-3.5 text-[#8B5E2A]" />
                  <span>Fulfilment &amp; Optional Customer Tracking</span>
                </p>

                <label className="block space-y-1">
                  <span className="font-medium text-[#6E5F4E]">Whole-Order Stage</span>
                  <select
                    value={nextStatus}
                    onChange={(e) =>
                      setNextStatus(
                        e.target.value as 'confirmed' | 'packed' | 'dispatched' | 'delivered',
                      )
                    }
                    className="w-full rounded-[10px] border border-[#E3D8C8] bg-[#FAF4EC] px-3 py-2 text-[#211811]"
                  >
                    <option value="confirmed">Confirmed</option>
                    <option value="packed">Packed (Single Parcel)</option>
                    <option value="dispatched">Dispatched</option>
                    <option value="delivered">Delivered</option>
                  </select>
                </label>

                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={shareTrackingLink}
                    onChange={(e) => setShareTrackingLink(e.target.checked)}
                    className="h-4 w-4 accent-[#7C2D12]"
                  />
                  <span className="text-[#211811] font-medium">
                    Share Courier / AWB / Tracking Link with Customer
                  </span>
                </label>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <input
                    type="text"
                    value={courierName}
                    onChange={(e) => setCourierName(e.target.value)}
                    placeholder="Courier (e.g. BlueDart)"
                    className="rounded-[10px] border border-[#E3D8C8] bg-[#FAF4EC] px-3 py-1.5 text-[#211811]"
                  />
                  <input
                    type="text"
                    value={awbNumber}
                    onChange={(e) => setAwbNumber(e.target.value)}
                    placeholder="AWB Number"
                    className="rounded-[10px] border border-[#E3D8C8] bg-[#FAF4EC] px-3 py-1.5 font-mono text-[#211811]"
                  />
                </div>
                <input
                  type="url"
                  value={trackingUrl}
                  onChange={(e) => setTrackingUrl(e.target.value)}
                  placeholder="https://track.example.com/awb/..."
                  className="w-full rounded-[10px] border border-[#E3D8C8] bg-[#FAF4EC] px-3 py-1.5 text-[#211811]"
                />

                <Button type="submit" variant="primary" size="sm" disabled={savingFulfilment}>
                  {savingFulfilment ? 'Saving...' : 'Update Fulfilment'}
                </Button>
              </form>

              {/* Linked ₹0 Replacement Order */}
              {!selectedOrder.parentOrderId && (
                <form
                  onSubmit={handleCreateReplacement}
                  className="border-t border-[#EAE0D3] pt-4 space-y-2.5 text-xs"
                >
                  <p className="font-semibold uppercase tracking-[0.14em] text-[#211811]">
                    Create Audited Linked ₹0 Replacement Order
                  </p>
                  <input
                    type="text"
                    required
                    minLength={4}
                    value={replacementReason}
                    onChange={(e) => setReplacementReason(e.target.value)}
                    placeholder="Verified transit damage reason (min 4 chars)..."
                    className="w-full rounded-[10px] border border-[#E3D8C8] bg-[#FAF4EC] px-3 py-2 text-[#211811]"
                  />
                  <Button
                    type="submit"
                    variant="secondary"
                    size="sm"
                    disabled={creatingReplacement || replacementReason.trim().length < 4}
                  >
                    {creatingReplacement ? 'Creating...' : 'Issue ₹0 Replacement Order'}
                  </Button>
                </form>
              )}
            </section>
          )}
        </div>
      )}
    </div>
  );
}
