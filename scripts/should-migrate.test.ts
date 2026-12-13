import { describe, expect, it } from "vitest";
import { migrationDatabaseUrl, productionRefError, shouldMigrate } from "./should-migrate.mjs";

describe("shouldMigrate", () => {
  it("migrates when VERCEL_ENV is production and the commit is on main", () => {
    expect(
      shouldMigrate({ VERCEL: "1", VERCEL_ENV: "production", VERCEL_GIT_COMMIT_REF: "main" }),
    ).toBe(true);
  });

  it.each([["preview"], ["development"], [""], ["Production"]])(
    "does not migrate when VERCEL_ENV is '%s'",
    (vercelEnv) => {
      expect(
        shouldMigrate({ VERCEL: "1", VERCEL_ENV: vercelEnv, VERCEL_GIT_COMMIT_REF: "main" }),
      ).toBe(false);
    },
  );

  // A production deploy from another branch (a promoted preview) or from the
  // Vercel CLI (no Git ref) runs unreviewed migrations, so it must not migrate.
  it.each([["feature/x"], ["master"], [""], [undefined]])(
    "does not migrate a production build whose commit ref is %j",
    (ref) => {
      expect(
        shouldMigrate({ VERCEL: "1", VERCEL_ENV: "production", VERCEL_GIT_COMMIT_REF: ref }),
      ).toBe(false);
    },
  );

  it("does not migrate when VERCEL_ENV is not set", () => {
    expect(shouldMigrate({})).toBe(false);
  });
});

describe("productionRefError", () => {
  it("allows a production build of a commit on main", () => {
    expect(
      productionRefError({ VERCEL: "1", VERCEL_ENV: "production", VERCEL_GIT_COMMIT_REF: "main" }),
    ).toBeNull();
  });

  it.each([["preview"], ["development"], [undefined]])(
    "allows a build whose VERCEL_ENV is %j, from any ref",
    (vercelEnv) => {
      expect(
        productionRefError({
          VERCEL: "1",
          VERCEL_ENV: vercelEnv,
          VERCEL_GIT_COMMIT_REF: "feature/x",
        }),
      ).toBeNull();
    },
  );

  // A promoted preview or a `vercel --prod` deploy would ship unreviewed code
  // to production without its migrations, so the build must fail instead.
  it.each([
    ["feature/x", "feature/x"],
    ["master", "master"],
    ["", "unset"],
    [undefined, "unset"],
  ])("fails a production build whose commit ref is %j, naming it as %s", (ref, shown) => {
    const message = productionRefError({
      VERCEL: "1",
      VERCEL_ENV: "production",
      VERCEL_GIT_COMMIT_REF: ref,
    });
    expect(message).toContain(`ref ${shown}`);
    expect(message).toContain("only from commits on main");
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
