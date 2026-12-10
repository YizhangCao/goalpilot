// Points git at .githooks so the Gitleaks pre-commit hook runs. Called by the
// `prepare` script through run-install.mjs, so `npm install` installs it. Outside a git checkout (a
// Vercel build, an npm tarball) or without git, it does nothing.
import { spawnSync } from "node:child_process";

const HOOKS_PATH = ".githooks";

/** `env` is passed to git; tests use it to swap in an empty global config. */
export function installHooks({ cwd = process.cwd(), log = console.log, env = process.env } = {}) {
  const git = (...args) => spawnSync("git", args, { cwd, encoding: "utf8", env });

  if (git("rev-parse", "--is-inside-work-tree").stdout?.trim() !== "true") return false;

  // Any scope counts: a hooks path set globally or locally (Husky, a personal
  // hook) is someone's choice, so warn and leave it rather than override it.
  const current = git("config", "--get", "core.hooksPath").stdout?.trim() ?? "";
  if (current === HOOKS_PATH) return true;
  if (current !== "") {
    log(
      `core.hooksPath is already set to ${current}, so the Gitleaks pre-commit hook was NOT installed.`,
    );
    log(
      `To use it, run \`git config core.hooksPath ${HOOKS_PATH}\` (or call .githooks/pre-commit from your own hook).`,
    );
    return false;
  }

  if (git("config", "core.hooksPath", HOOKS_PATH).status !== 0) {
    log("Could not set core.hooksPath; run `git config core.hooksPath .githooks` by hand.");
    return false;
  }
  log("Git hooks installed: the pre-commit hook scans staged changes with Gitleaks.");
  return true;
}
