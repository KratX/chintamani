/**
 * Stage 11 — Server-Side Only @google/genai Adapter for CHINTAMANI Shopping Guide.
 * NEVER import this file in browser/client code.
 * Uses `gemini-4-hydrogen` with strict structured JSON responseSchema and server-side GEMINI_API_KEY.
 */

import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import type { AllowedGeminiModel, GroundableProductSummary } from '../domain/ai-guide.ts';

export interface GroundedGuideContext {
  model: AllowedGeminiModel;
  redactedPrompt: string;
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
1. Recommend ONLY products whose exact "id" appears in the provided ACTIVE_CATALOG_JSON. Never invent SKUs, product names, prices, discounts, or availability.
2. You are strictly read-only. You cannot add items to cart, change prices, issue coupons, modify stock, or cancel/edit orders. If asked, politely direct the shopper to the storefront checkout or /account support desk.
3. Tone: quiet, warm, factual, culturally respectful, and completely free of hype or superstition. NEVER make medical cure claims, health promises, or guaranteed wealth/luck/astrological miracle claims.
4. Keep "answer" concise (2-4 plain-text sentences, no raw HTML or markdown links), factual about brass weight/care, Rudraksha inspection, or gifting etiquette.
5. Return valid JSON matching the exact response schema.`;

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

    const catalogPayload = ctx.activeProducts.map((p) => ({
      id: p.id,
      title: p.title,
      category: p.categoryName,
      mrpInr: Math.round(p.minMrpMinor / 100),
      material: p.materialSummary,
      occasions: p.occasionTags,
      weightGrams: p.weightGrams,
      inStock: p.inStock,
      care: p.careInstructions,
    }));

    const userPrompt = JSON.stringify({
      shopperQuestion: ctx.redactedPrompt,
      requestedOccasion: ctx.occasion ?? null,
      requestedMaxBudgetInr: ctx.maxBudgetMinor ? Math.round(ctx.maxBudgetMinor / 100) : null,
      maxRecommendations: ctx.maxRecommendedProducts,
      ACTIVE_CATALOG_JSON: catalogPayload,
      EDITORIAL_CARE_NOTES: ctx.editorialCareNotes.slice(0, 4),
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
                  'Concise, factual 2-4 sentence guidance grounded strictly in the provided catalogue and care notes.',
              },
              recommendedProductIds: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description:
                  'Exact product IDs copied verbatim from ACTIVE_CATALOG_JSON. Maximum maxRecommendations entries.',
              },
              careTips: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: 'Up to 3 brief practical care or ritual preparation notes.',
              },
              followUpPrompts: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: 'Up to 2 brief follow-up shopping questions.',
              },
            },
            required: ['answer', 'recommendedProductIds', 'careTips', 'followUpPrompts'],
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
          careTips: [],
          followUpPrompts: [],
        };
      }

      const usage = response.usageMetadata;
      return {
        answer: String(parsed.answer ?? '').trim(),
        recommendedProductIds: Array.isArray(parsed.recommendedProductIds)
          ? parsed.recommendedProductIds.map((id) => String(id))
          : [],
        careTips: Array.isArray(parsed.careTips)
          ? parsed.careTips.map((t) => String(t)).slice(0, 3)
          : [],
        followUpPrompts: Array.isArray(parsed.followUpPrompts)
          ? parsed.followUpPrompts.map((f) => String(f)).slice(0, 2)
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
