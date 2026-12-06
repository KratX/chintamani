import crypto from 'crypto';
import { and, desc, eq, gt, isNull } from 'drizzle-orm';
import { getDb } from '../db/index.ts';
import { getOrCreateFirebaseUser } from '../db/users.ts';
import {
  accounts,
  adminMfaConfigs,
  auditEvents,
  customerAddresses,
  phoneOtpChallenges,
  sessions,
  users,
} from '../db/schema.ts';
import { isDatabaseConfigured, type AppEnv } from '../lib/env.ts';

export type UserRole = 'customer' | 'owner_admin';

export interface UserRecord {
  id: string;
  firebaseUid?: string | null;
  role: UserRole;
  name: string;
  email: string | null;
  emailVerified: boolean;
  phoneE164: string | null;
  phoneVerified: boolean;
  passwordHash: string | null;
  status: 'active' | 'suspended' | 'deleted';
  createdAt: Date;
  updatedAt: Date;
}

export interface SessionRecord {
  id: string;
  userId: string;
  tokenHash: string;
  roleSnapshot: UserRole;
  mfaVerifiedAt: Date | null;
  reauthenticatedAt: Date | null;
  ipAddress: string | null;
  userAgent: string | null;
  expiresAt: Date;
  revokedAt: Date | null;
  createdAt: Date;
}

export interface PhoneOtpChallengeRecord {
  id: string;
  phoneE164: string;
  purpose: 'customer_login' | 'cod_confirm';
  codeHash: string;
  attempts: number;
  maxAttempts: number;
  expiresAt: Date;
  consumedAt: Date | null;
  createdAt: Date;
}

export interface AdminMfaConfigRecord {
  userId: string;
  secretEncrypted: string;
  enabled: boolean;
  recoveryCodeHashes: string[];
  verifiedAt: Date | null;
  updatedAt: Date;
}

export interface CustomerAddressRecord {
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
  createdAt: Date;
  updatedAt: Date;
}

export interface AuditEventRecord {
  id: string;
  actorType: 'owner_admin' | 'customer' | 'system';
  actorId: string;
  action: string;
  targetType: string;
  targetId: string;
  reason: string | null;
  correlationId: string | null;
  metadata: Record<string, unknown>;
  createdAt: Date;
}

export interface AuthStore {
  readonly backend: 'postgres' | 'memory';

  // Users
  findUserById(id: string): Promise<UserRecord | null>;
  findUserByEmail(email: string): Promise<UserRecord | null>;
  findUserByPhone(phoneE164: string): Promise<UserRecord | null>;
  findOwnerAdmin(): Promise<UserRecord | null>;
  createUser(input: {
    role: UserRole;
    name: string;
    email?: string | null;
    emailVerified?: boolean;
    phoneE164?: string | null;
    phoneVerified?: boolean;
    passwordHash?: string | null;
  }): Promise<UserRecord>;
  updateUserProfile(
    userId: string,
    patch: { name?: string; email?: string | null; phoneE164?: string | null; passwordHash?: string | null },
  ): Promise<UserRecord | null>;
  upsertFirebaseUser(input: {
    uid: string;
    email: string | null;
    name: string;
    emailVerified: boolean;
  }): Promise<UserRecord>;

  // OAuth / Provider Account Links
  linkProviderAccount(input: {
    userId: string;
    providerId: 'google' | 'credential' | 'phone_otp';
    providerAccountId: string;
  }): Promise<void>;

  // Sessions
  createSession(input: {
    userId: string;
    tokenHash: string;
    roleSnapshot: UserRole;
    mfaVerifiedAt: Date | null;
    reauthenticatedAt: Date | null;
    ipAddress?: string | null;
    userAgent?: string | null;
    expiresAt: Date;
  }): Promise<SessionRecord>;
  findActiveSessionByTokenHash(tokenHash: string, now?: Date): Promise<SessionRecord | null>;
  updateSessionMfa(
    sessionId: string,
    patch: { mfaVerifiedAt?: Date; reauthenticatedAt?: Date },
  ): Promise<SessionRecord | null>;
  revokeSessionByTokenHash(tokenHash: string): Promise<void>;
  revokeAllSessionsForUser(userId: string): Promise<number>;

