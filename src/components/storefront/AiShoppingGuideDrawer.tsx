import { useEffect, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Send,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import { ApiClientError } from '../../lib/auth-client.ts';
import { aiGuideApi } from '../../lib/ai-guide-client.ts';
import { resolveCatalogImage } from '../../lib/catalog-client.ts';
import { formatInrMinor } from '../../lib/format-inr.ts';
import type {
  PublicAiGuideStatusDto,
  PublicAiQueryResponseDto,
} from '../../services/ai-guide-store.ts';
import { Button, StatusIndicator } from '../ui/Primitives.tsx';

export interface AiShoppingGuideDrawerProps {
  open: boolean;
  onClose: () => void;
  onNavigate: (path: string) => void;
}

const SUGGESTED_PROMPTS = [
  'Hand-cast brass diya for evening sandhya under ₹1,500',
  'How do I inspect and care for a 5-mukhi Nepali Rudraksha?',
  'Thoughtful Griha Pravesh brass gifting pieces',
];

export function AiShoppingGuideDrawer({
  open,
  onClose,
  onNavigate,
}: AiShoppingGuideDrawerProps) {
  const [status, setStatus] = useState<PublicAiGuideStatusDto | null>(null);
  const [promptInput, setPromptInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [lastQuestion, setLastQuestion] = useState<string | null>(null);
  const [response, setResponse] = useState<PublicAiQueryResponseDto | null>(null);

  useEffect(() => {
    if (!open) return;
    let active = true;
    aiGuideApi
      .getPublicStatus()
      .then((res) => {
        if (active) setStatus(res);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [open]);

  if (!open) return null;

  const submitQuery = async (text: string) => {
    const trimmed = text.trim();
    if (trimmed.length < 2) return;
    setLoading(true);
    setErrorMsg(null);
    setLastQuestion(trimmed);
    try {
      const res = await aiGuideApi.queryGuide({ message: trimmed });
      setResponse(res);
      setPromptInput('');
    } catch (err) {
      setErrorMsg(
        err instanceof ApiClientError
          ? err.message
          : 'Unable to reach the Craft Guide right now. Please try again.',
      );
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void submitQuery(promptInput);
  };

  const modeTone =
    response?.mode === 'gemini_grounded'
      ? 'nominal'
      : response?.mode === 'guardrail_refusal'
        ? 'warning'
        : 'muted';

  const modeLabel =
    response?.mode === 'gemini_grounded'
      ? `Grounded Gemini (${response.modelName})`
      : response?.mode === 'catalog_search_fallback'
        ? 'Direct Catalogue Search'
        : response?.mode === 'guardrail_refusal'
          ? 'Read-Only Safety Guardrail'
          : response?.mode === 'upstream_error'
            ? 'Direct Catalogue Search · AI Unavailable'
            : status?.fallbackActive
              ? 'Direct Catalogue Mode'
              : 'Grounded Craft Guide';

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-[#1C1714]/45 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-label="CHINTAMANI Grounded Craft Guide"
    >
      <div className="relative flex h-full w-full max-w-lg flex-col border-l border-[#DFD6C7] bg-[#FAF7F2] text-[#1C1714] shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-[#DFD6C7] bg-white px-6 py-5">
          <div className="space-y-1">
            <p className="inline-flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.2em] text-[#9A6B2F]">
              <Sparkles className="h-3.5 w-3.5" />
              <span>CHINTAMANI Craft Guide</span>
            </p>
            <h2 className="font-display text-2xl font-semibold text-[#1C1714]">
              Grounded Shopping &amp; Care Assistant
            </h2>
            <div className="pt-0.5">
              <StatusIndicator tone={modeTone} label={modeLabel} />
            </div>
          </div>
          <button
            type="button"
            aria-label="Close Craft Guide"
            onClick={onClose}
            className="p-1.5 text-[#5A4F47] hover:text-[#1C1714] cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Scrollable Guidance Content */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
          {/* Calm Read-Only Disclosure */}
          <div className="border border-[#DFD6C7] bg-white p-4 text-xs text-[#5A4F47] space-y-1.5">
            <p className="inline-flex items-center gap-1.5 font-semibold text-[#1C1714]">
              <ShieldCheck className="h-3.5 w-3.5 text-[#2D5A3D]" />
              <span>Verified Active Catalogue Only · Strictly Read-Only</span>
            </p>
            <p className="leading-relaxed">
              Ask about brass patina care, Rudraksha inspection, or gifting budgets in INR. Every
              product recommendation links directly to an active CHINTAMANI piece — never invented
              SKUs, medical claims, or cart changes.
            </p>
          </div>

          {/* Starter Prompts (when no query yet) */}
          {!response && !loading && (
            <div className="space-y-2.5">
              <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#9A6B2F]">
                Suggested Questions
              </p>
              <div className="space-y-2">
                {SUGGESTED_PROMPTS.map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => void submitQuery(q)}
                    className="w-full border border-[#DFD6C7] bg-white px-4 py-3 text-left text-xs font-medium text-[#3E352F] hover:border-[#7C2D12] hover:text-[#7C2D12] transition-colors flex items-center justify-between gap-3 cursor-pointer"
                  >
                    <span>{q}</span>
                    <ArrowRight className="h-3.5 w-3.5 shrink-0 text-[#9A6B2F]" />
                  </button>
                ))}
              </div>
            </div>
          )}

          {errorMsg && (
            <div className="border-l-2 border-[#991B1B] bg-[#FEF2F2] px-4 py-3 text-xs text-[#991B1B] flex items-start gap-2">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {loading && (
            <div className="border border-[#DFD6C7] bg-white p-6 text-sm text-[#5A4F47]">
              Checking active CHINTAMANI catalogue and care notes...
            </div>
          )}

          {/* Grounded Reply Block */}
          {response && !loading && (
            <div className="space-y-5">
              {lastQuestion && (
                <div className="border-l-2 border-[#9A6B2F] bg-[#F3ECE1]/60 px-4 py-2.5 text-xs text-[#3E352F]">
                  <span className="font-semibold uppercase tracking-[0.12em] text-[#9A6B2F] block text-[10px]">
                    Your Question
                  </span>
                  <span className="mt-0.5 block">{lastQuestion}</span>
                </div>
              )}

              {response.statusBanner && (
                <div className="border-l-2 border-[#9A6B2F] bg-[#FFFBEB] px-4 py-3 text-xs text-[#92400E]">
                  {response.statusBanner}
                </div>
              )}

              {response.piiWasRedacted && (
                <div className="border border-[#DFD6C7] bg-white px-3.5 py-2 text-[11px] text-[#5A4F47]">
                  Personal phone/email details were redacted automatically before processing.
                </div>
              )}

              {/* Answer Card (Safe React text node — zero raw HTML) */}
              <div className="border border-[#DFD6C7] bg-white p-5 space-y-3">
                <p className="text-sm leading-7 text-[#1C1714] whitespace-pre-line">
                  {response.answer}
                </p>

                {response.careTips.length > 0 && (
                  <div className="border-t border-[#E6DDD0] pt-3 space-y-1.5">
                    <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[#9A6B2F]">
                      Care &amp; Preparation Notes
                    </p>
                    <ul className="space-y-1 text-xs text-[#3E352F]">
                      {response.careTips.map((tip) => (
                        <li key={tip} className="flex items-start gap-2">
                          <span className="text-[#9A6B2F]">&mdash;</span>
                          <span>{tip}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>

              {/* Grounded Active Product Cards (Authoritative CatalogStore INR Prices) */}
              {response.products.length > 0 && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#9A6B2F]">
                      Verified Catalogue Matches ({response.products.length})
                    </p>
                    <span className="font-mono text-[10px] text-[#5A4F47]">
                      Tax-inclusive MRP
                    </span>
                  </div>

                  <div className="space-y-2.5">
                    {response.products.map((prod) => (
                      <div
                        key={prod.id}
                        className="border border-[#DFD6C7] bg-white p-3.5 flex items-center gap-3.5"
                      >
                        <img
                          src={resolveCatalogImage(prod.imageKey, prod.imageUrl)}
                          alt={prod.title}
                          className="h-16 w-16 object-cover border border-[#E6DDD0] bg-[#F3ECE1] shrink-0"
                        />
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#9A6B2F]">
                            {prod.categoryName}
                          </p>
                          <p className="text-sm font-semibold text-[#1C1714] truncate">
                            {prod.title}
                          </p>
                          <p className="text-[11px] text-[#5A4F47] truncate">
                            {prod.materialSummary}
                          </p>
                          <div className="pt-1 flex items-center justify-between gap-2">
                            <span className="font-mono tabular-nums text-xs font-semibold text-[#1C1714]">
                              {formatInrMinor(prod.minMrpMinor)}
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                onClose();
                                onNavigate(prod.canonicalPath);
                              }}
                              className="inline-flex items-center gap-1 text-[11px] font-semibold uppercase tracking-[0.12em] text-[#7C2D12] hover:underline cursor-pointer"
                            >
                              <span>View Piece</span>
                              <ArrowRight className="h-3 w-3" />
                            </button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Follow-up prompts */}
              {response.followUpPrompts.length > 0 && (
                <div className="space-y-2">
                  <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[#5A4F47]">
                    Continue Exploring
                  </p>
                  <div className="space-y-1.5">
                    {response.followUpPrompts.map((fp) => (
                      <button
                        key={fp}
                        type="button"
                        onClick={() => void submitQuery(fp)}
                        className="w-full border border-[#DFD6C7] bg-white px-3.5 py-2 text-left text-xs text-[#3E352F] hover:border-[#7C2D12] hover:text-[#7C2D12] cursor-pointer"
                      >
                        {fp}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer Query Bar */}
        <form
          onSubmit={handleSubmit}
          className="border-t border-[#DFD6C7] bg-white px-5 py-4 space-y-2"
        >
          <div className="flex gap-2">
            <input
              type="text"
              value={promptInput}
              onChange={(e) => setPromptInput(e.target.value)}
              maxLength={status?.maxPromptChars ?? 400}
              placeholder="Ask about brass care, Rudraksha, or gifts in ₹..."
              aria-label="Ask CHINTAMANI Craft Guide"
              className="flex-1 border border-[#C6B9A6] bg-[#FAF7F2] px-3.5 py-2.5 text-sm text-[#1C1714] focus:border-[#7C2D12] focus:bg-white focus:outline-none"
            />
            <Button type="submit" variant="primary" size="md" disabled={loading || promptInput.trim().length < 2}>
              <Send className="h-4 w-4" />
              <span className="sr-only sm:not-sr-only">Ask</span>
            </Button>
          </div>
          <p className="text-[10px] text-[#786B60] flex items-center justify-between">
            <span>Server-grounded · Zero PII stored</span>
            <span className="font-mono tabular-nums">
              {promptInput.length}/{status?.maxPromptChars ?? 400}
            </span>
          </p>
        </form>
      </div>
    </div>
  );
}
