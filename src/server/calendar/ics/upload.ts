import "server-only";
import { IcsImportError } from "./errors";

/** Largest ICS upload accepted: 1 MB. */
export const MAX_ICS_BYTES = 1024 * 1024;

/**
 * Checks an upload before its contents are read: an `.ics` name, not empty, at
 * most 1 MB. The type is checked first, so the message names the main problem.
 * The parser checks the contents again (`parseIcsBusy`).
 */
export function checkIcsUpload(file: { name: string; size: number }): void {
  if (!/\.ics$/i.test(file.name)) throw new IcsImportError("not_ics");
  if (file.size === 0) throw new IcsImportError("empty");
  if (file.size > MAX_ICS_BYTES) throw new IcsImportError("too_large");
}
