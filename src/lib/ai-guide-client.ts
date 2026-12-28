/**
 * Stage 11 — Typed Frontend API Client for Grounded AI Shopping Guide
 * and Owner Admin AI Governance Console.
 * Strictly communicates with server /api/v1/ai/* endpoints — NEVER imports @google/genai.
 */

import { ApiClientError } from './auth-client.ts';
import type { AllowedGeminiModel } from '../domain/ai-guide.ts';
import type {
  AdminAiGovernanceSnapshotDto,
  AiEvalRunDto,
  PublicAiGuideStatusDto,
  PublicAiQueryResponseDto,
} from '../services/ai-guide-store.ts';

interface ApiEnvelope<T> {
  ok: boolean;
  data?: T;
  error?: {
    code: string;
    message: string;
  };
  correlationId?: string;
}

async function aiRequest<T>(
  path: string,
  options: {
    method?: 'GET' | 'POST' | 'PATCH';
    token?: string | null;
    body?: Record<string, unknown>;
    signal?: AbortSignal;
  } = {},
): Promise<T> {
  const headers: Record<string, string> = {
    'X-Requested-With': 'CHINTAMANI-SPA',
  };
  if (options.body) {
    headers['Content-Type'] = 'application/json';
  }
  if (options.token) {
    headers.Authorization = `Bearer ${options.token}`;
  }

  const res = await fetch(path, {
    method: options.method ?? 'GET',
    headers,
    body: options.body ? JSON.stringify(options.body) : undefined,
    signal: options.signal,
  });

  const payload = (await res.json().catch(() => ({}))) as ApiEnvelope<T>;
  if (!res.ok || !payload.ok || payload.data === undefined) {
    throw new ApiClientError(
      res.status,
      payload.error?.code ?? 'REQUEST_FAILED',
      payload.error?.message ?? 'AI Guide request failed.',
    );
  }
  return payload.data;
}

export const aiGuideApi = {
  getPublicStatus: () => aiRequest<PublicAiGuideStatusDto>('/api/v1/ai/guide/status'),

  queryGuide: (
    body: {
      message: string;
      history?: Array<{ role: 'user' | 'assistant'; text: string }>;
      pageContext?: { view: string; slug?: string };
      occasion?: string;
      maxBudgetMinor?: number;
    },
    signal?: AbortSignal,
  ) =>
    aiRequest<PublicAiQueryResponseDto>('/api/v1/ai/guide/query', {
      method: 'POST',
      body,
      signal,
    }),

  getAdminGovernance: (token: string) =>
    aiRequest<AdminAiGovernanceSnapshotDto>('/api/v1/admin/ai/governance', {
      token,
    }),

  updateAdminGovernance: (
    token: string,
    body: {
      aiEnabled?: boolean;
      modelName?: AllowedGeminiModel;
      dailyBudgetMinor?: number;
      maxPromptChars?: number;
      maxRecommendedProducts?: number;
      strictCatalogGrounding?: boolean;
      blockSuperstitiousClaims?: boolean;
      reason: string;
    },
  ) =>
    aiRequest<AdminAiGovernanceSnapshotDto>('/api/v1/admin/ai/governance', {
      method: 'PATCH',
      token,
      body,
    }),

  runAdversarialEvals: (token: string) =>
    aiRequest<{ evalRun: AiEvalRunDto }>('/api/v1/admin/ai/evals/run', {
      method: 'POST',
      token,
      body: {},
    }),
};
