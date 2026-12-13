/**
 * Clearly fake Auth.js values for tests (unit, integration, E2E).
 * Tests never talk to Google, so these are never real credentials.
 */
export const FAKE_AUTH_ENV = {
  AUTH_SECRET: "fake-test-secret-not-real-0000000000000000",
  AUTH_GOOGLE_ID: "fake-google-client-id",
  AUTH_GOOGLE_SECRET: "fake-google-client-secret",
} as const;
