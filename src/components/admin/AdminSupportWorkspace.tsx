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
    <div className="border border-[#DFD6C7] bg-[#FAF7F2] p-2.5 space-y-2">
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
        <p className="font-mono font-medium text-[#1C1714] truncate">
          {attachment.originalFilename}
        </p>
        <p className="font-mono text-[#5A4F47]">
          {attachment.mimeType} &middot; {Math.max(1, Math.round(attachment.byteSize / 1024))} KB
        </p>
        <p className="font-mono text-[10px] text-[#2D5A3D]">{attachment.storageMode}</p>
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
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3 border-b border-[#DFD6C7] pb-5">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#9A6B2F]">
            Customer Care &middot; Stage 9
          </p>
          <h1 className="mt-1.5 font-display text-3xl font-semibold text-[#1C1714]">
            Support Tickets &amp; Claims Inbox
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
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 border border-[#DFD6C7] bg-white divide-y sm:divide-y-0 sm:divide-x divide-[#DFD6C7]">
        <div className="p-5">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#5A4F47]">
            Total Tickets
          </p>
          <p className="mt-2 font-mono tabular-nums text-2xl font-medium text-[#1C1714]">
            {summary.total}
          </p>
          <p className="mt-1 text-xs text-[#5A4F47]">All patron care conversations</p>
        </div>
        <div className="p-5">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#5A4F47]">
            Open / Awaiting
          </p>
          <p className="mt-2 font-mono tabular-nums text-2xl font-medium text-[#B45309]">
            {summary.open}
          </p>
          <p className="mt-1 text-xs text-[#5A4F47]">Active queue requiring resolution</p>
        </div>
        <div className="p-5">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#5A4F47]">
            High-Priority Claims
          </p>
          <p className="mt-2 font-mono tabular-nums text-2xl font-medium text-[#991B1B]">
            {summary.highPriorityOpen}
          </p>
          <p className="mt-1 text-xs text-[#5A4F47]">Transit damage &amp; missing items</p>
        </div>
        <div className="p-5">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#5A4F47]">
            ₹0 Replacements Issued
          </p>
          <p className="mt-2 font-mono tabular-nums text-2xl font-medium text-[#2D5A3D]">
            {summary.replacementsIssued}
          </p>
          <p className="mt-1 text-xs text-[#5A4F47]">Linked replacement orders created</p>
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

      {loading ? (
        <div className="border border-[#DFD6C7] bg-white p-8 text-sm text-[#5A4F47]">
          Loading support inbox...
        </div>
      ) : tickets.length === 0 ? (
        <div className="border border-dashed border-[#C6B9A6] bg-white p-10 text-center space-y-2">
          <p className="text-sm font-semibold text-[#1C1714]">
            Support inbox is clear — no patron tickets open yet.
          </p>
          <p className="mx-auto max-w-lg text-xs text-[#5A4F47]">
            When a customer opens a transit damage claim or care ticket from /account, it surfaces
            here with private evidence photos, internal-only custodian notes, and 1-click ₹0
            replacement issuance.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          {/* Left Pane: Inbox Queue */}
          <div className="xl:col-span-4 border border-[#DFD6C7] bg-white overflow-hidden">
            <div className="border-b border-[#E6DDD0] bg-[#FAF7F2] px-4 py-3 flex items-center justify-between">
              <h2 className="text-xs font-semibold uppercase tracking-[0.14em] text-[#5A4F47]">
                Ticket Queue ({tickets.length})
              </h2>
            </div>
            <ul className="divide-y divide-[#E6DDD0]">
              {tickets.map((t) => {
                const selected = t.ticketNumber === selectedTicketNumber;
                return (
                  <li key={t.id}>
                    <button
                      type="button"
                      onClick={() => setSelectedTicketNumber(t.ticketNumber)}
                      className={`w-full px-4 py-3.5 text-left transition-colors cursor-pointer space-y-1.5 ${
                        selected
                          ? 'bg-[#F9F0EC] border-l-2 border-[#7C2D12]'
                          : 'bg-white hover:bg-[#FAF7F2]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-xs font-semibold text-[#1C1714]">
                          {t.ticketNumber}
                        </span>
                        <StatusIndicator
                          tone={statusTone(t.status)}
                          label={t.status.replace(/_/g, ' ')}
                        />
                      </div>
                      <p className="text-sm font-medium text-[#1C1714] truncate">{t.subject}</p>
                      <div className="flex items-center justify-between gap-2 text-[11px] text-[#5A4F47]">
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
          <div className="xl:col-span-8 border border-[#DFD6C7] bg-white p-6 space-y-6">
            {detailLoading || !detailTicket ? (
              <p className="text-sm text-[#5A4F47]">Loading ticket details...</p>
            ) : (
              <>
                <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4 border-b border-[#E6DDD0] pb-4">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-semibold text-[#9A6B2F]">
                        {detailTicket.ticketNumber}
                      </span>
                      <span className="text-xs text-[#5A4F47]">
                        &middot; {formatTicketCategoryLabel(detailTicket.category)}
                      </span>
                      {detailTicket.priority === 'high' && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#991B1B]">
                          <ShieldAlert className="h-3.5 w-3.5" />
                          High Priority
                        </span>
                      )}
                    </div>
                    <h2 className="font-display text-2xl font-semibold text-[#1C1714]">
                      {detailTicket.subject}
                    </h2>
                    <p className="text-xs text-[#5A4F47]">
                      Patron: <strong className="text-[#1C1714]">{detailTicket.customerName}</strong>{' '}
                      &middot; Opened {detailTicket.createdAt.slice(0, 16).replace('T', ' ')}
                    </p>
                  </div>

                  <div className="shrink-0 space-y-1">
                    <label
                      htmlFor="admin-ticket-status-select"
                      className="block text-[10px] font-semibold uppercase tracking-[0.14em] text-[#5A4F47]"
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
                      className="border border-[#C6B9A6] bg-[#FAF7F2] px-3 py-1.5 text-xs font-medium text-[#1C1714] focus:border-[#7C2D12] focus:bg-white focus:outline-none"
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
                  <div className="border border-[#DFD6C7] bg-[#FAF7F2] p-4 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#9A6B2F]">
                          Linked Order Context
                        </p>
                        <p className="mt-0.5 font-mono text-sm font-semibold text-[#1C1714]">
                          {detailTicket.orderNumber}
                          {linkedOrder ? ` · ${formatInrMinor(linkedOrder.payableMinor)}` : ''}
                        </p>
                        {linkedOrder && (
                          <p className="text-xs text-[#5A4F47]">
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
                        className="border-t border-[#E6DDD0] pt-3 space-y-2.5"
                      >
                        <label
                          htmlFor="replacement-audit-reason"
                          className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-[#3E352F]"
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
                            className="flex-1 border border-[#C6B9A6] bg-white px-3 py-2 text-xs text-[#1C1714] focus:border-[#7C2D12] focus:outline-none"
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
                      <p className="border-t border-[#E6DDD0] pt-2.5 text-xs text-[#2D5A3D] font-medium">
                        Linked ₹0 replacement order{' '}
                        <span className="font-mono">{detailTicket.replacementOrderNumber}</span>{' '}
                        has been created and recorded in the audit log.
                      </p>
                    )}
                  </div>
                )}

                {/* Private Evidence Photos */}
                <div className="space-y-2.5">
                  <p className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-[#5A4F47]">
                    <Lock className="h-3.5 w-3.5 text-[#2D5A3D]" />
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
                  <p className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-[#5A4F47]">
                    <MessageSquare className="h-3.5 w-3.5 text-[#9A6B2F]" />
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
                              ? 'border border-[#DFD6C7] bg-white'
                              : 'border border-[#E6DDD0] bg-[#FAF7F2]'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-[#1C1714]">
                              {msg.authorDisplayName}
                            </span>
                            {msg.isInternal ? (
                              <span className="inline-flex items-center gap-1 font-semibold uppercase tracking-wider text-[#B45309]">
                                <EyeOff className="h-3 w-3" />
                                Internal Note · Hidden from Customer
                              </span>
                            ) : msg.authorType === 'owner_admin' ? (
                              <span className="font-medium text-[#2D5A3D]">Public Reply</span>
                            ) : (
                              <span className="text-[#5A4F47]">Customer</span>
                            )}
                          </div>
                          <span className="font-mono text-[#786B60]">
                            {msg.createdAt.slice(0, 16).replace('T', ' ')}
                          </span>
                        </div>
                        <p className="text-[#3E352F] whitespace-pre-line">{msg.body}</p>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Public Reply / Internal Note Composer */}
                <form
                  onSubmit={handleSendMessage}
                  className="border-t border-[#E6DDD0] pt-4 space-y-3"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setMessageMode('public')}
                      className={`px-3 py-1.5 text-xs font-medium border cursor-pointer ${
                        messageMode === 'public'
                          ? 'border-[#7C2D12] bg-[#F9F0EC] text-[#7C2D12]'
                          : 'border-[#DFD6C7] bg-white text-[#5A4F47]'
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
                          : 'border-[#DFD6C7] bg-white text-[#5A4F47]'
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
                    className={`w-full border px-3 py-2 text-sm text-[#1C1714] focus:outline-none ${
                      messageMode === 'internal'
                        ? 'border-[#B45309]/50 bg-[#FFFBEB] focus:border-[#B45309]'
                        : 'border-[#C6B9A6] bg-[#FAF7F2] focus:border-[#7C2D12] focus:bg-white'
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
