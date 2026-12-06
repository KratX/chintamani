import { eq } from 'drizzle-orm';
import { getDb } from './index.ts';
import { users } from './schema.ts';

/**
 * Concurrency-safe Drizzle upsert linking a verified Firebase Auth UID
 * to the PostgreSQL users table (with two-layer error translation).
 */
export async function getOrCreateFirebaseUser(input: {
  uid: string;
  email: string | null;
  name: string;
  emailVerified: boolean;
}) {
  const db = getDb();
  if (!db) {
    throw new Error('Database connection is not configured.');
  }

  try {
    // If an existing customer already registered with this email, link their Firebase UID cleanly
    if (input.email) {
      const [existingByEmail] = await db
        .select()
        .from(users)
        .where(eq(users.email, input.email))
        .limit(1);

      if (existingByEmail) {
        const [linked] = await db
          .update(users)
          .set({
            firebaseUid: input.uid,
            emailVerified: existingByEmail.emailVerified || input.emailVerified,
            updatedAt: new Date(),
          })
          .where(eq(users.id, existingByEmail.id))
          .returning();
        return linked;
      }
    }

    const [upserted] = await db
      .insert(users)
      .values({
        firebaseUid: input.uid,
        role: 'customer',
        name: input.name,
        email: input.email,
        emailVerified: input.emailVerified,
        status: 'active',
      })
      .onConflictDoUpdate({
        target: users.firebaseUid,
        set: {
          name: input.name,
          ...(input.email ? { email: input.email } : {}),
          emailVerified: input.emailVerified,
          updatedAt: new Date(),
        },
      })
      .returning();

    return upserted;
  } catch (error) {
    console.error('Failed to synchronize Firebase user with Cloud SQL:', error);
    throw new Error('Unable to synchronize account profile. Please try again later.', {
      cause: error,
    });
  }
}
