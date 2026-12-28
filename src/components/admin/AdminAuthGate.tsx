import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { ArrowLeft, Check, Copy, Eye, KeyRound, Lock, ShieldCheck } from 'lucide-react';
import {
  ApiClientError,
  authApi,
  type AdminAuthStatus,
  type AuthSessionUser,
  type MfaSetupPayload,
} from '../../lib/auth-client.ts';
import { Button, StatusIndicator } from '../ui/Primitives.tsx';

export interface AdminAuthGateProps {
  token: string | null;
  user: AuthSessionUser | null;
  onSessionChange: (token: string | null, user: AuthSessionUser | null) => void;
  onNavigate: (path: string) => void;
  children: React.ReactNode;
}

export function AdminAuthGate({
  token,
  user,
  onSessionChange,
  onNavigate,
  children,
}: AdminAuthGateProps) {
  const [status, setStatus] = useState<AdminAuthStatus | null>(null);
  const [loadingStatus, setLoadingStatus] = useState(true);
  const [busy, setBusy] = useState(false);
  const [demoBusy, setDemoBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Bootstrap / Login form
  const [name, setName] = useState('CHINTAMANI Owner');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  // MFA Enrollment / Verification state
  const [mfaSetup, setMfaSetup] = useState<MfaSetupPayload | null>(null);
  const [mfaMode, setMfaMode] = useState<'totp' | 'recovery'>('totp');
  const [mfaCode, setMfaCode] = useState('');
  const [copiedKey, setCopiedKey] = useState(false);

  const loadStatus = useCallback(async () => {
    setLoadingStatus(true);
    try {
      const res = await authApi.getAdminStatus();
      setStatus(res);
    } catch {
      setErrorMsg('Unable to check Owner Admin status.');
    } finally {
      setLoadingStatus(false);
    }
  }, []);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  // Unlocked when signed in as verified owner_admin or read-only demo_viewer!
  if (
    token &&
    user &&
    ((user.role === 'owner_admin' && user.mfaVerified) || user.role === 'demo_viewer')
  ) {
    return <>{children}</>;
  }

  const isMfaPending = Boolean(token && user && user.role === 'owner_admin' && !user.mfaVerified);

  const handleStartDemo = async () => {
    setErrorMsg(null);
    setDemoBusy(true);
    try {
      const res = await authApi.startAdminDemo();
      onSessionChange(res.token, {
        ...res.user,
        mfaRequired: res.mfaRequired,
        mfaVerified: res.mfaVerified,
        expiresAt: res.expiresAt,
      });
    } catch (err) {
      setErrorMsg(
        err instanceof ApiClientError
          ? err.message
          : 'Unable to start read-only demo session.',
      );
    } finally {
      setDemoBusy(false);
    }
  };

  const handleBootstrap = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setBusy(true);
    try {
      const res = await authApi.bootstrapOwnerAdmin({ name, email, password });
      setMfaSetup(res.mfaSetup);
      onSessionChange(res.token, {
        ...res.user,
        mfaRequired: res.mfaRequired,
        mfaVerified: res.mfaVerified,
        expiresAt: res.expiresAt,
      });
      setStatus((prev) => (prev ? { ...prev, claimed: true, bootstrapAvailable: false } : prev));
    } catch (err) {
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Unable to claim Owner Admin.');
    } finally {
      setBusy(false);
    }
  };

  const handleOwnerLogin = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setBusy(true);
    try {
      const res = await authApi.loginOwnerAdmin({ email, password });
      if (res.mfaSetup) {
        setMfaSetup(res.mfaSetup);
      }
      onSessionChange(res.token, {
        ...res.user,
        mfaRequired: res.mfaRequired,
        mfaVerified: res.mfaVerified,
        expiresAt: res.expiresAt,
      });
    } catch (err) {
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Owner sign-in failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyMfa = async (e: FormEvent) => {
    e.preventDefault();
    if (!token || !user) return;
    setErrorMsg(null);
    setBusy(true);
    try {
      const res = await authApi.verifyOwnerMfa(
        token,
        mfaMode === 'totp' ? { totpCode: mfaCode } : { recoveryCode: mfaCode },
      );
      setMfaSetup(null);
      setMfaCode('');
      onSessionChange(token, {
        ...user,
        mfaVerified: res.mfaVerified,
        mfaVerifiedAt: res.mfaVerifiedAt,
      });
    } catch (err) {
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Invalid authenticator code.');
    } finally {
      setBusy(false);
    }
  };

  const handleCopySecret = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(true);
      setTimeout(() => setCopiedKey(false), 2000);
    } catch {
      // Clipboard blocked in restricted context; user can select manually
    }
  };

  return (
    <div className="min-h-screen bg-[#FAF4EC] text-[#2A2118] flex flex-col">
      <header className="border-b border-[rgba(33,24,17,0.08)] bg-[#FAF4EC]">
        <div className="mx-auto flex h-16 max-w-4xl items-center justify-between px-4 sm:px-6">
          <button
            type="button"
            onClick={() => onNavigate('/')}
            className="inline-flex items-center gap-2 text-[13px] font-normal text-[#524334] hover:text-[#211811] transition-colors cursor-pointer"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Back to storefront</span>
          </button>
          <span className="font-display text-[22px] font-medium tracking-[-0.015em] text-[#211811]">
            Chintamani
          </span>
          <div className="hidden sm:block">
            <StatusIndicator tone="muted" label="Owner access" />
          </div>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-4 py-12">
        <div className="w-full max-w-md rounded-[18px] border border-[rgba(33,24,17,0.1)] bg-[#FFFDF9] shadow-[0_24px_60px_-28px_rgba(33,24,17,0.22)] p-7 sm:p-9 space-y-6">
          {!loadingStatus && !isMfaPending && (
            <div className="rounded-[14px] border border-[rgba(139,94,42,0.2)] bg-[#F2E6D3]/60 p-5 space-y-3.5">
              <div className="space-y-1">
                <p className="text-[12px] font-medium text-[#8B5E2A]">
                  Instant preview &middot; No sign-in required
                </p>
                <p className="text-[13.5px] leading-relaxed text-[#3A2E23]">
                  Explore live products, collections, journal notes, and store settings in read-only mode. Edits remain disabled without owner sign-in.
                </p>
              </div>
              <Button
                type="button"
                variant="secondary"
                size="md"
                className="w-full"
                disabled={demoBusy || busy}
                onClick={() => void handleStartDemo()}
              >
                <Eye className="h-4 w-4" />
                <span>
                  {demoBusy ? 'Opening preview...' : 'Open read-only preview'}
                </span>
              </Button>
            </div>
          )}

          {loadingStatus ? (
            <p className="text-sm text-[#6E5F4E]">Checking Owner Admin security state...</p>
          ) : isMfaPending ? (
            <>
              <div className="space-y-1.5 border-b border-[#EAE0D3] pb-4">
                <p className="text-[12.5px] font-normal text-[#8B5E2A]">
                  Step 2 of 2 &middot; Two-factor check
                </p>
                <h1 className="font-display text-[32px] font-normal leading-[1.1] tracking-[-0.02em] text-[#211811]">
                  {mfaSetup ? 'Pair Your Authenticator App' : 'Verify Authenticator Code'}
                </h1>
                <p className="text-xs text-[#6E5F4E]">
                  Enter the 6-digit code from your authenticator app (Google Authenticator, 1Password, or Authy) or a one-time recovery code.
                </p>
              </div>

              {mfaSetup && (
                <div className="space-y-4 border border-[#E3D8C8] bg-[#FAF4EC] p-4 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold uppercase tracking-[0.12em] text-[#211811]">
                      Manual Setup Key (Base32)
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleCopySecret(mfaSetup.secretBase32)}
                      className="inline-flex items-center gap-1 text-[#211811] hover:underline cursor-pointer"
                    >
                      {copiedKey ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                      <span>{copiedKey ? 'Copied' : 'Copy Key'}</span>
                    </button>
                  </div>
                  <p className="font-mono text-sm tracking-[0.16em] text-[#211811] bg-white border border-[#E3D8C8] px-3 py-2 break-all select-all">
                    {mfaSetup.secretBase32}
                  </p>
                  <div>
                    <p className="font-semibold uppercase tracking-[0.12em] text-[#6E5F4E]">
                      One-Time Recovery Codes (save safely — shown once)
                    </p>
                    <div className="mt-2 grid grid-cols-2 gap-1.5 font-mono text-[11px] text-[#211811]">
                      {mfaSetup.recoveryCodes.map((code) => (
                        <div key={code} className="rounded-[14px] border border-[#E3D8C8] bg-[#FFFDF9] px-2.5 py-1.5">
                          {code}
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {errorMsg && (
                <div className="border-l-2 border-[#8F3426] bg-[#FBF1EE] px-3.5 py-2.5 text-xs text-[#8F3426]">
                  {errorMsg}
                </div>
              )}

              <form onSubmit={handleVerifyMfa} className="space-y-4">
                <div className="flex items-center justify-between text-xs">
                  <label className="font-semibold uppercase tracking-[0.12em] text-[#6E5F4E]">
                    {mfaMode === 'totp' ? '6-Digit Authenticator Code' : 'Recovery Code (XXXX-XXXX)'}
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setMfaMode((prev) => (prev === 'totp' ? 'recovery' : 'totp'));
                      setMfaCode('');
                      setErrorMsg(null);
                    }}
                    className="text-[#211811] underline cursor-pointer"
                  >
                    {mfaMode === 'totp' ? 'Use a recovery code' : 'Use 6-digit TOTP'}
                  </button>
                </div>

                <input
                  type="text"
                  required
                  value={mfaCode}
                  onChange={(e) => setMfaCode(e.target.value)}
                  placeholder={mfaMode === 'totp' ? '123456' : 'A1B2-C3D4'}
                  className="w-full border border-[#C6B9A6] bg-[#FAF4EC] px-3.5 py-2.5 font-mono text-base tracking-[0.22em] text-[#211811] focus:border-[#211811] focus:bg-white focus:outline-none"
                />

                <Button type="submit" variant="primary" size="md" className="w-full" disabled={busy}>
                  <ShieldCheck className="h-4 w-4" />
                  <span>{busy ? 'Verifying...' : 'Unlock console'}</span>
                </Button>
              </form>
            </>
          ) : status?.bootstrapAvailable ? (
            <>
              <div className="space-y-1.5 border-b border-[#EAE0D3] pb-4">
                <p className="text-[12.5px] font-normal text-[#8B5E2A]">
                  One-Time First-Run Setup
                </p>
                <h1 className="font-display text-[30px] font-normal leading-[1.1] tracking-[-0.02em] text-[#211811]">
                  Set up owner account
                </h1>
                <p className="text-xs leading-relaxed text-[#6E5F4E]">
                  No owner account has been claimed yet. Set your private owner email and a strong password (12+ characters). Once claimed, this setup route locks permanently and requires Authenticator MFA on every sign-in.
                </p>
              </div>

              {errorMsg && (
                <div className="border-l-2 border-[#8F3426] bg-[#FBF1EE] px-3.5 py-2.5 text-xs text-[#8F3426]">
                  {errorMsg}
                </div>
              )}

              <form onSubmit={handleBootstrap} className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-[0.12em] text-[#6E5F4E]">
                    Owner Name
                  </label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="mt-1.5 w-full border border-[#C6B9A6] bg-[#FAF4EC] px-3 py-2.5 text-sm focus:border-[#211811] focus:bg-white focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-[0.12em] text-[#6E5F4E]">
                    Private Owner Email
                  </label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="owner@chintamani.in"
                    className="mt-1.5 w-full border border-[#C6B9A6] bg-[#FAF4EC] px-3 py-2.5 text-sm focus:border-[#211811] focus:bg-white focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-[0.12em] text-[#6E5F4E]">
                    Owner Password (min. 12 characters)
                  </label>
                  <input
                    type="password"
                    required
                    minLength={12}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Minimum 12 characters"
                    className="mt-1.5 w-full border border-[#C6B9A6] bg-[#FAF4EC] px-3 py-2.5 text-sm focus:border-[#211811] focus:bg-white focus:outline-none"
                  />
                </div>

                <Button type="submit" variant="primary" size="md" className="w-full" disabled={busy}>
                  <KeyRound className="h-4 w-4" />
                  <span>{busy ? 'Claiming Owner Account...' : 'Claim Owner Admin & Setup MFA'}</span>
                </Button>
              </form>
            </>
          ) : (
            <>
              <div className="space-y-1.5 border-b border-[rgba(33,24,17,0.08)] pb-4">
                <p className="text-[12px] font-medium text-[#8B5E2A]">
                  Protected by two-factor authentication
                </p>
                <h1 className="font-display text-[30px] font-normal text-[#211811]">
                  Owner sign in
                </h1>
                <p className="text-[13.5px] leading-relaxed text-[#5C4C3D]">
                  Sign in with your Chintamani owner email and password. Customer accounts cannot access the admin console.
                </p>
              </div>

              {user && user.role === 'customer' && (
                <div className="border-l-2 border-[#B45309] bg-[#FFFBEB] px-3.5 py-2.5 text-xs text-[#92400E]">
                  Currently signed in as customer <strong>{user.name}</strong>. Owner Admin privileges are required to enter this workspace.
                </div>
              )}

              {errorMsg && (
                <div className="border-l-2 border-[#8F3426] bg-[#FBF1EE] px-3.5 py-2.5 text-xs text-[#8F3426]">
                  {errorMsg}
                </div>
              )}

              <form onSubmit={handleOwnerLogin} className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-[0.12em] text-[#6E5F4E]">
                    Owner Email
                  </label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="owner@chintamani.in"
                    className="mt-1.5 w-full border border-[#C6B9A6] bg-[#FAF4EC] px-3 py-2.5 text-sm focus:border-[#211811] focus:bg-white focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-[0.12em] text-[#6E5F4E]">
                    Owner Password
                  </label>
                  <input
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••••••"
                    className="mt-1.5 w-full border border-[#C6B9A6] bg-[#FAF4EC] px-3 py-2.5 text-sm focus:border-[#211811] focus:bg-white focus:outline-none"
                  />
                </div>

                <Button type="submit" variant="primary" size="md" className="w-full" disabled={busy}>
                  <Lock className="h-4 w-4" />
                  <span>{busy ? 'Verifying Credentials...' : 'Continue to MFA Challenge'}</span>
                </Button>
              </form>
            </>
          )}
        </div>
      </main>
    </div>
  );
}
