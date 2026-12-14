import "server-only";
import { z } from "zod";
import { CALENDAR_SOURCE_IDS, type CalendarSourceId } from "@/server/calendar/source";
import { db } from "@/server/db";

// Every function takes the owner explicitly and scopes its query by it.
const ownerIdSchema = z.string().min(1);

/** What the user can pick: a source, or "none" for Not connected. Strict, so an ownerId is rejected. */
export const calendarSourceChoiceSchema = z.strictObject({
  source: z.enum(["none", ...CALENDAR_SOURCE_IDS]),
});

/** The owner's calendar source, or null when not connected. */
export async function getCalendarSourceChoice(ownerId: string): Promise<CalendarSourceId | null> {
  const owner = ownerIdSchema.parse(ownerId);
  const setting = await db.calendarSetting.findUnique({ where: { ownerId: owner } });
  return setting ? (setting.source satisfies CalendarSourceId) : null;
}

/** Saves the owner's choice and returns it; "none" removes it and returns null. */
export async function setCalendarSourceChoice(
  ownerId: string,
  input: unknown,
): Promise<CalendarSourceId | null> {
  const owner = ownerIdSchema.parse(ownerId);
  const { source } = calendarSourceChoiceSchema.parse(input);

  if (source === "none") {
    await db.calendarSetting.deleteMany({ where: { ownerId: owner } });
    return null;
  }
  const saved = await db.calendarSetting.upsert({
    where: { ownerId: owner },
    create: { ownerId: owner, source },
    update: { source },
  });
  return saved.source;
}
