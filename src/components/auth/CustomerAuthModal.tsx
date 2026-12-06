import { useState, type FormEvent } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { signInWithPopup } from 'firebase/auth';
import { Lock, Mail, Phone, ShieldCheck, X } from 'lucide-react';
import { ApiClientError, authApi, type AuthSessionUser } from '../../lib/auth-client.ts';
import { auth, googleAuthProvider } from '../../lib/firebase.ts';
import { AnimatedGliderTabs } from '../gallery/AnimatedGliderTabs.tsx';
import { usePrefersReducedMotion } from '../motion/AnimePrimitives.tsx';
import { LuxButton } from '../storefront/StorefrontMotifs.tsx';

export interface CustomerAuthModalProps {
  open: boolean;
  onClose: () => void;
  onAuthenticated: (token: string, user: AuthSessionUser) => void;
}

type AuthTab = 'phone-otp' | 'email-login' | 'email-register';

const INPUT_CLASS =
  'mt-1.5 w-full min-h-[44px] rounded-[var(--r-btn)] border border-[var(--line-strong)] bg-[var(--card)] px-3.5 py-2.5 text-[15px] text-[var(--ink)] placeholder:text-[var(--muted)] focus:border-[var(--action)] focus:outline-none';

export function CustomerAuthModal({ open, onClose, onAuthenticated }: CustomerAuthModalProps) {
  const [tab, setTab] = useState<AuthTab>('phone-otp');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const reduced = usePrefersReducedMotion();

  // Phone OTP state
  const [phoneInput, setPhoneInput] = useState('');
  const [otpRequestedPhone, setOtpRequestedPhone] = useState<string | null>(null);
  const [otpCode, setOtpCode] = useState('');
  const [otpName, setOtpName] = useState('');
  const [devMockOtpHint, setDevMockOtpHint] = useState<string | null>(null);

  // Email/password state
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [optionalPhone, setOptionalPhone] = useState('');

  const resetMessages = () => {
    setErrorMsg(null);
  };

  const handleRequestOtp = async (e: FormEvent) => {
    e.preventDefault();
    resetMessages();
    setBusy(true);
    try {
      const res = await authApi.requestPhoneOtp(phoneInput);
      setOtpRequestedPhone(res.phoneE164);
      setDevMockOtpHint(res.devMockOtp ?? null);
    } catch (err) {
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Unable to send OTP.');
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyOtp = async (e: FormEvent) => {
    e.preventDefault();
    if (!otpRequestedPhone) return;
    resetMessages();
    setBusy(true);
    try {
      const res = await authApi.verifyPhoneOtp({
        phone: otpRequestedPhone,
        code: otpCode,
        ...(otpName.trim().length >= 2 ? { name: otpName.trim() } : {}),
      });
      onAuthenticated(res.token, {
        ...res.user,
        mfaRequired: res.mfaRequired,
        mfaVerified: res.mfaVerified,
        expiresAt: res.expiresAt,
      });
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Unable to verify OTP.');
    } finally {
      setBusy(false);
    }
  };

  const handleEmailLogin = async (e: FormEvent) => {
    e.preventDefault();
    resetMessages();
    setBusy(true);
    try {
      const res = await authApi.loginCustomer({ email, password });
      onAuthenticated(res.token, {
        ...res.user,
        mfaRequired: res.mfaRequired,
        mfaVerified: res.mfaVerified,
        expiresAt: res.expiresAt,
      });
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Sign-in failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleEmailRegister = async (e: FormEvent) => {
    e.preventDefault();
    resetMessages();
    setBusy(true);
    try {
      const res = await authApi.registerCustomer({
        name: fullName,
        email,
        password,
        ...(optionalPhone.trim() ? { phone: optionalPhone.trim() } : {}),
      });
      onAuthenticated(res.token, {
        ...res.user,
        mfaRequired: res.mfaRequired,
        mfaVerified: res.mfaVerified,
        expiresAt: res.expiresAt,
      });
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Could not create account.');
    } finally {
      setBusy(false);
    }
  };

  const handleGoogleSignIn = async () => {
    resetMessages();
    setBusy(true);
    try {
      const credential = await signInWithPopup(auth, googleAuthProvider);
      const idToken = await credential.user.getIdToken();
      const res = await authApi.loginWithFirebaseGoogle(idToken);
      onAuthenticated(res.token, {
        ...res.user,
        mfaRequired: res.mfaRequired,
        mfaVerified: res.mfaVerified,
        expiresAt: res.expiresAt,
      });
      onClose();
    } catch (err) {
      const code = (err as { code?: string })?.code;
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        setErrorMsg(null);
      } else {
        setErrorMsg(
          err instanceof ApiClientError
            ? err.message
            : 'Google Sign-In could not be completed. Please try again.',
        );
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: reduced ? 0 : 0.16 }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#1a211b]/55 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Sign in to CHINTAMANI"
          onClick={(e) => {
            if (e.target === e.currentTarget) onClose();
          }}
        >
          <motion.div
            initial={reduced ? undefined : { opacity: 0, y: 10, scale: 0.99 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={reduced ? undefined : { opacity: 0, y: 6, scale: 0.99 }}
            transition={{ duration: reduced ? 0 : 0.2, ease: [0.22, 1, 0.36, 1] }}
            className="w-full max-w-md rounded-[var(--r-lg)] border border-[var(--line-strong)] bg-[var(--g-main)] overflow-hidden shadow-[0_24px_64px_rgba(26,33,27,0.24)]"
          >
            {/* Header */}
            <div className="flex items-start justify-between border-b border-[var(--line)] bg-[var(--card)] px-6 py-5">
              <div>
                <p className="text-[13px] font-medium text-[var(--muted)]">Customer account</p>
                <h2 className="mt-0.5 font-display text-[24px] font-normal text-[var(--ink)]">
                  Sign in to CHINTAMANI
                </h2>
              </div>
              <button
                type="button"
                aria-label="Close sign-in dialog"
                onClick={onClose}
                className="h-11 w-11 -mr-2 -mt-1 inline-flex items-center justify-center rounded-[var(--r-btn)] text-[var(--muted)] hover:text-[var(--ink)] hover:bg-[var(--g-main)] transition-colors cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Auth Mode Switcher */}
            <div className="bg-[var(--card)] px-6 pt-3">
              <AnimatedGliderTabs
                options={[
                  { id: 'phone-otp', label: 'Phone OTP (+91)' },
                  { id: 'email-login', label: 'Email' },
                  { id: 'email-register', label: 'Create account' },
                ]}
                value={tab}
                onChange={(next) => {
                  setTab(next as AuthTab);
                  resetMessages();
                }}
                layoutGroupId="customer-auth-tabs"
                variant="underline"
                ariaLabel="Sign in method"
              />
            </div>

            {/* Form Body */}
            <div className="p-6 space-y-4">
              {/* Firebase Google Sign-In */}
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleGoogleSignIn()}
                className="btn btn--secondary w-full"
              >
                <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#4285F4"
                    d="M23.49 12.27c0-.79-.07-1.55-.2-2.27H12v4.3h6.44a5.5 5.5 0 0 1-2.39 3.61v3h3.87c2.26-2.08 3.57-5.15 3.57-8.64Z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 24c3.24 0 5.95-1.07 7.93-2.91l-3.87-3c-1.07.72-2.44 1.15-4.06 1.15-3.12 0-5.77-2.11-6.71-4.95H1.29v3.1A12 12 0 0 0 12 24Z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.29 14.29a7.18 7.18 0 0 1 0-4.58v-3.1H1.29a12 12 0 0 0 0 10.78l4-3.1Z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 4.76c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.29 6.61l4 3.1c.94-2.84 3.59-4.95 6.71-4.95Z"
                  />
                </svg>
                <span>Continue with Google</span>
              </button>

              <div className="flex items-center gap-3 text-[13px] text-[var(--muted)]">
                <span className="h-px flex-1 bg-[var(--line)]" />
                <span>or use phone / email</span>
                <span className="h-px flex-1 bg-[var(--line)]" />
              </div>

              {errorMsg && (
                <div className="rounded-[var(--r-btn)] border border-[#9b2c2c]/35 bg-[#fef2f2] px-3.5 py-2.5 text-[14px] text-[#9b2c2c]">
                  {errorMsg}
                </div>
              )}

              {tab === 'phone-otp' && !otpRequestedPhone && (
                <form onSubmit={handleRequestOtp} className="space-y-4">
                  <div>
                    <label className="block text-[14px] font-medium text-[var(--ink)]">
                      Indian mobile number
                    </label>
                    <div className="mt-1.5 flex items-center rounded-[var(--r-btn)] border border-[var(--line-strong)] bg-[var(--card)] overflow-hidden focus-within:border-[var(--action)]">
                      <span className="border-r border-[var(--line)] bg-[var(--g-alt)] px-3.5 py-2.5 font-mono text-[14px] text-[var(--muted)]">
                        +91
                      </span>
                      <input
                        type="tel"
                        required
                        value={phoneInput}
                        onChange={(e) => setPhoneInput(e.target.value)}
                        placeholder="98765 43210"
                        className="w-full min-h-[44px] bg-transparent px-3.5 py-2.5 text-[15px] text-[var(--ink)] focus:outline-none"
                      />
                    </div>
                    <p className="mt-1.5 text-[13px] text-[var(--muted)]">
                      Protected by SMS rate limiting. Works for both new and returning customers.
                    </p>
                  </div>
                  <LuxButton type="submit" variant="primary" size="md" className="w-full" disabled={busy}>
                    <Phone className="h-4 w-4" />
                    <span>{busy ? 'Sending OTP...' : 'Send 6-digit OTP'}</span>
                  </LuxButton>
                </form>
              )}

              {tab === 'phone-otp' && otpRequestedPhone && (
                <form onSubmit={handleVerifyOtp} className="space-y-4">
                  <div className="flex items-center justify-between text-[14px] text-[var(--ink-soft)]">
                    <span>
                      OTP sent to <strong className="font-mono text-[var(--ink)]">{otpRequestedPhone}</strong>
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setOtpRequestedPhone(null);
                        setOtpCode('');
                        setDevMockOtpHint(null);
                        resetMessages();
                      }}
                      className="text-[var(--action)] underline underline-offset-4 cursor-pointer"
                    >
                      Change number
                    </button>
                  </div>

                  {devMockOtpHint && (
                    <div className="rounded-[var(--r-btn)] border border-[var(--line)] bg-[var(--card)] px-3.5 py-2.5 text-[14px] text-[var(--ink-soft)]">
                      <span className="font-medium text-[var(--action)]">Local preview OTP:</span>{' '}
                      <code className="font-mono font-semibold text-[var(--ink)]">
                        {devMockOtpHint}
                      </code>
                    </div>
                  )}

                  <div>
                    <label className="block text-[14px] font-medium text-[var(--ink)]">
                      6-digit OTP
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      pattern="\d{6}"
                      maxLength={6}
                      required
                      value={otpCode}
                      onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                      placeholder="000000"
                      className={`${INPUT_CLASS} font-mono tracking-[0.3em]`}
                    />
                  </div>

                  <div>
                    <label className="block text-[14px] font-medium text-[var(--ink)]">
                      Your name (optional for new accounts)
                    </label>
                    <input
                      type="text"
                      value={otpName}
                      onChange={(e) => setOtpName(e.target.value)}
                      placeholder="e.g. Aarav Sharma"
                      className={INPUT_CLASS}
                    />
                  </div>

                  <LuxButton type="submit" variant="primary" size="md" className="w-full" disabled={busy}>
                    <ShieldCheck className="h-4 w-4" />
                    <span>{busy ? 'Verifying...' : 'Verify & sign in'}</span>
                  </LuxButton>
                </form>
              )}

              {tab === 'email-login' && (
                <form onSubmit={handleEmailLogin} className="space-y-4">
                  <div>
                    <label className="block text-[14px] font-medium text-[var(--ink)]">
                      Email address
                    </label>
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@example.com"
                      className={INPUT_CLASS}
                    />
                  </div>
                  <div>
                    <label className="block text-[14px] font-medium text-[var(--ink)]">
                      Password
                    </label>
                    <input
                      type="password"
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      className={INPUT_CLASS}
                    />
                  </div>
                  <LuxButton type="submit" variant="primary" size="md" className="w-full" disabled={busy}>
                    <Mail className="h-4 w-4" />
                    <span>{busy ? 'Signing in...' : 'Sign in'}</span>
                  </LuxButton>
                </form>
              )}

              {tab === 'email-register' && (
                <form onSubmit={handleEmailRegister} className="space-y-3.5">
                  <div>
                    <label className="block text-[14px] font-medium text-[var(--ink)]">
                      Full name
                    </label>
                    <input
                      type="text"
                      required
                      minLength={2}
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="e.g. Meera Iyer"
                      className={INPUT_CLASS}
                    />
                  </div>
                  <div>
                    <label className="block text-[14px] font-medium text-[var(--ink)]">
                      Email address
                    </label>
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="meera@example.com"
                      className={INPUT_CLASS}
                    />
                  </div>
                  <div>
                    <label className="block text-[14px] font-medium text-[var(--ink)]">
                      Password (min. 8 characters)
                    </label>
                    <input
                      type="password"
                      required
                      minLength={8}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Choose a strong password"
                      className={INPUT_CLASS}
                    />
                  </div>
                  <div>
                    <label className="block text-[14px] font-medium text-[var(--ink)]">
                      Indian mobile number (optional)
                    </label>
                    <input
                      type="tel"
                      value={optionalPhone}
                      onChange={(e) => setOptionalPhone(e.target.value)}
                      placeholder="+91 98765 43210"
                      className={INPUT_CLASS}
                    />
                  </div>
                  <LuxButton type="submit" variant="primary" size="md" className="w-full" disabled={busy}>
                    <Lock className="h-4 w-4" />
                    <span>{busy ? 'Creating account...' : 'Create customer account'}</span>
                  </LuxButton>
                </form>
              )}

              <p className="border-t border-[var(--line)] pt-3 text-[13px] leading-[1.5] text-[var(--muted)]">
                Sessions are verified on the server and held in memory without browser storage.
              </p>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