  // Phone OTP Challenges
  findLatestOtpChallenge(
    phoneE164: string,
    purpose: 'customer_login' | 'cod_confirm',
  ): Promise<PhoneOtpChallengeRecord | null>;
  createOtpChallenge(input: {
    phoneE164: string;
    purpose: 'customer_login' | 'cod_confirm';
    codeHash: string;
    maxAttempts: number;
    expiresAt: Date;
    createdAt?: Date;
  }): Promise<PhoneOtpChallengeRecord>;
  incrementOtpAttempts(challengeId: string): Promise<PhoneOtpChallengeRecord | null>;
  consumeOtpChallenge(challengeId: string): Promise<void>;

  // Owner Admin MFA
  getAdminMfaConfig(userId: string): Promise<AdminMfaConfigRecord | null>;
  upsertAdminMfaConfig(input: {
    userId: string;
    secretEncrypted: string;
    enabled: boolean;
    recoveryCodeHashes: string[];
    verifiedAt: Date | null;
  }): Promise<AdminMfaConfigRecord>;

  // Customer Addresses (DAL Ownership Proof)
  listAddressesByUserId(userId: string): Promise<CustomerAddressRecord[]>;
  findAddressById(addressId: string): Promise<CustomerAddressRecord | null>;
  createAddress(input: {
    userId: string;
    label: string;
    recipientName: string;
    phoneE164: string;
    line1: string;
    line2?: string | null;
    landmark?: string | null;
    city: string;
    stateCode: string;
    pinCode: string;
    isDefault: boolean;
  }): Promise<CustomerAddressRecord>;
  deleteAddressForUser(addressId: string, userId: string): Promise<boolean>;

  // Immutable Audit Trail
  appendAuditEvent(input: {
    actorType: 'owner_admin' | 'customer' | 'system';
    actorId: string;
    action: string;
    targetType: string;
    targetId: string;
    reason?: string | null;
    correlationId?: string | null;
    metadata?: Record<string, unknown>;
  }): Promise<AuditEventRecord>;
  listRecentAuditEvents(limit: number): Promise<AuditEventRecord[]>;
}

/**
 * In-memory AuthStore for local preview, development without Neon, and unit tests.
 */
export class InMemoryAuthStore implements AuthStore {
  readonly backend = 'memory' as const;

  private readonly usersMap = new Map<string, UserRecord>();
  private readonly sessionsMap = new Map<string, SessionRecord>();
  private readonly accountsList: Array<{
    id: string;
    userId: string;
    providerId: string;
    providerAccountId: string;
  }> = [];
  private readonly otpChallenges: PhoneOtpChallengeRecord[] = [];
  private readonly mfaMap = new Map<string, AdminMfaConfigRecord>();
  private readonly addressesMap = new Map<string, CustomerAddressRecord>();
  private readonly auditLog: AuditEventRecord[] = [];

  async findUserById(id: string): Promise<UserRecord | null> {
    return this.usersMap.get(id) ?? null;
  }

  async findUserByEmail(email: string): Promise<UserRecord | null> {
    for (const user of this.usersMap.values()) {
      if (user.email === email) return user;
    }
    return null;
  }

  async findUserByPhone(phoneE164: string): Promise<UserRecord | null> {
    for (const user of this.usersMap.values()) {
      if (user.phoneE164 === phoneE164) return user;
    }
    return null;
  }

  async findOwnerAdmin(): Promise<UserRecord | null> {
    for (const user of this.usersMap.values()) {
      if (user.role === 'owner_admin' && user.status === 'active') return user;
    }
    return null;
  }

