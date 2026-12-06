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
import { LuxButton } from '../storefront/StorefrontMotifs.tsx';

export interface AccountSupportSectionProps {
  token: string;
  orders: OrderDto[];
}

function ticketStatusClass(status: SupportTicketDto['status']): string {
  switch (status) {
    case 'resolved':
    case 'closed':
      return 'border-[var(--action)]/30 bg-[#e5ede8] text-[var(--action)]';
    case 'awaiting_customer':
      return 'border-[#8a5a12]/35 bg-[#f7efe0] text-[#8a5a12]';
    case 'open':
      return 'border-[#9b2c2c]/35 bg-[#fef2f2] text-[#9b2c2c]';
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
    <div className="rounded-[var(--r-btn)] border border-[var(--line)] bg-[var(--card)] p-2 space-y-1.5">
      <div className="aspect-[4/3] w-full rounded-[8px] bg-[var(--g-alt)] overflow-hidden flex items-center justify-center">
        {objectUrl ? (
          <img
            src={objectUrl}
            alt={attachment.originalFilename}
            className="h-full w-full object-cover"
          />
        ) : (
          <span className="text-[13px] text-[var(--muted)]">
            {failed ? 'Preview unavailable' : 'Loading photo...'}
          </span>
        )}
      </div>
      <div className="flex items-center justify-between gap-2 text-[13px] text-[var(--muted)]">
        <span className="truncate font-mono">{attachment.originalFilename}</span>
        <span className="font-mono shrink-0">
          {Math.max(1, Math.round(attachment.byteSize / 1024))} KB
        </span>
      </div>
    </div>
  );
}

