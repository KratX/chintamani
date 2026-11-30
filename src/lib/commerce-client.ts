import { ApiClientError } from './auth-client.ts';
import type {
  AdminPromotionDto,
  BackorderQueueRecord,
  BuyAgainItemDto,
  CartSummaryDto,
  InventoryUnitOverview,
  PersistedLedgerRecord,
  ReservationRecord,
  WishlistItemDto,
} from '../services/commerce-store.ts';
import type { CouponRejectionReason, PromotionKind } from '../domain/promotions.ts';

interface ApiEnvelope<T> {
  ok: boolean;
  data?: T;
  error?: { code: string; message: string; details?: unknown };
}

async function commerceFetch<T>(
  path: string,
  options: {
    method?: string;
    token?: string | null;
    guestToken?: string | null;
    body?: unknown;
  } = {},
): Promise<T> {
  const headers: Record<string, string> = {
    'X-Requested-With': 'CHINTAMANI-SPA',
  };
  if (options.token) {
    headers.Authorization = `Bearer ${options.token}`;
  }
  if (options.guestToken) {
    headers['X-Guest-Cart-Token'] = options.guestToken;
  }
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  const res = await fetch(path, {
    method: options.method ?? 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    cache: 'no-store',
  });

  const payload = (await res.json().catch(() => null)) as ApiEnvelope<T> | null;
  if (!res.ok || !payload?.ok) {
    throw new ApiClientError(
      res.status,
      payload?.error?.code ?? 'REQUEST_FAILED',
      payload?.error?.message ?? `Request failed (${res.status})`,
      payload?.error?.details as Record<string, unknown> | undefined,
    );
  }
  return payload.data as T;
}

export interface AdminInventoryOverviewDto {
  units: InventoryUnitOverview[];
  activeReservations: ReservationRecord[];
  backorders: BackorderQueueRecord[];
  delayedBackorders: BackorderQueueRecord[];
  recentLedger: PersistedLedgerRecord[];
  summary: {
    totalOnHand: number;
    totalReserved: number;
    totalCommitted: number;
    openBackorderCount: number;
    overdueBackorderCount: number;
    lowStockSkuCount: number;
  };
}

export function formatCouponRejectionMessage(reason: CouponRejectionReason): string {
  switch (reason) {
    case 'COUPON_NOT_FOUND':
      return 'Coupon code not found. Check spelling and try again.';
    case 'COUPON_INACTIVE':
      return 'This coupon is currently paused.';
    case 'COUPON_EXPIRED':
      return 'This coupon has expired or is not active yet.';
    case 'MIN_SUBTOTAL_NOT_MET':
      return 'Add more items to meet the minimum order subtotal for this coupon.';
    case 'REDEMPTION_LIMIT_REACHED':
      return 'You have already used this coupon the maximum number of times.';
    case 'NOT_APPLICABLE_TO_ITEMS':
      return 'This coupon does not apply to the items currently in your bag.';
    case 'OUTRANKED_BY_BETTER_OFFER':
      return 'An automatic offer gives you a larger discount — One-Best-Offer applied it instead.';
  }
}

