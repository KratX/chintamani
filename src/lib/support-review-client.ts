/**
 * Stage 9 — Typed Frontend API Client for Customer Support Tickets (with Private
 * Photo Evidence Uploads), Verified-Purchase Reviews, and Owner Admin Consoles.
 */

import { ApiClientError } from './auth-client.ts';
import type {
  ReviewAggregateSummary,
  SupportTicketCategory,
  SupportTicketStatus,
} from '../domain/support-reviews.ts';
import type { OrderDto } from '../services/order-store.ts';
import type {
  ProductReviewDto,
  SupportAttachmentDto,
  SupportTicketDto,
} from '../services/support-review-store.ts';

interface ApiEnvelope<T> {
  ok: boolean;
  data?: T;
  error?: {
    code: string;
    message: string;
    details?: Record<string, unknown>;
  };
}

async function requestJson<T>(
  path: string,
  options: {
    method?: string;
    token?: string | null;
    body?: unknown;
  } = {},
): Promise<T> {
  const headers: Record<string, string> = {
    'X-Requested-With': 'CHINTAMANI-SPA',
  };
  if (options.token) {
    headers.Authorization = `Bearer ${options.token}`;
  }
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  const res = await fetch(path, {
    method: options.method ?? 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  const payload = (await res.json().catch(() => null)) as ApiEnvelope<T> | null;
  if (!res.ok || !payload?.ok || payload.data === undefined) {
    throw new ApiClientError(
      res.status,
      payload?.error?.code ?? 'INTERNAL_ERROR',
      payload?.error?.message ?? 'Request failed. Please try again.',
      payload?.error?.details,
    );
  }
  return payload.data;
}

export interface ProductReviewsResponseDto {
  summary: ReviewAggregateSummary;
  reviews: ProductReviewDto[];
  eligibleOrders: Array<{ orderId: string; orderNumber: string; deliveredAt: string }>;
  viewerPendingReviews: ProductReviewDto[];
}

export async function fetchPrivateAttachmentObjectUrl(
  contentPath: string,
  token: string,
): Promise<string> {
  const res = await fetch(contentPath, {
    headers: {
      Authorization: `Bearer ${token}`,
      'X-Requested-With': 'CHINTAMANI-SPA',
    },
  });
  if (!res.ok) {
    throw new ApiClientError(res.status, 'FORBIDDEN', 'Unable to load private attachment photo.');
  }
  const blob = await res.blob();
  return URL.createObjectURL(blob);
}

export const supportReviewApi = {
  // Customer Support Tickets
  listMyTickets(token: string) {
    return requestJson<{ tickets: SupportTicketDto[] }>('/api/v1/account/support/tickets', {
      token,
    });
  },

  createMyTicket(
    token: string,
    body: {
      orderNumber?: string | null;
      category: SupportTicketCategory;
      subject: string;
      message: string;
    },
  ) {
    return requestJson<{ ticket: SupportTicketDto }>('/api/v1/account/support/tickets', {
      method: 'POST',
      token,
      body,
    });
  },

  replyToMyTicket(token: string, ticketNumber: string, body: string) {
    return requestJson<{ ticket: SupportTicketDto }>(
      `/api/v1/account/support/tickets/${encodeURIComponent(ticketNumber)}/messages`,
      {
        method: 'POST',
        token,
        body: { body },
      },
    );
  },

  uploadTicketAttachment(
    token: string,
    ticketNumber: string,
    body: { filename: string; mimeType: string; base64Data: string },
  ) {
    return requestJson<{ attachment: SupportAttachmentDto; b2PresignedPutUrl?: string }>(
      `/api/v1/account/support/tickets/${encodeURIComponent(ticketNumber)}/attachments`,
      {
        method: 'POST',
        token,
        body,
      },
    );
  },

  // Public & Customer Verified Reviews
  getProductReviews(slug: string, token?: string | null) {
    return requestJson<ProductReviewsResponseDto>(
      `/api/v1/products/${encodeURIComponent(slug)}/reviews`,
      { token },
    );
  },

  submitProductReview(
    token: string,
    slug: string,
    body: { orderNumber?: string; rating: number; title: string; body: string },
  ) {
    return requestJson<{ review: ProductReviewDto }>(
      `/api/v1/products/${encodeURIComponent(slug)}/reviews`,
      {
        method: 'POST',
        token,
        body,
      },
    );
  },

  toggleReviewHelpful(token: string, reviewId: string) {
    return requestJson<{ review: ProductReviewDto }>(
      `/api/v1/reviews/${encodeURIComponent(reviewId)}/helpful`,
      {
        method: 'POST',
        token,
        body: {},
      },
    );
  },

  // Owner Admin Support Console
  listAdminTickets(token: string) {
    return requestJson<{
      tickets: SupportTicketDto[];
      summary: {
        total: number;
        open: number;
        highPriorityOpen: number;
        replacementsIssued: number;
      };
    }>('/api/v1/admin/support/tickets', { token });
  },

  getAdminTicketDetail(token: string, ticketNumber: string) {
    return requestJson<{ ticket: SupportTicketDto; linkedOrder: OrderDto | null }>(
      `/api/v1/admin/support/tickets/${encodeURIComponent(ticketNumber)}`,
      { token },
    );
  },

  addAdminTicketMessage(
    token: string,
    ticketNumber: string,
    body: { body: string; isInternal: boolean },
  ) {
    return requestJson<{ ticket: SupportTicketDto }>(
      `/api/v1/admin/support/tickets/${encodeURIComponent(ticketNumber)}/messages`,
      {
        method: 'POST',
        token,
        body,
      },
    );
  },

  updateAdminTicketStatus(token: string, ticketNumber: string, status: SupportTicketStatus) {
    return requestJson<{ ticket: SupportTicketDto }>(
      `/api/v1/admin/support/tickets/${encodeURIComponent(ticketNumber)}/status`,
      {
        method: 'PATCH',
        token,
        body: { status },
      },
    );
  },

  issueAdminReplacementFromTicket(token: string, ticketNumber: string, reason: string) {
    return requestJson<{ ticket: SupportTicketDto; replacementOrder: OrderDto }>(
      `/api/v1/admin/support/tickets/${encodeURIComponent(ticketNumber)}/replacement-order`,
      {
        method: 'POST',
        token,
        body: { reason },
      },
    );
  },

  // Owner Admin Reviews Moderation
  listAdminReviews(token: string) {
    return requestJson<{
      reviews: ProductReviewDto[];
      summary: {
        total: number;
        pendingModeration: number;
        approved: number;
        rejected: number;
      };
    }>('/api/v1/admin/reviews', { token });
  },

  moderateAdminReview(
    token: string,
    reviewId: string,
    body: { decision: 'approved' | 'rejected'; reason: string },
  ) {
    return requestJson<{ review: ProductReviewDto }>(
      `/api/v1/admin/reviews/${encodeURIComponent(reviewId)}/moderate`,
      {
        method: 'POST',
        token,
        body,
      },
    );
  },
};
