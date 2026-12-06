import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { usePrefersReducedMotion } from '../motion/AnimePrimitives.tsx';
import { LuxButton } from './StorefrontMotifs.tsx';

export type CookieConsentChoice = 'essential' | 'analytics';

const COOKIE_PREF_STORAGE_KEY = 'chintamani_cookie_pref';

declare global {
  interface Window {
    __CHINTAMANI_ANALYTICS_CONSENT__?: boolean;
  }
}

function readStoredConsent(): CookieConsentChoice | null {
  if (typeof window === 'undefined') return null;
  try {
    const stored = window.localStorage.getItem(COOKIE_PREF_STORAGE_KEY);
    if (stored === 'essential' || stored === 'analytics') {
      return stored;
    }
  } catch {
    // Storage unavailable (private mode / restricted iframe)
  }
  return null;
}

function syncAnalyticsConsentFlag(choice: CookieConsentChoice | null): void {
  if (typeof window === 'undefined') return;
  window.__CHINTAMANI_ANALYTICS_CONSENT__ = choice === 'analytics';
}

export function CookieConsentBanner({
  onNavigate,
}: {
  onNavigate: (path: string) => void;
}) {
  const [choice, setChoice] = useState<CookieConsentChoice | null>(() => readStoredConsent());
  const reduced = usePrefersReducedMotion();

  useEffect(() => {
    syncAnalyticsConsentFlag(choice);
  }, [choice]);

  const handleSelect = (nextChoice: CookieConsentChoice) => {
    setChoice(nextChoice);
    syncAnalyticsConsentFlag(nextChoice);
    try {
      window.localStorage.setItem(COOKIE_PREF_STORAGE_KEY, nextChoice);
    } catch {
      // Non-fatal if storage is blocked
    }
  };

  return (
    <AnimatePresence>
      {choice === null && (
        <motion.aside
          initial={reduced ? undefined : { opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          exit={reduced ? undefined : { opacity: 0, y: 12 }}
          transition={{ duration: reduced ? 0 : 0.22, ease: [0.16, 1, 0.3, 1] }}
          aria-label="Cookie and analytics privacy preferences"
          className="fixed bottom-4 right-4 left-4 sm:left-auto z-40 sm:w-[400px] border border-[#C9C7BC] bg-white shadow-[0_14px_36px_rgba(22,22,20,0.1)]"
        >
          <div className="space-y-3 px-4 py-3.5">
            <p className="text-[12px] leading-relaxed text-[#575650]">
              <strong className="font-medium text-[#161614]">Privacy preferences:</strong> Essential
              storefront state only by default; optional analytics load only with your opt-in.{' '}
              <button
                type="button"
                onClick={() => onNavigate('/policies/privacy-dpdp')}
                className="text-[#161614] underline decoration-[#C9C7BC] underline-offset-4 hover:text-[#8C5A2B] cursor-pointer"
              >
                Privacy &amp; DPDP
              </button>
            </p>

            <div className="flex items-center justify-end gap-2">
              <LuxButton variant="secondary" size="sm" onClick={() => handleSelect('essential')}>
                Essential only
              </LuxButton>
              <LuxButton variant="primary" size="sm" onClick={() => handleSelect('analytics')}>
                Accept analytics
              </LuxButton>
            </div>
          </div>
        </motion.aside>
      )}
    </AnimatePresence>
  );
}
