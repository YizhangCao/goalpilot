import "server-only";

/** The request has no signed-in user. Route handlers map it to 401. */
export class UnauthorizedError extends Error {
  constructor() {
    super("Sign in required");
    this.name = "UnauthorizedError";
  }
}
