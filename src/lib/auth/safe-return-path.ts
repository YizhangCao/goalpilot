// Enough rounds for any real double or triple encoding; deeper nesting is refused.
const MAX_DECODE_ROUNDS = 5;

const CONTROL_CHARS = /[\u0000-\u001f\u007f]/;

/** One decoding stage is safe: a single leading `/`, no `/\`, no control characters. */
function isSafeStage(path: string): boolean {
  return (
    path.startsWith("/") &&
    !path.startsWith("//") &&
    !path.startsWith("/\\") &&
    !CONTROL_CHARS.test(path)
  );
}

/**
 * Returns `input` if it is a same-origin relative path (a single leading `/`),
 * else `"/"`. Every percent-decoding stage must also be safe, so encoded
 * (`/%2F%2Fhost`), double-encoded and control-character variants of
 * `//host` or `/\host` can't turn the return URL into an open redirect.
 */
export function safeReturnPath(input: unknown): string {
  if (typeof input !== "string") return "/";

  let current = input;
  for (let round = 0; round <= MAX_DECODE_ROUNDS; round++) {
    if (!isSafeStage(current)) return "/";
    let decoded: string;
    try {
      decoded = decodeURIComponent(current);
    } catch {
      return "/"; // malformed escape
    }
    if (decoded === current) return input;
    current = decoded;
  }
  return "/";
}
