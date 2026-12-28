/**
 * Stage 11 — Server-Side Only @google/genai Adapter for CHINTAMANI Shopping Guide.
 * NEVER import this file in browser/client code.
 * Uses `gemini-3.5-flash-lite` by default with strict structured JSON responseSchema and server-side GEMINI_API_KEY.
 */

import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import { CURATED_COLLECTIONS_SEED } from '../data/editorial-collections-journal.ts';
import type { AllowedGeminiModel, GroundableProductSummary } from '../domain/ai-guide.ts';

export interface ConversationTurnInput {
  role: 'user' | 'assistant';
  text: string;
}

export interface PageContextInput {
  view: string;
  slug?: string;
}

export interface GroundedGuideContext {
  model: AllowedGeminiModel;
  redactedPrompt: string;
  history?: ConversationTurnInput[];
  pageContext?: PageContextInput;
  occasion?: string;
  maxBudgetMinor?: number;
  activeProducts: GroundableProductSummary[];
  editorialCareNotes: Array<{ title: string; excerpt: string }>;
  maxRecommendedProducts: number;
}

export interface GroundedGeminiOutput {
  answer: string;
  recommendedProductIds: string[];
  careTips: string[];
  followUpPrompts: string[];
  inputTokens: number;
  outputTokens: number;
}

export class GeminiAdapterError extends Error {
  public readonly code:
    | 'AI_NOT_CONFIGURED'
    | 'AI_PERMISSION_DENIED'
    | 'AI_QUOTA_EXHAUSTED'
    | 'AI_MODEL_NOT_FOUND'
    | 'AI_UPSTREAM_ERROR';
  public readonly httpStatus: number;

  constructor(
    code:
      | 'AI_NOT_CONFIGURED'
      | 'AI_PERMISSION_DENIED'
      | 'AI_QUOTA_EXHAUSTED'
      | 'AI_MODEL_NOT_FOUND'
      | 'AI_UPSTREAM_ERROR',
    httpStatus: number,
    message: string,
  ) {
    super(message);
    this.name = 'GeminiAdapterError';
    this.code = code;
    this.httpStatus = httpStatus;
  }
}

export interface GeminiGuideClient {
  isConfigured(): boolean;
  generateGroundedReply(ctx: GroundedGuideContext): Promise<GroundedGeminiOutput>;
}

const SYSTEM_INSTRUCTION = `You are the CHINTAMANI Craft & Shopping Guide for an Indian sacred craft and devotional essentials storefront (INR, Mon-Sat IST dispatch).

STRICT GOVERNANCE RULES:
1. Recommend ONLY products whose exact "id" appears in ACTIVE_CATALOG_JSON. Never invent SKUs, product names, prices, discounts, or availability.
2. You are strictly read-only. You cannot add items to cart, change prices, issue coupons, modify stock, or cancel/edit orders. If asked, politely direct the shopper to checkout or /account.
3. Tone: quiet, warm, concise, factual, culturally respectful, free of hype or superstition. Never make medical, health, or miracle/wealth claims.
4. PRODUCT CARDS (recommendedProductIds) — LESS IS MORE. Default to [] (empty array).
   - Return [] for greetings ("hi", "hello", "thanks"), shipping/dispatch/return/policy questions, care questions, general craft questions, and follow-up questions about items already shown ("which of those is heaviest?", "which is cheaper?", "tell me more about it").
   - Return [] if the shopper asks solely about the exact item they are already viewing (matching currentlyViewing.slug), because they are already on that product page.
   - Return EXACTLY 1 product ID only when the shopper asks about a single specific product they are not currently viewing.
   - Return 1 to 3 product IDs ONLY when the shopper is actively browsing or asking for product recommendations/gifts/alternatives. Never pad to 3.
5. Use recentConversation (including any "[Shown items: ...]" list) to resolve follow-ups accurately. Compare weights carefully in ascending/descending numerical order. When currentlyViewing includes collectionProductSlugs and the shopper asks about "this collection", restrict recommendations to those slugs.
6. Keep "answer" concise (1-3 natural plain-text sentences, no raw HTML, no markdown links, no bullet lists). Do NOT add unprompted cleaning or care advice unless asked.
7. Return valid JSON matching the exact response schema.`;

function mapSdkError(err: unknown): GeminiAdapterError {
  const msg = err instanceof Error ? err.message : String(err);
  const status =
    typeof err === 'object' && err !== null && 'status' in err
      ? Number((err as { status?: unknown }).status)
      : 0;

  if (status === 403 || /PERMISSION_DENIED|API_KEY_INVALID|API key not valid/i.test(msg)) {
    return new GeminiAdapterError(
      'AI_PERMISSION_DENIED',
      502,
      'Gemini API credentials were rejected. Check GEMINI_API_KEY in Settings > Secrets.',
    );
  }
  if (status === 429 || /RESOURCE_EXHAUSTED|quota|rate limit/i.test(msg)) {
    return new GeminiAdapterError(
      'AI_QUOTA_EXHAUSTED',
      429,
      'Gemini API quota is currently exhausted. Please try again shortly or use direct catalogue search.',
    );
  }
  if (status === 404 || /NOT_FOUND|model.*not found/i.test(msg)) {
    return new GeminiAdapterError(
      'AI_MODEL_NOT_FOUND',
      502,
      'Configured Gemini model is unavailable. Verify the model selection in Admin AI Governance.',
    );
  }
  return new GeminiAdapterError(
    'AI_UPSTREAM_ERROR',
    502,
    'The Grounded Gemini Guide is temporarily unreachable. Showing direct catalogue results instead.',
  );
}

