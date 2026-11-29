/**
 * Pure Double-Entry Inventory Ledger, Bundle Expander, Sorted Lock Planner,
 * and FIFO Backorder Allocator (Blueprint v3.3 Stage 5 & 7).
 *
 * All transitions are immutable and return both the updated StockBalance and an
 * auditable InventoryLedgerEntry ready to persist inside a Postgres ACID transaction.
 */

export interface StockBalance {
  sellableUnitId: string;
  onHand: number;
  reserved: number;
  committed: number;
  backordered: number;
  incoming: number;
}

export type InventoryTransitionKind =
  | 'RESERVE_CHECKOUT'
  | 'RELEASE_RESERVATION'
  | 'COMMIT_ORDER'
  | 'DISPATCH_SHIPPED'
  | 'RTO_RESTOCK_QC_PASSED'
  | 'RTO_DAMAGED_WRITEOFF'
  | 'PLACE_BACKORDER'
  | 'RECEIVE_RESTOCK_BATCH'
  | 'OWNER_ADJUSTMENT';

export interface InventoryLedgerEntry {
  sellableUnitId: string;
  kind: InventoryTransitionKind;
  deltaOnHand: number;
  deltaReserved: number;
  deltaCommitted: number;
  deltaBackordered: number;
  deltaIncoming: number;
  referenceId: string;
  reason: string;
}

export interface StockTransitionResult {
  balance: StockBalance;
  ledgerEntry: InventoryLedgerEntry;
}

export function getAvailableToSell(balance: StockBalance): number {
  return Math.max(0, balance.onHand - balance.reserved - balance.committed);
}

function assertPositiveInteger(qty: number, label: string): void {
  if (!Number.isInteger(qty) || qty <= 0) {
    throw new RangeError(`${label} must be a positive integer (received ${qty})`);
  }
}

export function applyStockTransition(
  current: StockBalance,
  kind: InventoryTransitionKind,
  quantity: number,
  referenceId: string,
  reason: string,
): StockTransitionResult {
  if (kind !== 'OWNER_ADJUSTMENT') {
    assertPositiveInteger(quantity, 'quantity');
  } else if (!Number.isInteger(quantity) || quantity === 0) {
    throw new RangeError('OWNER_ADJUSTMENT quantity must be a non-zero integer');
  }

  let deltaOnHand = 0;
  let deltaReserved = 0;
  let deltaCommitted = 0;
  let deltaBackordered = 0;
  let deltaIncoming = 0;

  switch (kind) {
    case 'RESERVE_CHECKOUT': {
      const available = getAvailableToSell(current);
      if (available < quantity) {
        throw new Error(
          `INSUFFICIENT_STOCK: ${current.sellableUnitId} has ${available} available, requested ${quantity}`,
        );
      }
      deltaReserved = quantity;
      break;
    }

    case 'RELEASE_RESERVATION': {
      if (current.reserved < quantity) {
        throw new Error(
          `INVALID_RELEASE: ${current.sellableUnitId} has ${current.reserved} reserved, cannot release ${quantity}`,
        );
      }
      deltaReserved = -quantity;
      break;
    }

    case 'COMMIT_ORDER': {
      if (current.reserved < quantity) {
        throw new Error(
          `INVALID_COMMIT: ${current.sellableUnitId} has ${current.reserved} reserved, cannot commit ${quantity}`,
        );
      }
      deltaReserved = -quantity;
      deltaCommitted = quantity;
      break;
    }

    case 'DISPATCH_SHIPPED': {
      if (current.committed < quantity || current.onHand < quantity) {
        throw new Error(
          `INVALID_DISPATCH: ${current.sellableUnitId} cannot dispatch ${quantity} (committed=${current.committed}, onHand=${current.onHand})`,
        );
      }
      deltaCommitted = -quantity;
      deltaOnHand = -quantity;
      break;
    }

    case 'RTO_RESTOCK_QC_PASSED': {
      deltaOnHand = quantity;
      break;
    }

    case 'RTO_DAMAGED_WRITEOFF': {
      // Damaged RTO items are audited in the ledger but NEVER re-enter sellable on_hand stock
      break;
    }

    case 'PLACE_BACKORDER': {
      deltaBackordered = quantity;
      break;
    }

    case 'RECEIVE_RESTOCK_BATCH': {
      deltaOnHand = quantity;
      deltaIncoming = -Math.min(current.incoming, quantity);
      break;
    }

    case 'OWNER_ADJUSTMENT': {
      const nextOnHand = current.onHand + quantity;
      if (nextOnHand < current.reserved + current.committed) {
        throw new Error(
          `INVALID_ADJUSTMENT: onHand (${nextOnHand}) cannot drop below reserved + committed (${current.reserved + current.committed})`,
        );
      }
      deltaOnHand = quantity;
      break;
    }
  }

  const nextBalance: StockBalance = {
    sellableUnitId: current.sellableUnitId,
    onHand: current.onHand + deltaOnHand,
    reserved: current.reserved + deltaReserved,
    committed: current.committed + deltaCommitted,
    backordered: current.backordered + deltaBackordered,
    incoming: current.incoming + deltaIncoming,
  };

  return {
    balance: nextBalance,
    ledgerEntry: {
      sellableUnitId: current.sellableUnitId,
      kind,
      deltaOnHand,
      deltaReserved,
      deltaCommitted,
      deltaBackordered,
      deltaIncoming,
      referenceId,
      reason,
    },
  };
}