  async createUser(input: {
    role: UserRole;
    name: string;
    email?: string | null;
    emailVerified?: boolean;
    phoneE164?: string | null;
    phoneVerified?: boolean;
    passwordHash?: string | null;
  }): Promise<UserRecord> {
    if (input.email && (await this.findUserByEmail(input.email))) {
      throw new Error('DUPLICATE_EMAIL');
    }
    if (input.phoneE164 && (await this.findUserByPhone(input.phoneE164))) {
      throw new Error('DUPLICATE_PHONE');
    }

    const now = new Date();
    const record: UserRecord = {
      id: crypto.randomUUID(),
      role: input.role,
      name: input.name,
      email: input.email ?? null,
      emailVerified: input.emailVerified ?? false,
      phoneE164: input.phoneE164 ?? null,
      phoneVerified: input.phoneVerified ?? false,
      passwordHash: input.passwordHash ?? null,
      status: 'active',
      createdAt: now,
      updatedAt: now,
    };
    this.usersMap.set(record.id, record);
    return record;
  }

  async upsertFirebaseUser(input: {
    uid: string;
    email: string | null;
    name: string;
    emailVerified: boolean;
  }): Promise<UserRecord> {
    for (const user of this.usersMap.values()) {
      if (user.firebaseUid === input.uid) {
        user.name = input.name || user.name;
        if (input.email) user.email = input.email;
        user.emailVerified = user.emailVerified || input.emailVerified;
        user.updatedAt = new Date();
        return user;
      }
    }
    if (input.email) {
      const existingByEmail = await this.findUserByEmail(input.email);
      if (existingByEmail) {
        existingByEmail.firebaseUid = input.uid;
        existingByEmail.emailVerified = existingByEmail.emailVerified || input.emailVerified;
        existingByEmail.updatedAt = new Date();
        return existingByEmail;
      }
    }
    const now = new Date();
    const record: UserRecord = {
      id: crypto.randomUUID(),
      firebaseUid: input.uid,
      role: 'customer',
      name: input.name,
      email: input.email,
      emailVerified: input.emailVerified,
      phoneE164: null,
      phoneVerified: false,
      passwordHash: null,
      status: 'active',
      createdAt: now,
      updatedAt: now,
    };
    this.usersMap.set(record.id, record);
    return record;
  }

  async updateUserProfile(
    userId: string,
    patch: { name?: string; email?: string | null; phoneE164?: string | null; passwordHash?: string | null },
  ): Promise<UserRecord | null> {
    const existing = this.usersMap.get(userId);
    if (!existing) return null;

    if (patch.email && patch.email !== existing.email) {
      const collision = await this.findUserByEmail(patch.email);
      if (collision && collision.id !== userId) throw new Error('DUPLICATE_EMAIL');
    }

    const updated: UserRecord = {
      ...existing,
      name: patch.name ?? existing.name,
      email: patch.email !== undefined ? patch.email : existing.email,
      phoneE164: patch.phoneE164 !== undefined ? patch.phoneE164 : existing.phoneE164,
      passwordHash: patch.passwordHash !== undefined ? patch.passwordHash : existing.passwordHash,
      updatedAt: new Date(),
    };
    this.usersMap.set(userId, updated);
    return updated;
  }

  async linkProviderAccount(input: {
    userId: string;
    providerId: 'google' | 'credential' | 'phone_otp';
    providerAccountId: string;
  }): Promise<void> {
    const exists = this.accountsList.some(
      (a) => a.providerId === input.providerId && a.providerAccountId === input.providerAccountId,
    );
    if (!exists) {
      this.accountsList.push({ id: crypto.randomUUID(), ...input });
    }
  }

  async createSession(input: {
    userId: string;
    tokenHash: string;
    roleSnapshot: UserRole;
    mfaVerifiedAt: Date | null;
    reauthenticatedAt: Date | null;
    ipAddress?: string | null;
    userAgent?: string | null;
    expiresAt: Date;
  }): Promise<SessionRecord> {
    const record: SessionRecord = {
      id: crypto.randomUUID(),
      userId: input.userId,
      tokenHash: input.tokenHash,
      roleSnapshot: input.roleSnapshot,
      mfaVerifiedAt: input.mfaVerifiedAt,
      reauthenticatedAt: input.reauthenticatedAt,
      ipAddress: input.ipAddress ?? null,
      userAgent: input.userAgent ?? null,
      expiresAt: input.expiresAt,
      revokedAt: null,
      createdAt: new Date(),
    };
    this.sessionsMap.set(record.id, record);
    return record;
  }

