"use server";

import type { SaveCalendarSourceState } from "@/components/calendar-source-form";
import { getCurrentOwnerId } from "@/server/auth";
import {
  calendarSourceChoiceSchema,
  setCalendarSourceChoice,
} from "@/server/services/calendar-settings";

/** Saves the session owner's calendar source. Only the "source" field is read from the form. */
export async function saveCalendarSource(
  _prev: SaveCalendarSourceState,
  data: FormData,
): Promise<SaveCalendarSourceState> {
  const parsed = calendarSourceChoiceSchema.safeParse({ source: data.get("source") });
  if (!parsed.success) return { status: "error", message: "Choose a calendar source." };

  const owner = await getCurrentOwnerId();
  await setCalendarSourceChoice(owner, parsed.data);
  return { status: "saved", source: parsed.data.source };
}
