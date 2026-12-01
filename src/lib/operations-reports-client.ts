/**
 * Stage 12 — Typed Browser API Client for Live Operations Overview,
 * Delayed Backorders 1-Click Honest Notice, and Audited Async CSV Accounting Reports.
 */

import { ApiClientError } from './auth-client.ts';
import type { AsyncReportType, ReportDefinitionMeta } from '../domain/operations-reports.ts';
import type { BackorderQueueRecord } from '../services/commerce-store.ts';
import type {
  AsyncExportJobDto,
  LiveOperationsOverviewDto,
} from '../services/operations-reports-store.ts';

async function opsRequest<T>(
  path: string,
  options: {
    method?: 'GET' | 'POST';
    token: string;
    body?: Record<string, unknown>;
  },
): Promise<T> {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${options.token}`,
    'X-Requested-With': 'CHINTAMANI-SPA',
  };
  if (options.body) {
    headers['Content-Type'] = 'application/json';
  }

  const res = await fetch(path, {
    method: options.method ?? 'GET',
    headers,
    body: options.body ? JSON.stringify(options.body) : undefined,
  });

  const payload = (await res.json().catch(() => null)) as
    | { ok: true; data: T }
    | { ok: false; error: { code: string; message: string; details?: Record<string, unknown> } }
    | null;

  if (!res.ok || !payload || !payload.ok) {
    const errObj = payload && !payload.ok ? payload.error : null;
    throw new ApiClientError(
      res.status,
      errObj?.code ?? 'REQUEST_FAILED',
      errObj?.message ?? 'Operations request failed.',
      errObj?.details,
    );
  }

  return payload.data;
}

export const operationsReportsApi = {
  getLiveOverview: (token: string) =>
    opsRequest<LiveOperationsOverviewDto>('/api/v1/admin/overview', { token }),

  sendBackorderDelayNotice: (token: string, backorderId: string) =>
    opsRequest<{ backorder: BackorderQueueRecord }>(
      `/api/v1/admin/overview/backorders/${encodeURIComponent(backorderId)}/delay-notice`,
      { method: 'POST', token },
    ),

  listReportExports: (token: string) =>
    opsRequest<{ catalog: ReportDefinitionMeta[]; jobs: AsyncExportJobDto[] }>(
      '/api/v1/admin/reports/exports',
      { token },
    ),

  enqueueReportExport: (token: string, reportType: AsyncReportType) =>
    opsRequest<{ job: AsyncExportJobDto }>('/api/v1/admin/reports/exports', {
      method: 'POST',
      token,
      body: { reportType },
    }),

  downloadReportCsv: async (
    token: string,
    jobId: string,
    fallbackFileName: string,
  ): Promise<{ fileName: string; sha256: string | null }> => {
    const res = await fetch(
      `/api/v1/admin/reports/exports/${encodeURIComponent(jobId)}/download`,
      {
        headers: {
          Authorization: `Bearer ${token}`,
          'X-Requested-With': 'CHINTAMANI-SPA',
        },
      },
    );

    if (!res.ok) {
      const payload = (await res.json().catch(() => null)) as
        | { ok: false; error?: { code?: string; message?: string } }
        | null;
      throw new ApiClientError(
        res.status,
        payload?.error?.code ?? 'DOWNLOAD_FAILED',
        payload?.error?.message ?? 'Unable to download accounting CSV report.',
      );
    }

    const csvText = await res.text();
    const sha256 = res.headers.get('X-Export-Sha256');
    const disposition = res.headers.get('Content-Disposition') ?? '';
    const match = /filename="([^"]+)"/.exec(disposition);
    const fileName = match?.[1] ?? fallbackFileName;

    // Trigger browser download via Blob URL (strictly avoiding window.open)
    const blob = new Blob([csvText], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);

    return { fileName, sha256 };
  },
};
