// PostToolUse hook (.claude/settings.json) for Edit, Write and MultiEdit. It runs
// `eslint --fix` (JS and TS files only) and then `prettier --write` on the edited
// file. If problems remain, it exits 2 with them on stderr, which Claude Code
// feeds back to Claude. It never touches .env* files or files outside the repo.
import { spawnSync } from "node:child_process";
import { join, posix } from "node:path";
import { pathToFileURL } from "node:url";

const ESLINT_EXTENSIONS = /\.(?:js|jsx|mjs|cjs|ts|tsx|mts|cts)$/i;
const SKIPPED_DIRS = ["node_modules/", ".next/"];

const BINARIES = {
  eslint: ["node_modules", "eslint", "bin", "eslint.js"],
  prettier: ["node_modules", "prettier", "bin", "prettier.cjs"],
};

function toSlashes(path) {
  return path.replace(/\\/g, "/").replace(/\/+$/, "");
}

/** The path relative to `projectDir`, or null when it lies outside. */
function relativeToProject(filePath, projectDir) {
  const file = toSlashes(filePath);
  const root = toSlashes(projectDir);

  let relative = file;
  if (file.toLowerCase().startsWith(`${root.toLowerCase()}/`)) {
    relative = file.slice(root.length + 1);
  } else if (file.startsWith("/") || /^[A-Za-z]:\//.test(file)) {
    return null;
  }

  relative = posix.normalize(relative);
  if (relative === ".." || relative.startsWith("../") || relative.startsWith("/")) return null;
  return relative;
}

/** `null` to skip the file, or which tools to run on it. Prettier always runs. */
export function planChecks(filePath, projectDir) {
  if (typeof filePath !== "string" || filePath === "") return null;
  const relative = relativeToProject(filePath, projectDir);
  if (relative === null) return null;

  if (posix.basename(relative).toLowerCase().startsWith(".env")) return null;
  if (SKIPPED_DIRS.some((dir) => relative.startsWith(dir))) return null;

  return { eslint: ESLINT_EXTENSIONS.test(relative) };
}

/** Runs the tools through `exec` and reports what they couldn't fix. */
export function formatAndLint(filePath, projectDir, exec) {
  const plan = planChecks(filePath, projectDir);
  if (plan === null) return { ok: true };

  const problems = [];
  if (plan.eslint) {
    const eslint = exec("eslint", ["--fix", "--no-warn-ignored", filePath]);
    if (eslint.status !== 0) {
      problems.push(`eslint --fix left these problems in ${filePath}:\n${output(eslint)}`);
    }
  }

  const prettier = exec("prettier", ["--write", "--ignore-unknown", filePath]);
  if (prettier.status !== 0) {
    problems.push(`Prettier couldn't format ${filePath}:\n${output(prettier)}`);
  }

  return problems.length === 0 ? { ok: true } : { ok: false, message: problems.join("\n\n") };
}

function output(result) {
  return [result.stdout, result.stderr]
    .map((text) => (text ?? "").trim())
    .filter(Boolean)
    .join("\n");
}

/** Runs the project's own copy of a tool with Node, so no shell or npx is needed. */
function execLocal(projectDir) {
  return (tool, args) => {
    const result = spawnSync(process.execPath, [join(projectDir, ...BINARIES[tool]), ...args], {
      cwd: projectDir,
      encoding: "utf8",
      timeout: 60_000,
    });
    return {
      status: result.status,
      stdout: result.stdout ?? "",
      stderr: result.stderr ?? result.error?.message ?? "",
    };
  };
}

async function main() {
  let raw = "";
  for await (const chunk of process.stdin) raw += chunk;

  let input;
  try {
    input = JSON.parse(raw);
  } catch {
    return; // The edit already happened; there is nothing to check.
  }
  if (input === null || typeof input !== "object") return;

  const filePath = input.tool_input?.file_path;
  const projectDir = process.env.CLAUDE_PROJECT_DIR ?? input.cwd ?? process.cwd();
  const result = formatAndLint(filePath, projectDir, execLocal(projectDir));
  if (!result.ok) {
    process.stderr.write(`${result.message}\n`);
    process.exit(2);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main();
}