  async findActiveSessionByTokenHash(tokenHash: string, now = new Date()): Promise<SessionRecord | null> {
    for (const session of this.sessionsMap.values()) {
      if (
        session.tokenHash === tokenHash &&
        session.revokedAt === null &&
        session.expiresAt.getTime() > now.getTime()
      ) {
        return session;
      }
    }
    return null;
  }

  async updateSessionMfa(
    sessionId: string,
    patch: { mfaVerifiedAt?: Date; reauthenticatedAt?: Date },
  ): Promise<SessionRecord | null> {
    const existing = this.sessionsMap.get(sessionId);
    if (!existing) return null;
    const updated: SessionRecord = {
      ...existing,
      mfaVerifiedAt: patch.mfaVerifiedAt ?? existing.mfaVerifiedAt,
      reauthenticatedAt: patch.reauthenticatedAt ?? existing.reauthenticatedAt,
    };
    this.sessionsMap.set(sessionId, updated);
    return updated;
  }

  async revokeSessionByTokenHash(tokenHash: string): Promise<void> {
    for (const [id, session] of this.sessionsMap.entries()) {
      if (session.tokenHash === tokenHash && session.revokedAt === null) {
        this.sessionsMap.set(id, { ...session, revokedAt: new Date() });
      }
    }
  }

  async revokeAllSessionsForUser(userId: string): Promise<number> {
    let count = 0;
    const now = new Date();
    for (const [id, session] of this.sessionsMap.entries()) {
      if (session.userId === userId && session.revokedAt === null) {
        this.sessionsMap.set(id, { ...session, revokedAt: now });
        count += 1;
      }
    }
    return count;
  }

  async findLatestOtpChallenge(
    phoneE164: string,
    purpose: 'customer_login' | 'cod_confirm',
  ): Promise<PhoneOtpChallengeRecord | null> {
    for (let i = this.otpChallenges.length - 1; i >= 0; i--) {
      const ch = this.otpChallenges[i];
      if (ch.phoneE164 === phoneE164 && ch.purpose === purpose) {
        return ch;
      }
    }
    return null;
  }

  async createOtpChallenge(input: {
    phoneE164: string;
    purpose: 'customer_login' | 'cod_confirm';
    codeHash: string;
    maxAttempts: number;
    expiresAt: Date;
    createdAt?: Date;
  }): Promise<PhoneOtpChallengeRecord> {
    const record: PhoneOtpChallengeRecord = {
      id: crypto.randomUUID(),
      phoneE164: input.phoneE164,
      purpose: input.purpose,
      codeHash: input.codeHash,
      attempts: 0,
      maxAttempts: input.maxAttempts,
      expiresAt: input.expiresAt,
      consumedAt: null,
      createdAt: input.createdAt ?? new Date(),
    };
    this.otpChallenges.push(record);
    return record;
  }

  async incrementOtpAttempts(challengeId: string): Promise<PhoneOtpChallengeRecord | null> {
    const found = this.otpChallenges.find((c) => c.id === challengeId);
    if (!found) return null;
    found.attempts += 1;
    return found;
  }

  async consumeOtpChallenge(challengeId: string): Promise<void> {
    const found = this.otpChallenges.find((c) => c.id === challengeId);
    if (found) {
      found.consumedAt = new Date();
    }
  }

  async getAdminMfaConfig(userId: string): Promise<AdminMfaConfigRecord | null> {
    return this.mfaMap.get(userId) ?? null;
  }

  async upsertAdminMfaConfig(input: {
    userId: string;
    secretEncrypted: string;
    enabled: boolean;
    recoveryCodeHashes: string[];
    verifiedAt: Date | null;
  }): Promise<AdminMfaConfigRecord> {
    const record: AdminMfaConfigRecord = {
      ...input,
      updatedAt: new Date(),
    };
    this.mfaMap.set(input.userId, record);
    return record;
  }

  async listAddressesByUserId(userId: string): Promise<CustomerAddressRecord[]> {
    return Array.from(this.addressesMap.values())
      .filter((addr) => addr.userId === userId)
      .sort((a, b) => Number(b.isDefault) - Number(a.isDefault) || b.createdAt.getTime() - a.createdAt.getTime());
  }

