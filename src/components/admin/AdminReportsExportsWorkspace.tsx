import { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Download,
  FileSpreadsheet,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import type { AsyncReportType, ReportDefinitionMeta } from '../../domain/operations-reports.ts';
import { ApiClientError } from '../../lib/auth-client.ts';
import { operationsReportsApi } from '../../lib/operations-reports-client.ts';
import type { AsyncExportJobDto } from '../../services/operations-reports-store.ts';
import { Button, StatusIndicator } from '../ui/Primitives.tsx';

export interface AdminReportsExportsWorkspaceProps {
  authToken: string;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  return `${(bytes / 1024).toFixed(1)} KB`;
}

export function AdminReportsExportsWorkspace({
  authToken,
}: AdminReportsExportsWorkspaceProps) {
  const [catalog, setCatalog] = useState<ReportDefinitionMeta[]>([]);
  const [jobs, setJobs] = useState<AsyncExportJobDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [queueingType, setQueueingType] = useState<AsyncReportType | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const loadExports = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await operationsReportsApi.listReportExports(authToken);
      setCatalog(data.catalog);
      setJobs(data.jobs);
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : 'Unable to load async accounting reports.',
      );
    } finally {
      setLoading(false);
    }
  }, [authToken]);

  useEffect(() => {
    void loadExports();
  }, [loadExports]);

  const handleQueueExport = async (reportType: AsyncReportType) => {
    setQueueingType(reportType);
    setError(null);
    setStatusMessage(null);
    try {
      const { job } = await operationsReportsApi.enqueueReportExport(authToken, reportType);
      setStatusMessage(
        `Queued ${job.reportTitle} (${job.fileName}). Background worker is generating formula-safe CSV...`,
      );
      // Wait briefly for the non-blocking background worker to finalize the CSV
      await new Promise((resolve) => setTimeout(resolve, 140));
      const refreshed = await operationsReportsApi.listReportExports(authToken);
      setCatalog(refreshed.catalog);
      setJobs(refreshed.jobs);
      const completed = refreshed.jobs.find((j) => j.id === job.id);
      if (completed?.status === 'ready') {
        setStatusMessage(
          `${completed.reportTitle} (${completed.fileName}) is ready (${completed.rowCount} rows) for audited download.`,
        );
      }
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : 'Unable to queue CSV accounting export.',
      );
    } finally {
      setQueueingType(null);
    }
  };

  const handleDownload = async (job: AsyncExportJobDto) => {
    setDownloadingId(job.id);
    setError(null);
    setStatusMessage(null);
    try {
      const result = await operationsReportsApi.downloadReportCsv(
        authToken,
        job.id,
        job.fileName,
      );
      setStatusMessage(
        `Downloaded ${result.fileName}${result.sha256 ? ` (SHA-256: ${result.sha256.slice(0, 12)}...)` : ''} — recorded in immutable audit_events.`,
      );
      await loadExports();
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : 'Unable to download accounting CSV.',
      );
    } finally {
      setDownloadingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3 border-b border-[#DFD6C7] pb-5">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#9A6B2F]">
            Commerce &amp; Finance &middot; Stage 12
          </p>
          <h1 className="mt-1.5 font-display text-3xl font-semibold text-[#1C1714]">
            Async CSV Accounting Reports
          </h1>
        </div>
        <div className="flex items-center gap-3">
          <StatusIndicator tone="nominal" label="Formula-Safe · Audited Downloads" />
          <Button
            variant="secondary"
            size="sm"
            onClick={() => void loadExports()}
            disabled={loading}
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh Queue</span>
          </Button>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="border border-[#9F2D2D]/40 bg-[#FDF2F2] px-4 py-3 text-sm text-[#7F1D1D]"
        >
          {error}
        </div>
      )}

      {statusMessage && (
        <div
          role="status"
          className="border border-[#2D5A3D]/40 bg-[#F2F7F4] px-4 py-3 text-sm text-[#2D5A3D] flex items-center gap-2"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{statusMessage}</span>
        </div>
      )}

      {/* 3 Accounting Report Generators */}
      <section
        aria-label="Available Accounting Exports"
        className="grid grid-cols-1 md:grid-cols-3 border border-[#DFD6C7] bg-white divide-y md:divide-y-0 md:divide-x divide-[#DFD6C7]"
      >
        {catalog.map((report) => (
          <div key={report.type} className="p-5 flex flex-col justify-between gap-4">
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <FileSpreadsheet className="h-4 w-4 text-[#9A6B2F]" />
                <span className="font-mono text-[11px] text-[#5A4F47]">
                  {report.columns.length} columns
                </span>
              </div>
              <h2 className="font-sans text-base font-semibold text-[#1C1714]">
                {report.title}
              </h2>
              <p className="text-xs leading-relaxed text-[#5A4F47]">
                {report.description}
              </p>
            </div>
            <div>
              <Button
                variant="primary"
                size="sm"
                className="w-full"
                disabled={queueingType === report.type}
                onClick={() => void handleQueueExport(report.type)}
              >
                <span>
                  {queueingType === report.type
                    ? 'Queueing Export...'
                    : 'Queue Async CSV Export'}
                </span>
              </Button>
            </div>
          </div>
        ))}
      </section>

      {/* Export Job Queue & Private Download Ledger */}
      <section className="border border-[#DFD6C7] bg-white overflow-hidden">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-[#E6DDD0] px-5 py-4">
          <div>
            <h2 className="font-sans text-sm font-semibold text-[#1C1714]">
              Export Job Queue &amp; Private Vault Ledger
            </h2>
            <p className="text-xs text-[#5A4F47]">
              Exports execute asynchronously off the request thread; every download verifies MFA and writes an immutable audit_events entry.
            </p>
          </div>
          <span className="font-mono text-xs text-[#5A4F47]">
            {jobs.length} job{jobs.length === 1 ? '' : 's'}
          </span>
        </div>

        {jobs.length === 0 ? (
          <div className="px-5 py-9 text-center">
            <p className="text-sm font-medium text-[#1C1714]">
              No accounting CSV exports queued yet.
            </p>
            <p className="mt-1 text-xs text-[#5A4F47] max-w-md mx-auto">
              Select any report above to generate a SHA-256 verified, spreadsheet-injection-safe CSV export.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#DFD6C7] bg-[#FAF7F2] text-[11px] font-semibold uppercase tracking-[0.12em] text-[#5A4F47]">
                  <th className="py-2.5 px-5 whitespace-nowrap">Report &amp; File</th>
                  <th className="py-2.5 px-4 whitespace-nowrap">Status</th>
                  <th className="py-2.5 px-4 text-right whitespace-nowrap">Rows / Size</th>
                  <th className="py-2.5 px-4 whitespace-nowrap">SHA-256</th>
                  <th className="py-2.5 px-4 text-right whitespace-nowrap">Downloads</th>
                  <th className="py-2.5 px-5 text-right whitespace-nowrap">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E6DDD0] text-sm">
                {jobs.map((job) => (
                  <tr key={job.id} className="hover:bg-[#FAF7F2]">
                    <td className="py-3 px-5">
                      <p className="font-medium text-[#1C1714]">{job.reportTitle}</p>
                      <p className="font-mono text-[11px] text-[#5A4F47]">{job.fileName}</p>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <StatusIndicator
                        tone={
                          job.status === 'ready'
                            ? 'nominal'
                            : job.status === 'failed'
                              ? 'alert'
                              : 'warning'
                        }
                        label={job.status.toUpperCase()}
                      />
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-xs text-[#3E352F] whitespace-nowrap">
                      {job.rowCount} rows &middot; {formatBytes(job.byteSize)}
                    </td>
                    <td className="py-3 px-4 font-mono text-xs text-[#5A4F47] whitespace-nowrap">
                      {job.contentSha256 ? `${job.contentSha256.slice(0, 12)}...` : '—'}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-[#1C1714] whitespace-nowrap">
                      {job.downloadCount}
                    </td>
                    <td className="py-3 px-5 text-right whitespace-nowrap">
                      <Button
                        variant="secondary"
                        size="sm"
                        disabled={job.status !== 'ready' || downloadingId === job.id}
                        onClick={() => void handleDownload(job)}
                      >
                        <Download className="h-3.5 w-3.5" />
                        <span>
                          {downloadingId === job.id ? 'Downloading...' : 'Download CSV'}
                        </span>
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* OWASP CSV Safety Invariants */}
      <section className="border border-[#DFD6C7] bg-[#FAF7F2] px-5 py-4 flex items-start gap-3">
        <ShieldCheck className="h-4 w-4 text-[#2D5A3D] shrink-0 mt-0.5" />
        <p className="text-xs leading-relaxed text-[#3E352F]">
          <strong className="font-semibold text-[#1C1714]">
            Spreadsheet Injection Protection Active:
          </strong>{' '}
          All CSV cells neutralize leading formula triggers (
          <code className="font-mono">=</code>, <code className="font-mono">+</code>,{' '}
          <code className="font-mono">-</code>, <code className="font-mono">@</code>, tab,
          CR) with an apostrophe prefix, serve with{' '}
          <code className="font-mono">X-Content-Type-Options: nosniff</code> and{' '}
          <code className="font-mono">Cache-Control: no-store</code>, and log every download
          to <code className="font-mono">audit_events</code>.
        </p>
      </section>
    </div>
  );
}