export const commerceApi = {
  // Cart & Guest Merge
  getCart(auth: { token?: string | null; guestToken?: string | null }) {
    return commerceFetch<CartSummaryDto>('/api/v1/cart', {
      token: auth.token,
      guestToken: auth.guestToken,
    });
  },

  addCartItem(
    auth: { token?: string | null; guestToken?: string | null },
    input: {
      itemType: 'variant' | 'bundle';
      variantId?: string;
      sku?: string;
      bundleId?: string;
      quantity: number;
    },
  ) {
    return commerceFetch<CartSummaryDto>('/api/v1/cart/items', {
      method: 'POST',
      token: auth.token,
      guestToken: auth.guestToken,
      body: input,
    });
  },

  updateCartItemQuantity(
    auth: { token?: string | null; guestToken?: string | null },
    itemId: string,
    quantity: number,
  ) {
    return commerceFetch<CartSummaryDto>(`/api/v1/cart/items/${encodeURIComponent(itemId)}`, {
      method: 'PATCH',
      token: auth.token,
      guestToken: auth.guestToken,
      body: { quantity },
    });
  },

  removeCartItem(
    auth: { token?: string | null; guestToken?: string | null },
    itemId: string,
  ) {
    return commerceFetch<CartSummaryDto>(`/api/v1/cart/items/${encodeURIComponent(itemId)}`, {
      method: 'DELETE',
      token: auth.token,
      guestToken: auth.guestToken,
    });
  },

  applyCoupon(
    auth: { token?: string | null; guestToken?: string | null },
    code: string | null,
  ) {
    return commerceFetch<CartSummaryDto>('/api/v1/cart/coupon', {
      method: 'POST',
      token: auth.token,
      guestToken: auth.guestToken,
      body: { code },
    });
  },

  mergeGuestCart(token: string, guestToken: string) {
    return commerceFetch<{ cart: CartSummaryDto; mergedItemCount: number }>(
      '/api/v1/cart/merge',
      {
        method: 'POST',
        token,
        body: { guestToken },
      },
    );
  },

  // Wishlist & Buy Again (Authenticated Customer)
  listWishlist(token: string) {
    return commerceFetch<{ items: WishlistItemDto[] }>('/api/v1/account/wishlist', { token });
  },

  toggleWishlist(token: string, productIdOrSlug: string) {
    return commerceFetch<{ saved: boolean; items: WishlistItemDto[] }>(
      `/api/v1/account/wishlist/${encodeURIComponent(productIdOrSlug)}`,
      { method: 'POST', token },
    );
  },

  removeWishlistItem(token: string, productId: string) {
    return commerceFetch<{ items: WishlistItemDto[] }>(
      `/api/v1/account/wishlist/${encodeURIComponent(productId)}`,
      { method: 'DELETE', token },
    );
  },

  listBuyAgain(token: string) {
    return commerceFetch<{ items: BuyAgainItemDto[] }>('/api/v1/account/buy-again', { token });
  },

  // Admin Inventory & FIFO Backorders
  getAdminInventoryOverview(token: string) {
    return commerceFetch<AdminInventoryOverviewDto>('/api/v1/admin/inventory/overview', { token });
  },

  adjustStock(
    token: string,
    input: { sellableUnitId: string; deltaQty: number; reason: string },
  ) {
    return commerceFetch<{ balance: unknown; ledgerEntry: PersistedLedgerRecord }>(
      '/api/v1/admin/inventory/adjust',
      { method: 'POST', token, body: input },
    );
  },

  receiveRestockBatch(
    token: string,
    input: { sellableUnitId: string; receivedQty: number; reason: string },
  ) {
    return commerceFetch<{
      balance: unknown;
      fifoSummary: {
        totalAllocatedToBackorders: number;
        surplusForPublicSale: number;
        overdueOrderIds: string[];
      };
    }>('/api/v1/admin/inventory/restock', {
      method: 'POST',
      token,
      body: input,
    });
  },

  notifyBackorderDelay(token: string, backorderId: string) {
    return commerceFetch<BackorderQueueRecord>(
      `/api/v1/admin/inventory/backorders/${encodeURIComponent(backorderId)}/notify-delay`,
      { method: 'POST', token },
    );
  },

  expireStaleReservations(token: string) {
    return commerceFetch<{ expiredCount: number }>(
      '/api/v1/admin/inventory/expire-reservations',
      { method: 'POST', token },
    );
  },

  // Admin Promotions
  listAdminPromotions(token: string) {
    return commerceFetch<{ promotions: AdminPromotionDto[] }>('/api/v1/admin/promotions', {
      token,
    });
  },

  createPromotion(
    token: string,
    input: {
      name: string;
      code?: string | null;
      kind: PromotionKind;
      value: number;
      maxDiscountMinor?: number | null;
      minSubtotalMinor: number;
      startsAtIso: string;
      endsAtIso: string;
      active: boolean;
      priority: number;
      eligibleCategorySlugs?: string[];
      perCustomerLimit?: number | null;
    },
  ) {
    return commerceFetch<AdminPromotionDto>('/api/v1/admin/promotions', {
      method: 'POST',
      token,
      body: input,
    });
  },

  togglePromotionActive(token: string, promotionId: string, active: boolean) {
    return commerceFetch<AdminPromotionDto>(
      `/api/v1/admin/promotions/${encodeURIComponent(promotionId)}/toggle`,
      {
        method: 'PATCH',
        token,
        body: { active },
      },
    );
  },
};
