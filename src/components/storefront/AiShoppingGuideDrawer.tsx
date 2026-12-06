import { useEffect, useState, type FormEvent } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { AlertCircle, ArrowRight, BookOpen, Send, X } from 'lucide-react';
import { ApiClientError } from '../../lib/auth-client.ts';
import { aiGuideApi } from '../../lib/ai-guide-client.ts';
import { resolveCatalogImage } from '../../lib/catalog-client.ts';
import { formatInrMinor } from '../../lib/format-inr.ts';
import type {
  PublicAiGuideStatusDto,
  PublicAiQueryResponseDto,
} from '../../services/ai-guide-store.ts';
import { usePrefersReducedMotion } from '../motion/AnimePrimitives.tsx';
import { EditorialImage, LuxButton } from './StorefrontMotifs.tsx';

export interface AiShoppingGuideDrawerProps {
  open: boolean;
  onClose: () => void;
  onNavigate: (path: string) => void;
}

const SUGGESTED_PROMPTS = [
  'Sand-cast brass diya for evening sandhya under ₹1,500',
  'How do I inspect and care for a 5-mukhi Nepali Rudraksha?',
  'Brass housewarming gift pieces ready to ship',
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
  const reduced = usePrefersReducedMotion();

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

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: reduced ? 0 : 0.18 }}
          className="fixed inset-0 z-50 flex justify-end bg-[#1a211b]/55"
          role="dialog"
          aria-modal="true"
          aria-label="CHINTAMANI Craft Guide"
        >
          <button
            type="button"
            aria-label="Close Craft Guide overlay"
            onClick={onClose}
            className="flex-1 cursor-pointer"
          />
          <motion.div
            initial={reduced ? undefined : { x: '100%' }}
            animate={{ x: 0 }}
            exit={reduced ? undefined : { x: '100%' }}
            transition={{ duration: reduced ? 0 : 0.26, ease: [0.22, 1, 0.36, 1] }}
            className="relative flex h-full w-full max-w-lg flex-col border-l border-[var(--line-strong)] bg-[var(--g-main)] text-[var(--ink)] shadow-[0_24px_64px_rgba(26,33,27,0.24)]"
          >
            <div className="flex items-start justify-between gap-4 border-b border-[var(--line)] bg-[var(--card)] px-6 py-5">
              <div className="space-y-1">
                <p className="inline-flex items-center gap-1.5 text-[13px] font-medium text-[var(--action)]">
                  <BookOpen className="h-3.5 w-3.5" />
                  <span>Catalogue &amp; material reference</span>
                </p>
                <h2 className="font-display text-[24px] font-normal text-[var(--ink)]">
                  Craft &amp; Care Guide
                </h2>
                <p className="text-[14px] text-[var(--muted)]">
                  Answers grounded strictly in our active catalogue and material notes.
                </p>
              </div>
              <button
                type="button"
                aria-label="Close Craft Guide"
                onClick={onClose}
                className="h-11 w-11 -mr-2 -mt-1 inline-flex items-center justify-center rounded-[var(--r-btn)] text-[var(--muted)] hover:text-[var(--ink)] hover:bg-[var(--g-main)] transition-colors cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto gallery-scroll px-6 py-5 space-y-5">
              {!response && !loading && (
                <div className="space-y-3">
                  <p className="text-[13px] font-medium text-[var(--muted)]">
                    Common material &amp; gifting questions
                  </p>
                  <div className="space-y-2.5">
                    {SUGGESTED_PROMPTS.map((q) => (
                      <button
                        key={q}
                        type="button"
                        onClick={() => void submitQuery(q)}
                        className="w-full min-h-[44px] rounded-[var(--r-md)] border border-[var(--line)] bg-[var(--card)] px-4 py-3 text-left text-[14px] font-medium text-[var(--ink)] hover:border-[var(--ink)] hover:text-[var(--action)] transition-colors flex items-center justify-between gap-3 cursor-pointer"
                      >
                        <span>{q}</span>
                        <ArrowRight className="h-4 w-4 shrink-0 text-[var(--muted)]" />
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {errorMsg && (
                <div className="rounded-[var(--r-md)] border border-[#9b2c2c]/35 bg-[#fef2f2] px-4 py-3 text-[14px] text-[#9b2c2c] flex items-start gap-2.5">
                  <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>{errorMsg}</span>
                </div>
              )}

              {loading && (
                <div className="rounded-[var(--r-md)] border border-[var(--line)] bg-[var(--card)] p-5 text-[15px] text-[var(--muted)]">
                  Checking active catalogue and care notes...
                </div>
              )}

              {response && !loading && (
                <div className="space-y-5">
                  {lastQuestion && (
                    <div className="rounded-[var(--r-md)] border border-[var(--line)] bg-[var(--g-alt)] px-4 py-3 text-[14px] text-[var(--ink-soft)]">
                      <span className="text-[var(--muted)] block text-[13px]">Question</span>
                      <span className="mt-0.5 block font-medium text-[var(--ink)]">
                        {lastQuestion}
                      </span>
                    </div>
                  )}

                  {response.statusBanner && (
                    <div className="rounded-[var(--r-md)] border border-[var(--line)] bg-[var(--card)] px-4 py-3 text-[14px] text-[var(--ink-soft)]">
                      {response.statusBanner}
                    </div>
                  )}

                  {response.piiWasRedacted && (
                    <div className="rounded-[var(--r-md)] border border-[var(--line)] bg-[var(--card)] px-4 py-2.5 text-[13px] text-[var(--muted)]">
                      Personal phone or email details were redacted before processing.
                    </div>
                  )}

                  <div className="rounded-[var(--r-md)] border border-[var(--line)] bg-[var(--card)] p-5 space-y-3.5">
                    <p className="text-[15px] leading-[1.7] text-[var(--ink)] whitespace-pre-line">
                      {response.answer}
                    </p>

                    {response.careTips.length > 0 && (
                      <div className="border-t border-[var(--line)] pt-3.5 space-y-2">
                        <p className="text-[13px] font-medium text-[var(--muted)]">
                          Care &amp; handling
                        </p>
                        <ul className="space-y-1.5 text-[14px] text-[var(--ink-soft)]">
                          {response.careTips.map((tip) => (
                            <li key={tip} className="flex items-start gap-2">
                              <span className="text-[var(--action)]">&ndash;</span>
                              <span>{tip}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>

                  {response.products.length > 0 && (
                    <div className="space-y-3">
                      <div className="flex items-center justify-between text-[13px] text-[var(--muted)]">
                        <span>Matching objects ({response.products.length})</span>
                        <span className="font-mono">Tax-inclusive MRP</span>
                      </div>

                      <div className="space-y-2.5">
                        {response.products.map((prod) => (
                          <div
                            key={prod.id}
                            className="rounded-[var(--r-md)] border border-[var(--line)] bg-[var(--card)] p-3.5 flex items-center gap-3.5"
                          >
                            <div className="h-14 w-16 rounded-[var(--r-btn)] bg-[var(--g-alt)] border border-[var(--line)] overflow-hidden shrink-0">
                              <EditorialImage
                                src={resolveCatalogImage(prod.imageKey, prod.imageUrl)}
                                alt={prod.title}
                                fallbackTitle={prod.title}
                                className="h-full w-full object-cover"
                              />
                            </div>
                            <div className="min-w-0 flex-1 space-y-0.5">
                              <p className="text-[13px] text-[var(--muted)]">{prod.categoryName}</p>
                              <p className="font-display text-[17px] text-[var(--ink)] truncate">
                                {prod.title}
                              </p>
                              <div className="pt-1 flex items-center justify-between gap-2">
                                <span className="font-mono tabular-nums text-[14px] font-medium text-[var(--ink)]">
                                  {formatInrMinor(prod.minMrpMinor)}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => {
                                    onClose();
                                    onNavigate(prod.canonicalPath);
                                  }}
                                  className="ts-link text-[14px] font-medium text-[var(--action)]"
                                >
                                  <span>Examine</span>
                                  <ArrowRight className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {response.followUpPrompts.length > 0 && (
                    <div className="space-y-2.5">
                      <p className="text-[13px] font-medium text-[var(--muted)]">
                        Related questions
                      </p>
                      <div className="space-y-2">
                        {response.followUpPrompts.map((fp) => (
                          <button
                            key={fp}
                            type="button"
                            onClick={() => void submitQuery(fp)}
                            className="w-full min-h-[44px] rounded-[var(--r-btn)] border border-[var(--line)] bg-[var(--card)] px-4 py-2.5 text-left text-[14px] text-[var(--ink-soft)] hover:border-[var(--ink)] hover:text-[var(--action)] transition-colors cursor-pointer"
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

            <form
              onSubmit={handleSubmit}
              className="border-t border-[var(--line)] bg-[var(--card)] px-6 py-4 space-y-2.5"
            >
              <div className="flex gap-2">
                <input
                  type="text"
                  value={promptInput}
                  onChange={(e) => setPromptInput(e.target.value)}
                  maxLength={status?.maxPromptChars ?? 400}
                  placeholder="Ask about brass care, Rudraksha sizing, or gifting..."
                  aria-label="Ask CHINTAMANI Craft Guide"
                  className="flex-1 min-h-[44px] rounded-[var(--r-btn)] border border-[var(--line-strong)] bg-[var(--g-main)] px-3.5 py-2.5 text-[15px] text-[var(--ink)] placeholder:text-[var(--muted)] focus:border-[var(--action)] focus:bg-[var(--card)] focus:outline-none"
                />
                <LuxButton
                  type="submit"
                  variant="primary"
                  size="md"
                  disabled={loading || promptInput.trim().length < 2}
                >
                  <Send className="h-4 w-4" />
                  <span className="sr-only sm:not-sr-only">Ask</span>
                </LuxButton>
              </div>
              <p className="text-[13px] text-[var(--muted)] flex items-center justify-between">
                <span>Read-only catalogue &amp; care reference</span>
                <span className="font-mono tabular-nums">
                  {promptInput.length}/{status?.maxPromptChars ?? 400}
                </span>
              </p>
            </form>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
