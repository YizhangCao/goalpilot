// PreToolUse hook for the test-writer sub-agent (.claude/agents/test-writer.md).
// It lets the agent create or edit only test files and run only test commands
// and read-only git. A refused call exits 2, which blocks it; stderr says why.
import { posix } from "node:path";
import { pathToFileURL } from "node:url";

const WRITE_TOOLS = new Set(["Write", "Edit", "MultiEdit", "NotebookEdit"]);
// Chaining, pipes, redirects, substitution and new lines could run anything.
// Backslashes and braces are refused too: the shell would unescape "\-\-x" or
// expand "{--x,}" into a flag that the word-by-word check below never sees.
const SHELL_OPERATORS = /[;&|<>`$\r\n\\{}]/;
const ENV_FILE = /(^|[/\\:=])\.env/;

// Only these flags may follow each command. Anything else that starts with "-"
// is refused, because runner flags such as --outputFile, --coverage.* or
// --config can write files or load code of the agent's choosing.
const VITEST_FLAGS = {
  valued: ["-t", "--testNamePattern"],
  plain: [/^--project=[\w-]+$/, /^--reporter=(default|verbose|dot)$/, /^--testNamePattern=.+$/],
  bare: ["--project"],
};
const PLAYWRIGHT_FLAGS = {
  valued: ["-g", "--grep", "--project"],
  plain: [/^--project=[\w-]+$/, /^--reporter=(list|line|dot)$/, /^--grep=.+$/],
};
const GIT_READ_FLAGS = [
  "--stat",
  "--name-only",
  "--name-status",
  "--cached",
  "--staged",
  "--oneline",
  "--short",
  "-s",
  "--branch",
  "-b",
  "--",
];
const COMMANDS = [
  { prefix: ["npx", "vitest", "run"], flags: VITEST_FLAGS },
  { prefix: ["npm", "test"], flags: VITEST_FLAGS, npm: true },
  { prefix: ["npm", "run", "test:unit"], flags: VITEST_FLAGS, npm: true },
  { prefix: ["npm", "run", "test:int"], flags: VITEST_FLAGS, npm: true },
  { prefix: ["npx", "playwright", "test"], flags: PLAYWRIGHT_FLAGS },
  { prefix: ["git", "status"], flags: { plain: GIT_READ_FLAGS } },
  { prefix: ["git", "diff"], flags: { plain: GIT_READ_FLAGS } },
  { prefix: ["git", "log"], flags: { plain: [...GIT_READ_FLAGS, /^-\d+$/] } },
];

/** Splits a command into words, keeping "quoted" and 'quoted' words whole. */
function tokenize(command) {
  return (command.match(/"[^"]*"|'[^']*'|\S+/g) ?? []).map((token) =>
    /^(["']).*\1$/.test(token) ? token.slice(1, -1) : token,
  );
}

function matchesFlag(token, patterns = []) {
  return patterns.some((pattern) =>
    typeof pattern === "string" ? pattern === token : pattern.test(token),
  );
}

function argsAllowed(args, command) {
  const { valued = [], plain = [], bare = [] } = command.flags;
  let seenDoubleDash = false;
  for (let i = 0; i < args.length; i++) {
    const token = args[i];
    // A path or revision naming a .env file (".env", "e2e/.env", "HEAD:.env")
    // would print secrets into the transcript.
    if (ENV_FILE.test(token)) return false;
    if (!token.startsWith("-")) continue;
    // npm passes everything after a single "--" on to the runner.
    if (command.npm && token === "--" && !seenDoubleDash) {
      seenDoubleDash = true;
      continue;
    }
    if (valued.includes(token)) {
      // The value must be a plain word, not another flag.
      if (i + 1 >= args.length || args[i + 1].startsWith("-")) return false;
      i++;
      continue;
    }
    if (bare.includes(token) || matchesFlag(token, plain)) continue;
    return false;
  }
  return true;
}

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
  const tokens = tokenize(trimmed);
  const rule = COMMANDS.find(({ prefix }) => prefix.every((word, i) => tokens[i] === word));
  if (!rule) return false;
  return argsAllowed(tokens.slice(rule.prefix.length), rule);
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