const INPUT_CLASS =
  'mt-1.5 w-full min-h-[44px] rounded-[var(--r-btn)] border border-[var(--line-strong)] bg-[var(--card)] px-3.5 py-2.5 text-[15px] text-[var(--ink)] placeholder:text-[var(--muted)] focus:border-[var(--action)] focus:outline-none';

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
    <section className="ts-card p-6 sm:p-8 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-[var(--line)] pb-4">
        <div className="flex items-center gap-2.5">
          <LifeBuoy className="h-4 w-4 text-[var(--action)]" />
          <h2 className="font-display text-[24px] font-normal text-[var(--ink)]">
            Support &amp; transit damage claims ({tickets.length})
          </h2>
        </div>
        <LuxButton
          variant="secondary"
          size="sm"
          onClick={() => {
            setShowNewForm((prev) => !prev);
            setErrorMsg(null);
          }}
        >
          <Plus className="h-4 w-4" />
          <span>{showNewForm ? 'Cancel' : 'Open support ticket'}</span>
        </LuxButton>
      </div>

      <p className="text-[15px] leading-[1.6] text-[var(--ink-soft)]">
        Report transit damage, missing pieces, backorder questions, or invoice queries. Evidence
        photos are stored in a private vault accessible strictly to your account and the CHINTAMANI
        support team.
      </p>

      {errorMsg && (
        <div className="rounded-[var(--r-btn)] border border-[#9b2c2c]/35 bg-[#fef2f2] px-4 py-3 text-[14px] text-[#9b2c2c]">
          {errorMsg}
        </div>
      )}
      {noticeMsg && (
        <div className="rounded-[var(--r-btn)] border border-[var(--action)]/30 bg-[#e5ede8] px-4 py-3 text-[14px] text-[var(--action)]">
          {noticeMsg}
        </div>
      )}

      {showNewForm && (
        <form
          onSubmit={handleCreateTicket}
          className="rounded-[var(--r-md)] border border-[var(--line)] bg-[var(--g-main)] p-5 space-y-4"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="support-category-select"
                className="block text-[13px] font-medium text-[var(--muted)]"
              >
                Issue category
              </label>
              <select
                id="support-category-select"
                value={category}
                onChange={(e) => setCategory(e.target.value as SupportTicketCategory)}
                className={INPUT_CLASS}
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
                className="block text-[13px] font-medium text-[var(--muted)]"
              >
                Linked order (optional)
              </label>
              <select
                id="support-order-select"
                value={linkedOrderNumber}
                onChange={(e) => setLinkedOrderNumber(e.target.value)}
                className={INPUT_CLASS}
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
              className="block text-[13px] font-medium text-[var(--muted)]"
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
              className={INPUT_CLASS}
            />
          </div>

          <div>
            <label
              htmlFor="support-message-input"
              className="block text-[13px] font-medium text-[var(--muted)]"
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
              className={INPUT_CLASS}
            />
          </div>

          <div className="flex justify-end">
            <LuxButton type="submit" variant="primary" size="sm" disabled={creating}>
              {creating ? 'Opening ticket...' : 'Create support ticket'}
            </LuxButton>
          </div>
        </form>
      )}

      {loading ? (
        <p className="text-[16px] text-[var(--muted)] py-4">Loading support tickets...</p>
      ) : tickets.length === 0 ? (
        <p className="text-[16px] text-[var(--ink-soft)] py-4">
          No support tickets open. If an order arrives damaged or you need help with brass or
          Rudraksha care, open a ticket above.
        </p>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Ticket List */}
          <ul className="lg:col-span-4 rounded-[var(--r-md)] border border-[var(--line)] overflow-hidden divide-y divide-[var(--line)]">
            {tickets.map((t) => {
              const selected = activeTicket?.ticketNumber === t.ticketNumber;
              return (
                <li key={t.id}>
                  <button
                    type="button"
                    onClick={() => setSelectedTicketNumber(t.ticketNumber)}
                    className={`w-full p-4 text-left transition-colors cursor-pointer space-y-1.5 ${
                      selected
                        ? 'bg-[var(--g-alt)] text-[var(--ink)]'
                        : 'bg-[var(--card)] hover:bg-[var(--g-main)]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[13px] font-semibold text-[var(--ink)]">
                        {t.ticketNumber}
                      </span>
                      <span
                        className={`rounded-[8px] border px-2 py-0.5 font-mono text-[13px] ${ticketStatusClass(t.status)}`}
                      >
                        {t.status.replace(/_/g, ' ')}
                      </span>
                    </div>
                    <p className="text-[15px] font-medium text-[var(--ink)] truncate">
                      {t.subject}
                    </p>
                    <p className="text-[13px] text-[var(--muted)]">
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
            <div className="lg:col-span-8 rounded-[var(--r-md)] border border-[var(--line)] bg-[var(--g-main)] p-5 sm:p-6 space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--line)] pb-4">
                <div>
                  <p className="font-mono text-[13px] text-[var(--action)]">
                    {activeTicket.ticketNumber} &middot;{' '}
                    {formatTicketCategoryLabel(activeTicket.category)}
                  </p>
                  <h3 className="mt-1 text-[18px] font-medium text-[var(--ink)]">
                    {activeTicket.subject}
                  </h3>
                  {activeTicket.orderNumber && (
                    <p className="mt-0.5 text-[14px] text-[var(--muted)]">
                      Linked order:{' '}
                      <span className="font-mono font-medium text-[var(--ink)]">
                        {activeTicket.orderNumber}
                      </span>
                    </p>
                  )}
                </div>
                <span
                  className={`rounded-[var(--r-btn)] border px-3 py-1 font-mono text-[13px] ${ticketStatusClass(activeTicket.status)}`}
                >
                  {activeTicket.status.replace(/_/g, ' ')}
                </span>
              </div>

              {activeTicket.replacementOrderNumber && (
                <div className="flex items-center gap-2.5 rounded-[var(--r-btn)] border border-[var(--action)]/30 bg-[#e5ede8] px-4 py-3 text-[14px] text-[var(--action)]">
                  <PackageCheck className="h-4 w-4 shrink-0" />
                  <span>
                    Linked ₹0 replacement order issued:{' '}
                    <strong className="font-mono">{activeTicket.replacementOrderNumber}</strong>
                  </span>
                </div>
              )}

              {/* Private Photo Attachments */}
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-[13px] font-medium text-[var(--muted)]">
                    <Lock className="h-4 w-4 text-[var(--action)]" />
                    Private evidence photos ({activeTicket.attachments.length}/
                    {MAX_ATTACHMENTS_PER_TICKET})
                  </span>

                  {activeTicket.status !== 'closed' &&
                    activeTicket.attachments.length < MAX_ATTACHMENTS_PER_TICKET && (
                      <label className="btn btn--secondary btn--sm">
                        <Camera className="h-4 w-4" />
                        <span>{uploadBusy ? 'Uploading...' : 'Attach photo (JPEG/PNG/WebP)'}</span>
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
                <p className="inline-flex items-center gap-1.5 text-[13px] font-medium text-[var(--muted)]">
                  <MessageSquare className="h-4 w-4 text-[var(--action)]" />
                  Conversation thread
                </p>

                <div className="space-y-2.5">
                  {activeTicket.messages.map((msg) => (
                    <div
                      key={msg.id}
                      className={`rounded-[var(--r-btn)] border p-4 text-[15px] space-y-1.5 ${
                        msg.authorType === 'owner_admin'
                          ? 'border-[var(--line-strong)] bg-[var(--card)]'
                          : 'border-[var(--line)] bg-[var(--g-alt)]/60'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 text-[13px]">
                        <span className="font-medium text-[var(--ink)]">
                          {msg.authorDisplayName}
                          {msg.authorType === 'owner_admin' ? ' · CHINTAMANI support' : ''}
                        </span>
                        <span className="font-mono text-[var(--muted)]">
                          {msg.createdAt.slice(0, 16).replace('T', ' ')}
                        </span>
                      </div>
                      <p className="text-[var(--ink-soft)] whitespace-pre-line">{msg.body}</p>
                    </div>
                  ))}
                </div>
              </div>

              {/* Customer Follow-up Reply */}
              {activeTicket.status !== 'closed' && (
                <form
                  onSubmit={handleSendReply}
                  className="space-y-2.5 pt-3 border-t border-[var(--line)]"
                >
                  <label
                    htmlFor="customer-ticket-reply"
                    className="block text-[13px] font-medium text-[var(--muted)]"
                  >
                    Add follow-up message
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
                      className="flex-1 min-h-[44px] rounded-[var(--r-btn)] border border-[var(--line-strong)] bg-[var(--card)] px-3.5 py-2 text-[15px] text-[var(--ink)] focus:border-[var(--action)] focus:outline-none"
                    />
                    <LuxButton type="submit" variant="secondary" size="sm" disabled={replyBusy}>
                      <Send className="h-4 w-4" />
                      <span>{replyBusy ? 'Sending...' : 'Send reply'}</span>
                    </LuxButton>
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