  async findAddressById(addressId: string): Promise<CustomerAddressRecord | null> {
    return this.addressesMap.get(addressId) ?? null;
  }

  async createAddress(input: {
    userId: string;
    label: string;
    recipientName: string;
    phoneE164: string;
    line1: string;
    line2?: string | null;
    landmark?: string | null;
    city: string;
    stateCode: string;
    pinCode: string;
    isDefault: boolean;
  }): Promise<CustomerAddressRecord> {
    if (input.isDefault) {
      for (const [id, addr] of this.addressesMap.entries()) {
        if (addr.userId === input.userId && addr.isDefault) {
          this.addressesMap.set(id, { ...addr, isDefault: false });
        }
      }
    }

    const now = new Date();
    const record: CustomerAddressRecord = {
      id: crypto.randomUUID(),
      userId: input.userId,
      label: input.label,
      recipientName: input.recipientName,
      phoneE164: input.phoneE164,
      line1: input.line1,
      line2: input.line2 ?? null,
      landmark: input.landmark ?? null,
      city: input.city,
      stateCode: input.stateCode,
      pinCode: input.pinCode,
      isDefault: input.isDefault,
      createdAt: now,
      updatedAt: now,
    };
    this.addressesMap.set(record.id, record);
    return record;
  }

  async deleteAddressForUser(addressId: string, userId: string): Promise<boolean> {
    const existing = this.addressesMap.get(addressId);
    if (!existing || existing.userId !== userId) {
      return false;
    }
    this.addressesMap.delete(addressId);
    return true;
  }

  async appendAuditEvent(input: {
    actorType: 'owner_admin' | 'customer' | 'system';
    actorId: string;
    action: string;
    targetType: string;
    targetId: string;
    reason?: string | null;
    correlationId?: string | null;
    metadata?: Record<string, unknown>;
  }): Promise<AuditEventRecord> {
    const record: AuditEventRecord = {
      id: crypto.randomUUID(),
      actorType: input.actorType,
      actorId: input.actorId,
      action: input.action,
      targetType: input.targetType,
      targetId: input.targetId,
      reason: input.reason ?? null,
      correlationId: input.correlationId ?? null,
      metadata: input.metadata ?? {},
      createdAt: new Date(),
    };
    this.auditLog.unshift(record);
    return record;
  }

  async listRecentAuditEvents(limit: number): Promise<AuditEventRecord[]> {
    return this.auditLog.slice(0, Math.max(1, Math.min(limit, 100)));
  }
}

/**
 * Drizzle ORM PostgreSQL AuthStore backed by Neon PostgreSQL (all queries strictly parameterized).
 */
export class DrizzlePostgresAuthStore implements AuthStore {
  readonly backend = 'postgres' as const;

  private requireDb() {
    const db = getDb();
    if (!db) {
      throw new Error('Cloud SQL environment variables are not configured for DrizzlePostgresAuthStore.');
    }
    return db;
  }

  async upsertFirebaseUser(input: {
    uid: string;
    email: string | null;
    name: string;
    emailVerified: boolean;
  }): Promise<UserRecord> {
    const row = await getOrCreateFirebaseUser(input);
    return this.mapUser(row);
  }

  private mapUser(row: typeof users.$inferSelect): UserRecord {
    return {
      ...row,
      role: row.role === 'owner_admin' ? 'owner_admin' : 'customer',
      status: row.status === 'suspended' ? 'suspended' : row.status === 'deleted' ? 'deleted' : 'active',
    };
  }

  private mapSession(row: typeof sessions.$inferSelect): SessionRecord {
    return {
      ...row,
      roleSnapshot: row.roleSnapshot === 'owner_admin' ? 'owner_admin' : 'customer',
    };
  }

  async findUserById(id: string): Promise<UserRecord | null> {
    const db = this.requireDb();
    const [row] = await db.select().from(users).where(eq(users.id, id)).limit(1);
    return row ? this.mapUser(row) : null;
  }

  async findUserByEmail(email: string): Promise<UserRecord | null> {
    const db = this.requireDb();
    const [row] = await db.select().from(users).where(eq(users.email, email)).limit(1);
    return row ? this.mapUser(row) : null;
  }

