// PreToolUse hook for the test-writer sub-agent (.claude/agents/test-writer.md).
// It lets the agent create or edit only test files, and refuses every Bash call
// (the agent has no Bash; this is a backstop). A refused call exits 2, which
// blocks it; stderr says why.
import { posix } from "node:path";
import { pathToFileURL } from "node:url";

const WRITE_TOOLS = new Set(["Write", "Edit", "MultiEdit", "NotebookEdit"]);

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
  // Tests under .claude/ check the agents and this guard; the agent must not weaken them.
  if (relative.toLowerCase().startsWith(".claude/")) return false;

  const name = posix.basename(relative);
  // Windows paths are case-insensitive, so ".ENV" is the same file as ".env".
  if (name.toLowerCase().startsWith(".env")) return false;
  return relative.startsWith("e2e/") || /\.test\.tsx?$/.test(name);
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
    return {
      allow: false,
      reason: "test-writer has no Bash: the main session runs the tests and git.",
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
  // Claude Code lets a call through on any exit code but 2, so a crash must block.
  try {
    await main();
  } catch {
    process.stderr.write("test-writer guard: the hook failed; refusing.\n");
    process.exit(2);
  }
}
