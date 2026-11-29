import { useState, type FormEvent } from 'react';
import { Lock, Mail, Phone, ShieldCheck, X } from 'lucide-react';
import { ApiClientError, authApi, type AuthSessionUser } from '../../lib/auth-client.ts';
import { Button } from '../ui/Primitives.tsx';

export interface CustomerAuthModalProps {
  open: boolean;
  onClose: () => void;
  onAuthenticated: (token: string, user: AuthSessionUser) => void;
}

type AuthTab = 'phone-otp' | 'email-login' | 'email-register';

export function CustomerAuthModal({ open, onClose, onAuthenticated }: CustomerAuthModalProps) {
  const [tab, setTab] = useState<AuthTab>('phone-otp');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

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

  if (!open) return null;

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

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Sign in to CHINTAMANI"
    >
      <div className="w-full max-w-md border border-[#DFD6C7] bg-[#FAF7F2] shadow-xl">
        {/* Header */}
        <div className="flex items-start justify-between border-b border-[#DFD6C7] bg-white px-6 py-5">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#9A6B2F]">
              Customer Account
            </p>
            <h2 className="mt-1 font-display text-2xl font-semibold text-[#1C1714]">
              Sign in to CHINTAMANI
            </h2>
          </div>
          <button
            type="button"
            aria-label="Close sign-in dialog"
            onClick={onClose}
            className="p-1 text-[#5A4F47] hover:text-[#1C1714] cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Mode Switcher */}
        <div className="grid grid-cols-3 border-b border-[#DFD6C7] bg-white text-xs font-medium">
          {[
            { id: 'phone-otp' as const, label: 'Phone OTP (+91)' },
            { id: 'email-login' as const, label: 'Email Sign In' },
            { id: 'email-register' as const, label: 'Create Account' },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setTab(item.id);
                resetMessages();
              }}
              className={`py-3 text-center transition-colors cursor-pointer ${
                tab === item.id
                  ? 'border-b-2 border-[#7C2D12] text-[#7C2D12] font-semibold'
                  : 'text-[#5A4F47] hover:text-[#1C1714]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        {/* Form Body */}
        <div className="p-6 space-y-4">
          {errorMsg && (
            <div className="border-l-2 border-[#991B1B] bg-[#FEF2F2] px-3.5 py-2.5 text-xs text-[#991B1B]">
              {errorMsg}
            </div>
          )}

          {tab === 'phone-otp' && !otpRequestedPhone && (
            <form onSubmit={handleRequestOtp} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold uppercase tracking-[0.12em] text-[#5A4F47]">
                  Indian Mobile Number
                </label>
                <div className="mt-1.5 flex items-center border border-[#C6B9A6] bg-white focus-within:border-[#7C2D12]">
                  <span className="border-r border-[#DFD6C7] bg-[#FAF7F2] px-3 py-2.5 font-mono text-xs text-[#5A4F47]">
                    +91
                  </span>
                  <input
                    type="tel"
                    required
                    value={phoneInput}
                    onChange={(e) => setPhoneInput(e.target.value)}
                    placeholder="98765 43210"
                    className="w-full px-3 py-2.5 text-sm text-[#1C1714] focus:outline-none"
                  />
                </div>
                <p className="mt-1.5 text-[11px] text-[#5A4F47]">
                  Protected by SMS rate limiting. Works for both new and returning customers.
                </p>
              </div>
              <Button type="submit" variant="primary" size="md" className="w-full" disabled={busy}>
                <Phone className="h-4 w-4" />
                <span>{busy ? 'Sending OTP...' : 'Send 6-Digit OTP'}</span>
              </Button>
            </form>
          )}

          {tab === 'phone-otp' && otpRequestedPhone && (
            <form onSubmit={handleVerifyOtp} className="space-y-4">
              <div className="flex items-center justify-between text-xs text-[#3E352F]">
                <span>
                  OTP sent to <strong className="font-mono">{otpRequestedPhone}</strong>
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setOtpRequestedPhone(null);
                    setOtpCode('');
                    setDevMockOtpHint(null);
                    resetMessages();
                  }}
                  className="text-[#7C2D12] underline cursor-pointer"
                >
                  Change number
                </button>
              </div>

              {devMockOtpHint && (
                <div className="border border-[#DFD6C7] bg-white px-3.5 py-2.5 text-xs text-[#3E352F]">
                  <span className="font-semibold text-[#9A6B2F]">Local Mock SMS Preview:</span>{' '}
                  Use OTP <code className="font-mono font-semibold text-[#1C1714]">{devMockOtpHint}</code>{' '}
                  (never shown when live TRAI DLT SMS is enabled).
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold uppercase tracking-[0.12em] text-[#5A4F47]">
                  6-Digit OTP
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
                  className="mt-1.5 w-full border border-[#C6B9A6] bg-white px-3 py-2.5 font-mono text-base tracking-[0.35em] text-[#1C1714] focus:border-[#7C2D12] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-[0.12em] text-[#5A4F47]">
                  Your Name (optional for new accounts)
                </label>
                <input
                  type="text"
                  value={otpName}
                  onChange={(e) => setOtpName(e.target.value)}
                  placeholder="e.g. Aarav Sharma"
                  className="mt-1.5 w-full border border-[#C6B9A6] bg-white px-3 py-2 text-sm text-[#1C1714] focus:border-[#7C2D12] focus:outline-none"
                />
              </div>

              <Button type="submit" variant="primary" size="md" className="w-full" disabled={busy}>
                <ShieldCheck className="h-4 w-4" />
                <span>{busy ? 'Verifying...' : 'Verify & Sign In'}</span>
              </Button>
            </form>
          )}

          {tab === 'email-login' && (
            <form onSubmit={handleEmailLogin} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold uppercase tracking-[0.12em] text-[#5A4F47]">
                  Email Address
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="mt-1.5 w-full border border-[#C6B9A6] bg-white px-3 py-2.5 text-sm text-[#1C1714] focus:border-[#7C2D12] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold uppercase tracking-[0.12em] text-[#5A4F47]">
                  Password
                </label>
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="mt-1.5 w-full border border-[#C6B9A6] bg-white px-3 py-2.5 text-sm text-[#1C1714] focus:border-[#7C2D12] focus:outline-none"
                />
              </div>
              <Button type="submit" variant="primary" size="md" className="w-full" disabled={busy}>
                <Mail className="h-4 w-4" />
                <span>{busy ? 'Signing in...' : 'Sign In'}</span>
              </Button>
            </form>
          )}

          {tab === 'email-register' && (
            <form onSubmit={handleEmailRegister} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold uppercase tracking-[0.12em] text-[#5A4F47]">
                  Full Name
                </label>
                <input
                  type="text"
                  required
                  minLength={2}
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="e.g. Meera Iyer"
                  className="mt-1 w-full border border-[#C6B9A6] bg-white px-3 py-2 text-sm text-[#1C1714] focus:border-[#7C2D12] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold uppercase tracking-[0.12em] text-[#5A4F47]">
                  Email Address
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="meera@example.com"
                  className="mt-1 w-full border border-[#C6B9A6] bg-white px-3 py-2 text-sm text-[#1C1714] focus:border-[#7C2D12] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold uppercase tracking-[0.12em] text-[#5A4F47]">
                  Password (min. 8 characters)
                </label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Choose a strong password"
                  className="mt-1 w-full border border-[#C6B9A6] bg-white px-3 py-2 text-sm text-[#1C1714] focus:border-[#7C2D12] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold uppercase tracking-[0.12em] text-[#5A4F47]">
                  Indian Mobile Number (optional)
                </label>
                <input
                  type="tel"
                  value={optionalPhone}
                  onChange={(e) => setOptionalPhone(e.target.value)}
                  placeholder="+91 98765 43210"
                  className="mt-1 w-full border border-[#C6B9A6] bg-white px-3 py-2 text-sm text-[#1C1714] focus:border-[#7C2D12] focus:outline-none"
                />
              </div>
              <Button type="submit" variant="primary" size="md" className="w-full" disabled={busy}>
                <Lock className="h-4 w-4" />
                <span>{busy ? 'Creating account...' : 'Create Customer Account'}</span>
              </Button>
            </form>
          )}

          <p className="border-t border-[#E6DDD0] pt-3 text-[11px] leading-relaxed text-[#5A4F47]">
            Sessions are verified on the server and held strictly in memory — never written to browser storage.
          </p>
        </div>
      </div>
    </div>
  );
}
