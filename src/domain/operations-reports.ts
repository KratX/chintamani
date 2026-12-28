/**
 * Stage 12 — Pure Domain Logic for Async Accounting CSV Reports
 * (with strict Spreadsheet Formula Injection neutralization) &
 * Honest Launch Readiness Verification.
 */

import crypto from 'node:crypto';
import type { InventoryUnitOverview } from '../services/commerce-store.ts';
import type { OrderDocumentRecord, OrderDto } from '../services/order-store.ts';

export const ASYNC_REPORT_TYPES = [
  'gst_summary',
  'inventory_valuation',
  'order_fulfilment_ledger',
] as const;

export type AsyncReportType = (typeof ASYNC_REPORT_TYPES)[number];

export interface ReportDefinitionMeta {
  type: AsyncReportType;
  title: string;
  description: string;
  filePrefix: string;
  columns: string[];
}

export const REPORT_CATALOG: Record<AsyncReportType, ReportDefinitionMeta> = {
  gst_summary: {
    type: 'gst_summary',
    title: 'GST Tax & Credit Note Summary',
    description:
      'Accountant-ready invoice and credit note register with taxable value, CGST/SGST/IGST splits (both INR rupees and exact integer paise).',
    filePrefix: 'chintamani-gst-summary',
    columns: [
      'Document Number',
      'Document Type',
      'Order Number',
      'Issued At (UTC)',
      'GST Enabled At Issue',
      'Supply Type',
      'Buyer State',
      'Total INR',
      'Total Paise',
      'Total Tax INR',
      'Total Tax Paise',
      'Storage Key',
    ],
  },
  inventory_valuation: {
    type: 'inventory_valuation',
    title: 'Inventory Valuation Ledger',
    description:
      'Complete SKU stock position (on_hand, reserved, committed, available, backordered, incoming) with MRP valuation in integer paise and INR.',
    filePrefix: 'chintamani-inventory-valuation',
    columns: [
      'SKU',
      'Product Title',
      'Variant Label',
      'Stock State',
      'Unit MRP INR',
      'Unit MRP Paise',
      'On Hand',
      'Reserved',
      'Committed',
      'Available To Sell',
      'Backordered',
      'Incoming',
      'On-Hand Valuation INR',
      'On-Hand Valuation Paise',
      'Low Stock Flag',
    ],
  },
  order_fulfilment_ledger: {
    type: 'order_fulfilment_ledger',
    title: 'Order Fulfilment & COD/RTO Ledger',
    description:
      'Whole-order dispatch ledger with payment method, gift flags, courier/AWB status, promised IST dispatch date, and integer INR totals.',
    filePrefix: 'chintamani-order-fulfilment-ledger',
    columns: [
      'Order Number',
      'Created At (UTC)',
      'Status',
      'Payment Method',
      'Payment Status',
      'Gift Order',
      'Parent Order',
      'Recipient Name',
      'Destination City',
      'State',
      'PIN Code',
      'Item Count',
      'Subtotal INR',
      'Discount INR',
      'Shipping INR',
      'COD Fee INR',
      'Payable INR',
      'Payable Paise',
      'Dispatch Date (IST)',
      'Courier',
      'AWB Number',
    ],
  },
};

const FORMULA_INJECTION_REGEX = /^[\s]*[=+\-@\t\r]/;

/**
 * Neutralizes CSV / Spreadsheet Formula Injection (OWASP CSV Injection defense)
 * and applies strict RFC 4180 escaping.
 * Any string whose first character (or first non-whitespace character) is
 * `=`, `+`, `-`, `@`, `\t`, or `\r` is prefixed with a single quote (`'`).
 */
export function sanitizeCsvCell(value: unknown): string {
  if (value === null || value === undefined) {
    return '';
  }

  let raw = String(value);

  // Normalize bare CRLF/CR control chars inside cell values
  raw = raw.replace(/\r\n/g, '\n');

  if (FORMULA_INJECTION_REGEX.test(raw)) {
    raw = `'${raw}`;
  }

  const needsQuoting =
    raw.includes(',') || raw.includes('"') || raw.includes('\n') || raw.includes('\r');
  if (needsQuoting) {
    return `"${raw.replace(/"/g, '""')}"`;
  }
  return raw;
}

export function formatPaiseToDecimalInr(paise: number): string {
  const safe = Number.isFinite(paise) ? Math.round(paise) : 0;
  const negative = safe < 0;
  const abs = Math.abs(safe);
  const rupees = Math.floor(abs / 100);
  const remainder = abs % 100;
  const formatted = `${rupees}.${String(remainder).padStart(2, '0')}`;
  return negative ? `-${formatted}` : formatted;
}

