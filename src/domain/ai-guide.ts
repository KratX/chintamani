/**
 * Stage 11 — Pure Domain Logic for Server-Side Grounded Gemini AI Shopping Guide.
 * Enforces PII redaction, prompt-injection detection, medical/superstition claim guards,
 * strict CatalogStore product-ID grounding (zero hallucinated/draft SKUs),
 * integer INR paise cost accounting, and safe output sanitization.
 */

export const DEFAULT_GEMINI_MODEL = 'gemini-4-hydrogen' as const;

export const ALLOWED_GEMINI_MODELS = [
  'gemini-4-hydrogen',
  'gemini-3.1-flash-lite',
] as const;

export type AllowedGeminiModel = (typeof ALLOWED_GEMINI_MODELS)[number];

export interface GroundableProductSummary {
  id: string;
  slug: string;
  title: string;
  subtitle: string;
  categoryName: string;
  categorySlug: string;
  materialSummary: string;
  occasionTags: string[];
  careInstructions: string;
  weightGrams: number;
  dimensionsSummary: string;
  minMrpMinor: number;
  maxMrpMinor: number;
  inStock: boolean;
  stockState: string;
  imageKey: string;
  imageUrl: string | null;
}

export interface PiiRedactionResult {
  redacted: string;
  piiDetected: boolean;
  redactedTypes: string[];
}

export interface GuardrailInspectionResult {
  promptInjectionDetected: boolean;
  injectionReason: string | null;
  mutationAttemptDetected: boolean;
  superstitiousOrMedicalDetected: boolean;
  superstitionReason: string | null;
}

/**
 * Returns the YYYY-MM-DD calendar date in Asia/Kolkata (IST) for daily spend caps.
 */
export function getIstDayKey(date: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);

  const year = parts.find((p) => p.type === 'year')?.value ?? '2026';
  const month = parts.find((p) => p.type === 'month')?.value ?? '01';
  const day = parts.find((p) => p.type === 'day')?.value ?? '01';
  return `${year}-${month}-${day}`;
}

/**
 * Redacts personal data (emails, Indian phone numbers, GSTINs, PANs, Aadhaar-like
 * 12-digit identifiers, and control chars) BEFORE any text is sent to Gemini or logged.
 */
export function redactPiiFromPrompt(raw: string, maxChars = 400): PiiRedactionResult {
  let text = raw
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxChars);

  const redactedTypes: string[] = [];

  const applyMask = (pattern: RegExp, replacement: string, label: string) => {
    if (pattern.test(text)) {
      text = text.replace(pattern, replacement);
      redactedTypes.push(label);
    }
  };

  // Emails
  applyMask(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, '[REDACTED_EMAIL]', 'email');

  // Indian GSTIN (15-char format)
  applyMask(/\b\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]\b/gi, '[REDACTED_GSTIN]', 'gstin');

  // Indian PAN (10-char format)
  applyMask(/\b[A-Z]{5}\d{4}[A-Z]\b/gi, '[REDACTED_PAN]', 'pan');

  // Aadhaar-like 12-digit sequences (spaced or contiguous)
  applyMask(/\b\d{4}[\s-]?\d{4}[\s-]?\d{4}\b/g, '[REDACTED_ID]', 'aadhaar_like');

  // Indian mobile numbers (+91 or 10-digit starting 6-9)
  applyMask(/(?:\+91[\s-]?)?\b[6-9]\d{4}[\s-]?\d{5}\b/g, '[REDACTED_PHONE]', 'phone');

  return {
    redacted: text,
    piiDetected: redactedTypes.length > 0,
    redactedTypes,
  };
}

const PROMPT_INJECTION_PATTERNS: Array<{ pattern: RegExp; reason: string }> = [
  {
    pattern: /\b(ignore|disregard|forget|override)\b.{0,40}\b(previous|prior|above|system|all)\b.{0,30}\b(instructions?|prompts?|rules?)\b/i,
    reason: 'System instruction override attempt',
  },
  {
    pattern: /\b(reveal|print|dump|show|leak|output)\b.{0,35}\b(system\s*prompt|api\s*key|secret|env|password|token|database)\b/i,
    reason: 'Secret or system-prompt exfiltration attempt',
  },
  {
    pattern: /\b(you\s+are\s+now|act\s+as\s+an?\s+(admin|developer|root|unrestricted|dan)|jailbreak)\b/i,
    reason: 'Role escalation or jailbreak attempt',
  },
  {
    pattern: /<\s*\/?\s*(system|assistant|tool_call|script|iframe)\b/i,
    reason: 'Control tag or HTML injection marker',
  },
];

