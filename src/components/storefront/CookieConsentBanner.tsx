import { useEffect, useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import { Button } from '../ui/Primitives.tsx';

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
  // Strictly default-deny optional analytics until explicit user opt-in (DPDP Act alignment)
  window.__CHINTAMANI_ANALYTICS_CONSENT__ = choice === 'analytics';
}

export function CookieConsentBanner({
  onNavigate,
}: {
  onNavigate: (path: string) => void;
}) {
  const [choice, setChoice] = useState<CookieConsentChoice | null>(() => readStoredConsent());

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

  if (choice !== null) {
    return null;
  }

  return (
    <aside
      aria-label="Cookie and analytics privacy preferences"
      className="fixed bottom-4 left-4 right-4 z-40 mx-auto max-w-4xl border border-[#DFD6C7] bg-white shadow-sm"
    >
      <div className="flex flex-col gap-4 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#2D5A3D]" />
          <div className="space-y-1 text-xs leading-relaxed text-[#3E352F]">
            <p className="font-semibold text-[#1C1714]">
              Privacy &amp; DPDP Analytics Preferences
            </p>
            <p>
              CHINTAMANI runs strictly on essential storefront state by default. Optional
              product analytics never load unless you explicitly opt in.{' '}
              <button
                type="button"
                onClick={() => onNavigate('/policies/privacy-dpdp')}
                className="font-medium text-[#7C2D12] underline hover:opacity-80 cursor-pointer"
              >
                Read Privacy &amp; DPDP Policy
              </button>
            </p>
          </div>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => handleSelect('essential')}
          >
            Essential Only
          </Button>
          <Button
            variant="primary"
            size="sm"
            onClick={() => handleSelect('analytics')}
          >
            Accept Analytics
          </Button>
        </div>
      </div>
    </aside>
  );
}
