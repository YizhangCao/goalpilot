// Git pre-commit hook: scans the staged changes with Gitleaks and blocks the
// commit on a finding. Run by .githooks/pre-commit through run-gitleaks.mjs; installed by `npm install`
// (see install.mjs). The CI Gitleaks job scans the full history as a backstop.
import { spawnSync } from "node:child_process";

// Gitleaks exits 1 both on a leak and on its own errors; asking for 2 on a
// leak lets the hook tell the two apart.
const LEAK_EXIT_CODE = 2;

export const GITLEAKS_ARGS = [
  "git",
  "--pre-commit",
  "--staged",
  "--redact",
  "--no-banner",
  "--verbose",
  "--exit-code",
  String(LEAK_EXIT_CODE),
];

// Warn and allow: a teammate without Gitleaks can still commit, and the CI
// Gitleaks job catches anything that slips through.
const NOT_INSTALLED_MESSAGE = [
  "",
  "!!! WARNING: Gitleaks is not installed, so this commit was NOT scanned for secrets. !!!",
  "Install it, then open a new terminal so it is on your PATH:",
  "  Windows:  winget install --id Gitleaks.Gitleaks --exact --version 8.30.1",
  "  macOS:    brew install gitleaks",
  "  Linux:    https://github.com/gitleaks/gitleaks#installing (release binary)",
  "The commit goes through; the CI Gitleaks job still scans the full history.",
  "",
];

/**
 * Runs Gitleaks on the staged changes and returns the hook's exit code:
 * 0 lets the commit through, anything else blocks it.
 */
export function runPreCommit({ spawn, log }) {
  const result = spawn("gitleaks", GITLEAKS_ARGS);

  if (result.status === 0) return 0;

  if (result.error?.code === "ENOENT") {
    for (const line of NOT_INSTALLED_MESSAGE) log(line);
    return 0;
  }

  if (result.error) {
    log(
      `Gitleaks pre-commit hook: commit blocked, Gitleaks could not run (${result.error.code ?? result.error.message}).`,
    );
  } else if (result.status === null) {
    log(`Gitleaks pre-commit hook: commit blocked, Gitleaks was stopped (${result.signal}).`);
  } else if (result.status === LEAK_EXIT_CODE) {
    log(
      "Gitleaks pre-commit hook: commit blocked, Gitleaks found a possible secret in the staged changes.",
    );
    log("Remove it from the staged files (and rotate it if it is real), then commit again.");
  } else {
    log(
      `Gitleaks pre-commit hook: commit blocked, Gitleaks failed to run (exit ${result.status}); see its output above.`,
    );
    log("Check `gitleaks version` (CI pins 8.30.1) and any Gitleaks config in the repo.");
  }
  return 1;
}

/** Entry point, called by run-gitleaks.mjs. */
export function main() {
  const code = runPreCommit({
    spawn: (command, args) => spawnSync(command, args, { stdio: "inherit" }),
    log: (line) => console.error(line),
  });
  process.exit(code);
}
