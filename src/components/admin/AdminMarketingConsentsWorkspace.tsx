import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Bell, Mail, MessageSquare, RefreshCw, Send, ShieldCheck } from 'lucide-react';
import { ApiClientError } from '../../lib/auth-client.ts';
import {
  pipelineApi,
  type MarketingConsentsOverviewDto,
} from '../../lib/pipeline-client.ts';
import { Button, StatusIndicator } from '../ui/Primitives.tsx';

export interface AdminMarketingConsentsWorkspaceProps {
  authToken: string;
}

export function AdminMarketingConsentsWorkspace({
  authToken,
}: AdminMarketingConsentsWorkspaceProps) {
  const [overview, setOverview] = useState<MarketingConsentsOverviewDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);

  // Test Dispatch form state
  const [templateKey, setTemplateKey] = useState('FESTIVAL_COLLECTION_RELEASE');
  const [userId, setUserId] = useState('');
  const [recipientEmail, setRecipientEmail] = useState('devotee@chintamani.in');
  const [recipientPhoneE164, setRecipientPhoneE164] = useState('+919820012345');
  const [entityRef, setEntityRef] = useState('CHM-TEST-001');
  const [dispatching, setDispatching] = useState(false);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const data = await pipelineApi.getAdminMarketingOverview(authToken);
      setOverview(data);
    } catch (err) {
      setErrorMsg(
        err instanceof ApiClientError
          ? err.message
          : 'Unable to load notification channels & customer consents.',
      );
    } finally {
      setLoading(false);
    }
  }, [authToken]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const handleDispatchTest = async (e: FormEvent) => {
    e.preventDefault();
    setDispatching(true);
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      const { dispatch } = await pipelineApi.dispatchTestNotification(authToken, {
        templateKey,
        userId: userId.trim() || null,
        recipientEmail: recipientEmail.trim() || null,
        recipientPhoneE164: recipientPhoneE164.trim() || null,
        entityRef: entityRef.trim(),
      });
      setNoticeMsg(
        dispatch.status === 'sent'
          ? `Dispatched ${dispatch.templateKey} to ${dispatch.recipientMasked} (${dispatch.reason}).`
          : `Suppressed ${dispatch.templateKey} (${dispatch.reason}) — DPDP consent gate enforced.`,
      );
      await loadOverview();
    } catch (err) {
      setErrorMsg(
        err instanceof ApiClientError ? err.message : 'Unable to run consent-checked dispatch.',
      );
    } finally {
      setDispatching(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3 border-b border-[#E3D8C8] pb-5">
        <div>
          <p className="text-[12.5px] font-normal text-[#8B5E2A]">
            Customers &amp; privacy
          </p>
          <h1 className="mt-1.5 font-display text-[32px] font-normal leading-[1.1] tracking-[-0.02em] text-[#211811]">
            Audience &amp; privacy
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <StatusIndicator tone="nominal" label="DPDP Opt-In Gate Active" />
          <Button variant="secondary" size="sm" onClick={() => void loadOverview()} disabled={loading}>
            <RefreshCw className="h-3.5 w-3.5" />
            <span>Refresh</span>
          </Button>
        </div>
      </div>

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

      {/* 4-Column Summary Grid */}
      <section
        aria-label="Consent Summary"
        className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 rounded-[14px] border border-[#E3D8C8] bg-[#FFFDF9] divide-y sm:divide-y-0 sm:divide-x divide-[#DFD6C7]"
      >
        <div className="p-5">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6E5F4E]">
            Tracked Profiles
          </p>
          <p className="mt-2 font-mono tabular-nums text-2xl font-medium text-[#211811]">
            {overview?.summary.totalProfiles ?? 0}
          </p>
          <p className="mt-1 text-xs text-[#6E5F4E]">Granular DPDP consent records</p>
        </div>

        <div className="p-5">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6E5F4E]">
            WhatsApp Utility Opt-Ins
          </p>
          <p className="mt-2 font-mono tabular-nums text-2xl font-medium text-[#2D523A]">
            {overview?.summary.whatsappUtilityOptIns ?? 0}
          </p>
          <p className="mt-1 text-xs text-[#6E5F4E]">Order &amp; dispatch status updates</p>
        </div>

        <div className="p-5">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6E5F4E]">
            Email Promo Opt-Ins
          </p>
          <p className="mt-2 font-mono tabular-nums text-2xl font-medium text-[#211811]">
            {overview?.summary.emailPromotionalOptIns ?? 0}
          </p>
          <p className="mt-1 text-xs text-[#6E5F4E]">
            WhatsApp Promo: {overview?.summary.whatsappPromotionalOptIns ?? 0}
          </p>
        </div>

        <div className="p-5">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6E5F4E]">
            Dispatches Sent / Suppressed
          </p>
          <p className="mt-2 font-mono tabular-nums text-2xl font-medium text-[#211811]">
            {overview?.summary.dispatchesSent ?? 0}{' '}
            <span className="text-base text-[#B45309]">
              / {overview?.summary.dispatchesSuppressed ?? 0}
            </span>
          </p>
          <p className="mt-1 text-xs text-[#6E5F4E]">Unconsented promo sends blocked</p>
        </div>
      </section>

      {/* Channel Adapter Readiness */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="rounded-[14px] border border-[#E3D8C8] bg-[#FFFDF9] p-5 space-y-2">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-semibold text-[#211811]">
              <Mail className="h-4 w-4 text-[#211811]" />
              <h2>Resend Email</h2>
            </div>
            <StatusIndicator
              tone={overview?.channels.resendConfigured ? 'nominal' : 'warning'}
              label={overview?.channels.resendConfigured ? 'Live API' : 'Sandbox'}
            />
          </div>
          <p className="font-mono text-xs text-[#6E5F4E]">
            From: {overview?.channels.emailFromAddress ?? 'care@chintamani.in'}
          </p>
          <p className="text-xs text-[#6E5F4E]">
            Transactional invoices always enabled; promotional broadcasts gated on explicit opt-in.
          </p>
        </div>

        <div className="rounded-[14px] border border-[#E3D8C8] bg-[#FFFDF9] p-5 space-y-2">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-semibold text-[#211811]">
              <MessageSquare className="h-4 w-4 text-[#2D523A]" />
              <h2>WhatsApp Utility</h2>
            </div>
            <StatusIndicator
              tone={overview?.channels.whatsappUtilityEnabled ? 'nominal' : 'warning'}
              label={overview?.channels.whatsappUtilityEnabled ? 'Meta Live' : 'Sandbox'}
            />
          </div>
          <p className="text-xs text-[#6E5F4E]">
            Strictly requires customer <span className="font-mono">whatsappUtility</span> opt-in for order updates and honest backorder notices.
          </p>
        </div>

        <div className="rounded-[14px] border border-[#E3D8C8] bg-[#FFFDF9] p-5 space-y-2">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-semibold text-[#211811]">
              <Bell className="h-4 w-4 text-[#8B5E2A]" />
              <h2>India TRAI DLT SMS</h2>
            </div>
            <StatusIndicator
              tone={overview?.channels.dltEntityConfigured ? 'nominal' : 'warning'}
              label={overview?.channels.smsProvider ?? 'mock'}
            />
          </div>
          <p className="text-xs text-[#6E5F4E]">
            Dedicated transactional OTP channel for +91 login and per-order COD verification.
          </p>
        </div>
      </section>

      {/* Consent-Checked Test Dispatch */}
      <section className="rounded-[14px] border border-[#E3D8C8] bg-[#FFFDF9] p-5 space-y-4">
        <div className="flex items-center gap-2 border-b border-[#EAE0D3] pb-3">
          <Send className="h-4 w-4 text-[#211811]" />
          <div>
            <h2 className="text-sm font-semibold text-[#211811]">
              Consent-Checked Notification Dispatch Verification
            </h2>
            <p className="text-xs text-[#6E5F4E]">
              Test any registered template against a customer&rsquo;s live DPDP consent record (masked logs only).
            </p>
          </div>
        </div>

        <form onSubmit={handleDispatchTest} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 items-end gap-3">
          <div className="lg:col-span-2">
            <label className="block text-[11px] font-semibold uppercase tracking-[0.12em] text-[#6E5F4E] whitespace-nowrap">
              Template
            </label>
            <select
              value={templateKey}
              onChange={(e) => setTemplateKey(e.target.value)}
              className="mt-1 w-full border border-[#C6B9A6] bg-[#FAF4EC] px-3 py-2 text-xs text-[#211811] focus:border-[#211811] focus:bg-white focus:outline-none"
            >
              {(overview?.templates ?? []).map((tpl) => (
                <option key={tpl.templateKey} value={tpl.templateKey}>
                  {tpl.templateKey} ({tpl.category})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-[0.12em] text-[#6E5F4E] whitespace-nowrap">
              Entity Ref
            </label>
            <input
              type="text"
              required
              value={entityRef}
              onChange={(e) => setEntityRef(e.target.value)}
              className="mt-1 w-full border border-[#C6B9A6] bg-[#FAF4EC] px-3 py-2 font-mono text-xs text-[#211811] focus:border-[#211811] focus:bg-white focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-[0.12em] text-[#6E5F4E] whitespace-nowrap">
              User ID (Optional)
            </label>
            <input
              type="text"
              value={userId}
              onChange={(e) => setUserId(e.target.value)}
              placeholder="Defaults to baseline"
              className="mt-1 w-full border border-[#C6B9A6] bg-[#FAF4EC] px-3 py-2 font-mono text-xs text-[#211811] focus:border-[#211811] focus:bg-white focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-[0.12em] text-[#6E5F4E]">
              Recipient Email
            </label>
            <input
              type="email"
              value={recipientEmail}
              onChange={(e) => setRecipientEmail(e.target.value)}
              className="mt-1 w-full border border-[#C6B9A6] bg-[#FAF4EC] px-3 py-2 text-xs text-[#211811] focus:border-[#211811] focus:bg-white focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-[0.12em] text-[#6E5F4E]">
              Recipient Phone (+91)
            </label>
            <input
              type="tel"
              value={recipientPhoneE164}
              onChange={(e) => setRecipientPhoneE164(e.target.value)}
              className="mt-1 w-full border border-[#C6B9A6] bg-[#FAF4EC] px-3 py-2 font-mono text-xs text-[#211811] focus:border-[#211811] focus:bg-white focus:outline-none"
            />
          </div>

          <div className="sm:col-span-2 lg:col-span-4 flex items-end justify-end">
            <Button type="submit" variant="primary" size="sm" disabled={dispatching}>
              <Send className="h-3.5 w-3.5" />
              <span>{dispatching ? 'Checking Consent...' : 'Run Consent-Checked Dispatch'}</span>
            </Button>
          </div>
        </form>
      </section>

      {/* Registered Template Registry */}
      <section className="rounded-[14px] border border-[#E3D8C8] bg-[#FFFDF9] overflow-hidden">
        <div className="border-b border-[#EAE0D3] px-5 py-4">
          <h2 className="text-sm font-semibold text-[#211811]">
            Registered Notification Templates ({overview?.templates.length ?? 0})
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#E3D8C8] bg-[#FAF4EC] text-[11px] font-semibold uppercase tracking-[0.12em] text-[#6E5F4E]">
                <th className="py-2.5 px-5 whitespace-nowrap">Template Key</th>
                <th className="py-2.5 px-4 whitespace-nowrap">Channel</th>
                <th className="py-2.5 px-4 whitespace-nowrap">Category</th>
                <th className="py-2.5 px-5">Purpose</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EAE0D3] text-xs">
              {(overview?.templates ?? []).map((tpl) => (
                <tr key={tpl.templateKey} className="hover:bg-[#FAF4EC]">
                  <td className="py-3 px-5 font-mono font-semibold text-[#211811] whitespace-nowrap">
                    {tpl.templateKey}
                  </td>
                  <td className="py-3 px-4 font-mono text-[#524334] whitespace-nowrap">
                    {tpl.channel}
                  </td>
                  <td className="py-3 px-4 whitespace-nowrap">
                    <StatusIndicator
                      tone={
                        tpl.category === 'transactional'
                          ? 'nominal'
                          : tpl.category === 'utility'
                            ? 'warning'
                            : 'muted'
                      }
                      label={tpl.category}
                    />
                  </td>
                  <td className="py-3 px-5 text-[#6E5F4E]">{tpl.description}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Customer Consent Ledger & Recent Dispatches */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <section className="rounded-[14px] border border-[#E3D8C8] bg-[#FFFDF9] overflow-hidden">
          <div className="flex items-center gap-2 border-b border-[#EAE0D3] px-5 py-4">
            <ShieldCheck className="h-4 w-4 text-[#2D523A]" />
            <h2 className="text-sm font-semibold text-[#211811]">
              Granular Customer Consent Ledger
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#E3D8C8] bg-[#FAF4EC] text-[11px] font-semibold uppercase tracking-[0.12em] text-[#6E5F4E]">
                  <th className="py-2.5 px-4 whitespace-nowrap">User ID</th>
                  <th className="py-2.5 px-3 text-center whitespace-nowrap">WA Utility</th>
                  <th className="py-2.5 px-3 text-center whitespace-nowrap">Email Promo</th>
                  <th className="py-2.5 px-3 text-center whitespace-nowrap">WA Promo</th>
                  <th className="py-2.5 px-4 whitespace-nowrap">Source</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EAE0D3] text-xs">
                {(overview?.consents ?? []).map((c) => (
                  <tr key={c.userId} className="hover:bg-[#FAF4EC]">
                    <td className="py-3 px-4 font-mono text-[#211811] whitespace-nowrap">
                      {c.userId.slice(0, 12)}
                    </td>
                    <td className="py-3 px-3 text-center font-mono">
                      <span className={c.whatsappUtility ? 'text-[#2D523A] font-semibold' : 'text-[#786B60]'}>
                        {c.whatsappUtility ? 'ON' : 'OFF'}
                      </span>
                    </td>
                    <td className="py-3 px-3 text-center font-mono">
                      <span className={c.emailPromotional ? 'text-[#2D523A] font-semibold' : 'text-[#786B60]'}>
                        {c.emailPromotional ? 'ON' : 'OFF'}
                      </span>
                    </td>
                    <td className="py-3 px-3 text-center font-mono">
                      <span className={c.whatsappPromotional ? 'text-[#2D523A] font-semibold' : 'text-[#786B60]'}>
                        {c.whatsappPromotional ? 'ON' : 'OFF'}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-[#6E5F4E] whitespace-nowrap">{c.source}</td>
                  </tr>
                ))}
                {(overview?.consents ?? []).length === 0 && (
                  <tr>
                    <td colSpan={5} className="py-7 px-4 text-center text-[#6E5F4E]">
                      No custom consent updates recorded yet. New accounts default to privacy-first opt-out for promotional channels.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>

        <section className="rounded-[14px] border border-[#E3D8C8] bg-[#FFFDF9] overflow-hidden">
          <div className="border-b border-[#EAE0D3] px-5 py-4">
            <h2 className="text-sm font-semibold text-[#211811]">
              Notification Dispatch Log (Masked Recipients)
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#E3D8C8] bg-[#FAF4EC] text-[11px] font-semibold uppercase tracking-[0.12em] text-[#6E5F4E]">
                  <th className="py-2.5 px-4 whitespace-nowrap">Template</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">Masked Recipient</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">Outcome</th>
                  <th className="py-2.5 px-4 whitespace-nowrap">Ref</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EAE0D3] text-xs">
                {(overview?.recentDispatches ?? []).slice(0, 15).map((d) => (
                  <tr key={d.id} className="hover:bg-[#FAF4EC]">
                    <td className="py-3 px-4 font-mono text-[#211811] whitespace-nowrap">
                      {d.templateKey}
                    </td>
                    <td className="py-3 px-3 font-mono text-[#6E5F4E] whitespace-nowrap">
                      {d.recipientMasked}
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap">
                      <StatusIndicator
                        tone={
                          d.status === 'sent'
                            ? 'nominal'
                            : d.status === 'suppressed_no_consent'
                              ? 'warning'
                              : 'alert'
                        }
                        label={d.status === 'suppressed_no_consent' ? 'suppressed' : d.status}
                      />
                    </td>
                    <td className="py-3 px-4 font-mono text-[#6E5F4E] whitespace-nowrap">
                      {d.entityRef}
                    </td>
                  </tr>
                ))}
                {(overview?.recentDispatches ?? []).length === 0 && (
                  <tr>
                    <td colSpan={4} className="py-7 px-4 text-center text-[#6E5F4E]">
                      No notifications dispatched yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  );
}
