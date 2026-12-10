import { readdirSync, readFileSync } from "node:fs";
import { join, sep } from "node:path";
import { describe, expect, it, vi } from "vitest";

// The export check needs no database.
vi.mock("@/server/db", () => ({ db: {} }));

const SRC = join(process.cwd(), "src");
const SERVICE = "server/services/audit.ts";

/** Non-test source files under src/, as paths relative to src/ with forward slashes. */
function sourceFiles(): string[] {
  return readdirSync(SRC, { recursive: true, encoding: "utf8" })
    .map((path) => path.split(sep).join("/"))
    .filter((path) => /\.(ts|tsx)$/.test(path))
    .filter((path) => !/\.test\.(ts|tsx)$/.test(path))
    .filter((path) => !path.startsWith("generated/"));
}

const read = (path: string) => readFileSync(join(SRC, path), "utf8");

describe("audit service surface", () => {
  it("exports only append and list", async () => {
    const service = await import("./audit");
    expect(Object.keys(service).sort()).toEqual(["append", "list"]);
  });

  it("no source file outside the audit service touches the AuditEvent table", () => {
    const offenders = sourceFiles()
      .filter((path) => path !== SERVICE)
      .filter((path) => /\bauditEvent\b|"AuditEvent"/.test(read(path)));
    expect(offenders).toEqual([]);
  });

  it("the audit service only creates and reads audit rows", () => {
    const source = read(SERVICE);
    const calls = [...source.matchAll(/\bauditEvent\.(\w+)/g)].map((match) => match[1]);
    expect(calls.length).toBeGreaterThan(0);
    expect(new Set(calls)).toEqual(new Set(["create", "findMany"]));
    expect(source).not.toMatch(/\$executeRaw|\$queryRaw/);
  });
});
