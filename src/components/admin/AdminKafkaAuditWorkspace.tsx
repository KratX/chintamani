import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Clock,
  Play,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { ApiClientError, type AdminSecurityOverviewDto } from '../../lib/auth-client.ts';
import { pipelineApi, type PipelineOverviewDto } from '../../lib/pipeline-client.ts';
import { Button, StatusIndicator } from '../ui/Primitives.tsx';

export interface AdminKafkaAuditWorkspaceProps {
  authToken: string;
  securityOverview: AdminSecurityOverviewDto | null;
}

export function AdminKafkaAuditWorkspace({
  authToken,
  securityOverview,
}: AdminKafkaAuditWorkspaceProps) {
  const [overview, setOverview] = useState<PipelineOverviewDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);
  const [discardTargetId, setDiscardTargetId] = useState<string | null>(null);
  const [discardReason, setDiscardReason] = useState('');

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const data = await pipelineApi.getAdminPipelineOverview(authToken);
      setOverview(data);
    } catch (err) {
      setErrorMsg(
        err instanceof ApiClientError ? err.message : 'Unable to load Kafka & QStash pipeline overview.',
      );
    } finally {
      setLoading(false);
    }
  }, [authToken]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const handlePublishOutbox = async () => {
    setBusyAction('publish');
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      const res = await pipelineApi.publishPendingOutbox(authToken);
      setNoticeMsg(
        `Published ${res.publishedCount} outbox event(s) · Consumed ${res.consumedCount} · DLQ ${res.dlqCount}.`,
      );
      await loadOverview();
    } catch (err) {
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Failed to publish outbox.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleSimulateDrill = async () => {
    setBusyAction('drill');
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      const { message } = await pipelineApi.simulateDlqDrill(authToken);
      setNoticeMsg(`Created zero-PII DLQ ops drill (${message.id.slice(0, 8)}).`);
      await loadOverview();
    } catch (err) {
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Unable to run DLQ ops drill.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleReplayDlq = async (dlqId: string) => {
    setBusyAction(`replay:${dlqId}`);
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      const { message } = await pipelineApi.replayDlqMessage(authToken, dlqId);
      setNoticeMsg(
        `Replayed DLQ event ${message.eventType} cleanly (attempt #${message.replayCount}).`,
      );
      await loadOverview();
    } catch (err) {
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Failed to replay DLQ message.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleConfirmDiscard = async (dlqId: string) => {
    const cleanReason = discardReason.trim();
    if (cleanReason.length < 3) {
      setErrorMsg('Enter a short audit reason (min 3 characters) before discarding a DLQ event.');
      return;
    }
    setBusyAction(`discard:${dlqId}`);
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      await pipelineApi.discardDlqMessage(authToken, dlqId, cleanReason);
      setDiscardTargetId(null);
      setDiscardReason('');
      setNoticeMsg('DLQ event discarded and recorded in immutable audit_events.');
      await loadOverview();
    } catch (err) {
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Failed to discard DLQ message.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleRunDueQStash = async () => {
    setBusyAction('qstash');
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      const res = await pipelineApi.runDueQStashTriggers(authToken);
      setNoticeMsg(`Executed ${res.executedCount} due Upstash QStash delayed trigger(s).`);
      await loadOverview();
    } catch (err) {
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Failed to execute due triggers.');
    } finally {
      setBusyAction(null);
    }
  };

  const auditEvents = securityOverview?.recentAuditEvents ?? [];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3 border-b border-[#E3D8C8] pb-5">
        <div>
          <p className="text-[12.5px] font-normal text-[#8B5E2A]">
            Platform &amp; security
          </p>
          <h1 className="mt-1.5 font-display text-[32px] font-normal leading-[1.1] tracking-[-0.02em] text-[#211811]">
            Activity &amp; settings
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <StatusIndicator tone="nominal" label="Zero-PII Kafka Enforced" />
          <Button variant="secondary" size="sm" onClick={() => void loadOverview()} disabled={loading}>
            <RefreshCw className="h-3.5 w-3.5" />
            <span>Refresh</span>
          </Button>
        </div>
      </div>

      {errorMsg && (
        <div className="border-l-2 border-[#8F3426] bg-[#FBF1EE] px-4 py-3 text-sm text-[#8F3426]">
          {errorMsg}
        </div>
      )}
      {noticeMsg && (
        <div className="border-l-2 border-[#2D5A3D] bg-[#EEF4EF] px-4 py-3 text-sm text-[#2D523A]">
          {noticeMsg}
        </div>
      )}

      {/* 4-Column Pipeline Stat Grid */}
      <section
        aria-label="Event Pipeline Summary"
        className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 rounded-[14px] border border-[#E3D8C8] bg-[#FFFDF9] divide-y sm:divide-y-0 sm:divide-x divide-[#DFD6C7]"
      >
        <div className="p-5">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6E5F4E]">
            Pending Outbox
          </p>
          <p className="mt-2 font-mono tabular-nums text-2xl font-medium text-[#211811]">
            {overview?.counts.outboxPending ?? 0}
          </p>
          <p className="mt-1 text-xs text-[#6E5F4E]">
            Mode: <span className="font-mono">{overview?.kafka.mode ?? 'loading'}</span>
          </p>
        </div>

        <div className="p-5">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6E5F4E]">
            Published / Inbox Deduped
          </p>
          <p className="mt-2 font-mono tabular-nums text-2xl font-medium text-[#2D523A]">
            {overview?.counts.outboxPublished ?? 0}{' '}
            <span className="text-base text-[#6E5F4E]">/ {overview?.counts.inboxProcessed ?? 0}</span>
          </p>
          <p className="mt-1 text-xs text-[#6E5F4E]">Transactional outbox &amp; idempotent inbox</p>
        </div>

        <div className="p-5">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6E5F4E]">
            Open DLQ Messages
          </p>
          <p
            className={`mt-2 font-mono tabular-nums text-2xl font-medium ${
              (overview?.counts.dlqOpen ?? 0) > 0 ? 'text-[#8F3426]' : 'text-[#211811]'
            }`}
          >
            {overview?.counts.dlqOpen ?? 0}
          </p>
          <p className="mt-1 text-xs text-[#6E5F4E]">Replayable after zero-PII verification</p>
        </div>

        <div className="p-5">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6E5F4E]">
            Scheduled QStash Jobs
          </p>
          <p className="mt-2 font-mono tabular-nums text-2xl font-medium text-[#211811]">
            {overview?.counts.qstashScheduled ?? 0}
          </p>
          <p className="mt-1 text-xs text-[#6E5F4E]">
            <span className="font-mono">{overview?.qstash.mode ?? 'loading'}</span>
          </p>
        </div>
      </section>

      {/* Aiven Free Kafka 5-Topic Monitor */}
      <section className="rounded-[14px] border border-[#E3D8C8] bg-[#FFFDF9] p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-[#EAE0D3] pb-4">
          <div className="flex items-center gap-2">
            <Activity className="h-4 w-4 text-[#211811]" />
            <div>
              <h2 className="text-sm font-semibold text-[#211811]">
                Aiven Free Kafka · 5 Strictly Zero-PII Topics
              </h2>
              <p className="text-xs text-[#6E5F4E]">
                Payloads carry only opaque UUIDs, order numbers, and status codes. Emails, phone numbers, and addresses are blocked by runtime guard.
              </p>
            </div>
          </div>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => void handlePublishOutbox()}
            disabled={busyAction === 'publish'}
          >
            <Play className="h-3.5 w-3.5" />
            <span>{busyAction === 'publish' ? 'Publishing...' : 'Publish Pending Outbox'}</span>
          </Button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          {(overview?.kafka.topics ?? []).map((topic) => {
            const topicCount =
              overview?.recentOutbox.filter((evt) => evt.topic === topic).length ?? 0;
            return (
              <div key={topic} className="border border-[#EAE0D3] bg-[#FAF4EC] px-3.5 py-3">
                <p className="font-mono text-xs font-semibold text-[#211811] truncate">{topic}</p>
                <p className="mt-1 font-mono tabular-nums text-[11px] text-[#6E5F4E]">
                  {topicCount} recent event(s)
                </p>
              </div>
            );
          })}
        </div>
      </section>

      {/* Dead-Letter Queue (DLQ) Replay & Ops Drill */}
      <section className="rounded-[14px] border border-[#E3D8C8] bg-[#FFFDF9] overflow-hidden">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-[#EAE0D3] px-5 py-4">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-[#B45309]" />
            <div>
              <h2 className="text-sm font-semibold text-[#211811]">
                Dead-Letter Queue (commerce.dlq)
              </h2>
              <p className="text-xs text-[#6E5F4E]">
                Failed consumer executions land here for auditable replay or explicit discard.
              </p>
            </div>
          </div>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => void handleSimulateDrill()}
            disabled={busyAction === 'drill'}
          >
            <Activity className="h-3.5 w-3.5" />
            <span>{busyAction === 'drill' ? 'Creating...' : 'Run DLQ Ops Drill'}</span>
          </Button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#E3D8C8] bg-[#FAF4EC] text-[11px] font-semibold uppercase tracking-[0.12em] text-[#6E5F4E]">
                <th className="py-2.5 px-4 whitespace-nowrap">Topic / Event</th>
                <th className="py-2.5 px-3 whitespace-nowrap">Consumer Group</th>
                <th className="py-2.5 px-3 whitespace-nowrap">Status</th>
                <th className="py-2.5 px-3">Error &amp; Zero-PII Ref</th>
                <th className="py-2.5 px-4 text-right whitespace-nowrap">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EAE0D3] text-xs">
              {(overview?.dlqMessages ?? []).map((msg) => (
                <tr key={msg.id} className="hover:bg-[#FAF4EC]">
                  <td className="py-3 px-4 whitespace-nowrap">
                    <p className="font-mono font-semibold text-[#211811]">{msg.eventType}</p>
                    <p className="font-mono text-[11px] text-[#6E5F4E]">{msg.topic}</p>
                  </td>
                  <td className="py-3 px-3 font-mono text-[#524334] whitespace-nowrap">
                    {msg.consumerGroup}
                  </td>
                  <td className="py-3 px-3 whitespace-nowrap">
                    <StatusIndicator
                      tone={
                        msg.status === 'replayed'
                          ? 'nominal'
                          : msg.status === 'open'
                            ? 'alert'
                            : 'muted'
                      }
                      label={`${msg.status} (${msg.replayCount}×)`}
                    />
                  </td>
                  <td className="py-3 px-3 text-[#524334] max-w-[220px]">
                    <p className="truncate" title={msg.errorMessage}>
                      {msg.errorMessage}
                    </p>
                    <p className="mt-0.5 font-mono text-[10px] text-[#786B60] truncate">
                      {JSON.stringify(msg.payloadJson)}
                    </p>
                  </td>
                  <td className="py-3 px-4 text-right whitespace-nowrap">
                    {msg.status !== 'discarded' ? (
                      <div className="inline-flex items-center gap-2">
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => void handleReplayDlq(msg.id)}
                          disabled={busyAction === `replay:${msg.id}`}
                        >
                          <RotateCcw className="h-3 w-3" />
                          <span>Replay</span>
                        </Button>
                        <button
                          type="button"
                          onClick={() => {
                            setDiscardTargetId((prev) => (prev === msg.id ? null : msg.id));
                            setDiscardReason('');
                          }}
                          aria-label={`Discard DLQ event ${msg.id}`}
                          className="p-1.5 text-[#786B60] hover:text-[#8F3426] cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ) : (
                      <span className="text-[11px] text-[#786B60]">Closed</span>
                    )}
                  </td>
                </tr>
              ))}
              {(overview?.dlqMessages ?? []).length === 0 && (
                <tr>
                  <td colSpan={5} className="py-7 px-5 text-center text-[#6E5F4E]">
                    No failed Kafka messages in DLQ. Use &ldquo;Run DLQ Ops Drill&rdquo; to verify replay and audit logging safely.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {discardTargetId && (
          <div className="border-t border-[#E3D8C8] bg-[#FAF4EC] px-5 py-4 flex flex-col sm:flex-row sm:items-center gap-3">
            <input
              type="text"
              value={discardReason}
              onChange={(e) => setDiscardReason(e.target.value)}
              placeholder="Audit reason for discarding this DLQ message..."
              className="flex-1 border border-[#C6B9A6] bg-white px-3 py-1.5 text-xs text-[#211811] focus:border-[#211811] focus:outline-none"
            />
            <div className="flex items-center gap-2 shrink-0">
              <Button
                variant="primary"
                size="sm"
                onClick={() => void handleConfirmDiscard(discardTargetId)}
                disabled={busyAction === `discard:${discardTargetId}`}
              >
                Confirm Discard
              </Button>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  setDiscardTargetId(null);
                  setDiscardReason('');
                }}
              >
                Cancel
              </Button>
            </div>
          </div>
        )}
      </section>

      {/* Upstash QStash Delayed Triggers */}
      <section className="rounded-[14px] border border-[#E3D8C8] bg-[#FFFDF9] overflow-hidden">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-[#EAE0D3] px-5 py-4">
          <div className="flex items-center gap-2">
            <Clock className="h-4 w-4 text-[#8B5E2A]" />
            <div>
              <h2 className="text-sm font-semibold text-[#211811]">
                Upstash QStash Delayed Triggers (No Neon Polling)
              </h2>
              <p className="text-xs text-[#6E5F4E]">
                Post-delivery review invitations (T+5 days), backorder notices, and scheduled callbacks authenticated via HMAC signatures.
              </p>
            </div>
          </div>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => void handleRunDueQStash()}
            disabled={busyAction === 'qstash'}
          >
            <Play className="h-3.5 w-3.5" />
            <span>{busyAction === 'qstash' ? 'Executing...' : 'Run Due Triggers'}</span>
          </Button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#E3D8C8] bg-[#FAF4EC] text-[11px] font-semibold uppercase tracking-[0.12em] text-[#6E5F4E]">
                <th className="py-2.5 px-5 whitespace-nowrap">Job Type</th>
                <th className="py-2.5 px-4 whitespace-nowrap">Target Entity</th>
                <th className="py-2.5 px-4 whitespace-nowrap">Status</th>
                <th className="py-2.5 px-4 whitespace-nowrap">Scheduled For (UTC)</th>
                <th className="py-2.5 px-5 whitespace-nowrap">Callback Path</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EAE0D3] text-xs">
              {(overview?.delayedJobs ?? []).map((job) => (
                <tr key={job.id} className="hover:bg-[#FAF4EC]">
                  <td className="py-3 px-5 font-mono font-medium text-[#211811] whitespace-nowrap">
                    {job.jobType}
                  </td>
                  <td className="py-3 px-4 font-mono text-[#524334] whitespace-nowrap">
                    {job.targetEntityId}
                  </td>
                  <td className="py-3 px-4 whitespace-nowrap">
                    <StatusIndicator
                      tone={job.status === 'dispatched' ? 'nominal' : 'warning'}
                      label={job.status}
                    />
                  </td>
                  <td className="py-3 px-4 font-mono text-[#6E5F4E] whitespace-nowrap">
                    {job.scheduledFor.slice(0, 19).replace('T', ' ')}
                  </td>
                  <td className="py-3 px-5 font-mono text-[#6E5F4E] whitespace-nowrap">
                    {job.callbackPath}
                  </td>
                </tr>
              ))}
              {(overview?.delayedJobs ?? []).length === 0 && (
                <tr>
                  <td colSpan={5} className="py-7 px-5 text-center text-[#6E5F4E]">
                    No delayed QStash triggers scheduled yet. Marking an order Delivered schedules a T+5d review invitation automatically.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Recent Zero-PII Outbox Events */}
      <section className="rounded-[14px] border border-[#E3D8C8] bg-[#FFFDF9] overflow-hidden">
        <div className="border-b border-[#EAE0D3] px-5 py-4">
          <h2 className="text-sm font-semibold text-[#211811]">
            Recent Transactional Outbox Events (Zero-PII Verified)
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#E3D8C8] bg-[#FAF4EC] text-[11px] font-semibold uppercase tracking-[0.12em] text-[#6E5F4E]">
                <th className="py-2.5 px-5 whitespace-nowrap">Timestamp</th>
                <th className="py-2.5 px-4 whitespace-nowrap">Topic &amp; Event</th>
                <th className="py-2.5 px-4 whitespace-nowrap">Status</th>
                <th className="py-2.5 px-5">Opaque Payload</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EAE0D3] text-xs">
              {(overview?.recentOutbox ?? []).slice(0, 12).map((evt) => (
                <tr key={evt.id} className="hover:bg-[#FAF4EC]">
                  <td className="py-3 px-5 font-mono text-[#6E5F4E] whitespace-nowrap">
                    {evt.createdAt.slice(0, 19).replace('T', ' ')}
                  </td>
                  <td className="py-3 px-4 whitespace-nowrap">
                    <span className="font-mono font-medium text-[#211811]">{evt.eventType}</span>
                    <span className="ml-2 font-mono text-[11px] text-[#786B60]">{evt.topic}</span>
                  </td>
                  <td className="py-3 px-4 whitespace-nowrap">
                    <StatusIndicator
                      tone={evt.status === 'published' ? 'nominal' : evt.status === 'dlq' ? 'alert' : 'warning'}
                      label={evt.status}
                    />
                  </td>
                  <td className="py-3 px-5 font-mono text-[11px] text-[#6E5F4E] max-w-md truncate">
                    {JSON.stringify(evt.payloadJson)}
                  </td>
                </tr>
              ))}
              {(overview?.recentOutbox ?? []).length === 0 && (
                <tr>
                  <td colSpan={4} className="py-6 px-5 text-center text-[#6E5F4E]">
                    No outbox events recorded yet. Confirmed orders and status changes publish zero-PII events here.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Immutable Audit Events Ledger */}
      <section className="rounded-[14px] border border-[#E3D8C8] bg-[#FFFDF9] overflow-hidden">
        <div className="flex items-center justify-between border-b border-[#EAE0D3] px-5 py-4">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-[#2D523A]" />
            <h2 className="text-sm font-semibold text-[#211811]">
              Immutable Owner &amp; Security Audit Ledger (audit_events)
            </h2>
          </div>
          <span className="font-mono text-[11px] text-[#6E5F4E]">
            {securityOverview?.mfa.remainingRecoveryCodes ?? 0} MFA recovery codes left
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#E3D8C8] bg-[#FAF4EC] text-[11px] font-semibold uppercase tracking-[0.12em] text-[#6E5F4E]">
                <th className="py-2.5 px-5 whitespace-nowrap">Timestamp (UTC)</th>
                <th className="py-2.5 px-4 whitespace-nowrap">Action</th>
                <th className="py-2.5 px-4 whitespace-nowrap">Actor</th>
                <th className="py-2.5 px-5">Reason</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EAE0D3] text-xs">
              {auditEvents.slice(0, 20).map((evt) => (
                <tr key={evt.id} className="hover:bg-[#FAF4EC]">
                  <td className="py-3 px-5 font-mono text-[#6E5F4E] whitespace-nowrap">
                    {evt.createdAt.slice(0, 19).replace('T', ' ')}
                  </td>
                  <td className="py-3 px-4 font-mono font-medium text-[#211811] whitespace-nowrap">
                    {evt.action}
                  </td>
                  <td className="py-3 px-4 text-[#524334] whitespace-nowrap">{evt.actorType}</td>
                  <td className="py-3 px-5 text-[#6E5F4E]">{evt.reason ?? '—'}</td>
                </tr>
              ))}
              {auditEvents.length === 0 && (
                <tr>
                  <td colSpan={4} className="py-6 px-5 text-center text-[#6E5F4E]">
                    No audit events recorded yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
