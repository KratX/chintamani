/**
 * Client-side API wrapper for CHINTAMANI Identity, Account DAL & Owner MFA.
 * Security invariant: Bearer session tokens are held strictly in React/JS memory
 * (never persisted in localStorage or sessionStorage), and every API call sends
 * the explicit `X-Requested-With: CHINTAMANI-SPA` header.
 */

export interface AuthSessionUser {
  id: string;
  role: 'customer' | 'owner_admin' | 'demo_viewer';
  name: string;
  email: string | null;
  phoneE164: string | null;
  mfaRequired: boolean;
  mfaVerified: boolean;
  mfaVerifiedAt?: string | null;
  reauthenticatedAt?: string | null;
  expiresAt?: string;
}

export interface MfaSetupPayload {
  issuer: string;
  secretBase32: string;
  otpAuthUri: string;
  recoveryCodes: string[];
}

export interface AdminAuthStatus {
  claimed: boolean;
  bootstrapAvailable: boolean;
  envOverrideActive: boolean;
  mfaEnrolled: boolean;
  storeBackend: 'postgres' | 'memory';
  googleOAuthConfigured: boolean;
}

export interface CustomerAddressDto {
  id: string;
  userId: string;
  label: string;
  recipientName: string;
  phoneE164: string;
  line1: string;
  line2: string | null;
  landmark: string | null;
  city: string;
  stateCode: string;
  pinCode: string;
  isDefault: boolean;
  createdAt: string;
}

export interface AdminSecurityOverviewDto {
  owner: {
    id: string;
    name: string;
    email: string | null;
    mfaVerifiedAt: string | null;
    reauthenticatedAt: string | null;
  };
  mfa: {
    enabled: boolean;
    remainingRecoveryCodes: number;
  };
  storeBackend: 'postgres' | 'memory';
  recentAuditEvents: Array<{
    id: string;
    actorType: 'owner_admin' | 'customer' | 'system';
    action: string;
    targetType: string;
    targetId: string;
    reason: string | null;
    createdAt: string;
  }>;
}

export class ApiClientError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = 'ApiClientError';
  }
}

async function apiRequest<T>(
  path: string,
  options: {
    method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
    token?: string | null;
    body?: Record<string, unknown>;
  } = {},
): Promise<T> {
  const headers: Record<string, string> = {
    'X-Requested-With': 'CHINTAMANI-SPA',
  };
  if (options.body) {
    headers['Content-Type'] = 'application/json';
  }
  if (options.token) {
    headers.Authorization = `Bearer ${options.token}`;
  }

  const res = await fetch(path, {
    method: options.method ?? 'GET',
    headers,
    body: options.body ? JSON.stringify(options.body) : undefined,
  });

  const payload = (await res.json().catch(() => null)) as
    | { ok: true; data: T }
    | { ok: false; error: { code: string; message: string; details?: Record<string, unknown> } }
    | null;

  if (!res.ok || !payload || !payload.ok) {
    const errObj = payload && !payload.ok ? payload.error : null;
    throw new ApiClientError(
      res.status,
      errObj?.code ?? 'REQUEST_FAILED',
      errObj?.message ?? 'Unable to complete request. Please try again.',
      errObj?.details,
    );
  }

  return payload.data;
}

