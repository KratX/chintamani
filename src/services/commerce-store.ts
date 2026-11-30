import crypto from 'crypto';
import {
  allocateIncomingStockFifo,
  applyStockTransition,
  expandAndSortLockUnits,
  getAvailableToSell,
  type CartReservationItem,
  type FifoAllocationSummary,
  type InventoryLedgerEntry,
  type StockBalance,
} from '../domain/inventory-ledger.ts';
import {
  evaluateBestPromotion,
  evaluateShippingAndCod,
  type CouponRejectionReason,
  type PricedCartItem,
  type PromotionKind,
  type PromotionRule,
} from '../domain/promotions.ts';
import { toIstParts } from '../domain/dispatch-calendar.ts';
import type { ApiErrorCode } from '../lib/api-response.ts';
import type { CatalogStore } from './catalog-store.ts';

export class CommerceServiceError extends Error {
  public readonly statusCode: number;
  public readonly code: ApiErrorCode;
  public readonly details?: unknown;

  constructor(statusCode: number, code: ApiErrorCode, message: string, details?: unknown) {
    super(message);
    this.name = 'CommerceServiceError';
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

export interface PersistedLedgerRecord extends InventoryLedgerEntry {
  id: string;
  sku: string;
  actorId: string;
  createdAt: string;
}

export interface InventoryUnitOverview {
  sellableUnitId: string;
  sku: string;
  productId: string;
  productTitle: string;
  variantLabel: string;
  mrpMinor: number;
  stockState: 'in_stock' | 'backorder' | 'out_of_stock';
  onHand: number;
  reserved: number;
  committed: number;
  availableToSell: number;
  backordered: number;
  incoming: number;
  lowStockThreshold: number;
  isLowStock: boolean;
}

export interface ReservationRecord {
  id: string;
  cartId: string;
  status: 'active' | 'committed' | 'released' | 'expired';
  units: Array<{ sellableUnitId: string; sku: string; quantity: number }>;
  expiresAt: string;
  createdAt: string;
}

export interface BackorderQueueRecord {
  id: string;
  orderRef: string;
  sellableUnitId: string;
  sku: string;
  productTitle: string;
  customerLabel: string;
  requestedQty: number;
  allocatedQty: number;
  remainingNeededQty: number;
  promisedRestockDateIst: string;
  status: 'open' | 'allocated' | 'cancelled';
  isOverdue: boolean;
  delayNotifiedAt: string | null;
  confirmedAt: string;
}

export interface CartLineDto {
  id: string;
  itemType: 'variant' | 'bundle';
  productId: string;
  productSlug: string;
  title: string;
  categorySlug: string;
  categoryName: string;
  variantId?: string;
  variantLabel: string;
  bundleId?: string;
  sellableUnitId?: string;
  sku: string;
  imageKey: string;
  imageUrl: string | null;
  unitPriceMinor: number;
  lineTotalMinor: number;
  quantity: number;
  stockState: 'in_stock' | 'backorder' | 'out_of_stock';
  availableToSell: number;
}

export interface CartSummaryDto {
  id: string;
  ownerType: 'guest' | 'customer';
  guestToken?: string;
  items: CartLineDto[];
  itemCount: number;
  appliedCouponCode: string | null;
  pricing: {
    merchandiseSubtotalMinor: number;
    appliedOffer: {
      id: string;
      name: string;
      code?: string;
      discountMinor: number;
    } | null;
    postDiscountSubtotalMinor: number;
    couponRejectionReason: CouponRejectionReason | null;
    shippingFeeMinor: number;
    freeShippingThresholdMinor: number;
    qualifiesForFreeShipping: boolean;
    amountNeededForFreeShippingMinor: number;
    estimatedTotalMinor: number;
  };
  containsBackorder: boolean;
  updatedAt: string;
}

export interface WishlistItemDto {
  id: string;
  productId: string;
  slug: string;
  title: string;
  categoryName: string;
  imageKey: string;
  imageUrl: string | null;
  mrpMinor: number;
  primaryVariantId: string;
  primarySku: string;
  primaryVariantLabel: string;
  stockState: 'in_stock' | 'backorder' | 'out_of_stock';
  savedAt: string;
}

export interface BuyAgainItemDto {
  productId: string;
  slug: string;
  title: string;
  categoryName: string;
  variantId: string;
  variantLabel: string;
  sku: string;
  imageKey: string;
  imageUrl: string | null;
  currentMrpMinor: number;
  lastPurchasedAt: string;
  timesPurchased: number;
  stockState: 'in_stock' | 'backorder' | 'out_of_stock';
}

export interface AdminPromotionDto extends PromotionRule {
  redemptionCount: number;
  createdAt: string;
}

interface InternalCartItem {
  id: string;
  itemType: 'variant' | 'bundle';
  variantId?: string;
  bundleId?: string;
  quantity: number;
}

interface InternalCart {
  id: string;
  userId: string | null;
  guestTokenHash: string | null;
  appliedCouponCode: string | null;
  status: 'active' | 'merged' | 'converted';
  mergedIntoCartId: string | null;
  items: InternalCartItem[];
  createdAt: string;
  updatedAt: string;
}

interface InternalBackorder {
  id: string;
  orderRef: string;
  sellableUnitId: string;
  customerLabel: string;
  requestedQty: number;
  allocatedQty: number;
  promisedRestockDateIst: string;
  status: 'open' | 'allocated' | 'cancelled';
  delayNotifiedAt: string | null;
  confirmedAt: string;
}

interface InternalWishlistRow {
  id: string;
  userId: string;
  productId: string;
  createdAt: string;
}

interface InternalPurchaseHistoryRow {
  userId: string;
  variantId: string;
  purchasedAt: string;
  quantity: number;
}

const DEFAULT_FREE_SHIPPING_THRESHOLD_MINOR = 149_900; // ₹1,499
const DEFAULT_FLAT_SHIPPING_FEE_MINOR = 9_900; // ₹99
const MAX_QTY_PER_LINE = 20;

function sha256Hex(raw: string): string {
  return crypto.createHash('sha256').update(raw, 'utf8').digest('hex');
}

function generateOpaqueGuestToken(): string {
  return `cg_${crypto.randomBytes(24).toString('base64url')}`;
}

export class CommerceStore {
  private readonly catalogStore: CatalogStore;
  private readonly balances = new Map<string, StockBalance>();
  private readonly lowStockThresholds = new Map<string, number>();
  private readonly ledger: PersistedLedgerRecord[] = [];
  private readonly reservations = new Map<string, ReservationRecord>();
  private readonly backorders: InternalBackorder[] = [];
  private readonly carts = new Map<string, InternalCart>();
  private readonly wishlist: InternalWishlistRow[] = [];
  private readonly purchaseHistory: InternalPurchaseHistoryRow[] = [];
  private readonly promotions: Array<PromotionRule & { createdAt: string }> = [];
  private readonly redemptions: Array<{
    promotionId: string;
    userId: string;
    orderRef: string;
    discountMinor: number;
    redeemedAt: string;
  }> = [];

  constructor(catalogStore: CatalogStore) {
    this.catalogStore = catalogStore;
    this.syncBalancesFromCatalog();
    this.seedPromotions();
  }

  /**
   * Ensures every sellable_unit in CatalogStore has an initialized balance row
   * and keeps CatalogStore's displayed `availableQty` synchronized with the ledger.
   */
  public syncBalancesFromCatalog(): void {
    const units = this.catalogStore.listAllSellableUnits();
    for (const unit of units) {
      if (!this.balances.has(unit.id)) {
        this.balances.set(unit.id, {
          sellableUnitId: unit.id,
          onHand: Math.max(0, unit.availableQty),
          reserved: 0,
          committed: 0,
          backordered: 0,
          incoming: unit.stockState === 'backorder' ? 12 : 0,
        });
        this.lowStockThresholds.set(unit.id, 5);
      }
    }
  }

  private seedPromotions(): void {
    const now = new Date();
    const startsAtIso = new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString();
    const endsAtIso = new Date(now.getTime() + 180 * 24 * 60 * 60 * 1000).toISOString();

    this.promotions.push(
      {
        id: 'promo-auto-sanctuary-5',
        name: 'Sanctuary Automatic Savings (5% above ₹2,000)',
        code: undefined,
        kind: 'percentage',
        value: 500, // 5%
        maxDiscountMinor: 50_000, // ₹500 cap
        minSubtotalMinor: 200_000, // ₹2,000
        startsAtIso,
        endsAtIso,
        active: true,
        priority: 20,
        perCustomerLimit: undefined,
        createdAt: now.toISOString(),
      },
      {
        id: 'promo-coupon-welcome10',
        name: 'Welcome Sacred Craft Coupon (10% off)',
        code: 'WELCOME10',
        kind: 'percentage',
        value: 1000, // 10%
        maxDiscountMinor: 40_000, // ₹400 cap
        minSubtotalMinor: 100_000, // ₹1,000
        startsAtIso,
        endsAtIso,
        active: true,
        priority: 10,
        perCustomerLimit: 1,
        createdAt: now.toISOString(),
      },
    );
  }

  private getBalanceOrThrow(sellableUnitId: string): StockBalance {
    this.syncBalancesFromCatalog();
    const bal = this.balances.get(sellableUnitId);
    if (!bal) {
      throw new CommerceServiceError(
        404,
        'NOT_FOUND',
        `Sellable unit '${sellableUnitId}' does not exist.`,
      );
    }
    return bal;
  }

  private getSkuForUnit(sellableUnitId: string): string {
    const unit = this.catalogStore.listAllSellableUnits().find((u) => u.id === sellableUnitId);
    return unit?.sku ?? sellableUnitId;
  }

  // ============================================================================
  // Inventory Ledger, Sorted Row-Lock Reservations & FIFO Backorders
  // ============================================================================

  public getInventoryOverview(now: Date = new Date()): {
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
  } {
    this.syncBalancesFromCatalog();
    this.expireStaleReservations(now);

    const todayIst = toIstParts(now.toISOString()).dateIso;
    const catalogUnits = this.catalogStore.listAllSellableUnits();
    const unitMap = new Map(catalogUnits.map((u) => [u.id, u]));

    const units: InventoryUnitOverview[] = catalogUnits.map((u) => {
      const bal = this.balances.get(u.id)!;
      const availableToSell = getAvailableToSell(bal);
      const threshold = this.lowStockThresholds.get(u.id) ?? 5;
      return {
        sellableUnitId: u.id,
        sku: u.sku,
        productId: u.productId,
        productTitle: u.productTitle,
        variantLabel: u.variantLabel,
        mrpMinor: u.mrpMinor,
        stockState:
          availableToSell > 0
            ? 'in_stock'
            : u.stockState === 'backorder'
              ? 'backorder'
              : 'out_of_stock',
        onHand: bal.onHand,
        reserved: bal.reserved,
        committed: bal.committed,
        availableToSell,
        backordered: bal.backordered,
        incoming: bal.incoming,
        lowStockThreshold: threshold,
        isLowStock: availableToSell <= threshold,
      };
    });

    const backorders: BackorderQueueRecord[] = this.backorders
      .slice()
      .sort((a, b) => Date.parse(a.confirmedAt) - Date.parse(b.confirmedAt))
      .map((b) => {
        const u = unitMap.get(b.sellableUnitId);
        const remainingNeededQty = Math.max(0, b.requestedQty - b.allocatedQty);
        const isOverdue = b.status === 'open' && remainingNeededQty > 0 && b.promisedRestockDateIst < todayIst;
        return {
          id: b.id,
          orderRef: b.orderRef,
          sellableUnitId: b.sellableUnitId,
          sku: u?.sku ?? b.sellableUnitId,
          productTitle: u ? `${u.productTitle} (${u.variantLabel})` : b.sellableUnitId,
          customerLabel: b.customerLabel,
          requestedQty: b.requestedQty,
          allocatedQty: b.allocatedQty,
          remainingNeededQty,
          promisedRestockDateIst: b.promisedRestockDateIst,
          status: b.status,
          isOverdue,
          delayNotifiedAt: b.delayNotifiedAt,
          confirmedAt: b.confirmedAt,
        };
      });

    const delayedBackorders = backorders.filter((b) => b.isOverdue);
    const activeReservations = Array.from(this.reservations.values()).filter(
      (r) => r.status === 'active',
    );

    return {
      units,
      activeReservations,
      backorders,
      delayedBackorders,
      recentLedger: this.ledger.slice(0, 40),
      summary: {
        totalOnHand: units.reduce((sum, u) => sum + u.onHand, 0),
        totalReserved: units.reduce((sum, u) => sum + u.reserved, 0),
        totalCommitted: units.reduce((sum, u) => sum + u.committed, 0),
        openBackorderCount: backorders.filter((b) => b.status === 'open').length,
        overdueBackorderCount: delayedBackorders.length,
        lowStockSkuCount: units.filter((u) => u.isLowStock).length,
      },
    };
  }

  public adjustStock(input: {
    sellableUnitId: string;
    deltaQty: number;
    reason: string;
    actorId: string;
    referenceId?: string;
  }): { balance: StockBalance; ledgerEntry: PersistedLedgerRecord } {
    const current = this.getBalanceOrThrow(input.sellableUnitId);
    try {
      const result = applyStockTransition(
        current,
        'OWNER_ADJUSTMENT',
        input.deltaQty,
        input.referenceId ?? `adj-${crypto.randomUUID().slice(0, 8)}`,
        input.reason.trim(),
      );
      this.balances.set(input.sellableUnitId, result.balance);
      const record: PersistedLedgerRecord = {
        ...result.ledgerEntry,
        id: crypto.randomUUID(),
        sku: this.getSkuForUnit(input.sellableUnitId),
        actorId: input.actorId,
        createdAt: new Date().toISOString(),
      };
      this.ledger.unshift(record);
      return { balance: result.balance, ledgerEntry: record };
    } catch (err) {
      throw new CommerceServiceError(
        409,
        'CONFLICT',
        err instanceof Error ? err.message : 'Stock adjustment rejected.',
      );
    }
  }

  public placeBackorder(input: {
    orderRef: string;
    sellableUnitId: string;
    customerLabel: string;
    requestedQty: number;
    promisedRestockDateIst: string;
    confirmedAtIso?: string;
    actorId?: string;
  }): BackorderQueueRecord {
    const current = this.getBalanceOrThrow(input.sellableUnitId);
    const result = applyStockTransition(
      current,
      'PLACE_BACKORDER',
      input.requestedQty,
      input.orderRef,
      `Prepaid backorder queued for ${input.orderRef}`,
    );
    this.balances.set(input.sellableUnitId, result.balance);
    this.ledger.unshift({
      ...result.ledgerEntry,
      id: crypto.randomUUID(),
      sku: this.getSkuForUnit(input.sellableUnitId),
      actorId: input.actorId ?? 'system',
      createdAt: new Date().toISOString(),
    });

    const row: InternalBackorder = {
      id: crypto.randomUUID(),
      orderRef: input.orderRef,
      sellableUnitId: input.sellableUnitId,
      customerLabel: input.customerLabel,
      requestedQty: input.requestedQty,
      allocatedQty: 0,
      promisedRestockDateIst: input.promisedRestockDateIst,
      status: 'open',
      delayNotifiedAt: null,
      confirmedAt: input.confirmedAtIso ?? new Date().toISOString(),
    };
    this.backorders.push(row);

    const todayIst = toIstParts(new Date().toISOString()).dateIso;
    const unit = this.catalogStore.listAllSellableUnits().find((u) => u.id === input.sellableUnitId);
    return {
      id: row.id,
      orderRef: row.orderRef,
      sellableUnitId: row.sellableUnitId,
      sku: unit?.sku ?? row.sellableUnitId,
      productTitle: unit ? `${unit.productTitle} (${unit.variantLabel})` : row.sellableUnitId,
      customerLabel: row.customerLabel,
      requestedQty: row.requestedQty,
      allocatedQty: row.allocatedQty,
      remainingNeededQty: row.requestedQty,
      promisedRestockDateIst: row.promisedRestockDateIst,
      status: row.status,
      isOverdue: row.promisedRestockDateIst < todayIst,
      delayNotifiedAt: null,
      confirmedAt: row.confirmedAt,
    };
  }

  /**
   * Receives physical artisan restock into a sellable_unit and strictly allocates
   * FIFO to oldest open backorders first (moving them into committed stock) before
   * making surplus units available for public sale.
   */
  public receiveRestockBatch(input: {
    sellableUnitId: string;
    receivedQty: number;
    reason: string;
    actorId: string;
    now?: Date;
  }): {
    balance: StockBalance;
    fifoSummary: FifoAllocationSummary;
    ledgerEntries: PersistedLedgerRecord[];
  } {
    const now = input.now ?? new Date();
    const todayIst = toIstParts(now.toISOString()).dateIso;
    const current = this.getBalanceOrThrow(input.sellableUnitId);
    const batchRef = `restock-${crypto.randomUUID().slice(0, 8)}`;

    const received = applyStockTransition(
      current,
      'RECEIVE_RESTOCK_BATCH',
      input.receivedQty,
      batchRef,
      input.reason.trim(),
    );
    let workingBalance = received.balance;

    const openForUnit = this.backorders.filter(
      (b) => b.sellableUnitId === input.sellableUnitId && b.status === 'open',
    );

    const fifoSummary = allocateIncomingStockFifo(
      input.receivedQty,
      openForUnit.map((b) => ({
        orderId: b.orderRef,
        sellableUnitId: b.sellableUnitId,
        requestedQty: b.requestedQty,
        alreadyAllocatedQty: b.allocatedQty,
        confirmedAtIso: b.confirmedAt,
        promisedRestockDateIst: b.promisedRestockDateIst,
      })),
      todayIst,
    );

    const createdEntries: PersistedLedgerRecord[] = [];
    const sku = this.getSkuForUnit(input.sellableUnitId);
    const receivedLedger: PersistedLedgerRecord = {
      ...received.ledgerEntry,
      id: crypto.randomUUID(),
      sku,
      actorId: input.actorId,
      createdAt: now.toISOString(),
    };
    this.ledger.unshift(receivedLedger);
    createdEntries.push(receivedLedger);

    // Apply FIFO allocations: reduce backordered, increase committed (held for those orders)
    if (fifoSummary.totalAllocatedToBackorders > 0) {
      const allocQty = fifoSummary.totalAllocatedToBackorders;
      workingBalance = {
        ...workingBalance,
        committed: workingBalance.committed + allocQty,
        backordered: Math.max(0, workingBalance.backordered - allocQty),
      };

      const fifoLedger: PersistedLedgerRecord = {
        id: crypto.randomUUID(),
        sellableUnitId: input.sellableUnitId,
        sku,
        kind: 'COMMIT_ORDER',
        deltaOnHand: 0,
        deltaReserved: 0,
        deltaCommitted: allocQty,
        deltaBackordered: -allocQty,
        deltaIncoming: 0,
        referenceId: batchRef,
        reason: `FIFO allocated ${allocQty} unit(s) to oldest open backorder(s)`,
        actorId: input.actorId,
        createdAt: now.toISOString(),
      };
      this.ledger.unshift(fifoLedger);
      createdEntries.push(fifoLedger);

      for (const decision of fifoSummary.decisions) {
        if (decision.newlyAllocatedQty <= 0) continue;
        const row = openForUnit.find((b) => b.orderRef === decision.orderId);
        if (!row) continue;
        row.allocatedQty += decision.newlyAllocatedQty;
        if (decision.fullyAllocated) {
          row.status = 'allocated';
        }
      }
    }

    this.balances.set(input.sellableUnitId, workingBalance);

    return {
      balance: workingBalance,
      fifoSummary,
      ledgerEntries: createdEntries,
    };
  }

  public recordBackorderDelayNotice(backorderId: string, now: Date = new Date()): BackorderQueueRecord {
    const row = this.backorders.find((b) => b.id === backorderId);
    if (!row) {
      throw new CommerceServiceError(404, 'NOT_FOUND', 'Backorder entry not found.');
    }
    row.delayNotifiedAt = now.toISOString();
    const todayIst = toIstParts(now.toISOString()).dateIso;
    const unit = this.catalogStore.listAllSellableUnits().find((u) => u.id === row.sellableUnitId);
    const remainingNeededQty = Math.max(0, row.requestedQty - row.allocatedQty);
    return {
      id: row.id,
      orderRef: row.orderRef,
      sellableUnitId: row.sellableUnitId,
      sku: unit?.sku ?? row.sellableUnitId,
      productTitle: unit ? `${unit.productTitle} (${unit.variantLabel})` : row.sellableUnitId,
      customerLabel: row.customerLabel,
      requestedQty: row.requestedQty,
      allocatedQty: row.allocatedQty,
      remainingNeededQty,
      promisedRestockDateIst: row.promisedRestockDateIst,
      status: row.status,
      isOverdue: row.status === 'open' && remainingNeededQty > 0 && row.promisedRestockDateIst < todayIst,
      delayNotifiedAt: row.delayNotifiedAt,
      confirmedAt: row.confirmedAt,
    };
  }

  /**
   * Atomically expands single items + bundles, sorts sellableUnitIds strictly ascending
   * (deadlock prevention), validates availability across every unit, and creates a
   * 15-minute TTL reservation with rollback-on-failure semantics.
   */
  public createCheckoutReservation(input: {
    cartId: string;
    items: readonly CartReservationItem[];
    ttlMinutes?: number;
    actorId?: string;
    now?: Date;
  }): ReservationRecord {
    const now = input.now ?? new Date();
    this.syncBalancesFromCatalog();
    this.expireStaleReservations(now);

    if (input.items.length === 0) {
      throw new CommerceServiceError(400, 'VALIDATION_ERROR', 'Cannot reserve an empty cart.');
    }

    const sortedDemands = expandAndSortLockUnits(input.items);

    // Pre-check all units in sorted order so partial reservation can never occur
    const stagedTransitions: Array<{
      unitId: string;
      nextBalance: StockBalance;
      ledgerEntry: InventoryLedgerEntry;
      quantity: number;
    }> = [];

    const reservationId = crypto.randomUUID();
    for (const demand of sortedDemands) {
      const bal = this.getBalanceOrThrow(demand.sellableUnitId);
      try {
        const res = applyStockTransition(
          bal,
          'RESERVE_CHECKOUT',
          demand.totalQuantity,
          reservationId,
          `Checkout 15-min reservation for cart ${input.cartId}`,
        );
        stagedTransitions.push({
          unitId: demand.sellableUnitId,
          nextBalance: res.balance,
          ledgerEntry: res.ledgerEntry,
          quantity: demand.totalQuantity,
        });
      } catch (err) {
        throw new CommerceServiceError(
          409,
          'ITEM_UNAVAILABLE',
          err instanceof Error ? err.message : 'Insufficient available stock.',
          { sellableUnitId: demand.sellableUnitId, requestedQty: demand.totalQuantity },
        );
      }
    }

    // Commit staged atomic updates
    const createdAt = now.toISOString();
    const ttlMs = (input.ttlMinutes ?? 15) * 60 * 1000;
    const expiresAt = new Date(now.getTime() + ttlMs).toISOString();

    for (const item of stagedTransitions) {
      this.balances.set(item.unitId, item.nextBalance);
      this.ledger.unshift({
        ...item.ledgerEntry,
        id: crypto.randomUUID(),
        sku: this.getSkuForUnit(item.unitId),
        actorId: input.actorId ?? 'system',
        createdAt,
      });
    }

    const record: ReservationRecord = {
      id: reservationId,
      cartId: input.cartId,
      status: 'active',
      units: stagedTransitions.map((s) => ({
        sellableUnitId: s.unitId,
        sku: this.getSkuForUnit(s.unitId),
        quantity: s.quantity,
      })),
      expiresAt,
      createdAt,
    };
    this.reservations.set(reservationId, record);
    return record;
  }

  public releaseReservation(
    reservationId: string,
    reason = 'Reservation released',
    status: 'released' | 'expired' = 'released',
    now: Date = new Date(),
  ): ReservationRecord {
    const rec = this.reservations.get(reservationId);
    if (!rec) {
      throw new CommerceServiceError(404, 'NOT_FOUND', 'Reservation not found.');
    }
    if (rec.status !== 'active') {
      return rec;
    }

    for (const unit of rec.units) {
      const bal = this.getBalanceOrThrow(unit.sellableUnitId);
      const released = applyStockTransition(
        bal,
        'RELEASE_RESERVATION',
        unit.quantity,
        rec.id,
        reason,
      );
      this.balances.set(unit.sellableUnitId, released.balance);
      this.ledger.unshift({
        ...released.ledgerEntry,
        id: crypto.randomUUID(),
        sku: unit.sku,
        actorId: 'system',
        createdAt: now.toISOString(),
      });
    }

    rec.status = status;
    return rec;
  }

  public commitReservation(reservationId: string, orderRef: string, now: Date = new Date()): ReservationRecord {
    const rec = this.reservations.get(reservationId);
    if (!rec) {
      throw new CommerceServiceError(404, 'NOT_FOUND', 'Reservation not found.');
    }
    if (rec.status !== 'active') {
      throw new CommerceServiceError(
        409,
        'CONFLICT',
        `Reservation is '${rec.status}' and cannot be committed.`,
      );
    }
    if (Date.parse(rec.expiresAt) < now.getTime()) {
      this.releaseReservation(rec.id, 'Reservation expired before commit', 'expired', now);
      throw new CommerceServiceError(409, 'QUOTE_EXPIRED', 'Checkout reservation has expired.');
    }

    for (const unit of rec.units) {
      const bal = this.getBalanceOrThrow(unit.sellableUnitId);
      const committed = applyStockTransition(
        bal,
        'COMMIT_ORDER',
        unit.quantity,
        orderRef,
        `Order ${orderRef} committed`,
      );
      this.balances.set(unit.sellableUnitId, committed.balance);
      this.ledger.unshift({
        ...committed.ledgerEntry,
        id: crypto.randomUUID(),
        sku: unit.sku,
        actorId: 'system',
        createdAt: now.toISOString(),
      });
    }

    rec.status = 'committed';
    return rec;
  }

  public expireStaleReservations(now: Date = new Date()): number {
    const nowMs = now.getTime();
    let expiredCount = 0;
    for (const rec of this.reservations.values()) {
      if (rec.status === 'active' && Date.parse(rec.expiresAt) <= nowMs) {
        this.releaseReservation(rec.id, '15-minute checkout reservation expired', 'expired', now);
        expiredCount += 1;
      }
    }
    return expiredCount;
  }

  // ============================================================================
  // Persistent Cart + SHA-256 Guest Merge + Live One-Best-Offer Pricing
  // ============================================================================

  private findOrCreateInternalCart(identity: {
    userId?: string;
    guestToken?: string;
  }): { cart: InternalCart; issuedGuestToken?: string } {
    if (identity.userId) {
      const existingUserCart = Array.from(this.carts.values()).find(
        (c) => c.userId === identity.userId && c.status === 'active',
      );
      if (existingUserCart) {
        return { cart: existingUserCart };
      }
      const nowIso = new Date().toISOString();
      const created: InternalCart = {
        id: crypto.randomUUID(),
        userId: identity.userId,
        guestTokenHash: null,
        appliedCouponCode: null,
        status: 'active',
        mergedIntoCartId: null,
        items: [],
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      this.carts.set(created.id, created);
      return { cart: created };
    }

    const rawToken = identity.guestToken?.trim();
    if (rawToken) {
      const hash = sha256Hex(rawToken);
      const existingGuest = Array.from(this.carts.values()).find(
        (c) => c.guestTokenHash === hash && c.status === 'active',
      );
      if (existingGuest) {
        return { cart: existingGuest };
      }
    }

    const newGuestToken = generateOpaqueGuestToken();
    const nowIso = new Date().toISOString();
    const created: InternalCart = {
      id: crypto.randomUUID(),
      userId: null,
      guestTokenHash: sha256Hex(newGuestToken),
      appliedCouponCode: null,
      status: 'active',
      mergedIntoCartId: null,
      items: [],
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    this.carts.set(created.id, created);
    return { cart: created, issuedGuestToken: newGuestToken };
  }

  private getCustomerRedemptionMap(userId: string | null): Record<string, number> {
    if (!userId) return {};
    const counts: Record<string, number> = {};
    for (const r of this.redemptions) {
      if (r.userId === userId) {
        counts[r.promotionId] = (counts[r.promotionId] ?? 0) + 1;
      }
    }
    return counts;
  }

  private buildCartDto(
    cart: InternalCart,
    issuedGuestToken?: string,
    now: Date = new Date(),
  ): CartSummaryDto {
    this.syncBalancesFromCatalog();
    const publicProducts = this.catalogStore.searchPublicProducts();
    const publicBundles = this.catalogStore.listPublicBundles();
    const lines: CartLineDto[] = [];

    for (const item of cart.items) {
      if (item.itemType === 'variant' && item.variantId) {
        const product = publicProducts.find((p) =>
          p.variants.some((v) => v.id === item.variantId),
        );
        const variant = product?.variants.find((v) => v.id === item.variantId);
        if (!product || !variant) continue;

        const bal = this.balances.get(variant.sellableUnitId);
        const availableToSell = bal ? getAvailableToSell(bal) : variant.availableQty;
        const stockState: 'in_stock' | 'backorder' | 'out_of_stock' =
          availableToSell > 0
            ? 'in_stock'
            : variant.stockState === 'backorder'
              ? 'backorder'
              : 'out_of_stock';

        lines.push({
          id: item.id,
          itemType: 'variant',
          productId: product.id,
          productSlug: product.slug,
          title: product.title,
          categorySlug: product.categorySlug,
          categoryName: product.categoryName,
          variantId: variant.id,
          variantLabel: variant.label,
          sellableUnitId: variant.sellableUnitId,
          sku: variant.sku,
          imageKey: product.imageKey,
          imageUrl: product.imageUrl,
          unitPriceMinor: variant.mrpMinor,
          lineTotalMinor: variant.mrpMinor * item.quantity,
          quantity: item.quantity,
          stockState,
          availableToSell,
        });
      } else if (item.itemType === 'bundle' && item.bundleId) {
        const bundle = publicBundles.find((b) => b.id === item.bundleId);
        if (!bundle) continue;

        // Bundle availability is bottlenecked by the tightest component sellable_unit
        let minSets = Number.POSITIVE_INFINITY;
        for (const comp of bundle.components) {
          const bal = this.balances.get(comp.sellableUnitId);
          const avail = bal ? getAvailableToSell(bal) : 0;
          minSets = Math.min(minSets, Math.floor(avail / comp.quantity));
        }
        const availableSets = Number.isFinite(minSets) ? Math.max(0, minSets) : 0;

        lines.push({
          id: item.id,
          itemType: 'bundle',
          productId: bundle.id,
          productSlug: bundle.slug,
          title: bundle.title,
          categorySlug: 'puja-bundles',
          categoryName: bundle.bundleType === 'fixed' ? 'Fixed Ritual Set' : 'Custom Puja Kit',
          bundleId: bundle.id,
          variantLabel: `${bundle.components.length} curated items`,
          sku: `BNDL-${bundle.slug.slice(0, 12).toUpperCase()}`,
          imageKey: bundle.imageKey,
          imageUrl: null,
          unitPriceMinor: bundle.priceMinor,
          lineTotalMinor: bundle.priceMinor * item.quantity,
          quantity: item.quantity,
          stockState: availableSets > 0 ? 'in_stock' : 'backorder',
          availableToSell: availableSets,
        });
      }
    }

    const pricedItems: PricedCartItem[] = lines.map((line) => ({
      categorySlug: line.categorySlug,
      lineTotalMinor: line.lineTotalMinor,
    }));

    const promoResult = evaluateBestPromotion({
      items: pricedItems,
      rules: this.promotions,
      nowIso: now.toISOString(),
      enteredCouponCode: cart.appliedCouponCode ?? undefined,
      customerRedemptions: this.getCustomerRedemptionMap(cart.userId),
    });

    const containsBackorder = lines.some((l) => l.stockState === 'backorder');

    const shippingEval = evaluateShippingAndCod({
      postDiscountSubtotalMinor: promoResult.postDiscountSubtotalMinor,
      freeShippingThresholdMinor: DEFAULT_FREE_SHIPPING_THRESHOLD_MINOR,
      flatShippingFeeMinor: DEFAULT_FLAT_SHIPPING_FEE_MINOR,
      codEnabled: true,
      codFeeMinor: 4_900,
      pinCodServiceable: true,
      isGiftOrder: false,
      containsBackorder,
      allowCodOnBackorders: false,
      customerRtoCount: 0,
      rtoCodSuppressionThreshold: 2,
      requestedPaymentMethod: 'prepaid',
    });

    return {
      id: cart.id,
      ownerType: cart.userId ? 'customer' : 'guest',
      guestToken: issuedGuestToken,
      items: lines,
      itemCount: lines.reduce((sum, l) => sum + l.quantity, 0),
      appliedCouponCode: cart.appliedCouponCode,
      pricing: {
        merchandiseSubtotalMinor: promoResult.merchandiseSubtotalMinor,
        appliedOffer: promoResult.appliedOffer,
        postDiscountSubtotalMinor: promoResult.postDiscountSubtotalMinor,
        couponRejectionReason: promoResult.couponRejectionReason,
        shippingFeeMinor: shippingEval.shippingFeeMinor,
        freeShippingThresholdMinor: DEFAULT_FREE_SHIPPING_THRESHOLD_MINOR,
        qualifiesForFreeShipping: shippingEval.qualifiesForFreeShipping,
        amountNeededForFreeShippingMinor: shippingEval.amountNeededForFreeShippingMinor,
        estimatedTotalMinor: promoResult.postDiscountSubtotalMinor + shippingEval.shippingFeeMinor,
      },
      containsBackorder,
      updatedAt: cart.updatedAt,
    };
  }

  public getCart(identity: { userId?: string; guestToken?: string }, now: Date = new Date()): CartSummaryDto {
    const { cart, issuedGuestToken } = this.findOrCreateInternalCart(identity);
    return this.buildCartDto(cart, issuedGuestToken, now);
  }

  public addCartItem(
    identity: { userId?: string; guestToken?: string },
    input: {
      itemType: 'variant' | 'bundle';
      variantId?: string;
      sku?: string;
      bundleId?: string;
      quantity: number;
    },
    now: Date = new Date(),
  ): CartSummaryDto {
    const { cart, issuedGuestToken } = this.findOrCreateInternalCart(identity);

    if (input.itemType === 'variant') {
      const publicProducts = this.catalogStore.searchPublicProducts();
      let matchedVariantId = input.variantId;
      if (!matchedVariantId && input.sku) {
        for (const p of publicProducts) {
          const found = p.variants.find((v) => v.sku === input.sku);
          if (found) {
            matchedVariantId = found.id;
            break;
          }
        }
      } else if (matchedVariantId) {
        const exists = publicProducts.some((p) =>
          p.variants.some((v) => v.id === matchedVariantId),
        );
        if (!exists && input.sku) {
          for (const p of publicProducts) {
            const found = p.variants.find((v) => v.sku === input.sku);
            if (found) {
              matchedVariantId = found.id;
              break;
            }
          }
        }
      }

      const validProduct = publicProducts.find((p) =>
        p.variants.some((v) => v.id === matchedVariantId),
      );
      if (!validProduct || !matchedVariantId) {
        throw new CommerceServiceError(
          404,
          'ITEM_UNAVAILABLE',
          'Selected product variant is unavailable or in draft.',
        );
      }

      const existing = cart.items.find(
        (i) => i.itemType === 'variant' && i.variantId === matchedVariantId,
      );
      if (existing) {
        existing.quantity = Math.min(MAX_QTY_PER_LINE, existing.quantity + input.quantity);
      } else {
        cart.items.push({
          id: crypto.randomUUID(),
          itemType: 'variant',
          variantId: matchedVariantId,
          quantity: Math.min(MAX_QTY_PER_LINE, input.quantity),
        });
      }
    } else {
      const bundle = this.catalogStore
        .listPublicBundles()
        .find((b) => b.id === input.bundleId);
      if (!bundle) {
        throw new CommerceServiceError(
          404,
          'ITEM_UNAVAILABLE',
          'Selected ritual bundle is unavailable or in draft.',
        );
      }

      const existing = cart.items.find(
        (i) => i.itemType === 'bundle' && i.bundleId === bundle.id,
      );
      if (existing) {
        existing.quantity = Math.min(MAX_QTY_PER_LINE, existing.quantity + input.quantity);
      } else {
        cart.items.push({
          id: crypto.randomUUID(),
          itemType: 'bundle',
          bundleId: bundle.id,
          quantity: Math.min(MAX_QTY_PER_LINE, input.quantity),
        });
      }
    }

    cart.updatedAt = now.toISOString();
    return this.buildCartDto(cart, issuedGuestToken, now);
  }

  public updateCartItemQuantity(
    identity: { userId?: string; guestToken?: string },
    itemId: string,
    quantity: number,
    now: Date = new Date(),
  ): CartSummaryDto {
    const { cart, issuedGuestToken } = this.findOrCreateInternalCart(identity);
    const idx = cart.items.findIndex((i) => i.id === itemId);
    if (idx === -1) {
      throw new CommerceServiceError(404, 'NOT_FOUND', 'Cart item not found.');
    }
    if (quantity <= 0) {
      cart.items.splice(idx, 1);
    } else {
      cart.items[idx].quantity = Math.min(MAX_QTY_PER_LINE, quantity);
    }
    cart.updatedAt = now.toISOString();
    return this.buildCartDto(cart, issuedGuestToken, now);
  }

  public removeCartItem(
    identity: { userId?: string; guestToken?: string },
    itemId: string,
    now: Date = new Date(),
  ): CartSummaryDto {
    return this.updateCartItemQuantity(identity, itemId, 0, now);
  }

  public applyCoupon(
    identity: { userId?: string; guestToken?: string },
    couponCode: string | null,
    now: Date = new Date(),
  ): CartSummaryDto {
    const { cart, issuedGuestToken } = this.findOrCreateInternalCart(identity);
    const normalized = couponCode?.trim().toUpperCase() || null;
    cart.appliedCouponCode = normalized;
    cart.updatedAt = now.toISOString();
    return this.buildCartDto(cart, issuedGuestToken, now);
  }

  /**
   * Merges an active guest cart (looked up via SHA-256 hash of guestToken) into the
   * authenticated customer's persistent cart and marks the guest cart `merged` so it
   * can never be replayed.
   */
  public mergeGuestCartIntoUser(input: {
    guestToken: string;
    userId: string;
    now?: Date;
  }): { cart: CartSummaryDto; mergedItemCount: number } {
    const now = input.now ?? new Date();
    const { cart: userCart } = this.findOrCreateInternalCart({ userId: input.userId });

    const hash = sha256Hex(input.guestToken.trim());
    const guestCart = Array.from(this.carts.values()).find(
      (c) => c.guestTokenHash === hash && c.status === 'active',
    );

    if (!guestCart) {
      return { cart: this.buildCartDto(userCart, undefined, now), mergedItemCount: 0 };
    }

    let mergedItemCount = 0;
    for (const gItem of guestCart.items) {
      const match = userCart.items.find(
        (u) =>
          u.itemType === gItem.itemType &&
          u.variantId === gItem.variantId &&
          u.bundleId === gItem.bundleId,
      );
      if (match) {
        match.quantity = Math.min(MAX_QTY_PER_LINE, match.quantity + gItem.quantity);
      } else {
        userCart.items.push({
          id: crypto.randomUUID(),
          itemType: gItem.itemType,
          variantId: gItem.variantId,
          bundleId: gItem.bundleId,
          quantity: gItem.quantity,
        });
      }
      mergedItemCount += gItem.quantity;
    }

    if (!userCart.appliedCouponCode && guestCart.appliedCouponCode) {
      userCart.appliedCouponCode = guestCart.appliedCouponCode;
    }

    guestCart.status = 'merged';
    guestCart.mergedIntoCartId = userCart.id;
    guestCart.items = [];
    guestCart.updatedAt = now.toISOString();
    userCart.updatedAt = now.toISOString();

    return {
      cart: this.buildCartDto(userCart, undefined, now),
      mergedItemCount,
    };
  }

  public reserveCartForCheckout(
    identity: { userId?: string; guestToken?: string },
    now: Date = new Date(),
  ): ReservationRecord {
    const { cart } = this.findOrCreateInternalCart(identity);
    const publicProducts = this.catalogStore.searchPublicProducts();
    const publicBundles = this.catalogStore.listPublicBundles();

    const reservationItems: CartReservationItem[] = [];
    for (const item of cart.items) {
      if (item.itemType === 'variant' && item.variantId) {
        const variant = publicProducts
          .flatMap((p) => p.variants)
          .find((v) => v.id === item.variantId);
        if (!variant) continue;
        reservationItems.push({
          sellableUnitId: variant.sellableUnitId,
          quantity: item.quantity,
        });
      } else if (item.itemType === 'bundle' && item.bundleId) {
        const bundle = publicBundles.find((b) => b.id === item.bundleId);
        if (!bundle) continue;
        reservationItems.push({
          bundleComponents: bundle.components.map((c) => ({
            sellableUnitId: c.sellableUnitId,
            qtyPerBundle: c.quantity,
          })),
          quantity: item.quantity,
        });
      }
    }

    return this.createCheckoutReservation({
      cartId: cart.id,
      items: reservationItems,
      ttlMinutes: 15,
      actorId: identity.userId ?? 'guest',
      now,
    });
  }

  // ============================================================================
  // Ownership-Scoped Wishlist & Buy Again
  // ============================================================================

  public listWishlist(userId: string): WishlistItemDto[] {
    const publicProducts = this.catalogStore.searchPublicProducts();
    const rows = this.wishlist.filter((w) => w.userId === userId);
    const result: WishlistItemDto[] = [];

    for (const row of rows) {
      const product = publicProducts.find((p) => p.id === row.productId);
      if (!product || product.variants.length === 0) continue;
      const primary = product.variants[0];
      result.push({
        id: row.id,
        productId: product.id,
        slug: product.slug,
        title: product.title,
        categoryName: product.categoryName,
        imageKey: product.imageKey,
        imageUrl: product.imageUrl,
        mrpMinor: primary.mrpMinor,
        primaryVariantId: primary.id,
        primarySku: primary.sku,
        primaryVariantLabel: primary.label,
        stockState: primary.stockState,
        savedAt: row.createdAt,
      });
    }
    return result;
  }

  public toggleWishlist(
    userId: string,
    productIdOrSlug: string,
  ): { saved: boolean; items: WishlistItemDto[] } {
    const product = this.catalogStore
      .searchPublicProducts()
      .find((p) => p.id === productIdOrSlug || p.slug === productIdOrSlug);
    if (!product) {
      throw new CommerceServiceError(
        404,
        'NOT_FOUND',
        'Only active public products can be saved to your wishlist.',
      );
    }

    const existingIdx = this.wishlist.findIndex(
      (w) => w.userId === userId && w.productId === product.id,
    );
    if (existingIdx >= 0) {
      this.wishlist.splice(existingIdx, 1);
      return { saved: false, items: this.listWishlist(userId) };
    }

    this.wishlist.unshift({
      id: crypto.randomUUID(),
      userId,
      productId: product.id,
      createdAt: new Date().toISOString(),
    });
    return { saved: true, items: this.listWishlist(userId) };
  }

  public removeWishlistItem(userId: string, productId: string): WishlistItemDto[] {
    const idx = this.wishlist.findIndex(
      (w) => w.userId === userId && (w.productId === productId || w.id === productId),
    );
    if (idx === -1) {
      throw new CommerceServiceError(404, 'NOT_FOUND', 'Wishlist item not found.');
    }
    this.wishlist.splice(idx, 1);
    return this.listWishlist(userId);
  }

  public recordCustomerPurchase(input: {
    userId: string;
    variantId: string;
    quantity: number;
    purchasedAt?: string;
  }): void {
    this.purchaseHistory.push({
      userId: input.userId,
      variantId: input.variantId,
      quantity: input.quantity,
      purchasedAt: input.purchasedAt ?? new Date().toISOString(),
    });
  }

  public listBuyAgain(userId: string): BuyAgainItemDto[] {
    const rows = this.purchaseHistory.filter((p) => p.userId === userId);
    if (rows.length === 0) return [];

    const grouped = new Map<string, { lastPurchasedAt: string; count: number }>();
    for (const row of rows) {
      const existing = grouped.get(row.variantId);
      if (!existing) {
        grouped.set(row.variantId, { lastPurchasedAt: row.purchasedAt, count: row.quantity });
      } else {
        existing.count += row.quantity;
        if (row.purchasedAt > existing.lastPurchasedAt) {
          existing.lastPurchasedAt = row.purchasedAt;
        }
      }
    }

    const publicProducts = this.catalogStore.searchPublicProducts();
    const result: BuyAgainItemDto[] = [];
    for (const [variantId, meta] of grouped.entries()) {
      const product = publicProducts.find((p) => p.variants.some((v) => v.id === variantId));
      const variant = product?.variants.find((v) => v.id === variantId);
      if (!product || !variant) continue;
      result.push({
        productId: product.id,
        slug: product.slug,
        title: product.title,
        categoryName: product.categoryName,
        variantId: variant.id,
        variantLabel: variant.label,
        sku: variant.sku,
        imageKey: product.imageKey,
        imageUrl: product.imageUrl,
        currentMrpMinor: variant.mrpMinor,
        lastPurchasedAt: meta.lastPurchasedAt,
        timesPurchased: meta.count,
        stockState: variant.stockState,
      });
    }

    return result.sort((a, b) => b.lastPurchasedAt.localeCompare(a.lastPurchasedAt));
  }

  // ============================================================================
  // Promotions Persistence & Owner Admin Controls
  // ============================================================================

  public listPromotions(): AdminPromotionDto[] {
    return this.promotions
      .slice()
      .sort((a, b) => a.priority - b.priority)
      .map((p) => ({
        ...p,
        redemptionCount: this.redemptions.filter((r) => r.promotionId === p.id).length,
      }));
  }

  public createPromotion(input: {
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
  }): AdminPromotionDto {
    const normalizedCode = input.code?.trim().toUpperCase() || undefined;
    if (
      normalizedCode &&
      this.promotions.some((p) => p.code?.toUpperCase() === normalizedCode)
    ) {
      throw new CommerceServiceError(
        409,
        'CONFLICT',
        `Coupon code '${normalizedCode}' already exists.`,
      );
    }

    if (Date.parse(input.endsAtIso) <= Date.parse(input.startsAtIso)) {
      throw new CommerceServiceError(
        400,
        'VALIDATION_ERROR',
        'Promotion end date must be after start date.',
      );
    }

    if (input.kind === 'percentage' && (input.value <= 0 || input.value > 9000)) {
      throw new CommerceServiceError(
        400,
        'VALIDATION_ERROR',
        'Percentage discount must be between 1 bps (0.01%) and 9000 bps (90%).',
      );
    }

    const created = {
      id: `promo-${crypto.randomUUID().slice(0, 8)}`,
      name: input.name.trim(),
      code: normalizedCode,
      kind: input.kind,
      value: input.value,
      maxDiscountMinor: input.maxDiscountMinor ?? undefined,
      minSubtotalMinor: input.minSubtotalMinor,
      startsAtIso: input.startsAtIso,
      endsAtIso: input.endsAtIso,
      active: input.active,
      priority: input.priority,
      eligibleCategorySlugs:
        input.eligibleCategorySlugs && input.eligibleCategorySlugs.length > 0
          ? input.eligibleCategorySlugs
          : undefined,
      perCustomerLimit: input.perCustomerLimit ?? undefined,
      createdAt: new Date().toISOString(),
    };

    this.promotions.push(created);
    return { ...created, redemptionCount: 0 };
  }

  public togglePromotionActive(promotionId: string, active: boolean): AdminPromotionDto {
    const promo = this.promotions.find((p) => p.id === promotionId);
    if (!promo) {
      throw new CommerceServiceError(404, 'NOT_FOUND', 'Promotion not found.');
    }
    promo.active = active;
    return {
      ...promo,
      redemptionCount: this.redemptions.filter((r) => r.promotionId === promo.id).length,
    };
  }

  public recordPromotionRedemption(input: {
    promotionId: string;
    userId: string;
    orderRef: string;
    discountMinor: number;
  }): void {
    this.redemptions.push({
      ...input,
      redeemedAt: new Date().toISOString(),
    });
  }

  public clearCartAfterOrder(
    identity: { userId?: string; guestToken?: string },
    now: Date = new Date(),
  ): void {
    const { cart } = this.findOrCreateInternalCart(identity);
    cart.items = [];
    cart.appliedCouponCode = null;
    cart.updatedAt = now.toISOString();
  }

  /**
   * Restocks QC-passed RTO parcel units back into sellable onHand inventory
   * via the immutable double-entry inventory ledger.
   */
  public restockFromRtoQc(input: {
    sellableUnitId: string;
    quantity: number;
    orderNumber: string;
    actorId: string;
    qcNotes?: string;
    now?: Date;
  }): PersistedLedgerRecord {
    const now = input.now ?? new Date();
    const bal = this.getBalanceOrThrow(input.sellableUnitId);
    const result = applyStockTransition(
      bal,
      'RTO_RESTOCK_QC_PASSED',
      input.quantity,
      input.orderNumber,
      input.qcNotes?.trim() || `RTO QC passed restock for ${input.orderNumber}`,
    );
    this.balances.set(input.sellableUnitId, result.balance);
    const entry: PersistedLedgerRecord = {
      ...result.ledgerEntry,
      id: crypto.randomUUID(),
      sku: this.getSkuForUnit(input.sellableUnitId),
      actorId: input.actorId,
      createdAt: now.toISOString(),
    };
    this.ledger.unshift(entry);
    return entry;
  }

  /** Test helper to inspect hashed guest storage guarantee (never stores raw token). */
  public debugInspectCartHashes(): Array<{ id: string; guestTokenHash: string | null; status: string }> {
    return Array.from(this.carts.values()).map((c) => ({
      id: c.id,
      guestTokenHash: c.guestTokenHash,
      status: c.status,
    }));
  }
}