  async findUserByPhone(phoneE164: string): Promise<UserRecord | null> {
    const db = this.requireDb();
    const [row] = await db.select().from(users).where(eq(users.phoneE164, phoneE164)).limit(1);
    return row ? this.mapUser(row) : null;
  }

  async findOwnerAdmin(): Promise<UserRecord | null> {
    const db = this.requireDb();
    const [row] = await db
      .select()
      .from(users)
      .where(and(eq(users.role, 'owner_admin'), eq(users.status, 'active')))
      .limit(1);
    return row ? this.mapUser(row) : null;
  }

  async createUser(input: {
    role: UserRole;
    name: string;
    email?: string | null;
    emailVerified?: boolean;
    phoneE164?: string | null;
    phoneVerified?: boolean;
    passwordHash?: string | null;
  }): Promise<UserRecord> {
    const db = this.requireDb();
    const [row] = await db
      .insert(users)
      .values({
        role: input.role,
        name: input.name,
        email: input.email ?? null,
        emailVerified: input.emailVerified ?? false,
        phoneE164: input.phoneE164 ?? null,
        phoneVerified: input.phoneVerified ?? false,
        passwordHash: input.passwordHash ?? null,
      })
      .returning();
    return this.mapUser(row);
  }

  async updateUserProfile(
    userId: string,
    patch: { name?: string; email?: string | null; phoneE164?: string | null; passwordHash?: string | null },
  ): Promise<UserRecord | null> {
    const db = this.requireDb();
    const [row] = await db
      .update(users)
      .set({
        ...(patch.name !== undefined ? { name: patch.name } : {}),
        ...(patch.email !== undefined ? { email: patch.email } : {}),
        ...(patch.phoneE164 !== undefined ? { phoneE164: patch.phoneE164 } : {}),
        ...(patch.passwordHash !== undefined ? { passwordHash: patch.passwordHash } : {}),
        updatedAt: new Date(),
      })
      .where(eq(users.id, userId))
      .returning();
    return row ? this.mapUser(row) : null;
  }

  async linkProviderAccount(input: {
    userId: string;
    providerId: 'google' | 'credential' | 'phone_otp';
    providerAccountId: string;
  }): Promise<void> {
    const db = this.requireDb();
    await db
      .insert(accounts)
      .values({
        userId: input.userId,
        providerId: input.providerId,
        providerAccountId: input.providerAccountId,
      })
      .onConflictDoNothing();
  }

  async createSession(input: {
    userId: string;
    tokenHash: string;
    roleSnapshot: UserRole;
    mfaVerifiedAt: Date | null;
    reauthenticatedAt: Date | null;
    ipAddress?: string | null;
    userAgent?: string | null;
    expiresAt: Date;
  }): Promise<SessionRecord> {
    const db = this.requireDb();
    const [row] = await db
      .insert(sessions)
      .values({
        userId: input.userId,
        tokenHash: input.tokenHash,
        roleSnapshot: input.roleSnapshot,
        mfaVerifiedAt: input.mfaVerifiedAt,
        reauthenticatedAt: input.reauthenticatedAt,
        ipAddress: input.ipAddress ?? null,
        userAgent: input.userAgent ?? null,
        expiresAt: input.expiresAt,
      })
      .returning();
    return this.mapSession(row);
  }

  async findActiveSessionByTokenHash(tokenHash: string, now = new Date()): Promise<SessionRecord | null> {
    const db = this.requireDb();
    const [row] = await db
      .select()
      .from(sessions)
      .where(
        and(
          eq(sessions.tokenHash, tokenHash),
          isNull(sessions.revokedAt),
          gt(sessions.expiresAt, now),
        ),
      )
      .limit(1);
    return row ? this.mapSession(row) : null;
  }

  async updateSessionMfa(
    sessionId: string,
    patch: { mfaVerifiedAt?: Date; reauthenticatedAt?: Date },
  ): Promise<SessionRecord | null> {
    const db = this.requireDb();
    const [row] = await db
      .update(sessions)
      .set({
        ...(patch.mfaVerifiedAt ? { mfaVerifiedAt: patch.mfaVerifiedAt } : {}),
        ...(patch.reauthenticatedAt ? { reauthenticatedAt: patch.reauthenticatedAt } : {}),
      })
      .where(eq(sessions.id, sessionId))
      .returning();
    return row ? this.mapSession(row) : null;
  }

