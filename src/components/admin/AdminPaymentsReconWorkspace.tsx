import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, Clock, RefreshCw, ShieldCheck } from 'lucide-react';
import { ApiClientError } from '../../lib/auth-client.ts';
import { formatInrMinor } from '../../lib/format-inr.ts';
import { orderApi } from '../../lib/order-client.ts';
import type {
  PaymentProviderName,
  ScheduledReconciliationJob,
} from '../../adapters/payment-gateway.ts';
import type {
  LateSuccessExceptionDto,
  PaymentAttemptDto,
  WebhookEventRecord,
} from '../../services/order-store.ts';
import { Button, StatusIndicator } from '../ui/Primitives.tsx';

export interface AdminPaymentsReconWorkspaceProps {
  authToken: string;
}

export function AdminPaymentsReconWorkspace({ authToken }: AdminPaymentsReconWorkspaceProps) {
  const [provider, setProvider] = useState<PaymentProviderName>('sandbox');
  const [attempts, setAttempts] = useState<PaymentAttemptDto[]>([]);
  const [exceptions, setExceptions] = useState<LateSuccessExceptionDto[]>([]);
  const [webhooks, setWebhooks] = useState<WebhookEventRecord[]>([]);
  const [jobs, setJobs] = useState<ScheduledReconciliationJob[]>([]);
  const [loading, setLoading] = useState(true);
  const [sweeping, setSweeping] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const data = await orderApi.getAdminPaymentsOverview(authToken);
      setProvider(data.provider);
      setAttempts(data.attempts);
      setExceptions(data.exceptions);
      setWebhooks(data.recentWebhooks);
      setJobs(data.scheduledQStashJobs);
    } catch (err) {
      setErrorMsg(
        err instanceof ApiClientError ? err.message : 'Unable to load payment reconciliation data.',
      );
    } finally {
      setLoading(false);
    }
  }, [authToken]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const handleRunSweep = async () => {
    setSweeping(true);
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      const summary = await orderApi.runAdminReconciliationSweep(authToken);
      setNoticeMsg(
        `UPI Reconciliation Sweep complete: polled ${summary.polledCount}, captured ${summary.capturedCount}, expired ${summary.expiredCount}.`,
      );
      await loadOverview();
    } catch (err) {
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Reconciliation sweep failed.');
    } finally {
      setSweeping(false);
    }
  };

  const handleResolveException = async (
    exceptionId: string,
    action: 'fulfill_if_available' | 'refund_customer',
  ) => {
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      await orderApi.resolveLateSuccessException(
        authToken,
        exceptionId,
        action,
        action === 'fulfill_if_available'
          ? 'Owner confirmed available stock and fulfilled late UPI capture.'
          : 'Owner initiated full gateway refund for late UPI capture after quote expiry.',
      );
      setNoticeMsg(`Exception resolved via ${action.replace(/_/g, ' ')}.`);
      await loadOverview();
    } catch (err) {
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Unable to resolve exception.');
    }
  };

  const openExceptions = exceptions.filter((e) => e.status === 'open');

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3 border-b border-[#DFD6C7] pb-5">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#9A6B2F]">
            Commerce &amp; Finance &middot; Stage 7 Live
          </p>
          <h1 className="mt-1.5 font-display text-3xl font-semibold text-[#1C1714]">
            Payments, Webhooks &amp; UPI Reconciliation
          </h1>
        </div>
        <div className="flex items-center gap-2.5">
          <StatusIndicator tone="nominal" label={`Gateway: ${provider.toUpperCase()}`} />
          <Button
            variant="primary"
            size="sm"
            disabled={sweeping}
            onClick={() => void handleRunSweep()}
          >
            <RefreshCw className={`h-3.5 w-3.5 ${sweeping ? 'animate-spin' : ''}`} />
            <span>{sweeping ? 'Sweeping...' : 'Run UPI Recon Sweep'}</span>
          </Button>
        </div>
      </div>

      {errorMsg && (
        <div className="border border-[#DC2626] bg-[#FEF2F2] px-4 py-3 text-xs text-[#991B1B]">
          {errorMsg}
        </div>
      )}
      {noticeMsg && (
        <div className="border border-[#2D5A3D] bg-[#F4F8F5] px-4 py-3 text-xs text-[#2D5A3D]">
          {noticeMsg}
        </div>
      )}

      {/* Late-Success Exception Queue */}
      <section className="border border-[#DFD6C7] bg-white overflow-hidden">
        <div className="flex items-center justify-between border-b border-[#E6DDD0] px-5 py-4">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-[#B45309]" />
            <h2 className="text-sm font-semibold text-[#1C1714]">
              Late-Success Reconciliation Exception Queue ({openExceptions.length} open)
            </h2>
          </div>
          <span className="text-[11px] text-[#5A4F47]">
            Captures arriving after 15-min hold expiry never oversell automatically
          </span>
        </div>

        {exceptions.length === 0 ? (
          <p className="p-6 text-center text-xs text-[#5A4F47]">
            No late-success payment exceptions detected.
          </p>
        ) : (
          <div className="divide-y divide-[#E6DDD0] text-xs">
            {exceptions.map((exc) => (
              <div
                key={exc.id}
                className="px-5 py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
              >
                <div className="space-y-0.5">
                  <p className="font-mono font-semibold text-[#1C1714]">
                    {exc.orderNumber} &middot; {formatInrMinor(exc.amountMinor)} &middot;{' '}
                    {exc.providerPaymentId}
                  </p>
                  <p className="text-[#5A4F47]">
                    Detected {exc.detectedAt.slice(0, 19).replace('T', ' ')} UTC
                    {exc.resolutionNotes ? ` · ${exc.resolutionNotes}` : ''}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {exc.status === 'open' ? (
                    <>
                      <Button
                        variant="primary"
                        size="sm"
                        onClick={() => void handleResolveException(exc.id, 'fulfill_if_available')}
                      >
                        Fulfill If Stock Available
                      </Button>
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => void handleResolveException(exc.id, 'refund_customer')}
                      >
                        Refund Customer
                      </Button>
                    </>
                  ) : (
                    <StatusIndicator tone="nominal" label={exc.status} />
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Payment Attempts & QStash T+2m/5m/14m Schedule */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-7 border border-[#DFD6C7] bg-white overflow-hidden">
          <div className="flex items-center gap-2 border-b border-[#E6DDD0] px-5 py-3.5">
            <ShieldCheck className="h-4 w-4 text-[#2D5A3D]" />
            <h2 className="text-sm font-semibold text-[#1C1714]">
              Payment Attempts ({attempts.length})
            </h2>
          </div>
          {loading ? (
            <p className="p-5 text-xs text-[#5A4F47]">Loading attempts...</p>
          ) : attempts.length === 0 ? (
            <p className="p-6 text-center text-xs text-[#5A4F47]">No payment attempts yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[#DFD6C7] bg-[#FAF7F2] text-[11px] font-semibold uppercase tracking-[0.12em] text-[#5A4F47]">
                    <th className="py-2 px-4">Order</th>
                    <th className="py-2 px-3">Provider ID</th>
                    <th className="py-2 px-3">Status</th>
                    <th className="py-2 px-4 text-right">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E6DDD0]">
                  {attempts.map((a) => (
                    <tr key={a.id}>
                      <td className="py-2.5 px-4 font-mono font-medium text-[#1C1714]">
                        {a.orderNumber}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-[11px] text-[#5A4F47]">
                        {a.providerOrderId}
                      </td>
                      <td className="py-2.5 px-3">
                        <StatusIndicator
                          tone={
                            a.status === 'captured'
                              ? 'nominal'
                              : a.status === 'late_captured' || a.status === 'failed'
                                ? 'alert'
                                : 'warning'
                          }
                          label={a.status}
                        />
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-[#1C1714]">
                        {formatInrMinor(a.amountMinor)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="lg:col-span-5 border border-[#DFD6C7] bg-white overflow-hidden">
          <div className="flex items-center gap-2 border-b border-[#E6DDD0] px-5 py-3.5">
            <Clock className="h-4 w-4 text-[#9A6B2F]" />
            <h2 className="text-sm font-semibold text-[#1C1714]">
              QStash UPI Polls &amp; HMAC Webhooks
            </h2>
          </div>
          <div className="p-4 space-y-4 text-xs">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#5A4F47] mb-2">
                Scheduled QStash Polls ({jobs.length})
              </p>
              {jobs.length === 0 ? (
                <p className="text-[#5A4F47]">No UPI reconciliation jobs scheduled yet.</p>
              ) : (
                <ul className="space-y-1.5">
                  {jobs.slice(0, 6).map((j) => (
                    <li key={j.id} className="font-mono text-[11px] text-[#3E352F]">
                      {j.stage} &middot; {j.orderNumber} &middot; {j.transport}
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="border-t border-[#E6DDD0] pt-3">
              <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#5A4F47] mb-2">
                Raw-Body HMAC Webhook Ledger ({webhooks.length})
              </p>
              {webhooks.length === 0 ? (
                <p className="text-[#5A4F47]">No webhooks received yet.</p>
              ) : (
                <ul className="space-y-1.5">
                  {webhooks.slice(0, 6).map((w) => (
                    <li key={w.id} className="font-mono text-[11px] text-[#3E352F]">
                      {w.eventType} ({w.provider}) &rarr; {w.outcome}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
