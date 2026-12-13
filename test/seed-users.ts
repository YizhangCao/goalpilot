import { db } from "@/server/db";

/**
 * Wipes users (their goals, accounts and sessions cascade) and creates one
 * User row per ID, so goals in integration tests have real owners (#32).
 * Test database only.
 */
export async function seedUsers(...ids: string[]): Promise<void> {
  await db.goal.deleteMany();
  await db.user.deleteMany();
  await db.user.createMany({
    data: ids.map((id) => ({ id, email: `${id}@example.test`, name: id })),
  });
}
