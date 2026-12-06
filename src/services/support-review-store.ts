/**
 * Stage 9 — Support Tickets (Private Backblaze B2 / Ownership-Scoped Photo Storage,
 * Zero Internal-Note Leakage, 1-Click Linked ₹0 Replacement Order) &
 * Verified-Purchase Customer Reviews Store.
 */

import crypto from 'crypto';
import type { ApiErrorCode } from '../lib/api-response.ts';
import type { AppEnv } from '../lib/env.ts';
import {
  createB2PresignedUrl,
  getMediaAdaptersFromEnv,
  isB2Configured,
  validatePrivateObjectKey,
  type B2PrivateConfig,
} from '../adapters/media-adapters.ts';
import type { EventPipelineStore } from '../adapters/kafka-qstash-pipeline.ts';
import {
  computeReviewAggregate,
  MAX_ATTACHMENTS_PER_TICKET,
  sanitizeDisplayFilename,
  validateUploadedImageBytes,
  type AllowedSupportImageMime,
  type ReviewAggregateSummary,
  type ReviewModerationStatus,
  type SupportTicketCategory,
  type SupportTicketStatus,
} from '../domain/support-reviews.ts';
import type { CatalogStore } from './catalog-store.ts';
import type { OrderDto, OrderStore } from './order-store.ts';

export class SupportReviewServiceError extends Error {
  public readonly statusCode: number;
  public readonly code: ApiErrorCode;
  public readonly details?: Record<string, unknown>;

