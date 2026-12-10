import { afterEach, describe, expect, it, vi } from "vitest";

async function loadEnv(env: Record<string, string | undefined>) {
  vi.resetModules();
  for (const [key, value] of Object.entries(env)) vi.stubEnv(key, value);
  return import("./env");
}

afterEach(() => {
  vi.unstubAllEnvs();
});

// Clearly fake values: these tests never talk to Google.
const AUTH = {
  AUTH_SECRET: "fake-test-secret-fake-test-secret-0123",
  AUTH_GOOGLE_ID: "fake-google-client-id",
  AUTH_GOOGLE_SECRET: "fake-google-client-secret",
};

describe("getEnv", () => {
  it("parses the environment", async () => {
    const { getEnv } = await loadEnv({
      DATABASE_URL: "postgres://x",
      NODE_ENV: "test",
      DEV_OWNER_ID: undefined,
      ...AUTH,
    });
    expect(getEnv()).toMatchObject({ DATABASE_URL: "postgres://x", NODE_ENV: "test", ...AUTH });
  });

  it("names missing variables without echoing any values", async () => {
    const { getEnv } = await loadEnv({
      ...AUTH,
      DATABASE_URL: undefined,
      NODE_ENV: "staging-secret-value",
    });
    expect(() => getEnv()).toThrow("Invalid environment variables: DATABASE_URL, NODE_ENV");
    expect(() => getEnv()).not.toThrow(/staging-secret-value/);
  });
});

describe("getEnv: Auth.js secrets (#32)", () => {
  it.each(["AUTH_SECRET", "AUTH_GOOGLE_ID", "AUTH_GOOGLE_SECRET"])("requires %s", async (name) => {
    const { getEnv } = await loadEnv({
      DATABASE_URL: "postgres://x",
      NODE_ENV: "test",
      ...AUTH,
      [name]: undefined,
    });
    expect(() => getEnv()).toThrow(`Invalid environment variables: ${name}`);
  });

  it("rejects an AUTH_SECRET shorter than 32 characters without echoing it", async () => {
    const { getEnv } = await loadEnv({
      DATABASE_URL: "postgres://x",
      NODE_ENV: "test",
      ...AUTH,
      AUTH_SECRET: "too-short-secret",
    });
    expect(() => getEnv()).toThrow("Invalid environment variables: AUTH_SECRET");
    expect(() => getEnv()).not.toThrow(/too-short-secret/);
  });

  it("never echoes the Google client secret in the error", async () => {
    const { getEnv } = await loadEnv({
      ...AUTH,
      DATABASE_URL: undefined,
      NODE_ENV: "test",
    });
    expect(() => getEnv()).toThrow("Invalid environment variables: DATABASE_URL");
    expect(() => getEnv()).not.toThrow(/fake-google-client-secret|fake-test-secret/);
  });
});