export class ServerGeminiGuideAdapter implements GeminiGuideClient {
  private client: GoogleGenAI | null = null;
  private cachedKey: string | undefined;

  private getApiKey(): string | undefined {
    const key = process.env.GEMINI_API_KEY?.trim();
    return key && key.length > 0 ? key : undefined;
  }

  public isConfigured(): boolean {
    return Boolean(this.getApiKey());
  }

  private getClient(): GoogleGenAI {
    const apiKey = this.getApiKey();
    if (!apiKey) {
      throw new GeminiAdapterError(
        'AI_NOT_CONFIGURED',
        503,
        'GEMINI_API_KEY is not configured on the server. Add it in Settings > Secrets to activate live Gemini answers.',
      );
    }

    if (!this.client || this.cachedKey !== apiKey) {
      this.cachedKey = apiKey;
      this.client = new GoogleGenAI({
        apiKey,
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          },
        },
      });
    }
    return this.client;
  }

  public async generateGroundedReply(ctx: GroundedGuideContext): Promise<GroundedGeminiOutput> {
    const ai = this.getClient();

    // Lean catalogue snapshot keeps tokens low and Gemini 3.5 Flash-Lite responses fast
    const catalogPayload = ctx.activeProducts.map((p) => ({
      id: p.id,
      slug: p.slug,
      t: p.title,
      c: p.categoryName,
      inr: Math.round(p.minMrpMinor / 100),
      m: p.materialSummary,
      g: p.weightGrams,
      occ: p.occasionTags,
      stock: p.inStock,
    }));

    const activeCollection =
      ctx.pageContext?.view === 'storefront-collection' && ctx.pageContext.slug
        ? CURATED_COLLECTIONS_SEED.find((c) => c.slug === ctx.pageContext?.slug)
        : undefined;

    const userPrompt = JSON.stringify({
      shopperQuestion: ctx.redactedPrompt,
      recentConversation: ctx.history?.slice(-6) ?? [],
      currentlyViewing: ctx.pageContext
        ? {
            ...ctx.pageContext,
            ...(activeCollection
              ? {
                  collectionTitle: activeCollection.title,
                  collectionProductSlugs: activeCollection.productSlugs,
                }
              : {}),
          }
        : null,
      requestedOccasion: ctx.occasion ?? null,
      requestedMaxBudgetInr: ctx.maxBudgetMinor ? Math.round(ctx.maxBudgetMinor / 100) : null,
      maxRecommendations: ctx.maxRecommendedProducts,
      ACTIVE_CATALOG_JSON: catalogPayload,
    });

    const invokeOnce = async () => {
      const response = await ai.models.generateContent({
        model: ctx.model,
        contents: userPrompt,
        config: {
          systemInstruction: SYSTEM_INSTRUCTION,
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              answer: {
                type: Type.STRING,
                description:
                  'Concise, warm, factual 2-4 sentence reply grounded strictly in ACTIVE_CATALOG_JSON.',
              },
              recommendedProductIds: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description:
                  'Exact product IDs from ACTIVE_CATALOG_JSON. Default to []! Only include 1 ID for a specific other product, or 1-3 IDs when the shopper explicitly asks for recommendations/gifts/options. Return [] for greetings, dispatch, care, comparisons of already-shown items, or the item matching currentlyViewing.slug.',
              },
              followUpPrompts: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: 'Up to 3 short, contextual follow-up questions the shopper can tap next.',
              },
            },
            required: ['answer', 'recommendedProductIds', 'followUpPrompts'],
          },
        },
      });

      const rawText = (response.text ?? '').trim();
      let parsed: Partial<GroundedGeminiOutput> = {};
      try {
        parsed = JSON.parse(rawText) as Partial<GroundedGeminiOutput>;
      } catch {
        parsed = {
          answer: rawText || 'Here are verified pieces from our active CHINTAMANI catalogue.',
          recommendedProductIds: [],
          followUpPrompts: [],
        };
      }

      const usage = response.usageMetadata;
      return {
        answer: String(parsed.answer ?? '').trim(),
        recommendedProductIds: Array.isArray(parsed.recommendedProductIds)
          ? parsed.recommendedProductIds.map((id) => String(id))
          : [],
        careTips: [],
        followUpPrompts: Array.isArray(parsed.followUpPrompts)
          ? parsed.followUpPrompts.map((f) => String(f)).slice(0, 3)
          : [],
        inputTokens: Number(usage?.promptTokenCount ?? 0),
        outputTokens: Number(usage?.candidatesTokenCount ?? 0),
      };
    };

    try {
      return await invokeOnce();
    } catch (firstErr) {
      const mapped = mapSdkError(firstErr);
      // Retry once with brief backoff only for transient upstream 502 errors
      if (mapped.code === 'AI_UPSTREAM_ERROR') {
        await new Promise((r) => setTimeout(r, 350));
        try {
          return await invokeOnce();
        } catch (secondErr) {
          throw mapSdkError(secondErr);
        }
      }
      throw mapped;
    }
  }
}
