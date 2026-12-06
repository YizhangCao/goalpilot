// PreToolUse hook for the test-writer sub-agent (.claude/agents/test-writer.md).
// It lets the agent create or edit only test files and run only test commands
// and read-only git. A refused call exits 2, which blocks it; stderr says why.
import { posix } from "node:path";
import { pathToFileURL } from "node:url";

const WRITE_TOOLS = new Set(["Write", "Edit", "MultiEdit", "NotebookEdit"]);
const ALLOWED_COMMANDS =
  /^(npx vitest run|npm test|npm run test:unit|npm run test:int|npx playwright test|git status|git diff|git log)(\s|$)/;
// Chaining, pipes, redirects, substitution and new lines could run anything.
const SHELL_OPERATORS = /[;&|<>`$\r\n]/;

function toSlashes(path) {
  return path.replace(/\\/g, "/").replace(/\/+$/, "");
}

/** True if `filePath` is a test file inside `projectDir` that test-writer may write. */
export function isTestFilePath(filePath, projectDir) {
  if (typeof filePath !== "string" || filePath === "") return false;
  const file = toSlashes(filePath);
  const root = toSlashes(projectDir);

  let relative = file;
  if (file.toLowerCase().startsWith(`${root.toLowerCase()}/`)) {
    relative = file.slice(root.length + 1);
  } else if (file.startsWith("/") || /^[A-Za-z]:\//.test(file)) {
    return false;
  }

  relative = posix.normalize(relative);
  if (relative === ".." || relative.startsWith("../") || relative.startsWith("/")) return false;

  const name = posix.basename(relative);
  if (name.startsWith(".env")) return false;
  return relative.startsWith("e2e/") || /\.test\.tsx?$/.test(name);
}

/** True if `command` is a test run or read-only git command with no shell operators. */
export function isAllowedBashCommand(command) {
  if (typeof command !== "string") return false;
  const trimmed = command.trim();
  if (SHELL_OPERATORS.test(trimmed)) return false;
  if (/(^|\s)--output(=|\s|$)/.test(trimmed)) return false;
  return ALLOWED_COMMANDS.test(trimmed);
}

/** Decides one PreToolUse call: `{ allow: true }` or `{ allow: false, reason }`. */
export function decide(input, projectDir) {
  const tool = input?.tool_name;
  const toolInput = input?.tool_input ?? {};

  if (WRITE_TOOLS.has(tool)) {
    const path = toolInput.file_path ?? toolInput.notebook_path;
    if (isTestFilePath(path, projectDir)) return { allow: true };
    return {
      allow: false,
      reason: `test-writer may only create or edit test files (*.test.ts, *.test.tsx, *.int.test.ts, e2e/). Refused: ${path ?? "(no path)"}`,
    };
  }

  if (tool === "Bash") {
    if (isAllowedBashCommand(toolInput.command)) return { allow: true };
    return {
      allow: false,
      reason:
        "test-writer may only run tests (npx vitest run, npm test, npm run test:unit, npm run test:int, npx playwright test) and read-only git (status, diff, log), with no shell operators.",
    };
  }

  return { allow: true };
}

async function main() {
  let raw = "";
  for await (const chunk of process.stdin) raw += chunk;

  let input;
  try {
    input = JSON.parse(raw);
  } catch {
    process.stderr.write("test-writer guard: hook input is not valid JSON; refusing.\n");
    process.exit(2);
  }

  const projectDir = process.env.CLAUDE_PROJECT_DIR ?? input.cwd ?? process.cwd();
  const result = decide(input, projectDir);
  if (!result.allow) {
    process.stderr.write(`${result.reason}\n`);
    process.exit(2);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main();
}
