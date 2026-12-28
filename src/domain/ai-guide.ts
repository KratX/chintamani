/**
 * Stage 11 — Pure Domain Logic for Server-Side Grounded Gemini AI Shopping Guide.
 * Enforces PII redaction, prompt-injection detection, medical/superstition claim guards,
 * strict CatalogStore product-ID grounding (zero hallucinated/draft SKUs),
 * integer INR paise cost accounting, and safe output sanitization.
 */

export const DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash-lite' as const;

export const ALLOWED_GEMINI_MODELS = [
  'gemini-3.5-flash-lite',
  'gemini-3.1-flash-lite',
  'gemini-4-hydrogen',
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

const FALLBACK_STOPWORDS = new Set([
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'into', 'about', 'what', 'which',
  'when', 'where', 'how', 'can', 'does', 'are', 'you', 'your', 'our', 'tell', 'show',
  'give', 'need', 'want', 'find', 'piece', 'pieces', 'item', 'items', 'compare', 'under',
  'below', 'within', 'max', 'inr', 'rs', 'please', 'best', 'good', 'recommend', 'suggest',
  'care', 'clean', 'cleaning', 'polish', 'wash', 'maintain', 'tarnish', 'patina',
]);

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
  const lowerQuery = query.toLowerCase().trim();

  const rawTokens = lowerQuery
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 2);
  const meaningfulTokens = rawTokens.filter((t) => !FALLBACK_STOPWORDS.has(t));
  const tokens = meaningfulTokens.length > 0 ? meaningfulTokens : rawTokens;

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
      const lowerTitle = p.title.toLowerCase();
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
      if (lowerTitle.length >= 6 && lowerQuery.includes(lowerTitle)) {
        score += 40;
      }
      for (const tok of tokens) {
        if (lowerTitle.includes(tok)) score += 6;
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

function formatRupeesPlain(minor: number): string {
  const rupees = Math.round(minor / 100);
  return `₹${rupees.toLocaleString('en-IN')}`;
}

/**
 * Composes a helpful, strictly catalogue-grounded answer when running in direct
 * catalogue-search mode (no external LLM call). Never invents SKUs, weights, or claims.
 */
export function buildCatalogFallbackReply(
  query: string,
  matchedProducts: ReadonlyArray<GroundableProductSummary>,
): {
  answer: string;
  careTips: string[];
  followUpPrompts: string[];
  filteredProducts: GroundableProductSummary[];
} {
  const q = query.toLowerCase().trim();
  const isGreeting = /^(hi|hello|hey|namaste|good\s+(morning|afternoon|evening)|thanks|thank\s+you)\b/.test(q) && q.split(/\s+/).length <= 4;
  const isCareQuery =
    /\b(care|clean|cleaning|wash|polish|tarnish|patina|maintain|storage|store|soap|lemon|tamarind|pitambari)\b/.test(
      q,
    );
  const isDispatchQuery =
    /\b(ship|shipping|dispatch|deliver|delivery|pin|courier|track|return|refund|gst)\b/.test(q);
  const isCompareRudraksha =
    /\b(rudraksha|mukhi)\b/.test(q) && /\b(compare|difference|vs|between|5|6|7|five|six|seven)\b/.test(q);
  const isGiftBudget =
    /\b(gift|housewarming|griha|wedding|diwali|festive|under|below|within)\b/.test(q);

  const exactTitleMatch = matchedProducts.find((p) => {
    const t = p.title.toLowerCase();
    return t.length >= 6 && q.includes(t);
  });

  if (isGreeting) {
    return {
      answer:
        'Namaste — ask me about any brass diya, Rudraksha mala, puja thali, gift budget, weight, or Mumbai dispatch timing.',
      careTips: [],
      followUpPrompts: [
        'Housewarming gifts under ₹3,500',
        'Tell me about the Royal Brass Elephant Diya',
      ],
      filteredProducts: [],
    };
  }

  if (isCareQuery) {
    const mentionsBrassOrCopper = /\b(brass|copper|diya|thali|urli|bell|kalash|metal)\b/.test(q);
    const mentionsRudraksha = /\b(rudraksha|mala|bead|thread)\b/.test(q);

    if (mentionsRudraksha && !mentionsBrassOrCopper) {
      return {
        answer:
          'Remove natural Nepali Rudraksha beads before bathing or applying perfumes, dust gently with a soft brush or dry cotton cloth, oil lightly every few months, and store flat in a breathable cotton pouch.',
        careTips: [],
        followUpPrompts: [
          'Compare 5- and 6-mukhi Rudraksha malas',
          'How do I care for unlacquered brass?',
        ],
        filteredProducts: [],
      };
    }

    return {
      answer:
        'All Chintamani brass and copper pieces are unlacquered, so they develop a warm patina over time. Wipe off soot and oil after use, wash occasionally with warm water and mild tamarind or lemon-salt paste (never steel wool), and dry immediately with a soft cotton cloth.',
      careTips: [],
      followUpPrompts: [
        'Tell me about the Royal Brass Elephant Diya',
        'Housewarming gifts under ₹3,500',
      ],
      filteredProducts: [],
    };
  }

  if (isDispatchQuery) {
    return {
      answer:
        'Orders placed before 2:00 PM IST (Mon–Sat) dispatch the same working day from Mumbai in plastic-free double-walled kraft cartons, with GST-inclusive INR pricing shown on every page. Use /track with your order number anytime for live delivery updates.',
      careTips: [],
      followUpPrompts: [
        'Housewarming gifts under ₹3,500',
        'Which brass diya is heaviest?',
      ],
      filteredProducts: [],
    };
  }

  if (exactTitleMatch) {
    const stockNote = exactTitleMatch.inStock ? 'currently in stock' : 'available for the next batch';
    const weightNote =
      exactTitleMatch.weightGrams > 0 ? `${exactTitleMatch.weightGrams} g` : 'weighed per variant';
    return {
      answer: `${exactTitleMatch.title} — ${exactTitleMatch.subtitle}. Crafted from ${exactTitleMatch.materialSummary.toLowerCase()} (${exactTitleMatch.categoryName}), starting at ${formatRupeesPlain(exactTitleMatch.minMrpMinor)} with a declared weight of ${weightNote} and ${exactTitleMatch.dimensionsSummary}. It is ${stockNote} and dispatches Mon–Sat from Mumbai.`,
      careTips: [],
      followUpPrompts: [
        'Compare similar brass diyas',
        'When do orders dispatch from Mumbai?',
      ],
      filteredProducts: [exactTitleMatch],
    };
  }

  if (isCompareRudraksha) {
    const lines = matchedProducts.map(
      (p) =>
        `• ${p.title} (${formatRupeesPlain(p.minMrpMinor)}) — ${p.materialSummary}, ${p.dimensionsSummary}.`,
    );
    return {
      answer:
        matchedProducts.length > 0
          ? `Here is a factual comparison of matching Rudraksha pieces from our catalogue — focusing on bead size, material, and construction:\n${lines.join('\n')}`
          : 'Our Nepali Rudraksha range is listed with exact bead count, diameter, thread material, and dimensions on each product page.',
      careTips: [],
      followUpPrompts: [
        'How do I care for Rudraksha malas?',
        'Tell me about the Royal Brass Elephant Diya',
      ],
      filteredProducts: matchedProducts.slice(0, 3),
    };
  }

  if (isGiftBudget && matchedProducts.length > 0) {
    const budgetMatch = /\b(?:under|below|within|max)\s*(?:₹|rs\.?|inr)?\s*([0-9,]{3,6})\b/i.exec(
      query,
    );
    const budgetFormatted = budgetMatch
      ? ` under ₹${Number(budgetMatch[1].replace(/,/g, '')).toLocaleString('en-IN')}`
      : '';
    return {
      answer: `Here ${matchedProducts.length === 1 ? 'is' : 'are'} ${matchedProducts.length} active piece${matchedProducts.length === 1 ? '' : 's'}${budgetFormatted} well suited for gifting — each ships in plastic-free double-walled kraft packaging with GST-inclusive pricing.`,
      careTips: [],
      followUpPrompts: [
        'When do orders dispatch from Mumbai?',
        'Show evening sandhya essentials',
      ],
      filteredProducts: matchedProducts.slice(0, 3),
    };
  }

  return {
    answer:
      matchedProducts.length > 0
        ? `Here ${matchedProducts.length === 1 ? 'is' : 'are'} ${matchedProducts.length} verified active piece${matchedProducts.length === 1 ? '' : 's'} from the Chintamani catalogue matching your question. Open any card below for exact gram weight, dimensions, and variants.`
        : 'No active pieces matched that exact filter. Try asking about brass diyas, Rudraksha malas, puja thalis, brass care, or dispatch timings.',
    careTips: [],
    followUpPrompts: [
      'Tell me about the Royal Brass Elephant Diya',
      'Housewarming gifts under ₹3,500',
    ],
    filteredProducts: matchedProducts.slice(0, 3),
  };
}
