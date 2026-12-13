import "server-only";

/**
 * Why an ICS upload was refused. Each code has one fixed message, safe to show
 * the user: none of them repeats anything from the file or its name.
 */
export const ICS_ERROR_MESSAGES = {
  not_ics: "Choose an .ics calendar file.",
  empty: "The file is empty.",
  too_large: "The file is larger than 1 MB.",
} as const;

export type IcsErrorCode = keyof typeof ICS_ERROR_MESSAGES;

export class IcsImportError extends Error {
  readonly code: IcsErrorCode;

  constructor(code: IcsErrorCode) {
    super(ICS_ERROR_MESSAGES[code]);
    this.name = "IcsImportError";
    this.code = code;
  }
}
