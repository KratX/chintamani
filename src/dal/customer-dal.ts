import { normalizeEmail, normalizeIndianPhone } from '../lib/crypto-auth.ts';
import type { AuthContext } from '../services/auth-service.ts';
import { AuthServiceError } from '../services/auth-service.ts';
import type { AuthStore } from '../services/auth-store.ts';

/**
 * Data Access Layer (DAL) — Strict Ownership & IDOR Enforcement.
 *
 * Every authenticated customer read or mutation MUST pass through this DAL so that:
 * 1. Unauthenticated callers are always rejected (`401`).
 * 2. Customer A can NEVER read, mutate, or delete Customer B's profile or addresses
 *    even when supplying Customer B's exact record UUID (`403 FORBIDDEN`).
 * 3. Admin-only security views require BOTH `role === 'owner_admin'` AND `mfaVerified === true`.
 */

export interface CreateAddressInput {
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
}

export class CustomerDataAccessLayer {
  private readonly store: AuthStore;

  constructor(store: AuthStore) {
    this.store = store;
  }

  private assertAuthenticated(ctx: AuthContext | null): asserts ctx is AuthContext {
    if (!ctx) {
      throw new AuthServiceError(401, 'UNAUTHENTICATED', 'Please sign in to access your account.');
    }
    if (ctx.role === 'demo_viewer') {
      throw new AuthServiceError(
        403,
        'FORBIDDEN',
        'Portfolio Demo Mode is limited to read-only Admin Console views.',
      );
    }
  }

  private assertVerifiedOwnerAdmin(ctx: AuthContext | null): asserts ctx is AuthContext {
    this.assertAuthenticated(ctx);
    if (ctx.role !== 'owner_admin') {
      throw new AuthServiceError(403, 'FORBIDDEN', 'Owner Admin access required.');
    }
    if (!ctx.mfaVerified) {
      throw new AuthServiceError(
        403,
        'MFA_REQUIRED',
        'Complete Owner Admin MFA verification to access this resource.',
      );
    }
  }

  async getOwnProfile(ctx: AuthContext | null) {
    this.assertAuthenticated(ctx);
    const user = await this.store.findUserById(ctx.userId);
    if (!user) {
      throw new AuthServiceError(404, 'NOT_FOUND', 'Account profile not found.');
    }
    return {
      id: user.id,
      role: user.role,
      name: user.name,
      email: user.email,
      emailVerified: user.emailVerified,
      phoneE164: user.phoneE164,
      phoneVerified: user.phoneVerified,
      createdAt: user.createdAt.toISOString(),
    };
  }

  async updateOwnProfile(ctx: AuthContext | null, patch: { name?: string; email?: string }) {
    this.assertAuthenticated(ctx);
    const cleanName = patch.name?.trim();
    const cleanEmail = patch.email ? normalizeEmail(patch.email) : undefined;

    if (cleanName !== undefined && cleanName.length < 2) {
      throw new AuthServiceError(400, 'VALIDATION_ERROR', 'Name must be at least 2 characters.');
    }

    try {
      const updated = await this.store.updateUserProfile(ctx.userId, {
        ...(cleanName ? { name: cleanName } : {}),
        ...(cleanEmail ? { email: cleanEmail } : {}),
      });
      if (!updated) {
        throw new AuthServiceError(404, 'NOT_FOUND', 'Account profile not found.');
      }
      return {
        id: updated.id,
        role: updated.role,
        name: updated.name,
        email: updated.email,
        phoneE164: updated.phoneE164,
      };
    } catch (err) {
      if (err instanceof Error && err.message === 'DUPLICATE_EMAIL') {
        throw new AuthServiceError(409, 'EMAIL_ALREADY_REGISTERED', 'That email is already in use.');
      }
      throw err;
    }
  }

  async listOwnAddresses(ctx: AuthContext | null) {
    this.assertAuthenticated(ctx);
    return this.store.listAddressesByUserId(ctx.userId);
  }

  async getOwnAddressById(ctx: AuthContext | null, addressId: string) {
    this.assertAuthenticated(ctx);
    const address = await this.store.findAddressById(addressId);
    if (!address) {
      throw new AuthServiceError(404, 'NOT_FOUND', 'Address not found.');
    }
    if (address.userId !== ctx.userId) {
      throw new AuthServiceError(403, 'FORBIDDEN', 'You do not have access to this address.');
    }
    return address;
  }