export interface CartReservationItem {
  /** Standalone item sellableUnitId, or undefined if this item is a bundle */
  sellableUnitId?: string;
  /** Component expansion for fixed or custom bundles */
  bundleComponents?: ReadonlyArray<{ sellableUnitId: string; qtyPerBundle: number }>;
  quantity: number;
}

export interface SortedLockDemand {
  sellableUnitId: string;
  totalQuantity: number;
}

/**
 * Expands all standalone items and bundle components into merged physical
 * sellable_unit demands sorted strictly ascending by sellableUnitId to prevent
 * PostgreSQL row-lock deadlocks across concurrent checkouts.
 */
export function expandAndSortLockUnits(items: readonly CartReservationItem[]): SortedLockDemand[] {
  const totals = new Map<string, number>();

  for (const item of items) {
    assertPositiveInteger(item.quantity, 'item.quantity');

    if (item.bundleComponents && item.bundleComponents.length > 0) {
      for (const comp of item.bundleComponents) {
        assertPositiveInteger(comp.qtyPerBundle, `bundleComponent(${comp.sellableUnitId}).qtyPerBundle`);
        const addQty = comp.qtyPerBundle * item.quantity;
        totals.set(comp.sellableUnitId, (totals.get(comp.sellableUnitId) ?? 0) + addQty);
      }
    } else if (item.sellableUnitId) {
      totals.set(item.sellableUnitId, (totals.get(item.sellableUnitId) ?? 0) + item.quantity);
    } else {
      throw new Error('Reservation item must specify either sellableUnitId or bundleComponents');
    }
  }

  return Array.from(totals.entries())
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([sellableUnitId, totalQuantity]) => ({ sellableUnitId, totalQuantity }));
}

export interface OpenBackorderRequest {
  orderId: string;
  sellableUnitId: string;
  requestedQty: number;
  alreadyAllocatedQty: number;
  /** ISO-8601 timestamp of payment confirmation (strict FIFO sort key) */
  confirmedAtIso: string;
  /** Promised restock date in YYYY-MM-DD (IST) for overdue alert checks */
  promisedRestockDateIst: string;
}

export interface FifoAllocationDecision {
  orderId: string;
  newlyAllocatedQty: number;
  remainingNeededQty: number;
  fullyAllocated: boolean;
  isOverdue: boolean;
}

export interface FifoAllocationSummary {
  decisions: FifoAllocationDecision[];
  totalAllocatedToBackorders: number;
  surplusForPublicSale: number;
  overdueOrderIds: string[];
}

/**
 * Allocates newly received physical restock strictly FIFO (oldest confirmedAtIso
 * first, tie-broken deterministically by orderId) and identifies overdue orders
 * for the Admin Delayed Backorders Alert Queue.
 */
export function allocateIncomingStockFifo(
  receivedQty: number,
  queue: readonly OpenBackorderRequest[],
  todayIst: string,
): FifoAllocationSummary {
  if (!Number.isInteger(receivedQty) || receivedQty < 0) {
    throw new RangeError(`receivedQty must be a non-negative integer (received ${receivedQty})`);
  }

  const ordered = [...queue].sort((a, b) => {
    const timeDiff = Date.parse(a.confirmedAtIso) - Date.parse(b.confirmedAtIso);
    if (timeDiff !== 0) return timeDiff;
    return a.orderId < b.orderId ? -1 : a.orderId > b.orderId ? 1 : 0;
  });

  let remainingPool = receivedQty;
  let totalAllocatedToBackorders = 0;
  const decisions: FifoAllocationDecision[] = [];
  const overdueOrderIds: string[] = [];

  for (const req of ordered) {
    const stillNeeded = Math.max(0, req.requestedQty - req.alreadyAllocatedQty);
    const newlyAllocatedQty = Math.min(remainingPool, stillNeeded);
    remainingPool -= newlyAllocatedQty;
    totalAllocatedToBackorders += newlyAllocatedQty;

    const remainingNeededQty = stillNeeded - newlyAllocatedQty;
    const fullyAllocated = remainingNeededQty === 0;
    const isOverdue = !fullyAllocated && req.promisedRestockDateIst < todayIst;

    if (isOverdue) {
      overdueOrderIds.push(req.orderId);
    }

    decisions.push({
      orderId: req.orderId,
      newlyAllocatedQty,
      remainingNeededQty,
      fullyAllocated,
      isOverdue,
    });
  }

  return {
    decisions,
    totalAllocatedToBackorders,
    surplusForPublicSale: remainingPool,
    overdueOrderIds,
  };
}