  async revokeSessionByTokenHash(tokenHash: string): Promise<void> {
    const db = this.requireDb();
    await db
      .update(sessions)
      .set({ revokedAt: new Date() })
      .where(and(eq(sessions.tokenHash, tokenHash), isNull(sessions.revokedAt)));
  }

  async revokeAllSessionsForUser(userId: string): Promise<number> {
    const db = this.requireDb();
    const rows = await db
      .update(sessions)
      .set({ revokedAt: new Date() })
      .where(and(eq(sessions.userId, userId), isNull(sessions.revokedAt)))
      .returning({ id: sessions.id });
    return rows.length;
  }

  async findLatestOtpChallenge(
    phoneE164: string,
    purpose: 'customer_login' | 'cod_confirm',
  ): Promise<PhoneOtpChallengeRecord | null> {
    const db = this.requireDb();
    const [row] = await db
      .select()
      .from(phoneOtpChallenges)
      .where(
        and(eq(phoneOtpChallenges.phoneE164, phoneE164), eq(phoneOtpChallenges.purpose, purpose)),
      )
      .orderBy(desc(phoneOtpChallenges.createdAt))
      .limit(1);
    if (!row) return null;
    return {
      ...row,
      purpose: row.purpose === 'cod_confirm' ? 'cod_confirm' : 'customer_login',
    };
  }

  async createOtpChallenge(input: {
    phoneE164: string;
    purpose: 'customer_login' | 'cod_confirm';
    codeHash: string;
    maxAttempts: number;
    expiresAt: Date;
    createdAt?: Date;
  }): Promise<PhoneOtpChallengeRecord> {
    const db = this.requireDb();
    const [row] = await db
      .insert(phoneOtpChallenges)
      .values({
        phoneE164: input.phoneE164,
        purpose: input.purpose,
        codeHash: input.codeHash,
        maxAttempts: input.maxAttempts,
        expiresAt: input.expiresAt,
        ...(input.createdAt ? { createdAt: input.createdAt } : {}),
      })
      .returning();
    return {
      ...row,
      purpose: row.purpose === 'cod_confirm' ? 'cod_confirm' : 'customer_login',
    };
  }

  async incrementOtpAttempts(challengeId: string): Promise<PhoneOtpChallengeRecord | null> {
    const db = this.requireDb();
    const [existing] = await db
      .select()
      .from(phoneOtpChallenges)
      .where(eq(phoneOtpChallenges.id, challengeId))
      .limit(1);
    if (!existing) return null;
    const [updated] = await db
      .update(phoneOtpChallenges)
      .set({ attempts: existing.attempts + 1 })
      .where(eq(phoneOtpChallenges.id, challengeId))
      .returning();
    return updated
      ? { ...updated, purpose: updated.purpose === 'cod_confirm' ? 'cod_confirm' : 'customer_login' }
      : null;
  }

  async consumeOtpChallenge(challengeId: string): Promise<void> {
    const db = this.requireDb();
    await db
      .update(phoneOtpChallenges)
      .set({ consumedAt: new Date() })
      .where(eq(phoneOtpChallenges.id, challengeId));
  }

  async getAdminMfaConfig(userId: string): Promise<AdminMfaConfigRecord | null> {
    const db = this.requireDb();
    const [row] = await db
      .select()
      .from(adminMfaConfigs)
      .where(eq(adminMfaConfigs.userId, userId))
      .limit(1);
    return row ?? null;
  }

