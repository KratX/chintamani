import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent as ReactKeyboardEvent,
} from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertCircle,
  ArrowRight,
  ArrowUp,
  Check,
  Copy,
  RotateCcw,
  Sparkles,
  Square,
  ThumbsDown,
  ThumbsUp,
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
import { usePrefersReducedMotion } from '../motion/AnimePrimitives.tsx';
import { EditorialImage } from './StorefrontMotifs.tsx';

export interface AiGuidePageContext {
  view: string;
  slug?: string;
  label?: string;
}

export interface AiShoppingGuideDrawerProps {
  open: boolean;
  pageContext?: AiGuidePageContext;
  onClose: () => void;
  onNavigate: (path: string) => void;
}

interface ChatTurn {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  response?: PublicAiQueryResponseDto;
  isError?: boolean;
  isStopped?: boolean;
  retryPrompt?: string;
  feedback?: 'up' | 'down' | null;
  shouldAnimate?: boolean;
}

const STORAGE_KEY = 'chintamani_concierge_turns_v2';

function loadStoredTurns(): ChatTurn[] {
  try {
    const raw = window.sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as ChatTurn[];
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((t) => !t.isStopped)
      .slice(-20)
      .map((t) => ({ ...t, shouldAnimate: false }));
  } catch {
    return [];
  }
}

function saveStoredTurns(turns: ChatTurn[]): void {
  try {
    const compact = turns
      .filter((t) => !t.isStopped)
      .slice(-20)
      .map((t) => ({ ...t, shouldAnimate: false }));
    window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(compact));
  } catch {
    // Ignore storage quota errors in restricted browsing modes
  }
}

function buildStarterPrompts(pageContext?: AiGuidePageContext): string[] {
  if (pageContext?.view === 'storefront-product' && pageContext.label) {
    return [
      `Tell me about the ${pageContext.label}`,
      `Compare this with similar pieces under ₹3,500`,
      'Housewarming gift ideas ready to ship',
      'When do orders dispatch from Mumbai?',
    ];
  }
  if (pageContext?.view === 'storefront-collection' && pageContext.label) {
    return [
      `Best gift pieces from ${pageContext.label}`,
      'Which brass diya in this collection is heaviest?',
      'Housewarming gift pieces under ₹3,500',
      'Compare 5- and 6-mukhi Rudraksha malas',
    ];
  }
  return [
    'Tell me about the Royal Brass Elephant Diya',
    'Housewarming gift pieces under ₹3,500',
    'Compare 5- and 6-mukhi Rudraksha malas',
    'When do orders dispatch from Mumbai?',
  ];
}

function AssistantMessageText({
  turnId,
  text,
  animate,
  onProgress,
  onComplete,
}: {
  turnId: string;
  text: string;
  animate: boolean;
  onProgress: () => void;
  onComplete: (turnId: string) => void;
}) {
  const [visibleLen, setVisibleLen] = useState(animate ? 0 : text.length);
  const progressRef = useRef(onProgress);
  const completeRef = useRef(onComplete);
  const startedRef = useRef(false);

  progressRef.current = onProgress;
  completeRef.current = onComplete;

  useEffect(() => {
    // Never restart an animation that already completed or wasn't flagged to animate
    if (!animate || startedRef.current) {
      if (!animate) {
        setVisibleLen(text.length);
      }
      return;
    }
    startedRef.current = true;
    let idx = 0;
    const step = Math.max(3, Math.ceil(text.length / 32));
    const timer = window.setInterval(() => {
      idx += step;
      if (idx >= text.length) {
        setVisibleLen(text.length);
        window.clearInterval(timer);
        progressRef.current();
        completeRef.current(turnId);
      } else {
        setVisibleLen(idx);
        progressRef.current();
      }
    }, 18);
    return () => {
      window.clearInterval(timer);
    };
  }, [turnId, text, animate]);

  return (
    <p className="text-[14px] leading-[1.65] text-[#2A2118] whitespace-pre-line">
      {text.slice(0, visibleLen)}
      {visibleLen < text.length && (
        <span
          aria-hidden="true"
          className="inline-block w-[2px] h-[14px] ml-0.5 align-[-2px] bg-[#8B5E2A] animate-pulse"
        />
      )}
    </p>
  );
}

