import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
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

// Every temp-repo test gets its own empty global git config and no system
// config, so a developer's or CI runner's global core.hooksPath (Husky, a
// corporate hooks folder) can't change the result.
function isolatedGit() {
  const globalConfig = join(tempDir(), "global.gitconfig");
  writeFileSync(globalConfig, "");
  const env = { ...process.env, GIT_CONFIG_GLOBAL: globalConfig, GIT_CONFIG_NOSYSTEM: "1" };
  const git = (cwd: string, ...args: string[]) =>
    spawnSync("git", args, { cwd, encoding: "utf8", env });
  return { env, git, globalConfig };
}

function repoGit(...args: string[]) {
  return spawnSync("git", args, { cwd: repoRoot, encoding: "utf8" });
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe("pre-commit hook installation", () => {
  it("sets core.hooksPath to .githooks in a git checkout", () => {
    const { env, git } = isolatedGit();
    const dir = tempDir();
    git(dir, "init", "-q");

    installHooks({ cwd: dir, log: () => {}, env });

    expect(git(dir, "config", "--get", "core.hooksPath").stdout.trim()).toBe(".githooks");
  });

  it("leaves core.hooksPath at .githooks when it is already set there", () => {
    const { env, git } = isolatedGit();
    const dir = tempDir();
    git(dir, "init", "-q");
    git(dir, "config", "core.hooksPath", ".githooks");

    expect(installHooks({ cwd: dir, log: () => {}, env })).toBe(true);
    expect(git(dir, "config", "--get-all", "core.hooksPath").stdout.trim()).toBe(".githooks");
  });

  it("warns and leaves core.hooksPath alone when it points somewhere else", () => {
    const { env, git } = isolatedGit();
    const dir = tempDir();
    git(dir, "init", "-q");
    git(dir, "config", "core.hooksPath", ".husky");
    const lines: string[] = [];

    expect(installHooks({ cwd: dir, log: (line: string) => lines.push(line), env })).toBe(false);
    expect(git(dir, "config", "--get", "core.hooksPath").stdout.trim()).toBe(".husky");
    expect(lines.join("\n")).toMatch(/core\.hooksPath is already set to \.husky/);
  });

  it("warns and leaves the local config unset when core.hooksPath is set only globally", () => {
    const { env, git, globalConfig } = isolatedGit();
    const dir = tempDir();
    git(dir, "init", "-q");
    git(dir, "config", "--file", globalConfig, "core.hooksPath", "/opt/company-hooks");
    const lines: string[] = [];

    expect(installHooks({ cwd: dir, log: (line: string) => lines.push(line), env })).toBe(false);
    expect(git(dir, "config", "--local", "--get", "core.hooksPath").status).toBe(1);
    expect(lines.join("\n")).toMatch(/core\.hooksPath is already set to \/opt\/company-hooks/);
  });

  it("skips quietly outside a git checkout", () => {
    const { env } = isolatedGit();
    const dir = tempDir();
    const lines: string[] = [];

    expect(() =>
      installHooks({ cwd: dir, log: (line: string) => lines.push(line), env }),
    ).not.toThrow();
    expect(lines).toEqual([]);
  });

  it("hook files are checked out with LF endings on every platform", () => {
    const result = repoGit("check-attr", "eol", "--", ".githooks/pre-commit");

    expect(result.stdout.trim()).toBe(".githooks/pre-commit: eol: lf");
  });

  it("the pre-commit shim is executable so git runs it on Linux", () => {
    const result = repoGit("ls-files", "--stage", "--", ".githooks/pre-commit");

    expect(result.stdout.startsWith("100755 ")).toBe(true);
  });
});
