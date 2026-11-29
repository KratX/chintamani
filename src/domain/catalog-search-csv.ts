/**
 * Pure Domain Engines for Stage 4:
 * 1. Trigram + Full-Text Public Catalogue Search (strictly filters out draft/archived items)
 * 2. Safe Bulk CSV Export (with spreadsheet formula-injection neutralization) & Import Parser
 */

export type PublishStatus = 'active' | 'draft' | 'archived';
export type StockState = 'in_stock' | 'backorder' | 'out_of_stock';

export interface SearchableCatalogProduct {
  id: string;
  slug: string;
  title: string;
  subtitle: string;
  categorySlug: string;
  categoryName: string;
  categoryStatus: PublishStatus;
  status: PublishStatus;
  materialSummary: string;
  occasionTags: string[];
  minMrpMinor: number;
  inStock: boolean;
}

export interface SearchQueryOptions {
  query?: string;
  categorySlug?: string;
  occasion?: string;
  inStockOnly?: boolean;
  sort?: 'relevance' | 'price_asc' | 'price_desc';
}

export interface RankedProductMatch<T extends SearchableCatalogProduct> {
  item: T;
  score: number;
}

function normalizeSearchText(input: string): string {
  return input
    .toLowerCase()
    .replace(/[^a-z0-9\s]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function buildTrigrams(text: string): Set<string> {
  const padded = `  ${text} `;
  const set = new Set<string>();
  for (let i = 0; i <= padded.length - 3; i++) {
    set.add(padded.slice(i, i + 3));
  }
  return set;
}

/**
 * Mirrors PostgreSQL `pg_trgm` Dice/Jaccard trigram similarity so typo-tolerant
 * queries (e.g. "rudraksh", "diyas", "thalli") match reliably in preview & DB parity tests.
 */
export function computeTrigramSimilarity(a: string, b: string): number {
  const normA = normalizeSearchText(a);
  const normB = normalizeSearchText(b);
  if (!normA || !normB) return 0;
  if (normA === normB) return 1;

  const triA = buildTrigrams(normA);
  const triB = buildTrigrams(normB);
  let overlap = 0;
  for (const t of triA) {
    if (triB.has(t)) overlap += 1;
  }
  const unionSize = triA.size + triB.size - overlap;
  return unionSize === 0 ? 0 : overlap / unionSize;
}

/**
 * Public catalogue search & filter engine.
 * Invariant: Draft or archived products AND any product whose category is draft/archived
 * are ALWAYS excluded before scoring.
 */
export function searchPublicCatalog<T extends SearchableCatalogProduct>(
  items: T[],
  options: SearchQueryOptions = {},
): RankedProductMatch<T>[] {
  const cleanQuery = normalizeSearchText(options.query ?? '');
  const queryTokens = cleanQuery ? cleanQuery.split(' ').filter(Boolean) : [];
  const cleanCategory = options.categorySlug?.trim().toLowerCase();
  const cleanOccasion = options.occasion?.trim().toLowerCase();

  // 1) Hard visibility isolation: strictly active products in active categories
  const visible = items.filter((item) => {
    if (item.status !== 'active' || item.categoryStatus !== 'active') return false;
    if (cleanCategory && item.categorySlug.toLowerCase() !== cleanCategory) return false;
    if (
      cleanOccasion &&
      !item.occasionTags.some((tag) => tag.toLowerCase().includes(cleanOccasion))
    ) {
      return false;
    }
    if (options.inStockOnly && !item.inStock) return false;
    return true;
  });

  // 2) Score relevance (exact token match + prefix match + trigram fuzzy similarity)
  const scored: RankedProductMatch<T>[] = [];

  for (const item of visible) {
    if (queryTokens.length === 0) {
      scored.push({ item, score: 1 });
      continue;
    }

    const titleNorm = normalizeSearchText(item.title);
    const catNorm = normalizeSearchText(item.categoryName);
    const bodyNorm = normalizeSearchText(
      `${item.subtitle} ${item.materialSummary} ${item.occasionTags.join(' ')}`,
    );
    const allWords = `${titleNorm} ${catNorm} ${bodyNorm}`.split(' ').filter(Boolean);

    let score = 0;
    let matchedTokens = 0;

    for (const token of queryTokens) {
      let tokenScore = 0;
      if (titleNorm.includes(token)) {
        tokenScore = Math.max(tokenScore, 1.0);
      } else if (catNorm.includes(token)) {
        tokenScore = Math.max(tokenScore, 0.85);
      } else if (bodyNorm.includes(token)) {
        tokenScore = Math.max(tokenScore, 0.65);
      } else {
        // Fuzzy trigram match against individual words (handles typos like "rudraksh" / "amulets")
        let bestWordSim = 0;
        for (const word of allWords) {
          const sim = computeTrigramSimilarity(token, word);
          if (sim > bestWordSim) bestWordSim = sim;
        }
        if (bestWordSim >= 0.34) {
          tokenScore = bestWordSim * 0.7;
        }
      }

      if (tokenScore > 0) {
        matchedTokens += 1;
        score += tokenScore;
      }
    }

    if (matchedTokens > 0) {
      // Bonus when all query tokens match
      const coverageBonus = matchedTokens === queryTokens.length ? 0.4 : 0;
      scored.push({ item, score: Number((score + coverageBonus).toFixed(4)) });
    }
  }

  // 3) Sort deterministically
  const sortMode = options.sort ?? 'relevance';
  scored.sort((a, b) => {
    if (sortMode === 'price_asc') {
      return a.item.minMrpMinor - b.item.minMrpMinor || a.item.title.localeCompare(b.item.title);
    }
    if (sortMode === 'price_desc') {
      return b.item.minMrpMinor - a.item.minMrpMinor || a.item.title.localeCompare(b.item.title);
    }
    return b.score - a.score || a.item.title.localeCompare(b.item.title);
  });

  return scored;
}

// ============================================================================
// Bulk CSV Export & Import Engine (with Spreadsheet Formula-Injection Defense)
// ============================================================================

export const CATALOG_CSV_HEADERS = [
  'sku',
  'product_slug',
  'title',
  'category_slug',
  'variant_label',
  'mrp_minor',
  'stock_state',
  'available_qty',
  'status',
  'hsn_code',
  'gst_rate_bps',
] as const;

export interface CatalogCsvRow {
  sku: string;
  productSlug: string;
  title: string;
  categorySlug: string;
  variantLabel: string;
  mrpMinor: number;
  stockState: StockState;
  availableQty: number;
  status: PublishStatus;
  hsnCode: string;
  gstRateBps: number;
}

/**
 * Neutralizes Excel/Google Sheets CSV formula injection by prefixing values starting
 * with `=`, `+`, `-`, `@`, `\t`, or `\r` with a leading single quote `'`.
 */
export function sanitizeCsvCellForExport(value: string | number): string {
  const str = String(value);
  const formulaNeutralized = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  if (/[",\r\n]/.test(formulaNeutralized)) {
    return `"${formulaNeutralized.replace(/"/g, '""')}"`;
  }
  return formulaNeutralized;
}

export function exportCatalogToCsv(rows: CatalogCsvRow[]): string {
  const lines: string[] = [CATALOG_CSV_HEADERS.join(',')];
  for (const row of rows) {
    lines.push(
      [
        row.sku,
        row.productSlug,
        row.title,
        row.categorySlug,
        row.variantLabel,
        row.mrpMinor,
        row.stockState,
        row.availableQty,
        row.status,
        row.hsnCode,
        row.gstRateBps,
      ]
        .map(sanitizeCsvCellForExport)
        .join(','),
    );
  }
  return `${lines.join('\r\n')}\r\n`;
}

function parseCsvLines(csvText: string): string[][] {
  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentField = '';
  let inQuotes = false;

  const text = csvText.replace(/^\uFEFF/, ''); // Strip optional UTF-8 BOM

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          currentField += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        currentField += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      currentRow.push(currentField);
      currentField = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i += 1;
      currentRow.push(currentField);
      if (currentRow.some((cell) => cell.trim() !== '')) {
        rows.push(currentRow);
      }
      currentRow = [];
      currentField = '';
    } else {
      currentField += ch;
    }
  }

  if (currentField.length > 0 || currentRow.length > 0) {
    currentRow.push(currentField);
    if (currentRow.some((cell) => cell.trim() !== '')) {
      rows.push(currentRow);
    }
  }

  return rows;
}

export interface CsvImportValidationResult {
  validRows: CatalogCsvRow[];
  errors: Array<{ rowNumber: number; field: string; message: string }>;
}

const VALID_STOCK_STATES = new Set<StockState>(['in_stock', 'backorder', 'out_of_stock']);
const VALID_STATUSES = new Set<PublishStatus>(['active', 'draft', 'archived']);

export function parseCatalogImportCsv(
  csvText: string,
  allowedCategorySlugs: Set<string>,
): CsvImportValidationResult {
  const matrix = parseCsvLines(csvText);
  if (matrix.length < 2) {
    return {
      validRows: [],
      errors: [{ rowNumber: 1, field: 'file', message: 'CSV must include a header row and at least one data row.' }],
    };
  }

  const headerMap = new Map<string, number>();
  matrix[0].forEach((col, idx) => {
    headerMap.set(col.trim().toLowerCase(), idx);
  });

  const missingHeaders = CATALOG_CSV_HEADERS.filter((h) => !headerMap.has(h));
  if (missingHeaders.length > 0) {
    return {
      validRows: [],
      errors: [
        {
          rowNumber: 1,
          field: 'header',
          message: `Missing required CSV column(s): ${missingHeaders.join(', ')}`,
        },
      ],
    };
  }

  const validRows: CatalogCsvRow[] = [];
  const errors: Array<{ rowNumber: number; field: string; message: string }> = [];
  const seenSkus = new Set<string>();

  for (let i = 1; i < matrix.length; i++) {
    const rowNum = i + 1;
    const raw = matrix[i];
    const getCell = (col: (typeof CATALOG_CSV_HEADERS)[number]) =>
      (raw[headerMap.get(col)!] ?? '').trim();

    const sku = getCell('sku').toUpperCase();
    const productSlug = getCell('product_slug').toLowerCase();
    const title = getCell('title');
    const categorySlug = getCell('category_slug').toLowerCase();
    const variantLabel = getCell('variant_label');
    const mrpStr = getCell('mrp_minor');
    const stockStateRaw = getCell('stock_state') as StockState;
    const qtyStr = getCell('available_qty');
    const statusRaw = getCell('status') as PublishStatus;
    const hsnCode = getCell('hsn_code');
    const gstBpsStr = getCell('gst_rate_bps');

    let rowHasError = false;
    const pushErr = (field: string, message: string) => {
      rowHasError = true;
      errors.push({ rowNumber: rowNum, field, message });
    };

    if (!/^[A-Z0-9-]{4,40}$/.test(sku)) {
      pushErr('sku', 'SKU must be 4-40 uppercase letters, digits, or hyphens.');
    } else if (seenSkus.has(sku)) {
      pushErr('sku', `Duplicate SKU "${sku}" within CSV file.`);
    }

    if (!/^[a-z0-9-]{3,80}$/.test(productSlug)) {
      pushErr('product_slug', 'Product slug must be lowercase letters, digits, and hyphens.');
    }

    if (title.length < 3 || title.length > 140) {
      pushErr('title', 'Title must be 3-140 characters.');
    }

    if (!allowedCategorySlugs.has(categorySlug)) {
      pushErr('category_slug', `Unknown category slug "${categorySlug}".`);
    }

    if (variantLabel.length < 1 || variantLabel.length > 80) {
      pushErr('variant_label', 'Variant label is required.');
    }

    const mrpMinor = Number(mrpStr);
    if (!/^\d+$/.test(mrpStr) || !Number.isSafeInteger(mrpMinor) || mrpMinor <= 0) {
      pushErr('mrp_minor', 'MRP must be a positive integer in paise (e.g. 149900 for ₹1,499).');
    }

    if (!VALID_STOCK_STATES.has(stockStateRaw)) {
      pushErr('stock_state', 'stock_state must be in_stock, backorder, or out_of_stock.');
    }

    const availableQty = Number(qtyStr);
    if (!/^\d+$/.test(qtyStr) || !Number.isSafeInteger(availableQty) || availableQty < 0) {
      pushErr('available_qty', 'available_qty must be a non-negative integer.');
    }

    if (!VALID_STATUSES.has(statusRaw)) {
      pushErr('status', 'status must be active, draft, or archived.');
    }

    if (!/^\d{4,8}$/.test(hsnCode)) {
      pushErr('hsn_code', 'hsn_code must be a 4-8 digit Indian HSN code.');
    }

    const gstRateBps = Number(gstBpsStr);
    if (!/^\d+$/.test(gstBpsStr) || gstRateBps < 0 || gstRateBps > 2800) {
      pushErr('gst_rate_bps', 'gst_rate_bps must be an integer between 0 and 2800 (e.g. 1200 for 12%).');
    }

    if (!rowHasError) {
      seenSkus.add(sku);
      validRows.push({
        sku,
        productSlug,
        title,
        categorySlug,
        variantLabel,
        mrpMinor,
        stockState: stockStateRaw,
        availableQty,
        status: statusRaw,
        hsnCode,
        gstRateBps,
      });
    }
  }

  return { validRows, errors };
}
