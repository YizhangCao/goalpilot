import { describe, expect, it } from "vitest";
import { migrationDatabaseUrl, shouldMigrate } from "./should-migrate.mjs";

describe("shouldMigrate", () => {
  it("migrates when VERCEL_ENV is production", () => {
    expect(shouldMigrate({ VERCEL: "1", VERCEL_ENV: "production" })).toBe(true);
  });

  it.each([["preview"], ["development"], [""], ["Production"]])(
    "does not migrate when VERCEL_ENV is '%s'",
    (vercelEnv) => {
      expect(shouldMigrate({ VERCEL: "1", VERCEL_ENV: vercelEnv })).toBe(false);
    },
  );

  it("does not migrate when VERCEL_ENV is not set", () => {
    expect(shouldMigrate({})).toBe(false);
  });
});

describe("migrationDatabaseUrl", () => {
  it("uses DATABASE_URL_UNPOOLED when it is set", () => {
    expect(
      migrationDatabaseUrl({
        DATABASE_URL: "postgres://pooled",
        DATABASE_URL_UNPOOLED: "postgres://direct",
      }),
    ).toBe("postgres://direct");
  });

  it.each([[undefined], [""]])(
    "falls back to DATABASE_URL when DATABASE_URL_UNPOOLED is %j",
    (unpooled) => {
      expect(
        migrationDatabaseUrl({
          DATABASE_URL: "postgres://pooled",
          DATABASE_URL_UNPOOLED: unpooled,
        }),
      ).toBe("postgres://pooled");
    },
  );

  it("returns undefined when neither URL is set", () => {
    expect(migrationDatabaseUrl({})).toBeUndefined();
  });
});