  async upsertAdminMfaConfig(input: {
    userId: string;
    secretEncrypted: string;
    enabled: boolean;
    recoveryCodeHashes: string[];
    verifiedAt: Date | null;
  }): Promise<AdminMfaConfigRecord> {
    const db = this.requireDb();
    const now = new Date();
    const [row] = await db
      .insert(adminMfaConfigs)
      .values({
        userId: input.userId,
        secretEncrypted: input.secretEncrypted,
        enabled: input.enabled,
        recoveryCodeHashes: input.recoveryCodeHashes,
        verifiedAt: input.verifiedAt,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: adminMfaConfigs.userId,
        set: {
          secretEncrypted: input.secretEncrypted,
          enabled: input.enabled,
          recoveryCodeHashes: input.recoveryCodeHashes,
          verifiedAt: input.verifiedAt,
          updatedAt: now,
        },
      })
      .returning();
    return row;
  }

  async listAddressesByUserId(userId: string): Promise<CustomerAddressRecord[]> {
    const db = this.requireDb();
    return db
      .select()
      .from(customerAddresses)
      .where(eq(customerAddresses.userId, userId))
      .orderBy(desc(customerAddresses.isDefault), desc(customerAddresses.createdAt));
  }

  async findAddressById(addressId: string): Promise<CustomerAddressRecord | null> {
    const db = this.requireDb();
    const [row] = await db
      .select()
      .from(customerAddresses)
      .where(eq(customerAddresses.id, addressId))
      .limit(1);
    return row ?? null;
  }

  async createAddress(input: {
    userId: string;
    label: string;
    recipientName: string;
    phoneE164: string;
    line1: string;
    line2?: string | null;
    landmark?: string | null;
    city: string;
    stateCode: string;
    pinCode: string;
    isDefault: boolean;
  }): Promise<CustomerAddressRecord> {
    const db = this.requireDb();
    if (input.isDefault) {
      await db
        .update(customerAddresses)
        .set({ isDefault: false, updatedAt: new Date() })
        .where(eq(customerAddresses.userId, input.userId));
    }
    const [row] = await db
      .insert(customerAddresses)
      .values({
        userId: input.userId,
        label: input.label,
        recipientName: input.recipientName,
        phoneE164: input.phoneE164,
        line1: input.line1,
        line2: input.line2 ?? null,
        landmark: input.landmark ?? null,
        city: input.city,
        stateCode: input.stateCode,
        pinCode: input.pinCode,
        isDefault: input.isDefault,
      })
      .returning();
    return row;
  }

  async deleteAddressForUser(addressId: string, userId: string): Promise<boolean> {
    const db = this.requireDb();
    const rows = await db
      .delete(customerAddresses)
      .where(and(eq(customerAddresses.id, addressId), eq(customerAddresses.userId, userId)))
      .returning({ id: customerAddresses.id });
    return rows.length > 0;
  }

  async appendAuditEvent(input: {
    actorType: 'owner_admin' | 'customer' | 'system';
    actorId: string;
    action: string;
    targetType: string;
    targetId: string;
    reason?: string | null;
    correlationId?: string | null;
    metadata?: Record<string, unknown>;
  }): Promise<AuditEventRecord> {
    const db = this.requireDb();
    const [row] = await db
      .insert(auditEvents)
      .values({
        actorType: input.actorType,
        actorId: input.actorId,
        action: input.action,
        targetType: input.targetType,
        targetId: input.targetId,
        reason: input.reason ?? null,
        correlationId: input.correlationId ?? null,
        metadata: input.metadata ?? {},
      })
      .returning();
    return {
      ...row,
      actorType:
        row.actorType === 'owner_admin'
          ? 'owner_admin'
          : row.actorType === 'customer'
            ? 'customer'
            : 'system',
    };
  }

  async listRecentAuditEvents(limit: number): Promise<AuditEventRecord[]> {
    const db = this.requireDb();
    const rows = await db
      .select()
      .from(auditEvents)
      .orderBy(desc(auditEvents.createdAt))
      .limit(Math.max(1, Math.min(limit, 100)));
    return rows.map((row) => ({
      ...row,
      actorType:
        row.actorType === 'owner_admin'
          ? 'owner_admin'
          : row.actorType === 'customer'
            ? 'customer'
            : 'system',
    }));
  }
}

export function createAuthStoreFromEnv(env: AppEnv): AuthStore {
  if (isDatabaseConfigured(env)) {
    return new DrizzlePostgresAuthStore();
  }
  return new InMemoryAuthStore();
}