  constructor(
    statusCode: number,
    code: ApiErrorCode,
    message: string,
    details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = 'SupportReviewServiceError';
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

export interface SupportMessageDto {
  id: string;
  ticketId: string;
  authorType: 'customer' | 'owner_admin';
  authorDisplayName: string;
  body: string;
  isInternal: boolean;
  createdAt: string;
}

export interface SupportAttachmentDto {
  id: string;
  ticketId: string;
  originalFilename: string;
  mimeType: AllowedSupportImageMime;
  byteSize: number;
  storageObjectKey: string;
  storageMode: 'b2_private_presigned' | 'local_private_vault';
  contentPath: string;
  presignedDownloadUrl?: string;
  createdAt: string;
}

export interface SupportTicketDto {
  id: string;
  ticketNumber: string;
  userId: string;
  customerName: string;
  orderNumber: string | null;
  category: SupportTicketCategory;
  subject: string;
  status: SupportTicketStatus;
  priority: 'normal' | 'high';
  replacementOrderNumber: string | null;
  messages: SupportMessageDto[];
  attachments: SupportAttachmentDto[];
  createdAt: string;
  updatedAt: string;
}

export interface ProductReviewDto {
  id: string;
  productId: string;
  productSlug: string;
  productTitle: string;
  userId: string;
  authorDisplayName: string;
  orderId: string;
  orderNumber: string;
  rating: number;
  title: string;
  body: string;
  verifiedPurchase: true;
  status: ReviewModerationStatus;
  moderationReason: string | null;
  moderatedAt: string | null;
  helpfulCount: number;
  viewerVotedHelpful?: boolean;
  createdAt: string;
}

interface InternalAttachment extends Omit<SupportAttachmentDto, 'presignedDownloadUrl'> {
  uploadedByUserId: string;
  sha256Hex: string;
  binaryData: Buffer;
}

interface InternalTicket {
  id: string;
  ticketNumber: string;
  userId: string;
  customerName: string;
  orderNumber: string | null;
  category: SupportTicketCategory;
  subject: string;
  status: SupportTicketStatus;
  priority: 'normal' | 'high';
  replacementOrderNumber: string | null;
  messages: SupportMessageDto[];
  attachments: InternalAttachment[];
  createdAt: string;
  updatedAt: string;
}

interface InternalReview {
  id: string;
  productId: string;
  productSlug: string;
  productTitle: string;
  userId: string;
  authorDisplayName: string;
  orderId: string;
  orderNumber: string;
  rating: number;
  title: string;
  body: string;
  verifiedPurchase: true;
  status: ReviewModerationStatus;
  moderationReason: string | null;
  moderatedByUserId: string | null;
  moderatedAt: string | null;
  helpfulVoterIds: Set<string>;
  createdAt: string;
}

export class SupportReviewStore {
  private readonly tickets = new Map<string, InternalTicket>(); // ticketNumber -> ticket
  private readonly reviews = new Map<string, InternalReview>(); // reviewId -> review
  private readonly b2Config: B2PrivateConfig;
  private ticketSeq = 1000;

  private readonly deps: {
    catalogStore: CatalogStore;
    orderStore: OrderStore;
    eventPipeline?: EventPipelineStore;
    env?: Partial<AppEnv>;
  };

  constructor(deps: {
    catalogStore: CatalogStore;
    orderStore: OrderStore;
    eventPipeline?: EventPipelineStore;
    env?: Partial<AppEnv>;
  }) {
    this.deps = deps;
    this.b2Config = deps.env
      ? getMediaAdaptersFromEnv(deps.env as AppEnv).b2
      : {};
  }

  private nextTicketNumber(): string {
    this.ticketSeq += 1;
    return `SUP-2026-${String(this.ticketSeq).padStart(4, '0')}`;
  }

  private serializeAttachment(
    ticketNumber: string,
    att: InternalAttachment,
  ): SupportAttachmentDto {
    let presignedDownloadUrl: string | undefined;
    if (isB2Configured(this.b2Config)) {
      try {
        presignedDownloadUrl = createB2PresignedUrl(this.b2Config, {
          method: 'GET',
          objectKey: att.storageObjectKey,
          expiresInSeconds: 180,
        }).url;
      } catch {
        presignedDownloadUrl = undefined;
      }
    }

    return {
      id: att.id,
      ticketId: att.ticketId,
      originalFilename: att.originalFilename,
      mimeType: att.mimeType,
      byteSize: att.byteSize,
      storageObjectKey: att.storageObjectKey,
      storageMode: att.storageMode,
      contentPath: `/api/v1/support/tickets/${encodeURIComponent(ticketNumber)}/attachments/${encodeURIComponent(att.id)}/content`,
      ...(presignedDownloadUrl ? { presignedDownloadUrl } : {}),
      createdAt: att.createdAt,
    };
  }

  /**
   * CRITICAL SECURITY BOUNDARY:
   * When `includeInternalNotes` is false (all customer APIs), internal owner notes
   * are strictly stripped before serialization and never leave the server.
   */
  private serializeTicket(
    ticket: InternalTicket,
    includeInternalNotes: boolean,
  ): SupportTicketDto {
    const visibleMessages = includeInternalNotes
      ? ticket.messages.map((m) => ({ ...m }))
      : ticket.messages.filter((m) => !m.isInternal).map((m) => ({ ...m }));

    return {
      id: ticket.id,
      ticketNumber: ticket.ticketNumber,
      userId: ticket.userId,
      customerName: ticket.customerName,
      orderNumber: ticket.orderNumber,
      category: ticket.category,
      subject: ticket.subject,
      status: ticket.status,
      priority: ticket.priority,
      replacementOrderNumber: ticket.replacementOrderNumber,
      messages: visibleMessages,
      attachments: ticket.attachments.map((att) =>
        this.serializeAttachment(ticket.ticketNumber, att),
      ),
      createdAt: ticket.createdAt,
      updatedAt: ticket.updatedAt,
    };
  }

  private getInternalTicketOrThrow(ticketNumber: string): InternalTicket {
    const ticket = this.tickets.get(ticketNumber.trim());
    if (!ticket) {
      throw new SupportReviewServiceError(404, 'NOT_FOUND', `Support ticket ${ticketNumber} not found.`);
    }
    return ticket;
  }

  private assertTicketAccess(
    ticket: InternalTicket,
    actor: { userId: string; role: 'customer' | 'owner_admin' },
  ): void {
    if (actor.role === 'owner_admin') return;
    if (ticket.userId === actor.userId) return;
    throw new SupportReviewServiceError(
      403,
      'FORBIDDEN',
      'You do not have permission to access this support ticket.',
    );
  }

  // ==========================================================================
  // 1. Customer Support Tickets & Private Photo Evidence Attachments
  // ==========================================================================

  public createCustomerTicket(input: {
    userId: string;
    customerName: string;
    orderNumber?: string | null;
    category: SupportTicketCategory;
    subject: string;
    message: string;
    now?: Date;
  }): SupportTicketDto {
    const now = input.now ?? new Date();
    const cleanOrderNumber = input.orderNumber?.trim() || null;

    if (cleanOrderNumber) {
      // Strictly verify the customer actually owns the referenced order!
      try {
        this.deps.orderStore.getOrderForActor(cleanOrderNumber, {
          userId: input.userId,
          role: 'customer',
        });
      } catch {
        throw new SupportReviewServiceError(
          403,
          'FORBIDDEN',
          'You can only link support tickets to orders placed under your account.',
        );
      }
    }

    const ticketId = crypto.randomUUID();
    const ticketNumber = this.nextTicketNumber();
    const priority: 'normal' | 'high' =
      input.category === 'transit_damage' || input.category === 'missing_item'
        ? 'high'
        : 'normal';

    const firstMessage: SupportMessageDto = {
      id: crypto.randomUUID(),
      ticketId,
      authorType: 'customer',
      authorDisplayName: input.customerName.trim() || 'CHINTAMANI Devotee',
      body: input.message.trim(),
      isInternal: false,
      createdAt: now.toISOString(),
    };

    const ticket: InternalTicket = {
      id: ticketId,
      ticketNumber,
      userId: input.userId,
      customerName: input.customerName.trim() || 'CHINTAMANI Devotee',
      orderNumber: cleanOrderNumber,
      category: input.category,
      subject: input.subject.trim(),
      status: 'open',
      priority,
      replacementOrderNumber: null,
      messages: [firstMessage],
      attachments: [],
      createdAt: now.toISOString(),
      updatedAt: now.toISOString(),
    };

    this.tickets.set(ticketNumber, ticket);

    // Emit strictly zero-PII Kafka outbox event
    this.deps.eventPipeline?.enqueueOutboxEvent({
      topic: 'commerce.notifications',
      eventType: 'support.ticket.created',
      partitionKey: ticketNumber,
      payload: {
        ticketId,
        ticketNumber,
        category: input.category,
        priority,
        hasLinkedOrder: Boolean(cleanOrderNumber),
      },
      now,
    });
    void this.deps.eventPipeline?.publishPendingOutbox(now);

    return this.serializeTicket(ticket, false);
  }

  public listCustomerTickets(userId: string): SupportTicketDto[] {
    return Array.from(this.tickets.values())
      .filter((t) => t.userId === userId)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .map((t) => this.serializeTicket(t, false));
  }

  public getCustomerTicket(ticketNumber: string, userId: string): SupportTicketDto {
    const ticket = this.getInternalTicketOrThrow(ticketNumber);
    this.assertTicketAccess(ticket, { userId, role: 'customer' });
    return this.serializeTicket(ticket, false);
  }

  public addCustomerReply(input: {
    ticketNumber: string;
    userId: string;
    customerName: string;
    body: string;
    now?: Date;
  }): SupportTicketDto {
    const now = input.now ?? new Date();
    const ticket = this.getInternalTicketOrThrow(input.ticketNumber);
    this.assertTicketAccess(ticket, { userId: input.userId, role: 'customer' });

    if (ticket.status === 'closed') {
      throw new SupportReviewServiceError(
        409,
        'CONFLICT',
        'This support ticket is closed. Please open a new ticket if you need further assistance.',
      );
    }

    ticket.messages.push({
      id: crypto.randomUUID(),
      ticketId: ticket.id,
      authorType: 'customer',
      authorDisplayName: input.customerName.trim() || ticket.customerName,
      body: input.body.trim(),
      isInternal: false,
      createdAt: now.toISOString(),
    });
    if (ticket.status === 'awaiting_customer') {
      ticket.status = 'open';
    }
    ticket.updatedAt = now.toISOString();

    return this.serializeTicket(ticket, false);
  }

  public uploadPrivateAttachment(input: {
    ticketNumber: string;
    actor: { userId: string; role: 'customer' | 'owner_admin' };
    filename: string;
    mimeType: string;
    base64Data: string;
    now?: Date;
  }): { attachment: SupportAttachmentDto; b2PresignedPutUrl?: string } {
    const now = input.now ?? new Date();
    const ticket = this.getInternalTicketOrThrow(input.ticketNumber);
    this.assertTicketAccess(ticket, input.actor);

    if (ticket.attachments.length >= MAX_ATTACHMENTS_PER_TICKET) {
      throw new SupportReviewServiceError(
        400,
        'VALIDATION_ERROR',
        `A maximum of ${MAX_ATTACHMENTS_PER_TICKET} evidence photos can be attached per ticket.`,
      );
    }

    const cleanB64 = input.base64Data.replace(/^data:[^;]+;base64,/, '').trim();
    const buffer = Buffer.from(cleanB64, 'base64');

    const validation = validateUploadedImageBytes({
      declaredMimeType: input.mimeType,
      buffer,
    });
    if (!validation.valid || !validation.detectedMime || !validation.extension) {
      throw new SupportReviewServiceError(
        400,
        'VALIDATION_ERROR',
        validation.error ?? 'Invalid image upload.',
      );
    }

    const attachmentId = crypto.randomUUID();
    const safeFilename = sanitizeDisplayFilename(input.filename);
    const storageObjectKey = validatePrivateObjectKey(
      `support/${ticket.ticketNumber}/${attachmentId}.${validation.extension}`,
    );
    const sha256Hex = crypto.createHash('sha256').update(buffer).digest('hex');

    let b2PresignedPutUrl: string | undefined;
    const b2Active = isB2Configured(this.b2Config);
    if (b2Active) {
      b2PresignedPutUrl = createB2PresignedUrl(this.b2Config, {
        method: 'PUT',
        objectKey: storageObjectKey,
        expiresInSeconds: 180,
        now,
      }).url;
    }

    const record: InternalAttachment = {
      id: attachmentId,
      ticketId: ticket.id,
      uploadedByUserId: input.actor.userId,
      originalFilename: safeFilename,
      mimeType: validation.detectedMime,
      byteSize: buffer.length,
      storageObjectKey,
      storageMode: b2Active ? 'b2_private_presigned' : 'local_private_vault',
      contentPath: `/api/v1/support/tickets/${encodeURIComponent(ticket.ticketNumber)}/attachments/${encodeURIComponent(attachmentId)}/content`,
      sha256Hex,
      binaryData: buffer,
      createdAt: now.toISOString(),
    };

    ticket.attachments.push(record);
    ticket.updatedAt = now.toISOString();

    return {
      attachment: this.serializeAttachment(ticket.ticketNumber, record),
      ...(b2PresignedPutUrl ? { b2PresignedPutUrl } : {}),
    };
  }

  public readPrivateAttachmentBytes(input: {
    ticketNumber: string;
    attachmentId: string;
    actor: { userId: string; role: 'customer' | 'owner_admin' };
  }): { buffer: Buffer; mimeType: AllowedSupportImageMime; filename: string } {
    const ticket = this.getInternalTicketOrThrow(input.ticketNumber);
    this.assertTicketAccess(ticket, input.actor);

    const att = ticket.attachments.find((a) => a.id === input.attachmentId);
    if (!att) {
      throw new SupportReviewServiceError(404, 'NOT_FOUND', 'Private attachment not found.');
    }

    return {
      buffer: att.binaryData,
      mimeType: att.mimeType,
      filename: att.originalFilename,
    };
  }

  // ==========================================================================
  // 2. Owner Admin Support Console (Internal Notes + Linked ₹0 Replacement)
  // ==========================================================================

  public listAdminTickets(): {
    tickets: SupportTicketDto[];
    summary: {
      total: number;
      open: number;
      highPriorityOpen: number;
      replacementsIssued: number;
    };
  } {
    const all = Array.from(this.tickets.values()).sort((a, b) =>
      b.updatedAt.localeCompare(a.updatedAt),
    );
    return {
      tickets: all.map((t) => this.serializeTicket(t, true)),
      summary: {
        total: all.length,
        open: all.filter((t) => t.status === 'open' || t.status === 'awaiting_customer').length,
        highPriorityOpen: all.filter(
          (t) =>
            t.priority === 'high' &&
            (t.status === 'open' || t.status === 'awaiting_customer'),
        ).length,
        replacementsIssued: all.filter((t) => Boolean(t.replacementOrderNumber)).length,
      },
    };
  }

  public getAdminTicketDetail(ticketNumber: string): {
    ticket: SupportTicketDto;
    linkedOrder: OrderDto | null;
  } {
    const ticket = this.getInternalTicketOrThrow(ticketNumber);
    let linkedOrder: OrderDto | null = null;
    if (ticket.orderNumber) {
      try {
        linkedOrder = this.deps.orderStore.getOrderForActor(ticket.orderNumber, {
          role: 'owner_admin',
        });
      } catch {
        linkedOrder = null;
      }
    }
    return {
      ticket: this.serializeTicket(ticket, true),
      linkedOrder,
    };
  }

  public addAdminMessage(input: {
    ticketNumber: string;
    adminUserId: string;
    adminName: string;
    body: string;
    isInternal: boolean;
    now?: Date;
  }): SupportTicketDto {
    const now = input.now ?? new Date();
    const ticket = this.getInternalTicketOrThrow(input.ticketNumber);

    ticket.messages.push({
      id: crypto.randomUUID(),
      ticketId: ticket.id,
      authorType: 'owner_admin',
      authorDisplayName: input.adminName.trim() || 'CHINTAMANI Care Custodian',
      body: input.body.trim(),
      isInternal: input.isInternal,
      createdAt: now.toISOString(),
    });

    if (!input.isInternal && ticket.status === 'open') {
      ticket.status = 'awaiting_customer';
    }
    ticket.updatedAt = now.toISOString();
    return this.serializeTicket(ticket, true);
  }

  public updateTicketStatus(input: {
    ticketNumber: string;
    status: SupportTicketStatus;
    now?: Date;
  }): SupportTicketDto {
    const now = input.now ?? new Date();
    const ticket = this.getInternalTicketOrThrow(input.ticketNumber);
    ticket.status = input.status;
    ticket.updatedAt = now.toISOString();

    if (input.status === 'resolved') {
      this.deps.eventPipeline?.enqueueOutboxEvent({
        topic: 'commerce.notifications',
        eventType: 'support.ticket.resolved',
        partitionKey: ticket.ticketNumber,
        payload: {
          ticketId: ticket.id,
          ticketNumber: ticket.ticketNumber,
          hasReplacementOrder: Boolean(ticket.replacementOrderNumber),
        },
        now,
      });
      void this.deps.eventPipeline?.publishPendingOutbox(now);
    }

    return this.serializeTicket(ticket, true);
  }

  /**
   * 1-Click Owner Admin action: creates an audited ₹0 Linked Replacement Order
   * via OrderStore directly from a transit-damage / missing-item support ticket.
   */
  public issueReplacementOrderFromTicket(input: {
    ticketNumber: string;
    reason: string;
    actorId: string;
    actorName: string;
    now?: Date;
  }): { ticket: SupportTicketDto; replacementOrder: OrderDto } {
    const now = input.now ?? new Date();
    const ticket = this.getInternalTicketOrThrow(input.ticketNumber);

    if (!ticket.orderNumber) {
      throw new SupportReviewServiceError(
        400,
        'VALIDATION_ERROR',
        'This support ticket does not have a linked original order number.',
      );
    }
    if (ticket.replacementOrderNumber) {
      throw new SupportReviewServiceError(
        409,
        'CONFLICT',
        `Replacement order ${ticket.replacementOrderNumber} has already been issued for this ticket.`,
      );
    }

    const replacementOrder = this.deps.orderStore.createLinkedReplacementOrder({
      parentOrderNumber: ticket.orderNumber,
      reason: `[Ticket ${ticket.ticketNumber}] ${input.reason.trim()}`,
      actorId: input.actorId,
      now,
    });

    ticket.replacementOrderNumber = replacementOrder.orderNumber;
    ticket.status = 'resolved';
    ticket.messages.push({
      id: crypto.randomUUID(),
      ticketId: ticket.id,
      authorType: 'owner_admin',
      authorDisplayName: input.actorName.trim() || 'CHINTAMANI Care Custodian',
      body: `We have approved your transit-damage claim and issued Linked Replacement Order ${replacementOrder.orderNumber} (₹0.00 payable) scheduled for Mon–Sat dispatch on ${replacementOrder.estimatedDispatchDateIst}.`,
      isInternal: false,
      createdAt: now.toISOString(),
    });
    ticket.updatedAt = now.toISOString();

    return {
      ticket: this.serializeTicket(ticket, true),
      replacementOrder,
    };
  }

  // ==========================================================================
  // 3. Verified-Purchase Product Reviews & Owner Moderation Queue
  // ==========================================================================

  private serializeReview(
    review: InternalReview,
    viewerUserId?: string,
  ): ProductReviewDto {
    return {
      id: review.id,
      productId: review.productId,
      productSlug: review.productSlug,
      productTitle: review.productTitle,
      userId: review.userId,
      authorDisplayName: review.authorDisplayName,
      orderId: review.orderId,
      orderNumber: review.orderNumber,
      rating: review.rating,
      title: review.title,
      body: review.body,
      verifiedPurchase: true,
      status: review.status,
      moderationReason: review.moderationReason,
      moderatedAt: review.moderatedAt,
      helpfulCount: review.helpfulVoterIds.size,
      ...(viewerUserId
        ? { viewerVotedHelpful: review.helpfulVoterIds.has(viewerUserId) }
        : {}),
      createdAt: review.createdAt,
    };
  }

  /**
   * Finds all DELIVERED orders belonging to `userId` that contain at least one
   * variant of `product` and have not yet been reviewed by `userId`.
   */
  public findEligibleDeliveredOrdersForProduct(
    userId: string,
    productSlug: string,
  ): Array<{ orderId: string; orderNumber: string; deliveredAt: string }> {
    const product = this.deps.catalogStore.getPublicProductBySlug(productSlug);
    if (!product) return [];

    const variantIds = new Set(product.variants.map((v) => v.id));
    const skus = new Set(product.variants.map((v) => v.sku));
    const customerOrders = this.deps.orderStore.listCustomerOrders(userId);

    const eligible: Array<{ orderId: string; orderNumber: string; deliveredAt: string }> = [];
    for (const order of customerOrders) {
      if (order.status !== 'delivered') continue;
      const containsProduct = order.items.some(
        (item) => (item.variantId && variantIds.has(item.variantId)) || skus.has(item.sku),
      );
      if (!containsProduct) continue;

      const alreadyReviewed = Array.from(this.reviews.values()).some(
        (r) => r.userId === userId && r.productId === product.id && r.orderId === order.id,
      );
      if (alreadyReviewed) continue;

      eligible.push({
        orderId: order.id,
        orderNumber: order.orderNumber,
        deliveredAt: order.updatedAt,
      });
    }

    return eligible;
  }

  public listPublicReviewsForProduct(
    productSlug: string,
    viewerUserId?: string,
  ): {
    summary: ReviewAggregateSummary;
    reviews: ProductReviewDto[];
    eligibleOrders: Array<{ orderId: string; orderNumber: string; deliveredAt: string }>;
    viewerPendingReviews: ProductReviewDto[];
  } {
    const allForSlug = Array.from(this.reviews.values())
      .filter((r) => r.productSlug === productSlug)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    const summary = computeReviewAggregate(allForSlug);
    const approved = allForSlug
      .filter((r) => r.status === 'approved')
      .map((r) => this.serializeReview(r, viewerUserId));

    const viewerPendingReviews = viewerUserId
      ? allForSlug
          .filter((r) => r.userId === viewerUserId && r.status === 'pending_moderation')
          .map((r) => this.serializeReview(r, viewerUserId))
      : [];

    const eligibleOrders = viewerUserId
      ? this.findEligibleDeliveredOrdersForProduct(viewerUserId, productSlug)
      : [];

    return {
      summary,
      reviews: approved,
      eligibleOrders,
      viewerPendingReviews,
    };
  }

  public submitVerifiedReview(input: {
    productSlug: string;
    userId: string;
    authorDisplayName: string;
    orderNumber?: string;
    rating: number;
    title: string;
    body: string;
    now?: Date;
  }): ProductReviewDto {
    const now = input.now ?? new Date();
    const product = this.deps.catalogStore.getPublicProductBySlug(input.productSlug);
    if (!product) {
      throw new SupportReviewServiceError(404, 'NOT_FOUND', 'Product not found.');
    }

    const eligible = this.findEligibleDeliveredOrdersForProduct(input.userId, product.slug);
    if (eligible.length === 0) {
      const existingReview = Array.from(this.reviews.values()).find(
        (r) =>
          r.userId === input.userId &&
          r.productId === product.id &&
          (!input.orderNumber || r.orderNumber === input.orderNumber.trim()),
      );
      if (existingReview) {
        throw new SupportReviewServiceError(
          409,
          'CONFLICT',
          'You have already submitted a verified review for this delivered order.',
        );
      }
      throw new SupportReviewServiceError(
        403,
        'FORBIDDEN',
        'Verified Purchase Required: Only customers with a delivered order containing this item can submit a review.',
      );
    }

    const chosenOrder = input.orderNumber
      ? eligible.find((o) => o.orderNumber === input.orderNumber?.trim())
      : eligible[0];

    if (!chosenOrder) {
      const existingForOrder = Array.from(this.reviews.values()).find(
        (r) =>
          r.userId === input.userId &&
          r.productId === product.id &&
          r.orderNumber === input.orderNumber?.trim(),
      );
      if (existingForOrder) {
        throw new SupportReviewServiceError(
          409,
          'CONFLICT',
          'You have already submitted a verified review for this delivered order.',
        );
      }
      throw new SupportReviewServiceError(
        403,
        'FORBIDDEN',
        'The specified order is not an unreviewed delivered purchase of this product.',
      );
    }

    const rating = Math.round(input.rating);
    if (rating < 1 || rating > 5) {
      throw new SupportReviewServiceError(400, 'VALIDATION_ERROR', 'Rating must be between 1 and 5.');
    }

    const review: InternalReview = {
      id: crypto.randomUUID(),
      productId: product.id,
      productSlug: product.slug,
      productTitle: product.title,
      userId: input.userId,
      authorDisplayName: input.authorDisplayName.trim() || 'Verified Devotee',
      orderId: chosenOrder.orderId,
      orderNumber: chosenOrder.orderNumber,
      rating,
      title: input.title.trim(),
      body: input.body.trim(),
      verifiedPurchase: true,
      status: 'pending_moderation',
      moderationReason: null,
      moderatedByUserId: null,
      moderatedAt: null,
      helpfulVoterIds: new Set<string>(),
      createdAt: now.toISOString(),
    };

    this.reviews.set(review.id, review);
    return this.serializeReview(review, input.userId);
  }

  public toggleHelpfulVote(reviewId: string, userId: string): ProductReviewDto {
    const review = this.reviews.get(reviewId);
    if (!review || review.status !== 'approved') {
      throw new SupportReviewServiceError(404, 'NOT_FOUND', 'Approved review not found.');
    }
    if (review.helpfulVoterIds.has(userId)) {
      review.helpfulVoterIds.delete(userId);
    } else {
      review.helpfulVoterIds.add(userId);
    }
    return this.serializeReview(review, userId);
  }

  public listAdminReviews(): {
    reviews: ProductReviewDto[];
    summary: {
      total: number;
      pendingModeration: number;
      approved: number;
      rejected: number;
    };
  } {
    const all = Array.from(this.reviews.values()).sort((a, b) =>
      b.createdAt.localeCompare(a.createdAt),
    );
    return {
      reviews: all.map((r) => this.serializeReview(r)),
      summary: {
        total: all.length,
        pendingModeration: all.filter((r) => r.status === 'pending_moderation').length,
        approved: all.filter((r) => r.status === 'approved').length,
        rejected: all.filter((r) => r.status === 'rejected').length,
      },
    };
  }

  public moderateReview(input: {
    reviewId: string;
    decision: 'approved' | 'rejected';
    reason: string;
    adminUserId: string;
    now?: Date;
  }): ProductReviewDto {
    const now = input.now ?? new Date();
    const review = this.reviews.get(input.reviewId);
    if (!review) {
      throw new SupportReviewServiceError(404, 'NOT_FOUND', 'Review not found.');
    }

    review.status = input.decision;
    review.moderationReason = input.reason.trim();
    review.moderatedByUserId = input.adminUserId;
    review.moderatedAt = now.toISOString();

    if (input.decision === 'approved') {
      this.deps.eventPipeline?.enqueueOutboxEvent({
        topic: 'commerce.notifications',
        eventType: 'review.approved',
        partitionKey: review.productSlug,
        payload: {
          reviewId: review.id,
          productId: review.productId,
          rating: review.rating,
        },
        now,
      });
      void this.deps.eventPipeline?.publishPendingOutbox(now);
    }

    return this.serializeReview(review);
  }
}
