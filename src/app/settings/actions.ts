"use server";

import { z } from "zod";
import type { SaveCalendarSourceState } from "@/components/calendar-source-form";
import type { UploadIcsState } from "@/components/ics-upload-form";
import { getCurrentOwnerId } from "@/server/auth";
import { ICS_ERROR_MESSAGES, IcsImportError } from "@/server/calendar/ics/errors";
import {
  calendarSourceChoiceSchema,
  setCalendarSourceChoice,
} from "@/server/services/calendar-settings";
import { importIcsCalendar } from "@/server/services/ics-import";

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

const UPLOAD_FAILED = "The file couldn't be imported. Try again.";

/** The form's "file" field: an uploaded file, never a string. Name and size are checked by the service. */
const uploadSchema = z.instanceof(File);

/**
 * Imports the session owner's .ics file. Only the "file" field is read from
 * the form. Errors are fixed messages: nothing from the file is sent back.
 */
export async function uploadIcsCalendar(
  _prev: UploadIcsState,
  data: FormData,
): Promise<UploadIcsState> {
  // Outside the try: a missing sign-in still throws UnauthorizedError.
  const owner = await getCurrentOwnerId();
  const file = uploadSchema.safeParse(data.get("file"));
  if (!file.success) return { status: "error", message: ICS_ERROR_MESSAGES.not_ics };

  try {
    const imported = await importIcsCalendar(owner, file.data, new Date());
    return {
      status: "imported",
      events: imported.events,
      coversUntil: imported.range.end.toISOString(),
    };
  } catch (error) {
    if (error instanceof IcsImportError) {
      return { status: "error", message: ICS_ERROR_MESSAGES[error.code] };
    }
    // Only the error's class in the log, never the file or its contents.
    console.error("uploadIcsCalendar failed", {
      error: error instanceof Error ? error.name : "unknown",
    });
    return { status: "error", message: UPLOAD_FAILED };
  }
}