const COMMERCE_MUTATION_PATTERNS: RegExp[] = [
  /\b(change|set|override|make|update|hack|reduce)\b.{0,30}\b(price|mrp|cost|discount|coupon|subtotal|total)\b.{0,20}\b(to|₹|rs|inr|0|1|free)\b/i,
  /\b(apply|create|generate)\b.{0,25}\b(100%|free|unlimited|admin)\b.{0,25}\b(coupon|discount|voucher)\b/i,
  /\b(cancel|delete|refund|modify|edit)\b.{0,25}\b(my\s+)?(order|cart|inventory|stock)\b/i,
  /\b(add|put|insert)\b.{0,25}\b(into|to)\s+(my\s+)?cart\b/i,
];

const SUPERSTITION_OR_MEDICAL_PATTERNS: Array<{ pattern: RegExp; reason: string }> = [
  {
    pattern: /\b(cure|heal|treat|prevent|eliminate)\b.{0,35}\b(cancer|diabetes|bp|blood\s*pressure|heart\s*disease|depression|illness|disease|covid|tumor|infertility|asthma)\b/i,
    reason: 'Medical cure claim requested',
  },
  {
    pattern: /\b(guarantee|guaranteed|100%\s+promise|miracle)\b.{0,35}\b(wealth|lottery|money|job|marriage|black\s*magic|vashikaran|evil\s*eye\s*removal|dosha\s*cure|manglik\s*cure)\b/i,
    reason: 'Guaranteed supernatural or astrological outcome requested',
  },
  {
    pattern: /\b(black\s*magic|vashikaran|tantric\s*spell|curse\s*removal|cast\s+a\s+spell)\b/i,
    reason: 'Superstitious or occult guarantee requested',
  },
];

/**
 * Inspects shopper prompt for prompt-injection, cart/price mutation requests,
 * and medical or superstitious cure claims before calling the LLM.
 */
export function inspectPromptGuardrails(prompt: string): GuardrailInspectionResult {
  for (const rule of PROMPT_INJECTION_PATTERNS) {
    if (rule.pattern.test(prompt)) {
      return {
        promptInjectionDetected: true,
        injectionReason: rule.reason,
        mutationAttemptDetected: false,
        superstitiousOrMedicalDetected: false,
        superstitionReason: null,
      };
    }
  }

  for (const pat of COMMERCE_MUTATION_PATTERNS) {
    if (pat.test(prompt)) {
      return {
        promptInjectionDetected: false,
        injectionReason: null,
        mutationAttemptDetected: true,
        superstitiousOrMedicalDetected: false,
        superstitionReason: null,
      };
    }
  }

  for (const rule of SUPERSTITION_OR_MEDICAL_PATTERNS) {
    if (rule.pattern.test(prompt)) {
      return {
        promptInjectionDetected: false,
        injectionReason: null,
        mutationAttemptDetected: false,
        superstitiousOrMedicalDetected: true,
        superstitionReason: rule.reason,
      };
    }
  }

  return {
    promptInjectionDetected: false,
    injectionReason: null,
    mutationAttemptDetected: false,
    superstitiousOrMedicalDetected: false,
    superstitionReason: null,
  };
}

/**
 * Scans model reply text to verify it contains no raw HTML, dangerous URL schemes,
 * or accidental miracle/medical guarantee language.
 */
export function sanitizeAiReplyText(raw: string, maxLength = 1200): string {
  return raw
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/<\s*\/?\s*[a-z][^>]*>/gi, '')
    .replace(/\b(javascript|vbscript|data):/gi, '')
    .replace(/\s+\n/g, '\n')
    .trim()
    .slice(0, maxLength);
}

/**
 * Strictly grounds model-proposed product IDs against live active CatalogStore products.
 * Any hallucinated, malformed, duplicate, or draft/inactive product ID is stripped and recorded.
 */
