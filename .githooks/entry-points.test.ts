import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";

// The entry files call an exported main() unconditionally. A module that
// guards on `import.meta.url === pathToFileURL(process.argv[1])` skips main()
// when the repo is reached through a symlink, junction or subst drive, and
// then exits 0 without scanning.
const hooksDir = fileURLToPath(new URL(".", import.meta.url));
const tempDirs: string[] = [];

function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), "goalpilot-entry-"));
  tempDirs.push(dir);
  return dir;
}

// An empty global git config and no system config, so a machine-wide
// core.hooksPath can't change the result.
function isolatedGitEnv() {
  const globalConfig = join(tempDir(), "global.gitconfig");
  writeFileSync(globalConfig, "");
  return { ...process.env, GIT_CONFIG_GLOBAL: globalConfig, GIT_CONFIG_NOSYSTEM: "1" };
}

// PATH holds only node's own folder, so `gitleaks` cannot be found.
function runEntry(file: string, cwd: string, env: NodeJS.ProcessEnv, extraPath = "") {
  const path = [dirname(process.execPath), extraPath]
    .filter(Boolean)
    .join(process.platform === "win32" ? ";" : ":");
  return spawnSync(process.execPath, [join(hooksDir, file)], {
    cwd,
    encoding: "utf8",
    env: { ...env, PATH: path, Path: path },
  });
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe("git hook entry points", () => {
  it("the pre-commit shim runs the gitleaks entry file", () => {
    const shim = readFileSync(join(hooksDir, "pre-commit"), "utf8");

    expect(shim).toContain('/.githooks/run-gitleaks.mjs"');
  });

  it("running the gitleaks entry file runs the hook, so a missing Gitleaks warns instead of passing silently", () => {
    const result = runEntry("run-gitleaks.mjs", tempDir(), isolatedGitEnv());

    expect(result.status).toBe(0);
    expect(result.stderr).toMatch(/Gitleaks is not installed/);
  });

  it("package.json runs the installer entry file on npm install", () => {
    const pkg = JSON.parse(readFileSync(join(hooksDir, "..", "package.json"), "utf8")) as {
      scripts: Record<string, string>;
    };

    expect(pkg.scripts.prepare).toBe("node .githooks/run-install.mjs");
  });

  it("running the installer entry file sets core.hooksPath", () => {
    const env = isolatedGitEnv();
    const dir = tempDir();
    spawnSync("git", ["init", "-q"], { cwd: dir, env });

    runEntry("run-install.mjs", dir, env, process.env.PATH ?? process.env.Path ?? "");

    const hooksPath = spawnSync("git", ["config", "--get", "core.hooksPath"], {
      cwd: dir,
      encoding: "utf8",
      env,
    });
    expect(hooksPath.stdout.trim()).toBe(".githooks");
  });
});
