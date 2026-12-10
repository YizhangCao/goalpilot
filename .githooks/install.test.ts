import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { installHooks } from "./install.mjs";

const repoRoot = fileURLToPath(new URL("..", import.meta.url));
const tempDirs: string[] = [];

function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), "goalpilot-hooks-"));
  tempDirs.push(dir);
  return dir;
}

function git(cwd: string, ...args: string[]) {
  return spawnSync("git", args, { cwd, encoding: "utf8" });
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe("pre-commit hook installation", () => {
  it("sets core.hooksPath to .githooks in a git checkout", () => {
    const dir = tempDir();
    git(dir, "init", "-q");

    installHooks({ cwd: dir, log: () => {} });

    expect(git(dir, "config", "--get", "core.hooksPath").stdout.trim()).toBe(".githooks");
  });

  it("leaves core.hooksPath at .githooks when it is already set there", () => {
    const dir = tempDir();
    git(dir, "init", "-q");
    git(dir, "config", "core.hooksPath", ".githooks");

    expect(installHooks({ cwd: dir, log: () => {} })).toBe(true);
    expect(git(dir, "config", "--get-all", "core.hooksPath").stdout.trim()).toBe(".githooks");
  });

  it("warns and leaves core.hooksPath alone when it points somewhere else", () => {
    const dir = tempDir();
    git(dir, "init", "-q");
    git(dir, "config", "core.hooksPath", ".husky");
    const lines: string[] = [];

    expect(installHooks({ cwd: dir, log: (line: string) => lines.push(line) })).toBe(false);
    expect(git(dir, "config", "--get", "core.hooksPath").stdout.trim()).toBe(".husky");
    expect(lines.join("\n")).toMatch(/core\.hooksPath is already set to \.husky/);
  });

  it("skips quietly outside a git checkout", () => {
    const dir = tempDir();
    const lines: string[] = [];

    expect(() => installHooks({ cwd: dir, log: (line: string) => lines.push(line) })).not.toThrow();
    expect(lines).toEqual([]);
  });

  it("hook files are checked out with LF endings on every platform", () => {
    const result = git(repoRoot, "check-attr", "eol", "--", ".githooks/pre-commit");

    expect(result.stdout.trim()).toBe(".githooks/pre-commit: eol: lf");
  });

  it("the pre-commit shim is executable so git runs it on Linux", () => {
    const result = git(repoRoot, "ls-files", "--stage", "--", ".githooks/pre-commit");

    expect(result.stdout.startsWith("100755 ")).toBe(true);
  });
});