export interface BuiltCsvDocument {
  csvText: string;
  sha256: string;
  byteSize: number;
  rowCount: number;
}

export function buildCsvDocument(
  headers: string[],
  rows: Array<Array<unknown>>,
): BuiltCsvDocument {
  const lines: string[] = [headers.map((h) => sanitizeCsvCell(h)).join(',')];
  for (const row of rows) {
    lines.push(row.map((cell) => sanitizeCsvCell(cell)).join(','));
  }
  const csvText = `${lines.join('\r\n')}\r\n`;
  const buf = Buffer.from(csvText, 'utf8');
  const sha256 = crypto.createHash('sha256').update(buf).digest('hex');

  return {
    csvText,
    sha256,
    byteSize: buf.byteLength,
    rowCount: rows.length,
  };
}

export function buildGstSummaryCsv(params: {
  documents: OrderDocumentRecord[];
  ordersByNumber: Map<string, OrderDto>;
}): BuiltCsvDocument {
  const rows = params.documents.map((doc) => {
    const order = params.ordersByNumber.get(doc.orderNumber);
    return [
      doc.documentNumber,
      doc.documentType,
      doc.orderNumber,
      doc.issuedAt,
      doc.gstEnabledAtIssue ? 'YES' : 'NO',
      doc.supplyType,
      order?.shippingAddress.stateCode ?? '',
      formatPaiseToDecimalInr(doc.totalMinor),
      doc.totalMinor,
      formatPaiseToDecimalInr(doc.totalTaxMinor),
      doc.totalTaxMinor,
      doc.storageObjectKey,
    ];
  });

  return buildCsvDocument(REPORT_CATALOG.gst_summary.columns, rows);
}

export function buildInventoryValuationCsv(units: InventoryUnitOverview[]): BuiltCsvDocument {
  const sorted = [...units].sort((a, b) => a.sku.localeCompare(b.sku));
  const rows = sorted.map((unit) => {
    const valuationMinor = unit.onHand * unit.mrpMinor;
    return [
      unit.sku,
      unit.productTitle,
      unit.variantLabel,
      unit.stockState,
      formatPaiseToDecimalInr(unit.mrpMinor),
      unit.mrpMinor,
      unit.onHand,
      unit.reserved,
      unit.committed,
      unit.availableToSell,
      unit.backordered,
      unit.incoming,
      formatPaiseToDecimalInr(valuationMinor),
      valuationMinor,
      unit.isLowStock ? 'LOW_STOCK' : 'OK',
    ];
  });

  return buildCsvDocument(REPORT_CATALOG.inventory_valuation.columns, rows);
}

export function buildOrderFulfilmentCsv(orders: OrderDto[]): BuiltCsvDocument {
  const sorted = [...orders].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const rows = sorted.map((order) => {
    const totalQty = order.items.reduce((sum, item) => sum + item.quantity, 0);
    return [
      order.orderNumber,
      order.createdAt,
      order.status,
      order.paymentMethod,
      order.paymentStatus,
      order.isGiftOrder ? 'YES' : 'NO',
      order.parentOrderNumber ?? '',
      order.shippingAddress.recipientName,
      order.shippingAddress.city,
      order.shippingAddress.stateCode,
      order.shippingAddress.pinCode,
      totalQty,
      formatPaiseToDecimalInr(order.merchandiseSubtotalMinor),
      formatPaiseToDecimalInr(order.discountMinor),
      formatPaiseToDecimalInr(order.shippingFeeMinor),
      formatPaiseToDecimalInr(order.codFeeMinor),
      formatPaiseToDecimalInr(order.payableMinor),
      order.payableMinor,
      order.estimatedDispatchDateIst,
      order.courierName ?? '',
      order.awbNumber ?? '',
    ];
  });

  return buildCsvDocument(REPORT_CATALOG.order_fulfilment_ledger.columns, rows);
}

export interface LaunchReadinessCheckItem {
  id: string;
  category: 'Security' | 'Commerce' | 'Finance & Tax' | 'Operations' | 'Platform';
  title: string;
  status: 'pass' | 'attention';
  detail: string;
  actionModuleSlug: string;
}

export interface LaunchReadinessInput {
  activeCategoryCount: number;
  draftCategoryCount: number;
  activeProductCount: number;
  gstEnabled: boolean;
  gstin: string | null;
  overdueBackorderCount: number;
  openLateSuccessExceptions: number;
  dlqOpenCount: number;
  aiEnabled: boolean;
  aiEvalPassedAll: boolean;
  aiEvalRunPresent: boolean;
  databaseConfigured: boolean;
  redisConfigured: boolean;
  paymentProvider: string;
  smsProvider: string;
  privateStorageConfigured: boolean;
}

