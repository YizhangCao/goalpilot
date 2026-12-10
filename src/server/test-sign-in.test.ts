import { describe, expect, it } from "vitest";
import { isTestSignInEnabled } from "./test-sign-in";

describe("isTestSignInEnabled (#32)", () => {
  it.each(["test", "development"] as const)(
    "is on with E2E_TEST_AUTH=1 when NODE_ENV is %s",
    (NODE_ENV) => {
      expect(isTestSignInEnabled({ NODE_ENV, E2E_TEST_AUTH: "1" })).toBe(true);
    },
  );

  it.each(["1", "true", ""])(
    "is off on Vercel (VERCEL=%j), even in development with E2E_TEST_AUTH=1",
    (VERCEL) => {
      expect(isTestSignInEnabled({ NODE_ENV: "development", E2E_TEST_AUTH: "1", VERCEL })).toBe(
        false,
      );
    },
  );

  it("is off when NODE_ENV is production, even with E2E_TEST_AUTH=1", () => {
    expect(isTestSignInEnabled({ NODE_ENV: "production", E2E_TEST_AUTH: "1" })).toBe(false);
  });

  it.each([undefined, "", "0", "true", "yes"])(
    "is off when E2E_TEST_AUTH is %j",
    (E2E_TEST_AUTH) => {
      expect(isTestSignInEnabled({ NODE_ENV: "test", E2E_TEST_AUTH })).toBe(false);
    },
  );
});