  async createOwnAddress(ctx: AuthContext | null, input: CreateAddressInput) {
    this.assertAuthenticated(ctx);

    let phoneE164: string;
    try {
      phoneE164 = normalizeIndianPhone(input.phone);
    } catch (err) {
      throw new AuthServiceError(
        400,
        'VALIDATION_ERROR',
        err instanceof Error ? err.message : 'Invalid Indian mobile number.',
      );
    }

    if (!/^[1-9]\d{5}$/.test(input.pinCode.trim())) {
      throw new AuthServiceError(400, 'VALIDATION_ERROR', 'Please enter a valid 6-digit Indian PIN code.');
    }

    const stateCode = input.stateCode.trim().toUpperCase();
    if (!/^[A-Z]{2}$/.test(stateCode)) {
      throw new AuthServiceError(400, 'VALIDATION_ERROR', 'State code must be a 2-letter Indian state/UT code.');
    }

    const existing = await this.store.listAddressesByUserId(ctx.userId);
    const isDefault = input.isDefault ?? existing.length === 0;

    return this.store.createAddress({
      userId: ctx.userId,
      label: input.label.trim() || 'Home',
      recipientName: input.recipientName.trim(),
      phoneE164,
      line1: input.line1.trim(),
      line2: input.line2?.trim() || null,
      landmark: input.landmark?.trim() || null,
      city: input.city.trim(),
      stateCode,
      pinCode: input.pinCode.trim(),
      isDefault,
    });
  }

  async deleteOwnAddress(ctx: AuthContext | null, addressId: string) {
    this.assertAuthenticated(ctx);
    const existing = await this.store.findAddressById(addressId);
    if (!existing) {
      throw new AuthServiceError(404, 'NOT_FOUND', 'Address not found.');
    }
    if (existing.userId !== ctx.userId) {
      throw new AuthServiceError(403, 'FORBIDDEN', 'You do not have permission to delete this address.');
    }
    const deleted = await this.store.deleteAddressForUser(addressId, ctx.userId);
    return { deleted };
  }

  async getAdminSecurityOverview(ctx: AuthContext | null, auditLimit = 25) {
    if (ctx?.role === 'demo_viewer') {
      const recentAuditEvents = await this.store.listRecentAuditEvents(Math.min(auditLimit, 15));
      return {
        owner: {
          id: 'owner-protected',
          name: 'CHINTAMANI Owner (Protected)',
          email: null,
          mfaVerifiedAt: null,
          reauthenticatedAt: null,
        },
        mfa: {
          enabled: true,
          remainingRecoveryCodes: 0,
        },
        storeBackend: this.store.backend,
        recentAuditEvents: recentAuditEvents.map((evt) => ({
          id: evt.id,
          actorType: evt.actorType,
          action: evt.action,
          targetType: evt.targetType,
          targetId: evt.targetId,
          reason: evt.reason,
          createdAt: evt.createdAt.toISOString(),
        })),
      };
    }

    this.assertVerifiedOwnerAdmin(ctx);
    const [mfaConfig, recentAuditEvents] = await Promise.all([
      this.store.getAdminMfaConfig(ctx.userId),
      this.store.listRecentAuditEvents(auditLimit),
    ]);

    return {
      owner: {
        id: ctx.userId,
        name: ctx.name,
        email: ctx.email,
        mfaVerifiedAt: ctx.mfaVerifiedAt?.toISOString() ?? null,
        reauthenticatedAt: ctx.reauthenticatedAt?.toISOString() ?? null,
      },
      mfa: {
        enabled: Boolean(mfaConfig?.enabled),
        remainingRecoveryCodes: mfaConfig?.recoveryCodeHashes.length ?? 0,
      },
      storeBackend: this.store.backend,
      recentAuditEvents: recentAuditEvents.map((evt) => ({
        id: evt.id,
        actorType: evt.actorType,
        action: evt.action,
        targetType: evt.targetType,
        targetId: evt.targetId,
        reason: evt.reason,
        createdAt: evt.createdAt.toISOString(),
      })),
    };
  }
}
