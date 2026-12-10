// Points git at .githooks so the Gitleaks pre-commit hook runs. Called by the
// `prepare` script, so `npm install` installs it. Outside a git checkout (a
// Vercel build, an npm tarball) or without git, it does nothing.
import { spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";

export function installHooks({ cwd = process.cwd(), log = console.log } = {}) {
  const git = (...args) => spawnSync("git", args, { cwd, encoding: "utf8" });

  if (git("rev-parse", "--is-inside-work-tree").stdout?.trim() !== "true") return false;

  if (git("config", "core.hooksPath", ".githooks").status !== 0) {
    log("Could not set core.hooksPath; run `git config core.hooksPath .githooks` by hand.");
    return false;
  }
  log("Git hooks installed: the pre-commit hook scans staged changes with Gitleaks.");
  return true;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  installHooks();
}
