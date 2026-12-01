/**
 * Stage 8 — Typed Frontend Client for DPDP Communication Consents,
 * Zero-PII Kafka Outbox/DLQ, Upstash QStash Delayed Triggers & NotificationChannel.
 */

import { ApiClientError } from './auth-client.ts';
import type {
  ConsentAuditEntryDto,
  CustomerConsentRecordDto,
  KafkaDlqMessageDto,
  NotificationDispatchDto,
  OutboxEventDto,
  QStashDelayedJobDto,
} from '../adapters/kafka-qstash-pipeline.ts';
import type { NotificationTemplateSpec } from '../adapters/notification-channel.ts';
import type { KafkaTopicName } from '../domain/event-pipeline.ts';

interface ApiEnvelope<T> {
  ok: boolean;
  data?: T;
  error?: {
    code: string;
    message: string;
    details?: Record<string, unknown>;
  };
}

async function requestJson<T>(
  path: string,
  options: {
    method?: string;
    token?: string | null;
    body?: unknown;
  } = {},
): Promise<T> {
  const headers: Record<string, string> = {
    'X-Requested-With': 'CHINTAMANI-SPA',
  };
  if (options.token) {
    headers.Authorization = `Bearer ${options.token}`;
  }
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  const res = await fetch(path, {
    method: options.method ?? 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  const payload = (await res.json().catch(() => null)) as ApiEnvelope<T> | null;
  if (!res.ok || !payload?.ok || payload.data === undefined) {
    throw new ApiClientError(
      res.status,
      payload?.error?.code ?? 'INTERNAL_ERROR',
      payload?.error?.message ?? 'Request failed. Please try again.',
      payload?.error?.details,
    );
  }
  return payload.data;
}

export interface PipelineOverviewDto {
  kafka: {
    enabled: boolean;
    brokersConfigured: boolean;
    mode: 'aiven_kafka_live' | 'in_process_outbox_broker';
    topics: KafkaTopicName[];
    zeroPiiEnforced: boolean;
  };
  qstash: {
    configured: boolean;
    mode: 'upstash_qstash_live' | 'local_signed_scheduler';
  };
  counts: {
    outboxPending: number;
    outboxPublished: number;
    inboxProcessed: number;
    dlqOpen: number;
    qstashScheduled: number;
  };
  recentOutbox: OutboxEventDto[];
  dlqMessages: KafkaDlqMessageDto[];
  delayedJobs: QStashDelayedJobDto[];
}

export interface MarketingConsentsOverviewDto {
  channels: {
    resendConfigured: boolean;
    emailFromAddress: string;
    whatsappUtilityEnabled: boolean;
    smsProvider: 'mock' | 'msg91' | 'fast2sms';
    dltEntityConfigured: boolean;
  };
  templates: NotificationTemplateSpec[];
  summary: {
    totalProfiles: number;
    whatsappUtilityOptIns: number;
    emailPromotionalOptIns: number;
    whatsappPromotionalOptIns: number;
    dispatchesSent: number;
    dispatchesSuppressed: number;
  };
  consents: CustomerConsentRecordDto[];
  recentDispatches: NotificationDispatchDto[];
}

export const pipelineApi = {
  getMyConsents(token: string) {
    return requestJson<{
      consent: CustomerConsentRecordDto;
      auditTrail: ConsentAuditEntryDto[];
    }>('/api/v1/account/consents', { token });
  },

  updateMyConsents(
    token: string,
    patch: {
      whatsappUtility?: boolean;
      emailPromotional?: boolean;
      whatsappPromotional?: boolean;
      analyticsCookies?: boolean;
      source?: string;
    },
  ) {
    return requestJson<{
      consent: CustomerConsentRecordDto;
      auditEntries: ConsentAuditEntryDto[];
    }>('/api/v1/account/consents', {
      method: 'PATCH',
      token,
      body: patch,
    });
  },

  getAdminPipelineOverview(token: string) {
    return requestJson<PipelineOverviewDto>('/api/v1/admin/pipeline/overview', { token });
  },

  publishPendingOutbox(token: string) {
    return requestJson<{
      publishedCount: number;
      consumedCount: number;
      dlqCount: number;
    }>('/api/v1/admin/pipeline/outbox/publish', {
      method: 'POST',
      token,
      body: {},
    });
  },

  replayDlqMessage(token: string, dlqId: string) {
    return requestJson<{ message: KafkaDlqMessageDto }>(
      `/api/v1/admin/pipeline/dlq/${encodeURIComponent(dlqId)}/replay`,
      {
        method: 'POST',
        token,
        body: {},
      },
    );
  },

  discardDlqMessage(token: string, dlqId: string, reason: string) {
    return requestJson<{ message: KafkaDlqMessageDto }>(
      `/api/v1/admin/pipeline/dlq/${encodeURIComponent(dlqId)}/discard`,
      {
        method: 'POST',
        token,
        body: { reason },
      },
    );
  },

  simulateDlqDrill(token: string) {
    return requestJson<{ message: KafkaDlqMessageDto }>(
      '/api/v1/admin/pipeline/simulate-dlq',
      {
        method: 'POST',
        token,
        body: {},
      },
    );
  },

  runDueQStashTriggers(token: string) {
    return requestJson<{ executedCount: number }>(
      '/api/v1/admin/pipeline/qstash/run-due',
      {
        method: 'POST',
        token,
        body: {},
      },
    );
  },

  getAdminMarketingOverview(token: string) {
    return requestJson<MarketingConsentsOverviewDto>('/api/v1/admin/marketing/overview', {
      token,
    });
  },

  dispatchTestNotification(
    token: string,
    body: {
      templateKey: string;
      userId?: string | null;
      recipientEmail?: string | null;
      recipientPhoneE164?: string | null;
      entityRef: string;
      variables?: Record<string, string>;
    },
  ) {
    return requestJson<{ dispatch: NotificationDispatchDto }>(
      '/api/v1/admin/marketing/dispatch-test',
      {
        method: 'POST',
        token,
        body,
      },
    );
  },
};