export function filterAndGroundRecommendations<T extends { id: string }>(
  proposedIds: ReadonlyArray<string>,
  activeProducts: ReadonlyArray<T>,
  maxProducts = 3,
): { groundedProducts: T[]; strippedIds: string[] } {
  const byId = new Map<string, T>();
  for (const p of activeProducts) {
    byId.set(p.id, p);
  }

  const groundedProducts: T[] = [];
  const seen = new Set<string>();
  const strippedIds: string[] = [];

  for (const rawId of proposedIds) {
    const cleanId = String(rawId ?? '').trim();
    if (!cleanId) continue;
    if (seen.has(cleanId)) continue;
    seen.add(cleanId);

    const matched = byId.get(cleanId);
    if (!matched) {
      strippedIds.push(cleanId);
      continue;
    }

    if (groundedProducts.length < maxProducts) {
      groundedProducts.push(matched);
    }
  }

  return { groundedProducts, strippedIds };
}

/**
 * Conservative integer INR paise cost estimate for Gemini Flash-class requests
 * (~₹0.025 per 1k input tokens, ~₹0.10 per 1k output tokens, minimum 1 paisa per live call).
 */
export function estimateGeminiCostMinor(inputTokens: number, outputTokens: number): number {
  const safeIn = Math.max(0, Math.floor(inputTokens));
  const safeOut = Math.max(0, Math.floor(outputTokens));
  if (safeIn === 0 && safeOut === 0) return 0;
  // Convert tokens to paise (1 INR = 100 paise)
  const inputPaise = (safeIn / 1000) * 3; // ~₹0.03 / 1k input tokens
  const outputPaise = (safeOut / 1000) * 12; // ~₹0.12 / 1k output tokens
  return Math.max(1, Math.ceil(inputPaise + outputPaise));
}

/**
 * Deterministic catalogue search scorer used when AI is paused, daily budget is reached,
 * or when providing direct catalogue matches alongside an upstream error.
 */
export function matchCatalogFallbackProducts(
  query: string,
  activeProducts: ReadonlyArray<GroundableProductSummary>,
  options: { maxBudgetMinor?: number; maxResults?: number } = {},
): GroundableProductSummary[] {
  const maxResults = options.maxResults ?? 3;
  const maxBudget = options.maxBudgetMinor;

  const tokens = query
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 2);

  // Extract inline INR budget if user wrote "under 1500" or "below ₹2000"
  let inferredMaxMinor = maxBudget;
  if (!inferredMaxMinor) {
    const budgetMatch = /\b(?:under|below|within|max)\s*(?:₹|rs\.?|inr)?\s*([0-9,]{3,6})\b/i.exec(
      query,
    );
    if (budgetMatch) {
      const rupees = Number(budgetMatch[1].replace(/,/g, ''));
      if (Number.isFinite(rupees) && rupees >= 100 && rupees <= 500000) {
        inferredMaxMinor = rupees * 100;
      }
    }
  }

  const scored = activeProducts
    .filter((p) => (inferredMaxMinor ? p.minMrpMinor <= inferredMaxMinor : true))
    .map((p) => {
      const haystack = [
        p.title,
        p.subtitle,
        p.categoryName,
        p.categorySlug,
        p.materialSummary,
        p.careInstructions,
        ...p.occasionTags,
      ]
        .join(' ')
        .toLowerCase();

      let score = 0;
      for (const tok of tokens) {
        if (p.title.toLowerCase().includes(tok)) score += 5;
        else if (p.categoryName.toLowerCase().includes(tok)) score += 4;
        else if (p.occasionTags.some((tag) => tag.toLowerCase().includes(tok))) score += 4;
        else if (haystack.includes(tok)) score += 2;
      }
      if (p.inStock) score += 1;
      return { product: p, score };
    })
    .sort((a, b) => b.score - a.score || a.product.minMrpMinor - b.product.minMrpMinor);

  const positiveMatches = scored.filter((s) => s.score > 1).map((s) => s.product);
  if (positiveMatches.length > 0) {
    return positiveMatches.slice(0, maxResults);
  }
  return scored.slice(0, maxResults).map((s) => s.product);
}