export function AiShoppingGuideDrawer({
  open,
  pageContext,
  onClose,
  onNavigate,
}: AiShoppingGuideDrawerProps) {
  const [status, setStatus] = useState<PublicAiGuideStatusDto | null>(null);
  const [promptInput, setPromptInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [turns, setTurns] = useState<ChatTurn[]>(() => loadStoredTurns());
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const dialogRef = useRef<HTMLDivElement | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const pendingPromptRef = useRef<string | null>(null);
  const stickToBottomRef = useRef(true);
  const shiftHeldRef = useRef(false);
  const suppressNewlineUntilRef = useRef(0);
  const reduced = usePrefersReducedMotion();

  const maxChars = status?.maxPromptChars ?? 400;
  const starterPrompts = useMemo(() => buildStarterPrompts(pageContext), [pageContext]);

  useEffect(() => {
    saveStoredTurns(turns);
  }, [turns]);

  // Lock outer document scroll & block wheel bleed-through while drawer is open
  useEffect(() => {
    if (!open) return;
    const prevHtmlOverflow = document.documentElement.style.overflow;
    const prevBodyOverflow = document.body.style.overflow;
    const prevHtmlOverscroll = document.documentElement.style.overscrollBehavior;
    document.documentElement.style.overflow = 'hidden';
    document.body.style.overflow = 'hidden';
    document.documentElement.style.overscrollBehavior = 'none';

    const dialogEl = dialogRef.current;
    const blockOuterWheel = (e: WheelEvent) => {
      const feed = scrollRef.current;
      if (feed && feed.contains(e.target as Node)) return;
      e.preventDefault();
    };
    dialogEl?.addEventListener('wheel', blockOuterWheel, { passive: false });

    return () => {
      dialogEl?.removeEventListener('wheel', blockOuterWheel);
      document.documentElement.style.overflow = prevHtmlOverflow;
      document.body.style.overflow = prevBodyOverflow;
      document.documentElement.style.overscrollBehavior = prevHtmlOverscroll;
    };
  }, [open]);

  // Fetch status & focus composer when drawer opens
  useEffect(() => {
    if (!open) return;
    let active = true;
    aiGuideApi
      .getPublicStatus()
      .then((res) => {
        if (active) setStatus(res);
      })
      .catch(() => undefined);
    const focusTimer = window.setTimeout(() => {
      textareaRef.current?.focus();
    }, 240);
    return () => {
      active = false;
      window.clearTimeout(focusTimer);
    };
  }, [open]);

  // Close on Escape
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const handleFeedScroll = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    stickToBottomRef.current = distanceFromBottom < 80;
  }, []);

  const scrollToBottom = useCallback(
    (behavior: ScrollBehavior = 'auto', force = false) => {
      const el = scrollRef.current;
      if (!el) return;
      if (!force && !stickToBottomRef.current) return;
      el.scrollTo({ top: el.scrollHeight, behavior });
    },
    [],
  );

  // When a new turn is added or loading starts, force scroll to show the new turn
  const turnCount = turns.length;
  useEffect(() => {
    if (!open) return;
    if (turnCount === 0 && !loading) return;
    scrollToBottom(reduced ? 'auto' : 'smooth', stickToBottomRef.current);
  }, [open, turnCount, loading, reduced, scrollToBottom]);

  // Auto-resize composer textarea cleanly (1 to 4 lines, no stray scrollbar below max height)
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    if (!promptInput) {
      el.style.height = 'auto';
      el.style.overflowY = 'hidden';
      return;
    }
    el.style.height = 'auto';
    const nextHeight = Math.min(el.scrollHeight, 112);
    el.style.height = `${nextHeight}px`;
    el.style.overflowY = el.scrollHeight > 112 ? 'auto' : 'hidden';
  }, [promptInput]);

  const markAnimationComplete = useCallback((turnId: string) => {
    setTurns((prev) =>
      prev.map((t) => (t.id === turnId && t.shouldAnimate ? { ...t, shouldAnimate: false } : t)),
    );
  }, []);

  const clearComposer = useCallback(() => {
    setPromptInput('');
    if (textareaRef.current) {
      textareaRef.current.value = '';
      textareaRef.current.style.height = 'auto';
      textareaRef.current.style.overflowY = 'hidden';
    }
  }, []);

  const stopGeneration = useCallback(() => {
    const cancelledPrompt = pendingPromptRef.current;
    pendingPromptRef.current = null;
    abortRef.current?.abort();
    abortRef.current = null;
    setLoading(false);
    if (cancelledPrompt) {
      setTurns((prev) => [
        ...prev,
        {
          id: `stopped-${Date.now()}`,
          role: 'assistant',
          text: 'Stopped generating.',
          isStopped: true,
          retryPrompt: cancelledPrompt,
          shouldAnimate: false,
        },
      ]);
    }
  }, []);

  const resetConversation = useCallback(() => {
    pendingPromptRef.current = null;
    abortRef.current?.abort();
    abortRef.current = null;
    setLoading(false);
    clearComposer();
    setTurns([]);
    stickToBottomRef.current = true;
    try {
      window.sessionStorage.removeItem(STORAGE_KEY);
    } catch {
      // ignore
    }
    textareaRef.current?.focus();
  }, [clearComposer]);

  const submitQuery = async (text: string, options?: { isRetry?: boolean }) => {
    const trimmed = text.trim();
    if (trimmed.length < 2 || loading) return;

    const historySource = turns.filter((t) => !t.isError && !t.isStopped);
    const historyPayload = historySource.slice(-6).map((t) => {
      const shownTitles =
        t.role === 'assistant' && t.response && t.response.products.length > 0
          ? ` [Shown items: ${t.response.products.map((p) => p.title).join(', ')}]`
          : '';
      return { role: t.role, text: `${t.text}${shownTitles}`.slice(0, 580) };
    });

    stickToBottomRef.current = true;
    pendingPromptRef.current = trimmed;
    suppressNewlineUntilRef.current = Date.now() + 200;
    clearComposer();
    window.requestAnimationFrame(clearComposer);

    if (options?.isRetry) {
      // Drop the "Stopped generating." marker cleanly before retrying
      setTurns((prev) => prev.filter((t) => !(t.isStopped && t.retryPrompt === trimmed)));
    } else {
      const userTurnId = `u-${Date.now()}`;
      setTurns((prev) => [
        ...prev,
        { id: userTurnId, role: 'user', text: trimmed, shouldAnimate: false },
      ]);
    }

    setLoading(true);
    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const res = await aiGuideApi.queryGuide(
        {
          message: trimmed,
          history: historyPayload,
          pageContext: pageContext?.view
            ? { view: pageContext.view, slug: pageContext.slug }
            : undefined,
        },
        controller.signal,
      );
      if (controller.signal.aborted) return;
      pendingPromptRef.current = null;
      setTurns((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          text: res.answer,
          response: res,
          feedback: null,
          shouldAnimate: !reduced,
        },
      ]);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return;
      }
      pendingPromptRef.current = null;
      setTurns((prev) => [
        ...prev,
        {
          id: `e-${Date.now()}`,
          role: 'assistant',
          text:
            err instanceof ApiClientError
              ? err.message
              : 'Could not reach the catalogue guide right now. Please try again in a moment.',
          isError: true,
          retryPrompt: trimmed,
        },
      ]);
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
      }
      setLoading(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void submitQuery(promptInput);
  };

  const handleComposerKeyDown = (e: ReactKeyboardEvent<HTMLTextAreaElement>) => {
    shiftHeldRef.current = e.shiftKey;
    const isImeComposing = e.nativeEvent.isComposing && e.keyCode === 229;
    if (e.key === 'Enter' && !e.shiftKey && !isImeComposing) {
      e.preventDefault();
      e.stopPropagation();
      suppressNewlineUntilRef.current = Date.now() + 200;
      const currentValue = (e.currentTarget.value ?? promptInput).replace(/\n+$/g, '');
      if (currentValue.trim().length >= 2 && !loading) {
        void submitQuery(currentValue);
      } else {
        clearComposer();
      }
    }
  };

  const handleComposerChange = (rawValue: string) => {
    if (Date.now() < suppressNewlineUntilRef.current && rawValue.trim() === '') {
      clearComposer();
      return;
    }
    const nextValue = rawValue.slice(0, maxChars);
    setPromptInput(nextValue);
  };

  const handleCopy = async (turn: ChatTurn) => {
    try {
      await navigator.clipboard.writeText(turn.text);
      setCopiedId(turn.id);
      window.setTimeout(() => {
        setCopiedId((cur) => (cur === turn.id ? null : cur));
      }, 1500);
    } catch {
      // Clipboard API may be unavailable in restricted contexts
    }
  };

  const handleFeedback = (turnId: string, value: 'up' | 'down') => {
    setTurns((prev) =>
      prev.map((t) =>
        t.id === turnId ? { ...t, feedback: t.feedback === value ? null : value } : t,
      ),
    );
  };

  const lastTurn = turns[turns.length - 1];
  const showFollowUps =
    !loading &&
    lastTurn?.role === 'assistant' &&
    !lastTurn.isError &&
    !lastTurn.isStopped &&
    Boolean(lastTurn.response?.followUpPrompts?.length);

  const isLiveAi = Boolean(
    status?.aiEnabled && status?.serverKeyConfigured && !status?.fallbackActive,
  );

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          ref={dialogRef}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: reduced ? 0 : 0.18 }}
          className="fixed inset-0 z-50 flex justify-end bg-[#211811]/45 backdrop-blur-[2px] overscroll-contain"
          role="dialog"
          aria-modal="true"
          aria-label="Ask Chintamani Craft Concierge"
        >
          <button
            type="button"
            aria-label="Close Craft Guide overlay"
            onClick={onClose}
            className="flex-1 cursor-pointer"
          />
          <motion.aside
            initial={reduced ? undefined : { x: '100%' }}
            animate={{ x: 0 }}
            exit={reduced ? undefined : { x: '100%' }}
            transition={{ duration: reduced ? 0 : 0.28, ease: [0.22, 1, 0.36, 1] }}
            className="relative flex h-[100dvh] w-full max-w-[448px] flex-col border-l border-[rgba(33,24,17,0.12)] bg-[#FAF4EC] text-[#2A2118] shadow-[0_24px_64px_rgba(33,24,17,0.28)]"
          >
            {/* Header */}
            <div className="flex items-start justify-between gap-4 border-b border-[rgba(33,24,17,0.09)] bg-[#FFFDF9] px-6 py-4 shrink-0">
              <div className="space-y-0.5 min-w-0">
                <p className="inline-flex items-center gap-1.5 text-[12px] font-medium text-[#8B5E2A]">
                  <Sparkles className="h-3.5 w-3.5" strokeWidth={1.6} />
                  <span>Craft concierge</span>
                  {isLiveAi && (
                    <span
                      title="Live Gemini assistant connected"
                      className="inline-flex items-center gap-1 ml-1 text-[11px] font-normal text-[#2D523A]"
                    >
                      <span className="h-1.5 w-1.5 rounded-full bg-[#2D523A]" />
                      Live
                    </span>
                  )}
                </p>
                <h2 className="font-display text-[23px] font-normal leading-[1.15] text-[#211811]">
                  Ask Chintamani
                </h2>
                <p className="text-[12.5px] text-[#766756]">Grounded in our 64 weighed works</p>
              </div>
              <div className="flex items-center gap-1 shrink-0 -mr-2">
                {turns.length > 0 && (
                  <button
                    type="button"
                    onClick={resetConversation}
                    title="Start a new chat"
                    aria-label="Start a new chat"
                    className="h-9 px-2.5 rounded-full inline-flex items-center gap-1 text-[12px] font-medium text-[#6E5F4E] hover:bg-[#F2E6D3] hover:text-[#211811] transition-colors cursor-pointer"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">New chat</span>
                  </button>
                )}
                <button
                  type="button"
                  aria-label="Close Craft Guide"
                  onClick={onClose}
                  className="h-9 w-9 rounded-full inline-flex items-center justify-center text-[#6E5F4E] hover:text-[#211811] hover:bg-[#F2E6D3] transition-colors cursor-pointer"
                >
                  <X className="h-4 w-4" strokeWidth={1.6} />
                </button>
              </div>
            </div>

            {/* Scrollable Conversation Feed */}
            <div
              ref={scrollRef}
              onScroll={handleFeedScroll}
              className="flex-1 overflow-y-auto overscroll-contain gallery-scroll px-5 py-5 space-y-5"
            >
              {/* Welcome State */}
              {turns.length === 0 && !loading && (
                <div className="space-y-5">
                  <div className="rounded-[16px] border border-[rgba(33,24,17,0.09)] bg-[#FFFDF9] p-5 shadow-[var(--shadow-soft)] space-y-2.5">
                    <p className="font-display text-[21px] font-normal text-[#211811]">
                      Namaste — how can I help?
                    </p>
                    <p className="text-[14px] leading-[1.6] text-[#5C4C3D]">
                      Ask about brass castings, Rudraksha sizing, housewarming gifts, weights, or
                      dispatch timings across India.
                    </p>
                    {pageContext?.label && (
                      <p className="inline-flex items-center gap-1.5 rounded-full bg-[#F2E6D3] px-3 py-1 text-[11.5px] font-medium text-[#6B4A23]">
                        <span className="h-1.5 w-1.5 rounded-full bg-[#8B5E2A]" />
                        <span>Viewing: {pageContext.label}</span>
                      </p>
                    )}
                  </div>

                  <div className="space-y-2">
                    <p className="px-1 text-[12px] font-medium text-[#766756]">Try asking</p>
                    <div className="space-y-2">
                      {starterPrompts.map((q) => (
                        <button
                          key={q}
                          type="button"
                          onClick={() => void submitQuery(q)}
                          className="w-full min-h-[44px] rounded-[14px] border border-[rgba(33,24,17,0.1)] bg-[#FFFDF9] px-4 py-3 text-left text-[13.5px] font-normal text-[#2A2118] hover:border-[#211811] hover:bg-[#F2E6D3]/60 transition-colors flex items-center justify-between gap-3 cursor-pointer"
                        >
                          <span>{q}</span>
                          <ArrowRight
                            className="h-3.5 w-3.5 shrink-0 text-[#8B5E2A]"
                            strokeWidth={1.6}
                          />
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* Message Thread */}
              {turns.map((turn) =>
                turn.role === 'user' ? (
                  <div key={turn.id} className="flex justify-end">
                    <div className="max-w-[84%] rounded-[18px] rounded-br-[6px] bg-[#211811] px-4 py-2.5 text-[14px] leading-[1.5] text-[#F6EEE2] whitespace-pre-wrap break-words">
                      {turn.text}
                    </div>
                  </div>
                ) : turn.isStopped ? (
                  <div
                    key={turn.id}
                    className="flex items-center gap-2.5 px-1 text-[12.5px] text-[#766756]"
                  >
                    <span>Stopped generating.</span>
                    {turn.retryPrompt && (
                      <button
                        type="button"
                        onClick={() => void submitQuery(turn.retryPrompt!, { isRetry: true })}
                        className="rounded-full border border-[rgba(33,24,17,0.16)] bg-[#FFFDF9] px-2.5 py-0.5 text-[12px] font-medium text-[#211811] hover:border-[#211811] transition-colors cursor-pointer"
                      >
                        Retry
                      </button>
                    )}
                  </div>
                ) : turn.isError ? (
                  <div
                    key={turn.id}
                    className="rounded-[14px] border border-[#8F3426]/25 bg-[#FBF1EE] px-4 py-3 text-[13.5px] text-[#8F3426] space-y-2"
                  >
                    <div className="flex items-start gap-2.5">
                      <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                      <span>{turn.text}</span>
                    </div>
                    {turn.retryPrompt && (
                      <button
                        type="button"
                        onClick={() => void submitQuery(turn.retryPrompt!, { isRetry: true })}
                        className="rounded-full border border-[#8F3426]/30 bg-white px-3 py-1 text-[12px] font-medium text-[#8F3426] hover:bg-[#F8E9E6] transition-colors cursor-pointer"
                      >
                        Try again
                      </button>
                    )}
                  </div>
                ) : (
                  <div key={turn.id} className="space-y-3 group/turn">
                    <div className="max-w-[96%] space-y-1.5">
                      <div className="rounded-[16px] rounded-bl-[6px] border border-[rgba(33,24,17,0.09)] bg-[#FFFDF9] px-4 py-3.5 shadow-[var(--shadow-soft)] space-y-2">
                        <AssistantMessageText
                          turnId={turn.id}
                          text={turn.text}
                          animate={Boolean(turn.shouldAnimate)}
                          onProgress={() => scrollToBottom('auto')}
                          onComplete={markAnimationComplete}
                        />
                        {turn.response?.piiWasRedacted && (
                          <p className="text-[11.5px] text-[#766756] border-t border-[rgba(33,24,17,0.07)] pt-2">
                            Personal contact details were masked for privacy.
                          </p>
                        )}
                      </div>

                      {/* Quiet message actions row */}
                      <div className="flex items-center gap-1 px-1">
                        <button
                          type="button"
                          onClick={() => void handleCopy(turn)}
                          aria-label="Copy response"
                          title="Copy response"
                          className="h-7 px-2 rounded-full inline-flex items-center gap-1 text-[11.5px] text-[#766756] hover:bg-[#F2E6D3] hover:text-[#211811] transition-colors cursor-pointer"
                        >
                          {copiedId === turn.id ? (
                            <>
                              <Check className="h-3 w-3 text-[#2D523A]" />
                              <span className="text-[#2D523A]">Copied</span>
                            </>
                          ) : (
                            <>
                              <Copy className="h-3 w-3" />
                              <span>Copy</span>
                            </>
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleFeedback(turn.id, 'up')}
                          aria-label="Helpful"
                          aria-pressed={turn.feedback === 'up'}
                          className={`h-7 w-7 rounded-full inline-flex items-center justify-center transition-colors cursor-pointer ${
                            turn.feedback === 'up'
                              ? 'bg-[#E6EFE9] text-[#2D523A]'
                              : 'text-[#8C7B6A] hover:bg-[#F2E6D3] hover:text-[#211811]'
                          }`}
                        >
                          <ThumbsUp className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleFeedback(turn.id, 'down')}
                          aria-label="Not helpful"
                          aria-pressed={turn.feedback === 'down'}
                          className={`h-7 w-7 rounded-full inline-flex items-center justify-center transition-colors cursor-pointer ${
                            turn.feedback === 'down'
                              ? 'bg-[#F8E9E6] text-[#8F3426]'
                              : 'text-[#8C7B6A] hover:bg-[#F2E6D3] hover:text-[#211811]'
                          }`}
                        >
                          <ThumbsDown className="h-3 w-3" />
                        </button>
                      </div>
                    </div>

                    {/* Matching Grounded Product Cards */}
                    {turn.response && turn.response.products.length > 0 && (
                      <div className="space-y-2 pl-1">
                        {turn.response.products.map((prod) => (
                          <button
                            key={prod.id}
                            type="button"
                            onClick={() => {
                              onClose();
                              onNavigate(prod.canonicalPath);
                            }}
                            className="w-full text-left rounded-[14px] border border-[rgba(33,24,17,0.1)] bg-[#FFFDF9] p-3 hover:border-[#211811] hover:shadow-[var(--shadow-soft)] transition-all flex items-center gap-3 cursor-pointer group"
                          >
                            <div className="h-14 w-14 rounded-[10px] bg-[#F2E6D3] overflow-hidden shrink-0">
                              <EditorialImage
                                src={resolveCatalogImage(prod.imageKey, prod.imageUrl)}
                                alt={prod.title}
                                fallbackTitle={prod.title}
                                className="h-full w-full object-cover"
                              />
                            </div>
                            <div className="min-w-0 flex-1 space-y-0.5">
                              <p className="text-[11.5px] text-[#766756] flex items-center gap-1.5">
                                <span className="truncate">{prod.categoryName}</span>
                                <span aria-hidden="true">&middot;</span>
                                <span
                                  className={`inline-flex items-center gap-1 shrink-0 ${
                                    prod.inStock ? 'text-[#2D523A]' : 'text-[#8B5E2A]'
                                  }`}
                                >
                                  <span
                                    className={`h-1.5 w-1.5 rounded-full ${
                                      prod.inStock ? 'bg-[#2D523A]' : 'bg-[#8B5E2A]'
                                    }`}
                                  />
                                  {prod.inStock ? 'In stock' : 'Next batch'}
                                </span>
                              </p>
                              <p className="font-display text-[15.5px] leading-[1.22] text-[#211811] line-clamp-2 group-hover:text-[#8B5E2A] transition-colors">
                                {prod.title}
                              </p>
                              <p className="font-mono tabular-nums text-[13px] font-medium text-[#211811]">
                                {formatInrMinor(prod.minMrpMinor)}
                              </p>
                            </div>
                            <ArrowRight
                              className="h-4 w-4 text-[#8B5E2A] shrink-0 mr-1 transition-transform group-hover:translate-x-0.5"
                              strokeWidth={1.6}
                            />
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                ),
              )}

              {/* Typing indicator */}
              {loading && (
                <div className="flex items-center gap-2.5 rounded-[16px] rounded-bl-[6px] border border-[rgba(33,24,17,0.09)] bg-[#FFFDF9] px-4 py-3 text-[13.5px] text-[#766756] max-w-[76%]">
                  <span className="inline-flex gap-1" aria-hidden="true">
                    <span className="h-1.5 w-1.5 rounded-full bg-[#8B5E2A] animate-pulse" />
                    <span className="h-1.5 w-1.5 rounded-full bg-[#8B5E2A] animate-pulse [animation-delay:150ms]" />
                    <span className="h-1.5 w-1.5 rounded-full bg-[#8B5E2A] animate-pulse [animation-delay:300ms]" />
                  </span>
                  <span>Searching our collection...</span>
                </div>
              )}

              {/* Quick Follow-Up Chips (only when latest turn is a completed assistant reply) */}
              {showFollowUps && lastTurn.response && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {lastTurn.response.followUpPrompts.slice(0, 3).map((fp) => (
                    <button
                      key={fp}
                      type="button"
                      onClick={() => void submitQuery(fp)}
                      className="rounded-full border border-[rgba(33,24,17,0.14)] bg-[#FFFDF9] px-3 py-1.5 text-[12px] text-[#524334] hover:border-[#211811] hover:text-[#211811] transition-colors cursor-pointer"
                    >
                      {fp}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Auto-growing Composer */}
            <form
              onSubmit={handleSubmit}
              className="border-t border-[rgba(33,24,17,0.09)] bg-[#FFFDF9] px-5 py-3.5 space-y-2 shrink-0"
            >
              <div className="flex items-end gap-2 rounded-[22px] border border-[rgba(33,24,17,0.14)] bg-[#FAF4EC] px-3.5 py-2 focus-within:border-[#211811] focus-within:bg-[#FFFDF9] transition-colors">
                <textarea
                  ref={textareaRef}
                  rows={1}
                  value={promptInput}
                  onChange={(e) => handleComposerChange(e.target.value)}
                  onKeyDown={handleComposerKeyDown}
                  onKeyUp={(e) => {
                    shiftHeldRef.current = e.shiftKey;
                  }}
                  onBeforeInput={(e) => {
                    const inputEvent = e.nativeEvent as InputEvent;
                    if (
                      inputEvent.inputType === 'insertLineBreak' &&
                      !shiftHeldRef.current
                    ) {
                      e.preventDefault();
                    }
                  }}
                  placeholder="Ask about diyas, malas, weights, or gifting..."
                  aria-label="Ask Chintamani Craft Concierge"
                  className="flex-1 resize-none overflow-hidden bg-transparent py-1 text-[14px] leading-[1.45] text-[#211811] placeholder:text-[#766756] focus:outline-none max-h-[112px]"
                />
                {loading ? (
                  <button
                    type="button"
                    onClick={stopGeneration}
                    aria-label="Stop generating"
                    title="Stop generating"
                    className="h-8 w-8 rounded-full bg-[#211811] text-[#F6EEE2] inline-flex items-center justify-center shrink-0 hover:bg-[#35271C] transition-colors cursor-pointer"
                  >
                    <Square className="h-3 w-3 fill-current" />
                  </button>
                ) : (
                  <button
                    type="submit"
                    aria-label="Send message"
                    disabled={promptInput.trim().length < 2}
                    className="h-8 w-8 rounded-full bg-[#211811] text-[#F6EEE2] inline-flex items-center justify-center shrink-0 hover:bg-[#35271C] disabled:opacity-35 disabled:cursor-not-allowed transition-colors cursor-pointer"
                  >
                    <ArrowUp className="h-4 w-4" strokeWidth={2} />
                  </button>
                )}
              </div>
              <div className="px-1 text-[11px] text-[#766756] flex items-center justify-between">
                <span>Enter to send &middot; Shift+Enter for newline</span>
                {promptInput.length > 260 && (
                  <span className="font-mono tabular-nums">
                    {promptInput.length}/{maxChars}
                  </span>
                )}
              </div>
            </form>
          </motion.aside>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