export const authApi = {
  getAdminStatus: () => apiRequest<AdminAuthStatus>('/api/v1/auth/admin/status'),

  requestPhoneOtp: (phone: string) =>
    apiRequest<{
      phoneE164: string;
      expiresInSeconds: number;
      cooldownSeconds: number;
      smsProvider: string;
      devMockOtp?: string;
    }>('/api/v1/auth/otp/request', { method: 'POST', body: { phone } }),

  verifyPhoneOtp: (input: { phone: string; code: string; name?: string }) =>
    apiRequest<{
      token: string;
      user: {
        id: string;
        role: 'customer' | 'owner_admin';
        name: string;
        email: string | null;
        phoneE164: string | null;
      };
      mfaRequired: boolean;
      mfaVerified: boolean;
      expiresAt: string;
    }>('/api/v1/auth/otp/verify', { method: 'POST', body: input }),

  registerCustomer: (input: { name: string; email: string; password: string; phone?: string }) =>
    apiRequest<{
      token: string;
      user: {
        id: string;
        role: 'customer' | 'owner_admin';
        name: string;
        email: string | null;
        phoneE164: string | null;
      };
      mfaRequired: boolean;
      mfaVerified: boolean;
      expiresAt: string;
    }>('/api/v1/auth/register', { method: 'POST', body: input }),

  loginCustomer: (input: { email: string; password: string }) =>
    apiRequest<{
      token: string;
      user: {
        id: string;
        role: 'customer' | 'owner_admin';
        name: string;
        email: string | null;
        phoneE164: string | null;
      };
      mfaRequired: boolean;
      mfaVerified: boolean;
      expiresAt: string;
    }>('/api/v1/auth/login', { method: 'POST', body: input }),

  loginWithFirebaseGoogle: (idToken: string) =>
    apiRequest<{
      token: string;
      user: {
        id: string;
        role: 'customer' | 'owner_admin';
        name: string;
        email: string | null;
        phoneE164: string | null;
      };
      mfaRequired: boolean;
      mfaVerified: boolean;
      expiresAt: string;
    }>('/api/v1/auth/google/firebase', { method: 'POST', body: { idToken } }),

  bootstrapOwnerAdmin: (input: { name: string; email: string; password: string }) =>
    apiRequest<{
      token: string;
      user: {
        id: string;
        role: 'owner_admin';
        name: string;
        email: string | null;
        phoneE164: string | null;
      };
      mfaRequired: boolean;
      mfaVerified: boolean;
      expiresAt: string;
      mfaSetup: MfaSetupPayload;
    }>('/api/v1/auth/admin/bootstrap', { method: 'POST', body: input }),

  loginOwnerAdmin: (input: { email: string; password: string }) =>
    apiRequest<{
      token: string;
      user: {
        id: string;
        role: 'owner_admin';
        name: string;
        email: string | null;
        phoneE164: string | null;
      };
      mfaRequired: boolean;
      mfaVerified: boolean;
      expiresAt: string;
      mfaSetup?: MfaSetupPayload;
    }>('/api/v1/auth/admin/login', { method: 'POST', body: input }),

  startAdminDemo: () =>
    apiRequest<{
      token: string;
      user: {
        id: string;
        role: 'demo_viewer';
        name: string;
        email: string | null;
        phoneE164: string | null;
      };
      mfaRequired: boolean;
      mfaVerified: boolean;
      readOnly: boolean;
      expiresAt: string;
    }>('/api/v1/auth/admin/demo-session', { method: 'POST' }),

  verifyOwnerMfa: (token: string, input: { totpCode?: string; recoveryCode?: string }) =>
    apiRequest<{
      mfaVerified: boolean;
      verifiedVia: 'totp' | 'recovery_code';
      mfaVerifiedAt: string;
      remainingRecoveryCodes: number;
    }>('/api/v1/auth/admin/mfa/verify', { method: 'POST', token, body: input }),

  reauthenticateOwner: (token: string, input: { password: string; totpCode: string }) =>
    apiRequest<{ reauthenticatedAt: string; validForMinutes: number }>(
      '/api/v1/auth/admin/reauth',
      { method: 'POST', token, body: input },
    ),

  logout: (token: string) =>
    apiRequest<{ signedOut: boolean }>('/api/v1/auth/logout', { method: 'POST', token }),

  logoutAll: (token: string) =>
    apiRequest<{ revokedCount: number }>('/api/v1/auth/logout-all', { method: 'POST', token }),

  getProfile: (token: string) =>
    apiRequest<{
      id: string;
      role: 'customer' | 'owner_admin';
      name: string;
      email: string | null;
      phoneE164: string | null;
      createdAt: string;
    }>('/api/v1/account/profile', { token }),

  updateProfile: (token: string, input: { name?: string; email?: string }) =>
    apiRequest<{
      id: string;
      role: 'customer' | 'owner_admin';
      name: string;
      email: string | null;
      phoneE164: string | null;
    }>('/api/v1/account/profile', { method: 'PATCH', token, body: input }),

  listAddresses: (token: string) =>
    apiRequest<{ addresses: CustomerAddressDto[] }>('/api/v1/account/addresses', { token }),

  createAddress: (
    token: string,
    input: {
      label: string;
      recipientName: string;
      phone: string;
      line1: string;
      line2?: string;
      landmark?: string;
      city: string;
      stateCode: string;
      pinCode: string;
      isDefault?: boolean;
    },
  ) =>
    apiRequest<CustomerAddressDto>('/api/v1/account/addresses', {
      method: 'POST',
      token,
      body: input,
    }),

  deleteAddress: (token: string, addressId: string) =>
    apiRequest<{ deleted: boolean }>(`/api/v1/account/addresses/${encodeURIComponent(addressId)}`, {
      method: 'DELETE',
      token,
    }),

  getAdminSecurityOverview: (token: string) =>
    apiRequest<AdminSecurityOverviewDto>('/api/v1/admin/security/overview', { token }),
};
