import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { RefreshCw, ShieldAlert, Truck } from 'lucide-react';
import { ApiClientError } from '../../lib/auth-client.ts';
import { formatInrMinor } from '../../lib/format-inr.ts';
import { orderApi } from '../../lib/order-client.ts';
import type {
  CodRtoRecordDto,
  CodSuppressedPhoneDto,
  OrderDto,
} from '../../services/order-store.ts';
import { Button, StatusIndicator } from '../ui/Primitives.tsx';

export interface AdminCodRtoWorkspaceProps {
  authToken: string;
}

export function AdminCodRtoWorkspace({ authToken }: AdminCodRtoWorkspaceProps) {
  const [codOrders, setCodOrders] = useState<OrderDto[]>([]);
  const [rtoRecords, setRtoRecords] = useState<CodRtoRecordDto[]>([]);
  const [suppressedPhones, setSuppressedPhones] = useState<CodSuppressedPhoneDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);

  // Manual phone suppression form
  const [phoneInput, setPhoneInput] = useState('');
  const [reasonInput, setReasonInput] = useState('Repeated COD non-acceptance / high RTO risk');

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const data = await orderApi.getAdminCodRtoOverview(authToken);
      setCodOrders(data.codOrders);
      setRtoRecords(data.rtoRecords);
      setSuppressedPhones(data.suppressedPhones);
    } catch (err) {
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Unable to load COD & RTO overview.');
    } finally {
      setLoading(false);
    }
  }, [authToken]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const handleInitiateRto = async (orderNumber: string) => {
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      await orderApi.initiateCodRto(authToken, orderNumber, 'Customer refused delivery / undeliverable COD parcel');
      setNoticeMsg(`Initiated RTO for ${orderNumber}. Repeat-RTO counter updated.`);
      await loadOverview();
    } catch (err) {
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Failed to initiate RTO.');
    }
  };

  const handleMarkReceived = async (orderNumber: string) => {
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      await orderApi.markRtoReceived(authToken, orderNumber);
      setNoticeMsg(`${orderNumber} marked RTO Received (QC Pending).`);
      await loadOverview();
    } catch (err) {
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Failed to mark RTO received.');
    }
  };

  const handleCompleteQc = async (orderNumber: string, outcome: 'restock' | 'damaged_writeoff') => {
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      const qcNotes =
        outcome === 'restock'
          ? 'Parcel seal intact and brass piece inspected; restocked into sellable inventory.'
          : 'Transit dent detected during RTO QC; written off as damaged.';
      await orderApi.completeRtoQc(authToken, orderNumber, outcome, qcNotes);
      setNoticeMsg(
        outcome === 'restock'
          ? `QC Passed for ${orderNumber} — inventory ledger restocked.`
          : `QC Damaged Write-off recorded for ${orderNumber}.`,
      );
      await loadOverview();
    } catch (err) {
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Failed to complete RTO QC.');
    }
  };

  const handleToggleSuppression = async (phone: string, suppressed: boolean, reason: string) => {
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      await orderApi.setPhoneCodSuppression(authToken, phone, suppressed, reason);
      setNoticeMsg(`Updated COD suppression for ${phone}.`);
      setPhoneInput('');
      await loadOverview();
    } catch (err) {
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Failed to update phone suppression.');
    }
  };

  const handleManualSuppress = async (e: FormEvent) => {
    e.preventDefault();
    if (!phoneInput.trim()) return;
    await handleToggleSuppression(phoneInput.trim(), true, reasonInput.trim());
  };

  const rtoByOrderNumber = new Map(rtoRecords.map((r) => [r.orderNumber, r]));

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3 border-b border-[#E3D8C8] pb-5">
        <div>
          <p className="text-[12.5px] font-normal text-[#8B5E2A]">
            Operations
          </p>
          <h1 className="mt-1.5 font-display text-[32px] font-normal leading-[1.1] tracking-[-0.02em] text-[#211811]">
            COD &amp; returns
          </h1>
        </div>
        <Button variant="secondary" size="sm" onClick={() => void loadOverview()}>
          <RefreshCw className="h-3.5 w-3.5" />
          <span>Refresh</span>
        </Button>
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

      {/* COD Orders & RTO Workflow */}
      <section className="rounded-[14px] border border-[#E3D8C8] bg-[#FFFDF9] overflow-hidden">
        <div className="flex items-center justify-between border-b border-[#EAE0D3] px-5 py-4">
          <div className="flex items-center gap-2">
            <Truck className="h-4 w-4 text-[#8B5E2A]" />
            <h2 className="text-sm font-semibold text-[#211811]">
              COD Orders &amp; RTO Inspection Queue ({codOrders.length})
            </h2>
          </div>
          <span className="text-[11px] text-[#6E5F4E]">
            RTO_INITIATED &rarr; RTO_RECEIVED_QC_PENDING &rarr; RESTOCKED / DAMAGED_WRITEOFF
          </span>
        </div>

        {loading ? (
          <p className="p-5 text-xs text-[#6E5F4E]">Loading COD orders...</p>
        ) : codOrders.length === 0 ? (
          <p className="p-6 text-center text-xs text-[#6E5F4E]">
            No COD orders placed yet. Place a COD order (with +91 SMS OTP) at checkout to test RTO QC workflows.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#E3D8C8] bg-[#FAF4EC] text-[11px] font-semibold uppercase tracking-[0.12em] text-[#6E5F4E]">
                  <th className="py-2.5 px-5">Order</th>
                  <th className="py-2.5 px-4">Customer / Phone</th>
                  <th className="py-2.5 px-4">Amount</th>
                  <th className="py-2.5 px-4">RTO / Lifecycle</th>
                  <th className="py-2.5 px-5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EAE0D3] text-xs">
                {codOrders.map((ord) => {
                  const rto = rtoByOrderNumber.get(ord.orderNumber);
                  return (
                    <tr key={ord.id} className="hover:bg-[#FAF4EC]">
                      <td className="py-3 px-5 font-mono font-semibold text-[#211811]">
                        {ord.orderNumber}
                      </td>
                      <td className="py-3 px-4">
                        <p className="font-medium text-[#211811]">{ord.shippingAddress.recipientName}</p>
                        <p className="font-mono text-[11px] text-[#6E5F4E]">
                          {ord.shippingAddress.phoneE164}
                        </p>
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums text-[#211811]">
                        {formatInrMinor(ord.payableMinor)}
                      </td>
                      <td className="py-3 px-4">
                        <StatusIndicator
                          tone={
                            !rto
                              ? 'nominal'
                              : rto.status === 'RESTOCKED'
                                ? 'nominal'
                                : rto.status === 'DAMAGED_WRITEOFF'
                                  ? 'alert'
                                  : 'warning'
                          }
                          label={rto ? rto.status : ord.status}
                        />
                      </td>
                      <td className="py-3 px-5 text-right space-x-2 whitespace-nowrap">
                        {!rto && (
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={() => void handleInitiateRto(ord.orderNumber)}
                          >
                            Initiate RTO
                          </Button>
                        )}
                        {rto?.status === 'RTO_INITIATED' && (
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={() => void handleMarkReceived(ord.orderNumber)}
                          >
                            Mark Received (QC Pending)
                          </Button>
                        )}
                        {rto?.status === 'RTO_RECEIVED_QC_PENDING' && (
                          <>
                            <Button
                              variant="primary"
                              size="sm"
                              onClick={() => void handleCompleteQc(ord.orderNumber, 'restock')}
                            >
                              QC Pass &rarr; Restock
                            </Button>
                            <Button
                              variant="secondary"
                              size="sm"
                              onClick={() =>
                                void handleCompleteQc(ord.orderNumber, 'damaged_writeoff')
                              }
                            >
                              Damaged Write-Off
                            </Button>
                          </>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Repeat-RTO Phone Suppression List */}
      <section className="rounded-[14px] border border-[#E3D8C8] bg-[#FFFDF9] p-5 space-y-4">
        <div className="flex items-center gap-2 border-b border-[#EAE0D3] pb-3">
          <ShieldAlert className="h-4 w-4 text-[#211811]" />
          <h2 className="text-sm font-semibold text-[#211811]">
            Repeat-RTO COD Phone Suppression ({suppressedPhones.filter((p) => p.suppressed).length} active)
          </h2>
        </div>

        <form onSubmit={handleManualSuppress} className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 text-xs">
          <input
            type="tel"
            required
            value={phoneInput}
            onChange={(e) => setPhoneInput(e.target.value)}
            placeholder="+919876543210"
            className="sm:col-span-4 rounded-[10px] border border-[#E3D8C8] bg-[#FAF4EC] px-3 py-2 font-mono text-[#211811]"
          />
          <input
            type="text"
            required
            value={reasonInput}
            onChange={(e) => setReasonInput(e.target.value)}
            placeholder="Suppression reason"
            className="sm:col-span-6 rounded-[10px] border border-[#E3D8C8] bg-[#FAF4EC] px-3 py-2 text-[#211811]"
          />
          <Button type="submit" variant="secondary" size="sm" className="sm:col-span-2">
            Suppress COD
          </Button>
        </form>

        {suppressedPhones.length > 0 && (
          <div className="divide-y divide-[#EAE0D3] border-t border-[#EAE0D3] text-xs">
            {suppressedPhones.map((entry) => (
              <div key={entry.phoneE164} className="py-2.5 flex items-center justify-between gap-3">
                <div>
                  <p className="font-mono font-semibold text-[#211811]">
                    {entry.phoneE164} &middot; RTO count: {entry.rtoCount}
                  </p>
                  <p className="text-[#6E5F4E]">{entry.reason}</p>
                </div>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() =>
                    void handleToggleSuppression(
                      entry.phoneE164,
                      !entry.suppressed,
                      entry.suppressed ? 'Owner cleared COD suppression' : 'Owner suppressed COD',
                    )
                  }
                >
                  {entry.suppressed ? 'Lift Suppression' : 'Suppress COD'}
                </Button>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
