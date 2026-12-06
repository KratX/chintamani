import { useCallback, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Check, Info, X } from 'lucide-react';
import { usePrefersReducedMotion } from '../motion/AnimePrimitives.tsx';

export interface GalleryToast {
  id: string;
  title: string;
  detail?: string;
  tone?: 'success' | 'neutral';
}

export function useGalleryToasts() {
  const [toasts, setToasts] = useState<GalleryToast[]>([]);

  const pushToast = useCallback((toast: Omit<GalleryToast, 'id'>) => {
    const id = `t_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev.slice(-2), { ...toast, id }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((item) => item.id !== id));
    }, 3400);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  return { toasts, pushToast, dismissToast };
}

export function GalleryToastStack({
  toasts,
  onDismiss,
}: {
  toasts: GalleryToast[];
  onDismiss: (id: string) => void;
}) {
  const reduced = usePrefersReducedMotion();

  return (
    <div
      aria-live="polite"
      aria-atomic="true"
      className="fixed bottom-5 left-5 right-5 sm:right-auto z-50 flex flex-col gap-2 sm:max-w-xs sm:w-full pointer-events-none"
    >
      <AnimatePresence>
        {toasts.map((toast) => (
          <motion.div
            key={toast.id}
            initial={reduced ? { opacity: 1 } : { opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduced ? { opacity: 0 } : { opacity: 0, y: 6 }}
            transition={{ duration: reduced ? 0 : 0.18, ease: [0.2, 0.8, 0.2, 1] }}
            className="pointer-events-auto rounded-[var(--r-md)] bg-[var(--g-dark)] text-[var(--g-main)] border border-white/15 px-4 py-3.5 shadow-[0_12px_32px_rgba(26,33,27,0.24)] flex items-start justify-between gap-3"
          >
            <div className="flex items-start gap-2.5 min-w-0">
              {toast.tone === 'neutral' ? (
                <Info className="h-4 w-4 text-[#9ec4ae] shrink-0 mt-0.5" />
              ) : (
                <Check className="h-4 w-4 text-[#9ec4ae] shrink-0 mt-0.5" />
              )}
              <div className="min-w-0">
                <p className="text-[14px] font-medium text-[var(--g-main)]">{toast.title}</p>
                {toast.detail && (
                  <p className="mt-0.5 text-[13px] text-[#c7cec2] truncate">{toast.detail}</p>
                )}
              </div>
            </div>
            <button
              type="button"
              onClick={() => onDismiss(toast.id)}
              aria-label="Dismiss notification"
              className="p-1 text-[#c7cec2] hover:text-white cursor-pointer shrink-0"
            >
              <X className="h-4 w-4" />
            </button>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}
