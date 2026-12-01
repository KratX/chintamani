import { useCallback, useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  Camera,
  LifeBuoy,
  Lock,
  MessageSquare,
  PackageCheck,
  Plus,
  Send,
} from 'lucide-react';
import {
  formatTicketCategoryLabel,
  MAX_ATTACHMENTS_PER_TICKET,
  MAX_SUPPORT_PHOTO_BYTES,
  SUPPORT_TICKET_CATEGORIES,
  type SupportTicketCategory,
} from '../../domain/support-reviews.ts';
import { ApiClientError } from '../../lib/auth-client.ts';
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

export interface AccountSupportSectionProps {
  token: string;
  orders: OrderDto[];
}

function ticketStatusTone(status: SupportTicketDto['status']): SemanticTone {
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

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error('Could not read selected image file.'));
    reader.readAsDataURL(file);
  });
}

function PrivateAttachmentThumbnail({
  attachment,
  token,
}: {
  attachment: SupportAttachmentDto;
  token: string;
}) {
  const [objectUrl, setObjectUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    let createdUrl: string | null = null;
    fetchPrivateAttachmentObjectUrl(attachment.contentPath, token)
      .then((url) => {
        if (!active) {
          URL.revokeObjectURL(url);
          return;
        }
        createdUrl = url;
        setObjectUrl(url);
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => {
      active = false;
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [attachment.contentPath, token]);

  return (
    <div className="border border-[#DFD6C7] bg-[#FAF7F2] p-2 space-y-1.5">
      <div className="aspect-[4/3] w-full bg-[#F3ECE1] overflow-hidden flex items-center justify-center">
        {objectUrl ? (
          <img
            src={objectUrl}
            alt={attachment.originalFilename}
            className="h-full w-full object-cover"
          />
        ) : (
          <span className="text-[11px] text-[#786B60]">
            {failed ? 'Preview unavailable' : 'Loading private photo...'}
          </span>
        )}
      </div>
      <div className="flex items-center justify-between gap-2 text-[11px] text-[#5A4F47]">
        <span className="truncate font-mono">{attachment.originalFilename}</span>
        <span className="font-mono shrink-0">
          {Math.max(1, Math.round(attachment.byteSize / 1024))} KB
        </span>
      </div>
    </div>
  );
}

export function AccountSupportSection({ token, orders }: AccountSupportSectionProps) {
  const [tickets, setTickets] = useState<SupportTicketDto[]>([]);
  const [selectedTicketNumber, setSelectedTicketNumber] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);

  // New ticket composer
  const [showNewForm, setShowNewForm] = useState(false);
  const [category, setCategory] = useState<SupportTicketCategory>('transit_damage');
  const [linkedOrderNumber, setLinkedOrderNumber] = useState<string>('');
  const [subject, setSubject] = useState('');
  const [initialMessage, setInitialMessage] = useState('');
  const [creating, setCreating] = useState(false);

  // Follow-up reply & private photo upload
  const [replyText, setReplyText] = useState('');
  const [replyBusy, setReplyBusy] = useState(false);
  const [uploadBusy, setUploadBusy] = useState(false);

  const loadTickets = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await supportReviewApi.listMyTickets(token);
      setTickets(res.tickets);
      setSelectedTicketNumber((prev) => {
        if (prev && res.tickets.some((t) => t.ticketNumber === prev)) return prev;
        return res.tickets[0]?.ticketNumber ?? null;
      });
    } catch (err) {
      setErrorMsg(
        err instanceof ApiClientError ? err.message : 'Unable to load support tickets.',
      );
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void loadTickets();
  }, [loadTickets]);

  const activeTicket =
    tickets.find((t) => t.ticketNumber === selectedTicketNumber) ?? tickets[0] ?? null;

  const handleCreateTicket = async (e: FormEvent) => {
    e.preventDefault();
    setCreating(true);
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      const { ticket } = await supportReviewApi.createMyTicket(token, {
        orderNumber: linkedOrderNumber || null,
        category,
        subject,
        message: initialMessage,
      });
      setTickets((prev) => [ticket, ...prev]);
      setSelectedTicketNumber(ticket.ticketNumber);
      setShowNewForm(false);
      setSubject('');
      setInitialMessage('');
      setLinkedOrderNumber('');
      setNoticeMsg(
        `Support ticket ${ticket.ticketNumber} opened. You can attach up to ${MAX_ATTACHMENTS_PER_TICKET} private JPEG/PNG/WebP photos below.`,
      );
    } catch (err) {
      setErrorMsg(
        err instanceof ApiClientError ? err.message : 'Unable to open support ticket.',
      );
    } finally {
      setCreating(false);
    }
  };

  const handleSendReply = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeTicket || !replyText.trim()) return;
    setReplyBusy(true);
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      const { ticket } = await supportReviewApi.replyToMyTicket(
        token,
        activeTicket.ticketNumber,
        replyText.trim(),
      );
      setTickets((prev) =>
        prev.map((item) => (item.ticketNumber === ticket.ticketNumber ? ticket : item)),
      );
      setReplyText('');
      setNoticeMsg('Follow-up message sent to CHINTAMANI care.');
    } catch (err) {
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Unable to send reply.');
    } finally {
      setReplyBusy(false);
    }
  };

  const handlePhotoSelected = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !activeTicket) return;

    if (file.size > MAX_SUPPORT_PHOTO_BYTES) {
      setErrorMsg('Evidence photos must be 5 MB or smaller.');
      return;
    }

    setUploadBusy(true);
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      const base64Data = await readFileAsBase64(file);
      await supportReviewApi.uploadTicketAttachment(token, activeTicket.ticketNumber, {
        filename: file.name,
        mimeType: file.type || 'application/octet-stream',
        base64Data,
      });
      setNoticeMsg('Private evidence photo verified and stored securely.');
      await loadTickets();
    } catch (err) {
      setErrorMsg(
        err instanceof ApiClientError
          ? err.message
          : 'Upload rejected. Only verified JPEG, PNG, or WebP images up to 5 MB are allowed.',
      );
    } finally {
      setUploadBusy(false);
    }
  };

  return (
    <section className="border border-[#DFD6C7] bg-white p-6 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-[#E6DDD0] pb-4">
        <div className="flex items-center gap-2">
          <LifeBuoy className="h-4 w-4 text-[#7C2D12]" />
          <h2 className="font-display text-xl font-semibold text-[#1C1714]">
            Support &amp; Transit Damage Claims ({tickets.length})
          </h2>
        </div>
        <Button
          variant="secondary"
          size="sm"
          onClick={() => {
            setShowNewForm((prev) => !prev);
            setErrorMsg(null);
          }}
        >
          <Plus className="h-3.5 w-3.5" />
          <span>{showNewForm ? 'Cancel' : 'Open Support Ticket'}</span>
        </Button>
      </div>

      <p className="text-xs leading-relaxed text-[#5A4F47]">
        Report transit damage, missing altar items, backorder questions, or invoice queries.
        Evidence photos are stored in a private vault accessible strictly to your account and the
        CHINTAMANI custodian.
      </p>

      {errorMsg && (
        <div className="border-l-2 border-[#991B1B] bg-[#FEF2F2] px-4 py-3 text-xs text-[#991B1B]">
          {errorMsg}
        </div>
      )}
      {noticeMsg && (
        <div className="border-l-2 border-[#2D5A3D] bg-[#F2F7F4] px-4 py-3 text-xs text-[#2D5A3D]">
          {noticeMsg}
        </div>
      )}

      {showNewForm && (
        <form
          onSubmit={handleCreateTicket}
          className="border border-[#DFD6C7] bg-[#FAF7F2] p-5 space-y-4"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="support-category-select"
                className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-[#5A4F47]"
              >
                Issue Category
              </label>
              <select
                id="support-category-select"
                value={category}
                onChange={(e) => setCategory(e.target.value as SupportTicketCategory)}
                className="mt-1 w-full border border-[#C6B9A6] bg-white px-3 py-2 text-sm text-[#1C1714] focus:border-[#7C2D12] focus:outline-none"
              >
                {SUPPORT_TICKET_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {formatTicketCategoryLabel(cat)}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="support-order-select"
                className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-[#5A4F47]"
              >
                Linked Order (Optional)
              </label>
              <select
                id="support-order-select"
                value={linkedOrderNumber}
                onChange={(e) => setLinkedOrderNumber(e.target.value)}
                className="mt-1 w-full border border-[#C6B9A6] bg-white px-3 py-2 text-sm text-[#1C1714] focus:border-[#7C2D12] focus:outline-none"
              >
                <option value="">General inquiry (no linked order)</option>
                {orders.map((ord) => (
                  <option key={ord.id} value={ord.orderNumber}>
                    {ord.orderNumber} ({ord.status.replace(/_/g, ' ')})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label
              htmlFor="support-subject-input"
              className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-[#5A4F47]"
            >
              Subject
            </label>
            <input
              id="support-subject-input"
              type="text"
              required
              minLength={4}
              maxLength={140}
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="e.g. Brass diya rim dented in transit"
              className="mt-1 w-full border border-[#C6B9A6] bg-white px-3 py-2 text-sm text-[#1C1714] focus:border-[#7C2D12] focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="support-message-input"
              className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-[#5A4F47]"
            >
              Details
            </label>
            <textarea
              id="support-message-input"
              required
              minLength={8}
              maxLength={2000}
              rows={3}
              value={initialMessage}
              onChange={(e) => setInitialMessage(e.target.value)}
              placeholder="Describe what arrived and how we can help..."
              className="mt-1 w-full border border-[#C6B9A6] bg-white px-3 py-2 text-sm text-[#1C1714] focus:border-[#7C2D12] focus:outline-none"
            />
          </div>

          <div className="flex justify-end">
            <Button type="submit" variant="primary" size="sm" disabled={creating}>
              {creating ? 'Opening Ticket...' : 'Create Support Ticket'}
            </Button>
          </div>
        </form>
      )}

      {loading ? (
        <p className="text-sm text-[#5A4F47] py-4">Loading support tickets...</p>
      ) : tickets.length === 0 ? (
        <p className="text-sm text-[#5A4F47] py-4">
          No support tickets open. If an order arrives damaged or you need help with brass &amp;
          Rudraksha care, open a ticket above.
        </p>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Ticket List */}
          <ul className="lg:col-span-4 border border-[#E6DDD0] divide-y divide-[#E6DDD0]">
            {tickets.map((t) => {
              const selected = activeTicket?.ticketNumber === t.ticketNumber;
              return (
                <li key={t.id}>
                  <button
                    type="button"
                    onClick={() => setSelectedTicketNumber(t.ticketNumber)}
                    className={`w-full p-3.5 text-left transition-colors cursor-pointer space-y-1.5 ${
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
                        tone={ticketStatusTone(t.status)}
                        label={t.status.replace(/_/g, ' ')}
                      />
                    </div>
                    <p className="text-sm font-medium text-[#1C1714] truncate">{t.subject}</p>
                    <p className="text-[11px] text-[#5A4F47]">
                      {formatTicketCategoryLabel(t.category)}
                      {t.orderNumber ? ` · ${t.orderNumber}` : ''}
                    </p>
                  </button>
                </li>
              );
            })}
          </ul>

          {/* Active Ticket Conversation & Evidence Vault */}
          {activeTicket && (
            <div className="lg:col-span-8 border border-[#E6DDD0] bg-[#FAF7F2]/50 p-5 space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#E6DDD0] pb-4">
                <div>
                  <p className="font-mono text-xs text-[#9A6B2F]">
                    {activeTicket.ticketNumber} &middot;{' '}
                    {formatTicketCategoryLabel(activeTicket.category)}
                  </p>
                  <h3 className="mt-1 text-base font-semibold text-[#1C1714]">
                    {activeTicket.subject}
                  </h3>
                  {activeTicket.orderNumber && (
                    <p className="mt-0.5 text-xs text-[#5A4F47]">
                      Linked Order:{' '}
                      <span className="font-mono font-medium text-[#1C1714]">
                        {activeTicket.orderNumber}
                      </span>
                    </p>
                  )}
                </div>
                <StatusIndicator
                  tone={ticketStatusTone(activeTicket.status)}
                  label={activeTicket.status.replace(/_/g, ' ')}
                />
              </div>

              {activeTicket.replacementOrderNumber && (
                <div className="flex items-center gap-2.5 border-l-2 border-[#2D5A3D] bg-[#F2F7F4] px-4 py-3 text-xs text-[#2D5A3D]">
                  <PackageCheck className="h-4 w-4 shrink-0" />
                  <span>
                    Linked ₹0 Replacement Order Issued:{' '}
                    <strong className="font-mono">{activeTicket.replacementOrderNumber}</strong>
                  </span>
                </div>
              )}

              {/* Private Photo Attachments */}
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-[#5A4F47]">
                    <Lock className="h-3.5 w-3.5 text-[#2D5A3D]" />
                    Private Evidence Photos ({activeTicket.attachments.length}/
                    {MAX_ATTACHMENTS_PER_TICKET})
                  </span>

                  {activeTicket.status !== 'closed' &&
                    activeTicket.attachments.length < MAX_ATTACHMENTS_PER_TICKET && (
                      <label className="inline-flex items-center gap-1.5 border border-[#C6B9A6] bg-white px-3 py-1.5 text-xs font-medium text-[#3E352F] hover:border-[#7C2D12] hover:text-[#7C2D12] cursor-pointer">
                        <Camera className="h-3.5 w-3.5" />
                        <span>{uploadBusy ? 'Uploading...' : 'Attach Photo (JPEG/PNG/WebP)'}</span>
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp"
                          disabled={uploadBusy}
                          onChange={(e) => void handlePhotoSelected(e)}
                          className="sr-only"
                        />
                      </label>
                    )}
                </div>

                {activeTicket.attachments.length > 0 && (
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                    {activeTicket.attachments.map((att) => (
                      <PrivateAttachmentThumbnail
                        key={att.id}
                        attachment={att}
                        token={token}
                      />
                    ))}
                  </div>
                )}
              </div>

              {/* Conversation Thread */}
              <div className="space-y-3">
                <p className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-[#5A4F47]">
                  <MessageSquare className="h-3.5 w-3.5 text-[#9A6B2F]" />
                  Conversation Thread
                </p>

                <div className="space-y-2.5">
                  {activeTicket.messages.map((msg) => (
                    <div
                      key={msg.id}
                      className={`border p-3.5 text-sm space-y-1 ${
                        msg.authorType === 'owner_admin'
                          ? 'border-[#DFD6C7] bg-white'
                          : 'border-[#E6DDD0] bg-[#FAF7F2]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="font-semibold text-[#1C1714]">
                          {msg.authorDisplayName}
                          {msg.authorType === 'owner_admin' ? ' · CHINTAMANI Custodian' : ''}
                        </span>
                        <span className="font-mono text-[#786B60]">
                          {msg.createdAt.slice(0, 16).replace('T', ' ')}
                        </span>
                      </div>
                      <p className="text-[#3E352F] whitespace-pre-line">{msg.body}</p>
                    </div>
                  ))}
                </div>
              </div>

              {/* Customer Follow-up Reply */}
              {activeTicket.status !== 'closed' && (
                <form onSubmit={handleSendReply} className="space-y-2.5 pt-2 border-t border-[#E6DDD0]">
                  <label
                    htmlFor="customer-ticket-reply"
                    className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-[#5A4F47]"
                  >
                    Add Follow-Up Message
                  </label>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      id="customer-ticket-reply"
                      type="text"
                      required
                      minLength={2}
                      maxLength={2000}
                      value={replyText}
                      onChange={(e) => setReplyText(e.target.value)}
                      placeholder="Write a follow-up update..."
                      className="flex-1 border border-[#C6B9A6] bg-white px-3 py-2 text-sm text-[#1C1714] focus:border-[#7C2D12] focus:outline-none"
                    />
                    <Button type="submit" variant="secondary" size="sm" disabled={replyBusy}>
                      <Send className="h-3.5 w-3.5" />
                      <span>{replyBusy ? 'Sending...' : 'Send Reply'}</span>
                    </Button>
                  </div>
                </form>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
