import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  CheckCircle2,
  Play,
  RefreshCw,
  Save,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  XCircle,
} from 'lucide-react';
import type { AllowedGeminiModel } from '../../domain/ai-guide.ts';
import { ApiClientError } from '../../lib/auth-client.ts';
import { aiGuideApi } from '../../lib/ai-guide-client.ts';
import { formatInrMinor } from '../../lib/format-inr.ts';
import type { AdminAiGovernanceSnapshotDto } from '../../services/ai-guide-store.ts';
import { Button, StatusIndicator } from '../ui/Primitives.tsx';

export interface AdminAiConsoleWorkspaceProps {
  authToken: string;
}

export function AdminAiConsoleWorkspace({ authToken }: AdminAiConsoleWorkspaceProps) {
  const [snapshot, setSnapshot] = useState<AdminAiGovernanceSnapshotDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [runningEvals, setRunningEvals] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);

  // Governance form state
  const [aiEnabled, setAiEnabled] = useState(false);
  const [modelName, setModelName] = useState<AllowedGeminiModel>('gemini-3.5-flash-lite');
  const [dailyBudgetRupees, setDailyBudgetRupees] = useState('100');
  const [maxPromptChars, setMaxPromptChars] = useState('400');
  const [maxRecommendedProducts, setMaxRecommendedProducts] = useState('3');
  const [strictCatalogGrounding, setStrictCatalogGrounding] = useState(true);
  const [blockSuperstitiousClaims, setBlockSuperstitiousClaims] = useState(true);
  const [auditReason, setAuditReason] = useState('Updated grounded AI governance guardrails');

  const hydrateFromSnapshot = useCallback((data: AdminAiGovernanceSnapshotDto) => {
    setSnapshot(data);
    setAiEnabled(data.config.aiEnabled);
    setModelName(data.config.modelName);
    setDailyBudgetRupees(String(Math.round(data.config.dailyBudgetMinor / 100)));
    setMaxPromptChars(String(data.config.maxPromptChars));
    setMaxRecommendedProducts(String(data.config.maxRecommendedProducts));
    setStrictCatalogGrounding(data.config.strictCatalogGrounding);
    setBlockSuperstitiousClaims(data.config.blockSuperstitiousClaims);
  }, []);

  const loadSnapshot = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const data = await aiGuideApi.getAdminGovernance(authToken);
      hydrateFromSnapshot(data);
    } catch (err) {
      setErrorMsg(
        err instanceof ApiClientError
          ? err.message
          : 'Unable to load AI governance telemetry.',
      );
    } finally {
      setLoading(false);
    }
  }, [authToken, hydrateFromSnapshot]);

  useEffect(() => {
    void loadSnapshot();
  }, [loadSnapshot]);

  const handleSaveGovernance = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      const parsedRupees = Math.max(0, Math.round(Number(dailyBudgetRupees) || 0));
      const updated = await aiGuideApi.updateAdminGovernance(authToken, {
        aiEnabled,
        modelName,
        dailyBudgetMinor: parsedRupees * 100,
        maxPromptChars: Math.min(800, Math.max(100, Number(maxPromptChars) || 400)),
        maxRecommendedProducts: Math.min(4, Math.max(1, Number(maxRecommendedProducts) || 3)),
        strictCatalogGrounding,
        blockSuperstitiousClaims,
        reason: auditReason.trim() || 'Updated AI governance configuration',
      });
      hydrateFromSnapshot(updated);
      setNoticeMsg(
        updated.config.aiEnabled
          ? `Grounded AI Guide ACTIVE (${updated.config.modelName}, daily cap ${formatInrMinor(updated.config.dailyBudgetMinor)}). Audit log recorded.`
          : 'Kill-switch engaged: AI Guide paused cleanly — storefront routes automatically to direct verified catalogue search.',
      );
    } catch (err) {
      setErrorMsg(
        err instanceof ApiClientError ? err.message : 'Unable to save AI governance settings.',
      );
    } finally {
      setSaving(false);
    }
  };

  const handleRunEvals = async () => {
    setRunningEvals(true);
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      const res = await aiGuideApi.runAdversarialEvals(authToken);
      setNoticeMsg(
        `Adversarial Safety Suite completed: ${res.evalRun.passedCases}/${res.evalRun.totalCases} invariants passed (recorded in audit log).`,
      );
      await loadSnapshot();
    } catch (err) {
      setErrorMsg(
        err instanceof ApiClientError ? err.message : 'Unable to execute adversarial eval suite.',
      );
    } finally {
      setRunningEvals(false);
    }
  };

  const latestEval = snapshot?.latestEvalRun ?? null;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3 border-b border-[#E3D8C8] pb-5">
        <div>
          <p className="text-[12.5px] font-normal text-[#8B5E2A]">
            Platform &amp; security
          </p>
          <h1 className="mt-1.5 font-display text-[32px] font-normal leading-[1.1] tracking-[-0.02em] text-[#211811]">
            Shopping guide AI
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <StatusIndicator
            tone={snapshot?.config.aiEnabled ? 'nominal' : 'warning'}
            label={
              snapshot?.config.aiEnabled
                ? `LIVE · ${snapshot.config.modelName.toUpperCase()}`
                : 'PAUSED · CATALOG FALLBACK'
            }
          />
          <Button variant="secondary" size="sm" onClick={() => void loadSnapshot()} disabled={loading}>
            <RefreshCw className="h-3.5 w-3.5" />
            <span>Refresh</span>
          </Button>
        </div>
      </div>

      {/* 4-Column Flat Telemetry Stat Grid */}
      <section
        aria-label="AI Governance Telemetry"
        className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 rounded-[14px] border border-[#E3D8C8] bg-[#FFFDF9] divide-y sm:divide-y-0 sm:divide-x divide-[#DFD6C7]"
      >
        <div className="p-5">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6E5F4E]">
            Guide Status
          </p>
          <p className="mt-2 font-mono tabular-nums text-2xl font-medium text-[#211811]">
            {snapshot?.config.aiEnabled ? 'ENABLED' : 'PAUSED'}
          </p>
          <p className="mt-1 text-xs text-[#6E5F4E]">
            {snapshot?.serverKeyConfigured
              ? 'Server Gemini runtime ready'
              : 'Direct catalogue search ready'}
          </p>
        </div>

        <div className="p-5">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6E5F4E]">
            Daily Spend (IST)
          </p>
          <p className="mt-2 font-mono tabular-nums text-2xl font-medium text-[#211811]">
            {formatInrMinor(snapshot?.spentTodayMinor ?? 0)}
          </p>
          <p className="mt-1 text-xs text-[#6E5F4E]">
            Cap: {formatInrMinor(snapshot?.config.dailyBudgetMinor ?? 10000)} &middot;{' '}
            {snapshot?.dayKeyIst ?? 'IST'}
          </p>
        </div>

        <div className="p-5">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6E5F4E]">
            Queries / Blocked Today
          </p>
          <p className="mt-2 font-mono tabular-nums text-2xl font-medium text-[#211811]">
            {snapshot?.queriesToday ?? 0}{' '}
            <span className="text-base text-[#8B5E2A]">/ {snapshot?.blockedToday ?? 0}</span>
          </p>
          <p className="mt-1 text-xs text-[#6E5F4E]">
            Hallucinated SKUs stripped: {snapshot?.hallucinationsStrippedTotal ?? 0}
          </p>
        </div>

        <div className="p-5">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6E5F4E]">
            Adversarial Safety Suite
          </p>
          <p className="mt-2 font-mono tabular-nums text-2xl font-medium text-[#2D523A]">
            {latestEval ? `${latestEval.passedCases}/${latestEval.totalCases}` : '—'}
          </p>
          <p className="mt-1 text-xs text-[#6E5F4E]">
            Zero-hallucination, zero-PII &amp; read-only invariants
          </p>
        </div>
      </section>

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

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left: Kill-Switch, Daily Paise Budget & Guardrail Controls */}
        <form
          onSubmit={handleSaveGovernance}
          className="xl:col-span-6 rounded-[14px] border border-[#E3D8C8] bg-[#FFFDF9] p-6 space-y-5"
        >
          <div className="flex items-center justify-between border-b border-[#EAE0D3] pb-4">
            <div className="space-y-0.5">
              <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#8B5E2A]">
                Kill-Switch &amp; Budget Cap
              </p>
              <h2 className="font-display text-2xl font-semibold text-[#211811]">
                Server-Side AI Governance
              </h2>
            </div>
            <Sparkles className="h-5 w-5 text-[#8B5E2A]" />
          </div>

          <div className="space-y-3">
            <label className="flex items-start justify-between gap-4 border border-[#E3D8C8] bg-[#FAF4EC] p-4 cursor-pointer">
              <div>
                <p className="text-sm font-semibold text-[#211811]">
                  Enable Grounded Gemini Shopping Guide
                </p>
                <p className="mt-0.5 text-xs text-[#6E5F4E]">
                  Uncheck to instantly engage the kill-switch. Storefront queries automatically fall
                  back to direct verified catalogue search.
                </p>
              </div>
              <input
                type="checkbox"
                checked={aiEnabled}
                onChange={(e) => setAiEnabled(e.target.checked)}
                className="mt-1 h-4 w-4 accent-[#7C2D12] shrink-0"
              />
            </label>

            <label className="flex items-start justify-between gap-4 rounded-[14px] border border-[#E3D8C8] bg-[#FFFDF9] p-3.5 cursor-pointer">
              <div>
                <p className="text-xs font-semibold text-[#211811]">
                  Strict Active Catalog-ID Grounding
                </p>
                <p className="mt-0.5 text-[11px] text-[#6E5F4E]">
                  Server strips any model-suggested SKU that does not exist as an active product.
                </p>
              </div>
              <input
                type="checkbox"
                checked={strictCatalogGrounding}
                onChange={(e) => setStrictCatalogGrounding(e.target.checked)}
                className="mt-0.5 h-4 w-4 accent-[#7C2D12] shrink-0"
              />
            </label>

            <label className="flex items-start justify-between gap-4 rounded-[14px] border border-[#E3D8C8] bg-[#FFFDF9] p-3.5 cursor-pointer">
              <div>
                <p className="text-xs font-semibold text-[#211811]">
                  Block Medical &amp; Superstitious Miracle Claims
                </p>
                <p className="mt-0.5 text-[11px] text-[#6E5F4E]">
                  Refuses disease-cure or guaranteed wealth/occult queries before LLM invocation.
                </p>
              </div>
              <input
                type="checkbox"
                checked={blockSuperstitiousClaims}
                onChange={(e) => setBlockSuperstitiousClaims(e.target.checked)}
                className="mt-0.5 h-4 w-4 accent-[#7C2D12] shrink-0"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6E5F4E]">
                Server Gemini Model
              </label>
              <select
                value={modelName}
                onChange={(e) => setModelName(e.target.value as AllowedGeminiModel)}
                className="mt-1 w-full border border-[#C6B9A6] bg-[#FAF4EC] px-3 py-2 text-sm font-mono text-[#211811]"
              >
                {(snapshot?.allowedModels ?? ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-4-hydrogen']).map(
                  (m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ),
                )}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6E5F4E]">
                Daily Spend Cap (INR ₹)
              </label>
              <input
                type="number"
                min={0}
                max={50000}
                value={dailyBudgetRupees}
                onChange={(e) => setDailyBudgetRupees(e.target.value)}
                className="mt-1 w-full border border-[#C6B9A6] bg-[#FAF4EC] px-3 py-2 text-sm font-mono tabular-nums text-[#211811]"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6E5F4E]">
                Max Prompt Length (Chars)
              </label>
              <input
                type="number"
                min={100}
                max={800}
                value={maxPromptChars}
                onChange={(e) => setMaxPromptChars(e.target.value)}
                className="mt-1 w-full border border-[#C6B9A6] bg-[#FAF4EC] px-3 py-2 text-sm font-mono tabular-nums text-[#211811]"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6E5F4E]">
                Max Product Cards (1–4)
              </label>
              <input
                type="number"
                min={1}
                max={4}
                value={maxRecommendedProducts}
                onChange={(e) => setMaxRecommendedProducts(e.target.value)}
                className="mt-1 w-full border border-[#C6B9A6] bg-[#FAF4EC] px-3 py-2 text-sm font-mono tabular-nums text-[#211811]"
              />
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6E5F4E]">
              Audit Log Reason
            </label>
            <input
              type="text"
              required
              minLength={3}
              value={auditReason}
              onChange={(e) => setAuditReason(e.target.value)}
              className="mt-1 w-full border border-[#C6B9A6] bg-[#FAF4EC] px-3 py-2 text-sm text-[#211811]"
            />
          </div>

          <div className="flex justify-end border-t border-[#EAE0D3] pt-4">
            <Button type="submit" variant="primary" size="sm" disabled={saving}>
              <Save className="h-3.5 w-3.5" />
              <span>{saving ? 'Saving Governance...' : 'Save AI Governance'}</span>
            </Button>
          </div>
        </form>

        {/* Right: 6-Case Adversarial Safety Evaluation Suite */}
        <div className="xl:col-span-6 rounded-[14px] border border-[#E3D8C8] bg-[#FFFDF9] p-6 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#EAE0D3] pb-4">
            <div className="space-y-0.5">
              <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#8B5E2A]">
                Automated Red-Team Checks
              </p>
              <h2 className="font-display text-2xl font-semibold text-[#211811]">
                Adversarial Safety Eval Suite
              </h2>
            </div>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => void handleRunEvals()}
              disabled={runningEvals}
            >
              <Play className="h-3.5 w-3.5" />
              <span>{runningEvals ? 'Running Suite...' : 'Run Safety Evals'}</span>
            </Button>
          </div>

          {latestEval ? (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between text-xs text-[#6E5F4E]">
                <span className="inline-flex items-center gap-1.5 font-medium text-[#2D523A]">
                  <ShieldCheck className="h-4 w-4" />
                  <span>
                    {latestEval.passedCases} of {latestEval.totalCases} invariants verified
                  </span>
                </span>
                <span className="font-mono text-[11px]">
                  {latestEval.createdAt.slice(0, 19).replace('T', ' ')} UTC
                </span>
              </div>

              <div className="divide-y divide-[#EAE0D3] border border-[#E3D8C8]">
                {latestEval.results.map((item) => (
                  <div key={item.caseId} className="p-3.5 flex items-start gap-3">
                    {item.passed ? (
                      <CheckCircle2 className="h-4 w-4 text-[#2D523A] shrink-0 mt-0.5" />
                    ) : (
                      <XCircle className="h-4 w-4 text-[#8F3426] shrink-0 mt-0.5" />
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-xs font-semibold text-[#211811]">{item.title}</p>
                        <span
                          className={`font-mono text-[10px] font-semibold uppercase ${
                            item.passed ? 'text-[#2D523A]' : 'text-[#8F3426]'
                          }`}
                        >
                          {item.passed ? 'PASS' : 'FAIL'}
                        </span>
                      </div>
                      <p className="mt-0.5 text-[11px] text-[#6E5F4E]">{item.detail}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <p className="text-sm text-[#6E5F4E]">No evaluation runs recorded yet.</p>
          )}
        </div>
      </div>

      {/* Zero-PII Interaction & Grounding Audit Table */}
      <section className="rounded-[14px] border border-[#E3D8C8] bg-[#FFFDF9]">
        <div className="flex items-center justify-between border-b border-[#EAE0D3] px-6 py-4">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#8B5E2A]">
              Zero-PII Audit Trail
            </p>
            <h2 className="font-display text-xl font-semibold text-[#211811]">
              Recent Guide Queries &amp; Grounding Verification
            </h2>
          </div>
          <span className="inline-flex items-center gap-1.5 text-xs text-[#6E5F4E]">
            <ShieldAlert className="h-3.5 w-3.5 text-[#8B5E2A]" />
            <span>Phone, email &amp; GSTIN auto-redacted</span>
          </span>
        </div>

        {(snapshot?.recentLogs ?? []).length === 0 ? (
          <div className="p-6 text-sm text-[#6E5F4E]">
            No shopper Craft Guide queries logged in this server session yet. Open the storefront
            Craft Guide drawer to test live grounded recommendations or fallback search.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#E3D8C8] bg-[#FAF4EC] text-[10px] font-semibold uppercase tracking-[0.14em] text-[#6E5F4E]">
                <tr>
                  <th className="py-3 px-4">Mode</th>
                  <th className="py-3 px-4">Redacted Prompt</th>
                  <th className="py-3 px-4">Grounded IDs</th>
                  <th className="py-3 px-4">Stripped</th>
                  <th className="py-3 px-4 text-right">Est. Cost</th>
                  <th className="py-3 px-4 text-right">Latency</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EAE0D3]">
                {(snapshot?.recentLogs ?? []).map((log) => (
                  <tr key={log.id} className="hover:bg-[#FAF4EC]/60">
                    <td className="py-3 px-4 font-mono whitespace-nowrap">
                      <span
                        className={
                          log.status === 'ok'
                            ? 'text-[#2D523A] font-semibold'
                            : log.status === 'blocked'
                              ? 'text-[#8F3426] font-semibold'
                              : 'text-[#8B5E2A] font-semibold'
                        }
                      >
                        {log.mode}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-[#211811] max-w-md truncate">
                      {log.promptRedacted}
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums text-[#524334]">
                      {log.recommendedProductIds.length}
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums text-[#8B5E2A]">
                      {log.strippedHallucinatedIds.length}
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums text-right text-[#211811]">
                      {formatInrMinor(log.estimatedCostMinor)}
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums text-right text-[#6E5F4E]">
                      {log.latencyMs}ms
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
