import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// With cacheComponents on, a page that reads the signed-in user must opt into
// request time with `await connection()` before it does. Otherwise Next.js
// prerenders up to the session read and stops on its random values
// ("encountered the unstable value crypto.getRandomValues() while
// prerendering"). `await params` doesn't count. #54 fixed /audit this way.
const appDir = fileURLToPath(new URL(".", import.meta.url));
const pages = readdirSync(appDir, { recursive: true, encoding: "utf8" })
  .filter((file) => file.endsWith("page.tsx"))
  .map((file) => ({ file, source: readFileSync(join(appDir, file), "utf8") }));
const sessionPages = pages.filter(({ source }) => source.includes("getCurrentOwnerId("));

describe("pages that read the session render at request time", () => {
  it("finds the pages that read the session", () => {
    expect(sessionPages.map(({ file }) => file)).toContain(join("goals", "page.tsx"));
  });

  it.each(sessionPages)("$file awaits connection() before reading the session", ({ source }) => {
    const connection = source.indexOf("await connection()");
    expect(connection).toBeGreaterThanOrEqual(0);
    expect(connection).toBeLessThan(source.indexOf("getCurrentOwnerId("));
  });
});
