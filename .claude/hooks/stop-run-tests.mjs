// Stop hook (.claude/settings.json). Runs the fast unit project
// (`npm run test:unit`) when Claude tries to finish a turn:
// - tests fail and stop_hook_active is false: block the stop (exit 2) and list
//   the failing tests, so Claude fixes them first;
// - tests fail and stop_hook_active is true (Claude already continued once
//   because of this hook): let the stop through with a warning. Turns end on
//   purpose with a red test committed (the TDD red step, asking before a push);
// - the runner crashes or times out: let the stop through with a warning.
import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const COMMAND = "npm run test:unit";
const TIMEOUT_MS = 90_000;
const MAX_NAMES = 10;

function toSlashes(path) {
  return path.replace(/\\/g, "/").replace(/\/+$/, "");
}

function relativeFile(filePath, projectDir) {
  const file = toSlashes(String(filePath ?? ""));
  const root = toSlashes(projectDir);
  return file.toLowerCase().startsWith(`${root.toLowerCase()}/`)
    ? file.slice(root.length + 1)
    : file;
}

/** The failed tests in a Vitest JSON report; a file that failed to load has `name: null`. */
export function failingTests(report, projectDir) {
  const failures = [];
  for (const fileResult of report?.testResults ?? []) {
    const file = relativeFile(fileResult.name, projectDir);
    const failed = (fileResult.assertionResults ?? []).filter((test) => test.status === "failed");
    for (const test of failed) failures.push({ file, name: test.fullName });
    if (failed.length === 0 && fileResult.status === "failed") failures.push({ file, name: null });
  }
  return failures;
}

/** Turns a spawnSync result and the report file's text into passed, failed or error. */
export function toRunResult(spawnResult, reportText, projectDir) {
  const { status, signal, error } = spawnResult;
  if (error) {
    const timedOut = error.code === "ETIMEDOUT";
    return {
      kind: "error",
      message: timedOut ? `${COMMAND} timed out after ${TIMEOUT_MS / 1000} s` : error.message,
    };
  }
  if (signal) return { kind: "error", message: `${COMMAND} was killed by ${signal}` };
  if (reportText === undefined) {
    return { kind: "error", message: `${COMMAND} wrote no report (exit status ${status})` };
  }

  let report;
  try {
    report = JSON.parse(reportText);
  } catch {
    return { kind: "error", message: `${COMMAND} wrote a report that isn't valid JSON` };
  }

  const failures = failingTests(report, projectDir);
  if (failures.length > 0) return { kind: "failed", failures };
  if (status !== 0) {
    return { kind: "error", message: `${COMMAND} exited ${status} but reported no failing tests` };
  }
  return { kind: "passed" };
}

function failingFiles(failures) {
  return [...new Set(failures.map((failure) => failure.file))];
}

function failureList(failures) {
  const shown = failures.slice(0, MAX_NAMES);
  const lines = failingFiles(failures).map((file) => {
    const names = shown
      .filter((failure) => failure.file === file && failure.name !== null)
      .map((failure) => failure.name);
    const loadError = shown.some((failure) => failure.file === file && failure.name === null);
    const detail = loadError ? "failed to load" : names.join("; ");
    return detail ? `- ${file}: ${detail}` : `- ${file}`;
  });
  const hidden = failures.length - shown.length;
  if (hidden > 0) lines.push(`and ${hidden} more failing tests`);
  return lines.join("\n");
}

/** Block the first stop while tests fail; otherwise allow, warning when something is wrong. */
export function decideStop(run, stopHookActive) {
  if (run.kind === "passed") return { block: false };
  if (run.kind === "error") {
    return {
      block: false,
      warning: `Couldn't check the unit tests (${run.message}); the stop was not blocked.`,
    };
  }
  if (stopHookActive) {
    return {
      block: false,
      warning: `Unit tests are still failing: ${failingFiles(run.failures).join(", ")}`,
    };
  }
  return {
    block: true,
    reason: `Unit tests are failing (${COMMAND}). Fix them before finishing, or stop again to finish anyway:\n${failureList(run.failures)}`,
  };
}

function warn(message) {
  return { exitCode: 0, stdout: JSON.stringify({ systemMessage: message }), stderr: "" };
}

/** The whole hook, with the test runner passed in so it can be tested without running tests. */
export function runStopHook(rawInput, runTests, env) {
  let input;
  try {
    input = JSON.parse(rawInput);
  } catch {
    input = null;
  }
  if (input === null || typeof input !== "object") {
    return warn("Stop hook: input wasn't a JSON object, so the unit tests didn't run.");
  }

  const projectDir = env.CLAUDE_PROJECT_DIR ?? input.cwd ?? process.cwd();
  let run;
  try {
    run = runTests(projectDir);
  } catch (error) {
    run = { kind: "error", message: error instanceof Error ? error.message : String(error) };
  }

  const decision = decideStop(run, input.stop_hook_active === true);
  if (decision.block) return { exitCode: 2, stdout: "", stderr: `${decision.reason}\n` };
  if (decision.warning) return warn(decision.warning);
  return { exitCode: 0, stdout: "", stderr: "" };
}

/** Runs the unit project with Vitest's JSON reporter writing to a temp file. */
function runUnitTests(projectDir) {
  const reportPath = join(tmpdir(), `goalpilot-stop-${randomUUID()}.json`);
  try {
    // shell: true so that `npm` resolves to npm.cmd on Windows.
    const result = spawnSync(
      "npm",
      ["run", "test:unit", "--", "--reporter=json", `--outputFile="${reportPath}"`],
      { cwd: projectDir, shell: true, encoding: "utf8", timeout: TIMEOUT_MS },
    );
    let reportText;
    try {
      reportText = readFileSync(reportPath, "utf8");
    } catch {
      reportText = undefined;
    }
    return toRunResult(result, reportText, projectDir);
  } finally {
    rmSync(reportPath, { force: true });
  }
}

async function main() {
  let raw = "";
  for await (const chunk of process.stdin) raw += chunk;
  const result = runStopHook(raw, runUnitTests, process.env);
  if (result.stdout) process.stdout.write(result.stdout);
  if (result.stderr) process.stderr.write(result.stderr);
  process.exit(result.exitCode);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main();
}
