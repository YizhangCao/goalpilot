// Git pre-commit hook: scans the staged changes with Gitleaks and blocks the
// commit on a finding. Run by .githooks/pre-commit; installed by `npm install`
// (see install.mjs). The CI Gitleaks job scans the full history as a backstop.
import { spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";

export const GITLEAKS_ARGS = [
  "git",
  "--pre-commit",
  "--staged",
  "--redact",
  "--no-banner",
  "--verbose",
];

// Warn and allow: a teammate without Gitleaks can still commit, and the CI
// Gitleaks job catches anything that slips through.
const NOT_INSTALLED_MESSAGE = [
  "",
  "!!! WARNING: Gitleaks is not installed, so this commit was NOT scanned for secrets. !!!",
  "Install it, then open a new terminal so it is on your PATH:",
  "  Windows:  winget install Gitleaks.Gitleaks",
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
  } else {
    log(
      "Gitleaks pre-commit hook: commit blocked, Gitleaks found a possible secret in the staged changes.",
    );
    log("Remove it from the staged files (and rotate it if it is real), then commit again.");
  }
  return 1;
}

function main() {
  const code = runPreCommit({
    spawn: (command, args) => spawnSync(command, args, { stdio: "inherit" }),
    log: (line) => console.error(line),
  });
  process.exit(code);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}