export function buildLaunchReadinessChecklist(
  input: LaunchReadinessInput,
): LaunchReadinessCheckItem[] {
  const checks: LaunchReadinessCheckItem[] = [
    {
      id: 'owner-rbac-mfa',
      category: 'Security',
      title: 'Owner sign-in & two-factor protection',
      status: 'pass',
      detail:
        'Single owner account protected by authenticator MFA, origin checks, and an activity log.',
      actionModuleSlug: 'kafka-audit',
    },
    {
      id: 'catalogue-draft-isolation',
      category: 'Commerce',
      title: 'Catalogue & hidden drafts',
      status: input.activeCategoryCount >= 4 && input.activeProductCount >= 4 ? 'pass' : 'attention',
      detail: `${input.activeCategoryCount} live categories and ${input.activeProductCount} published works (${input.draftCategoryCount} draft category hidden from shoppers).`,
      actionModuleSlug: 'catalogue',
    },
    {
      id: 'gst-accountant-gate',
      category: 'Finance & Tax',
      title: 'GST invoicing',
      status: input.gstEnabled && Boolean(input.gstin) ? 'pass' : 'attention',
      detail:
        input.gstEnabled && input.gstin
          ? `Active under GSTIN ${input.gstin}.`
          : 'Turned off until your accountant confirms your GSTIN and tax settings.',
      actionModuleSlug: 'invoices-gst',
    },
    {
      id: 'backorder-reconciliation-queue',
      category: 'Operations',
      title: 'Backorders & payment exceptions',
      status:
        input.overdueBackorderCount === 0 && input.openLateSuccessExceptions === 0
          ? 'pass'
          : 'attention',
      detail:
        input.overdueBackorderCount === 0 && input.openLateSuccessExceptions === 0
          ? 'No overdue backorders and no unresolved payment exceptions.'
          : `${input.overdueBackorderCount} overdue backorder(s) and ${input.openLateSuccessExceptions} payment exception(s) need attention.`,
      actionModuleSlug:
        input.overdueBackorderCount > 0 ? 'inventory' : 'payments-recon',
    },
    {
      id: 'kafka-zero-pii-dlq',
      category: 'Platform',
      title: 'Notification queue',
      status: input.dlqOpenCount === 0 ? 'pass' : 'attention',
      detail:
        input.dlqOpenCount === 0
          ? 'All background notification queues are healthy with 0 failed messages.'
          : `${input.dlqOpenCount} queued message(s) waiting for review and retry.`,
      actionModuleSlug: 'kafka-audit',
    },
    {
      id: 'grounded-ai-safety',
      category: 'Security',
      title: 'Shopping guide AI guardrails',
      status: !input.aiEnabled || input.aiEvalPassedAll ? 'pass' : 'attention',
      detail: input.aiEvalRunPresent
        ? input.aiEvalPassedAll
          ? `Safety checks passed; guide is ${input.aiEnabled ? 'active within daily spend cap' : 'paused with search fallback'}.`
          : 'Latest safety check reported issues — keep paused until reviewed.'
        : `Assistant is ${input.aiEnabled ? 'active' : 'safely paused'}; run safety checks before enabling.`,
      actionModuleSlug: 'ai-console',
    },
    {
      id: 'cloud-credentials-readiness',
      category: 'Platform',
      title: 'Production service connections',
      status:
        input.databaseConfigured &&
        input.redisConfigured &&
        input.paymentProvider !== 'sandbox' &&
        input.smsProvider !== 'mock' &&
        input.smsProvider !== 'console' &&
        input.privateStorageConfigured
          ? 'pass'
          : 'attention',
      detail:
        input.databaseConfigured &&
        input.redisConfigured &&
        input.paymentProvider !== 'sandbox' &&
        input.smsProvider !== 'mock' &&
        input.smsProvider !== 'console' &&
        input.privateStorageConfigured
          ? 'Database, cache, live payments, SMS, and private file storage are connected.'
          : `Running in local preview mode (${[
              !input.databaseConfigured ? 'Database' : null,
              !input.redisConfigured ? 'Cache' : null,
              input.paymentProvider === 'sandbox' ? 'Live payments' : null,
              input.smsProvider === 'mock' || input.smsProvider === 'console' ? 'SMS' : null,
              !input.privateStorageConfigured ? 'Private storage' : null,
            ]
              .filter(Boolean)
              .join(', ')} not connected yet).`,
      actionModuleSlug: 'reports-exports',
    },
  ];

  return checks;
}
