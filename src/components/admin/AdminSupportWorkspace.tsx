import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  EyeOff,
  Lock,
  MessageSquare,
  PackageCheck,
  RefreshCw,
  Send,
  ShieldAlert,
} from 'lucide-react';
import {
  formatTicketCategoryLabel,
  SUPPORT_TICKET_STATUSES,
  type SupportTicketStatus,
} from '../../domain/support-reviews.ts';
import { ApiClientError } from '../../lib/auth-client.ts';
import { formatInrMinor } from '../../lib/format-inr.ts';
import {
  fetchPrivateAttachmentObjectUrl,
  supportReviewApi,
} from '../../lib/support-review-client.ts';
import type { OrderDto } from '../../services/order-store.ts';
import type {
  SupportAttachmentDto,
  SupportTicketDto,
} from '../../services/support-review-store.ts';
import { Button, StatusIndicator, type SemanticTone } from '../ui/Primitives.tsx';

export interface AdminSupportWorkspaceProps {
  authToken: string;
}

function statusTone(status: SupportTicketStatus): SemanticTone {
  switch (status) {
    case 'resolved':
    case 'closed':
      return 'nominal';
    case 'awaiting_customer':
      return 'warning';
    case 'open':
      return 'alert';
  }
}

function AdminPrivateEvidencePhoto({
  attachment,
  authToken,
}: {
  attachment: SupportAttachmentDto;
  authToken: string;
}) {
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    let objectUrl: string | null = null;
    fetchPrivateAttachmentObjectUrl(attachment.contentPath, authToken)
      .then((resUrl) => {
        if (!active) {
          URL.revokeObjectURL(resUrl);
          return;
        }
        objectUrl = resUrl;
        setUrl(resUrl);
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [attachment.contentPath, authToken]);

  return (
    <div className="border border-[#E3D8C8] bg-[#FAF4EC] p-2.5 space-y-2">
      <div className="aspect-[4/3] w-full bg-[#F3ECE1] overflow-hidden flex items-center justify-center">
        {url ? (
          <img
            src={url}
            alt={attachment.originalFilename}
            className="h-full w-full object-cover"
          />
        ) : (
          <span className="text-[11px] text-[#786B60]">
            {failed ? 'Unable to load private image' : 'Decrypting preview...'}
          </span>
        )}
      </div>
      <div className="space-y-0.5 text-[11px]">
        <p className="font-mono font-medium text-[#211811] truncate">
          {attachment.originalFilename}
        </p>
        <p className="font-mono text-[#6E5F4E]">
          {attachment.mimeType} &middot; {Math.max(1, Math.round(attachment.byteSize / 1024))} KB
        </p>
        <p className="font-mono text-[10px] text-[#2D523A]">{attachment.storageMode}</p>
      </div>
    </div>
  );
}

export function AdminSupportWorkspace({ authToken }: AdminSupportWorkspaceProps) {
  const [tickets, setTickets] = useState<SupportTicketDto[]>([]);
  const [summary, setSummary] = useState({
    total: 0,
    open: 0,
    highPriorityOpen: 0,
    replacementsIssued: 0,
  });
  const [selectedTicketNumber, setSelectedTicketNumber] = useState<string | null>(null);
  const [detailTicket, setDetailTicket] = useState<SupportTicketDto | null>(null);
  const [linkedOrder, setLinkedOrder] = useState<OrderDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [detailLoading, setDetailLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);

  // Composer state
  const [messageMode, setMessageMode] = useState<'public' | 'internal'>('public');
  const [messageBody, setMessageBody] = useState('');
  const [sendingMessage, setSendingMessage] = useState(false);
  const [updatingStatus, setUpdatingStatus] = useState(false);

  // 1-Click Linked ₹0 Replacement Order state
  const [replacementReason, setReplacementReason] = useState(
    'Verified transit damage from customer evidence photo — issuing complimentary replacement.',
  );
  const [issuingReplacement, setIssuingReplacement] = useState(false);

  const loadInbox = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await supportReviewApi.listAdminTickets(authToken);
      setTickets(res.tickets);
      setSummary(res.summary);
      setSelectedTicketNumber((prev) => {
        if (prev && res.tickets.some((t) => t.ticketNumber === prev)) return prev;
        return res.tickets[0]?.ticketNumber ?? null;
      });
    } catch (err) {
      setErrorMsg(
        err instanceof ApiClientError ? err.message : 'Unable to load support inbox.',
      );
    } finally {
      setLoading(false);
    }
  }, [authToken]);

  const loadTicketDetail = useCallback(
    async (ticketNumber: string) => {
      setDetailLoading(true);
      setErrorMsg(null);
      try {
        const res = await supportReviewApi.getAdminTicketDetail(authToken, ticketNumber);
        setDetailTicket(res.ticket);
        setLinkedOrder(res.linkedOrder);
      } catch (err) {
        setErrorMsg(
          err instanceof ApiClientError ? err.message : 'Unable to load ticket details.',
        );
      } finally {
        setDetailLoading(false);
      }
    },
    [authToken],
  );

  useEffect(() => {
    void loadInbox();
  }, [loadInbox]);

  useEffect(() => {
    if (!selectedTicketNumber) {
      setDetailTicket(null);
      setLinkedOrder(null);
      return;
    }
    void loadTicketDetail(selectedTicketNumber);
  }, [selectedTicketNumber, loadTicketDetail]);

  const handleSendMessage = async (e: FormEvent) => {
    e.preventDefault();
    if (!detailTicket || !messageBody.trim()) return;
    setSendingMessage(true);
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      const isInternal = messageMode === 'internal';
      const { ticket } = await supportReviewApi.addAdminTicketMessage(
        authToken,
        detailTicket.ticketNumber,
        {
          body: messageBody.trim(),
          isInternal,
        },
      );
      setDetailTicket(ticket);
      setMessageBody('');
      setNoticeMsg(
        isInternal
          ? 'Internal custodian note saved (strictly hidden from customer API & account view).'
          : 'Public customer reply posted and ticket updated to Awaiting Customer.',
      );
      await loadInbox();
    } catch (err) {
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Unable to post message.');
    } finally {
      setSendingMessage(false);
    }
  };

  const handleStatusChange = async (nextStatus: SupportTicketStatus) => {
    if (!detailTicket) return;
    setUpdatingStatus(true);
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      const { ticket } = await supportReviewApi.updateAdminTicketStatus(
        authToken,
        detailTicket.ticketNumber,
        nextStatus,
      );
      setDetailTicket(ticket);
      setNoticeMsg(`Ticket ${ticket.ticketNumber} status updated to ${nextStatus.replace(/_/g, ' ')}.`);
      await loadInbox();
    } catch (err) {
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Unable to update status.');
    } finally {
      setUpdatingStatus(false);
    }
  };

  const handleIssueReplacement = async (e: FormEvent) => {
    e.preventDefault();
    if (!detailTicket) return;
    setIssuingReplacement(true);
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      const res = await supportReviewApi.issueAdminReplacementFromTicket(
        authToken,
        detailTicket.ticketNumber,
        replacementReason.trim(),
      );
      setDetailTicket(res.ticket);
      setNoticeMsg(
        `Linked ₹0 Replacement Order ${res.replacementOrder.orderNumber} issued and logged to immutable audit trail.`,
      );
      await loadInbox();
    } catch (err) {
      setErrorMsg(
        err instanceof ApiClientError ? err.message : 'Unable to issue replacement order.',
      );
    } finally {
      setIssuingReplacement(false);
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
            Support
          </h1>
        </div>
        <div className="flex items-center gap-2.5">
          <StatusIndicator tone="nominal" label="Zero Internal-Note Leakage" />
          <Button variant="secondary" size="sm" onClick={() => void loadInbox()}>
            <RefreshCw className="h-3.5 w-3.5" />
            <span>Refresh</span>
          </Button>
        </div>
      </div>

      {/* Flat Single-Elevation 4-Column Stat Grid */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 rounded-[14px] border border-[#E3D8C8] bg-[#FFFDF9] divide-y sm:divide-y-0 sm:divide-x divide-[#DFD6C7]">
        <div className="p-5">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6E5F4E]">
            Total Tickets
          </p>
          <p className="mt-2 font-mono tabular-nums text-2xl font-medium text-[#211811]">
            {summary.total}
          </p>
          <p className="mt-1 text-xs text-[#6E5F4E]">All patron care conversations</p>
        </div>
        <div className="p-5">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6E5F4E]">
            Open / Awaiting
          </p>
          <p className="mt-2 font-mono tabular-nums text-2xl font-medium text-[#B45309]">
            {summary.open}
          </p>
          <p className="mt-1 text-xs text-[#6E5F4E]">Active queue requiring resolution</p>
        </div>
        <div className="p-5">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6E5F4E]">
            High-Priority Claims
          </p>
          <p className="mt-2 font-mono tabular-nums text-2xl font-medium text-[#8F3426]">
            {summary.highPriorityOpen}
          </p>
          <p className="mt-1 text-xs text-[#6E5F4E]">Transit damage &amp; missing items</p>
        </div>
        <div className="p-5">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6E5F4E]">
            ₹0 Replacements Issued
          </p>
          <p className="mt-2 font-mono tabular-nums text-2xl font-medium text-[#2D523A]">
            {summary.replacementsIssued}
          </p>
          <p className="mt-1 text-xs text-[#6E5F4E]">Linked replacement orders created</p>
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

      {loading ? (
        <div className="rounded-[14px] border border-[#E3D8C8] bg-[#FFFDF9] p-8 text-sm text-[#6E5F4E]">
          Loading support inbox...
        </div>
      ) : tickets.length === 0 ? (
        <div className="border border-dashed border-[#C6B9A6] bg-white p-10 text-center space-y-2">
          <p className="text-sm font-semibold text-[#211811]">
            Support inbox is clear — no patron tickets open yet.
          </p>
          <p className="mx-auto max-w-lg text-xs text-[#6E5F4E]">
            When a customer opens a transit damage claim or care ticket from /account, it surfaces
            here with private evidence photos, internal-only custodian notes, and 1-click ₹0
            replacement issuance.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          {/* Left Pane: Inbox Queue */}
          <div className="xl:col-span-4 rounded-[14px] border border-[#E3D8C8] bg-[#FFFDF9] overflow-hidden">
            <div className="border-b border-[#EAE0D3] bg-[#FAF4EC] px-4 py-3 flex items-center justify-between">
              <h2 className="text-xs font-semibold uppercase tracking-[0.14em] text-[#6E5F4E]">
                Ticket Queue ({tickets.length})
              </h2>
            </div>
            <ul className="divide-y divide-[#EAE0D3]">
              {tickets.map((t) => {
                const selected = t.ticketNumber === selectedTicketNumber;
                return (
                  <li key={t.id}>
                    <button
                      type="button"
                      onClick={() => setSelectedTicketNumber(t.ticketNumber)}
                      className={`w-full px-4 py-3.5 text-left transition-colors cursor-pointer space-y-1.5 ${
                        selected
                          ? 'bg-[#F9F0EC] border-l-2 border-[#211811]'
                          : 'bg-white hover:bg-[#FAF4EC]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-xs font-semibold text-[#211811]">
                          {t.ticketNumber}
                        </span>
                        <StatusIndicator
                          tone={statusTone(t.status)}
                          label={t.status.replace(/_/g, ' ')}
                        />
                      </div>
                      <p className="text-sm font-medium text-[#211811] truncate">{t.subject}</p>
                      <div className="flex items-center justify-between gap-2 text-[11px] text-[#6E5F4E]">
                        <span className="truncate">{t.customerName}</span>
                        <span className="font-mono shrink-0">
                          {t.priority === 'high' ? 'HIGH' : 'STD'} &middot; {t.attachments.length} img
                        </span>
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>

          {/* Right Pane: Selected Ticket Detail */}
          <div className="xl:col-span-8 rounded-[14px] border border-[#E3D8C8] bg-[#FFFDF9] p-6 space-y-6">
            {detailLoading || !detailTicket ? (
              <p className="text-sm text-[#6E5F4E]">Loading ticket details...</p>
            ) : (
              <>
                <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4 border-b border-[#EAE0D3] pb-4">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-semibold text-[#8B5E2A]">
                        {detailTicket.ticketNumber}
                      </span>
                      <span className="text-xs text-[#6E5F4E]">
                        &middot; {formatTicketCategoryLabel(detailTicket.category)}
                      </span>
                      {detailTicket.priority === 'high' && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#8F3426]">
                          <ShieldAlert className="h-3.5 w-3.5" />
                          High Priority
                        </span>
                      )}
                    </div>
                    <h2 className="font-display text-2xl font-semibold text-[#211811]">
                      {detailTicket.subject}
                    </h2>
                    <p className="text-xs text-[#6E5F4E]">
                      Patron: <strong className="text-[#211811]">{detailTicket.customerName}</strong>{' '}
                      &middot; Opened {detailTicket.createdAt.slice(0, 16).replace('T', ' ')}
                    </p>
                  </div>

                  <div className="shrink-0 space-y-1">
                    <label
                      htmlFor="admin-ticket-status-select"
                      className="block text-[10px] font-semibold uppercase tracking-[0.14em] text-[#6E5F4E]"
                    >
                      Ticket Status
                    </label>
                    <select
                      id="admin-ticket-status-select"
                      value={detailTicket.status}
                      disabled={updatingStatus}
                      onChange={(e) =>
                        void handleStatusChange(e.target.value as SupportTicketStatus)
                      }
                      className="border border-[#C6B9A6] bg-[#FAF4EC] px-3 py-1.5 text-xs font-medium text-[#211811] focus:border-[#211811] focus:bg-white focus:outline-none"
                    >
                      {SUPPORT_TICKET_STATUSES.map((st) => (
                        <option key={st} value={st}>
                          {st.replace(/_/g, ' ')}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Linked Order Context & 1-Click ₹0 Replacement */}
                {detailTicket.orderNumber && (
                  <div className="border border-[#E3D8C8] bg-[#FAF4EC] p-4 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#8B5E2A]">
                          Linked Order Context
                        </p>
                        <p className="mt-0.5 font-mono text-sm font-semibold text-[#211811]">
                          {detailTicket.orderNumber}
                          {linkedOrder ? ` · ${formatInrMinor(linkedOrder.payableMinor)}` : ''}
                        </p>
                        {linkedOrder && (
                          <p className="text-xs text-[#6E5F4E]">
                            Status: {linkedOrder.status.replace(/_/g, ' ')} &middot; Ship to{' '}
                            {linkedOrder.shippingAddress.city} ({linkedOrder.shippingAddress.pinCode}
                            ) &middot; {linkedOrder.items.length} line(s)
                          </p>
                        )}
                      </div>
                      {detailTicket.replacementOrderNumber && (
                        <StatusIndicator
                          tone="nominal"
                          label={`Replacement: ${detailTicket.replacementOrderNumber}`}
                        />
                      )}
                    </div>

                    {!detailTicket.replacementOrderNumber ? (
                      <form
                        onSubmit={handleIssueReplacement}
                        className="border-t border-[#EAE0D3] pt-3 space-y-2.5"
                      >
                        <label
                          htmlFor="replacement-audit-reason"
                          className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-[#524334]"
                        >
                          1-Click Linked ₹0 Replacement Order (Audit Reason Required)
                        </label>
                        <div className="flex flex-col sm:flex-row gap-2">
                          <input
                            id="replacement-audit-reason"
                            type="text"
                            required
                            minLength={5}
                            maxLength={240}
                            value={replacementReason}
                            onChange={(e) => setReplacementReason(e.target.value)}
                            className="flex-1 border border-[#C6B9A6] bg-white px-3 py-2 text-xs text-[#211811] focus:border-[#211811] focus:outline-none"
                          />
                          <Button
                            type="submit"
                            variant="primary"
                            size="sm"
                            disabled={issuingReplacement}
                          >
                            <PackageCheck className="h-3.5 w-3.5" />
                            <span>
                              {issuingReplacement
                                ? 'Issuing...'
                                : 'Issue ₹0 Replacement Order'}
                            </span>
                          </Button>
                        </div>
                      </form>
                    ) : (
                      <p className="border-t border-[#EAE0D3] pt-2.5 text-xs text-[#2D523A] font-medium">
                        Linked ₹0 replacement order{' '}
                        <span className="font-mono">{detailTicket.replacementOrderNumber}</span>{' '}
                        has been created and recorded in the audit log.
                      </p>
                    )}
                  </div>
                )}

                {/* Private Evidence Photos */}
                <div className="space-y-2.5">
                  <p className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6E5F4E]">
                    <Lock className="h-3.5 w-3.5 text-[#2D523A]" />
                    Private Evidence Photos ({detailTicket.attachments.length})
                  </p>
                  {detailTicket.attachments.length === 0 ? (
                    <p className="text-xs text-[#786B60]">No evidence photos uploaded yet.</p>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                      {detailTicket.attachments.map((att) => (
                        <AdminPrivateEvidencePhoto
                          key={att.id}
                          attachment={att}
                          authToken={authToken}
                        />
                      ))}
                    </div>
                  )}
                </div>

                {/* Conversation Thread (Public + Internal Custodian Notes) */}
                <div className="space-y-3">
                  <p className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6E5F4E]">
                    <MessageSquare className="h-3.5 w-3.5 text-[#8B5E2A]" />
                    Full Thread (Including Internal Custodian Notes)
                  </p>

                  <div className="space-y-2.5">
                    {detailTicket.messages.map((msg) => (
                      <div
                        key={msg.id}
                        className={`p-4 text-sm space-y-1.5 ${
                          msg.isInternal
                            ? 'border border-[#B45309]/40 border-l-2 border-l-[#B45309] bg-[#FFFBEB]'
                            : msg.authorType === 'owner_admin'
                              ? 'rounded-[14px] border border-[#E3D8C8] bg-[#FFFDF9]'
                              : 'border border-[#EAE0D3] bg-[#FAF4EC]'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-[#211811]">
                              {msg.authorDisplayName}
                            </span>
                            {msg.isInternal ? (
                              <span className="inline-flex items-center gap-1 font-semibold uppercase tracking-wider text-[#B45309]">
                                <EyeOff className="h-3 w-3" />
                                Internal Note · Hidden from Customer
                              </span>
                            ) : msg.authorType === 'owner_admin' ? (
                              <span className="font-medium text-[#2D523A]">Public Reply</span>
                            ) : (
                              <span className="text-[#6E5F4E]">Customer</span>
                            )}
                          </div>
                          <span className="font-mono text-[#786B60]">
                            {msg.createdAt.slice(0, 16).replace('T', ' ')}
                          </span>
                        </div>
                        <p className="text-[#524334] whitespace-pre-line">{msg.body}</p>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Public Reply / Internal Note Composer */}
                <form
                  onSubmit={handleSendMessage}
                  className="border-t border-[#EAE0D3] pt-4 space-y-3"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setMessageMode('public')}
                      className={`px-3 py-1.5 text-xs font-medium border cursor-pointer ${
                        messageMode === 'public'
                          ? 'border-[#211811] bg-[#F9F0EC] text-[#211811]'
                          : 'border-[#E3D8C8] bg-white text-[#6E5F4E]'
                      }`}
                    >
                      Public Customer Reply
                    </button>
                    <button
                      type="button"
                      onClick={() => setMessageMode('internal')}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border cursor-pointer ${
                        messageMode === 'internal'
                          ? 'border-[#B45309] bg-[#FFFBEB] text-[#B45309]'
                          : 'border-[#E3D8C8] bg-white text-[#6E5F4E]'
                      }`}
                    >
                      <EyeOff className="h-3.5 w-3.5" />
                      <span>Internal-Only Note</span>
                    </button>
                  </div>

                  <textarea
                    required
                    minLength={2}
                    maxLength={2000}
                    rows={3}
                    value={messageBody}
                    onChange={(e) => setMessageBody(e.target.value)}
                    placeholder={
                      messageMode === 'internal'
                        ? 'Write an internal custodian note (never exposed to customer API)...'
                        : 'Write a public response to the patron...'
                    }
                    className={`w-full border px-3 py-2 text-sm text-[#211811] focus:outline-none ${
                      messageMode === 'internal'
                        ? 'border-[#B45309]/50 bg-[#FFFBEB] focus:border-[#B45309]'
                        : 'border-[#C6B9A6] bg-[#FAF4EC] focus:border-[#211811] focus:bg-white'
                    }`}
                  />

                  <div className="flex justify-end">
                    <Button type="submit" variant="primary" size="sm" disabled={sendingMessage}>
                      <Send className="h-3.5 w-3.5" />
                      <span>
                        {sendingMessage
                          ? 'Saving...'
                          : messageMode === 'internal'
                            ? 'Save Internal Note'
                            : 'Send Public Reply'}
                      </span>
                    </Button>
                  </div>
                </form>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
