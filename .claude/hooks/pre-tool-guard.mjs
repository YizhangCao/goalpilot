// PreToolUse hook for the whole project (.claude/settings.json). It refuses
// any tool call that reads or edits a .env* file, and, from the Bash or the
// PowerShell tool, commands that load .env values, common git force pushes and
// git add --force. A refused call exits 2, which blocks it; stderr says why.
// The permission rules stay as a separate layer.
import { pathToFileURL } from "node:url";

const FILE_TOOLS = {
  Read: ["file_path"],
  Edit: ["file_path"],
  Write: ["file_path"],
  MultiEdit: ["file_path"],
  NotebookEdit: ["notebook_path"],
  Grep: ["path", "glob"],
  Glob: ["pattern", "path"],
};
const SHELL_TOOLS = new Set(["Bash", "PowerShell"]);

// The git checks don't parse quotes, so message text that only mentions a refused command
// is refused too; the way out is the same as for text that mentions .env.
const MESSAGE_TEXT_HINT =
  " If the command only appears in message text, write the text to a file and pass it with git commit -F <file> or gh … --body-file <file>.";
const ENV_REASON =
  "Blocked: .env* files hold secrets, and secrets never enter Claude's context. Ask the user to set or check the variable instead.";
const FORCE_PUSH_REASON =
  "Blocked: a force push rewrites shared history and can destroy a teammate's commits. Push normally, or ask the user." +
  MESSAGE_TEXT_HINT;
const FORCE_ADD_REASON =
  "Blocked: git add -f stages files that .gitignore keeps out, such as ignored secret files. Add the files by name without -f, or ask the user." +
  MESSAGE_TEXT_HINT;

// The one .env* file that holds only variable names (CLAUDE.md), compared in lower case.
const ENV_EXAMPLE = ".env.example";

/** True when the path's last segment starts with ".env", in any letter case, except .env.example. */
export function isEnvPath(path) {
  if (typeof path !== "string" || path === "") return false;
  const segments = path.replace(/\\/g, "/").replace(/\/+$/, "").split("/");
  const name = segments[segments.length - 1].toLowerCase();
  return name.startsWith(".env") && name !== ENV_EXAMPLE;
}

// ".env" not preceded by a name character (so process.env, import.meta.env and $env:PATH
// don't match), then the rest of the name: everything up to whitespace, a quote or a shell
// separator. `$ : @ ? [ { / *` continue the name, so .env$u and .env.example/../.env are
// whole names, never exactly .env.example.
const ENV_NAME = /(?<![A-Za-z0-9_])\.env[^\s'"`;|&<>,()]*/gi;

/**
 * True when a Bash or PowerShell command names a .env* file other than .env.example anywhere
 * in its text, quoted or not. There is deliberately no shell-quoting parser here: a regex can't
 * track where a shell quote really ends, and quote desync bypassed one twice (#20, #45). Text
 * that only mentions .env (PR bodies, review comments, commit messages) goes through a file
 * written with the Write tool, whose content is never checked: `gh … --body-file <file>`,
 * `git commit -F <file>`. This is a speed bump against mistakes, not a sandbox: a name built
 * at run time (`.e""nv`) or a script the agent writes and runs gets past any text check.
 */
export function commandTouchesEnv(command) {
  if (typeof command !== "string") return false;
  return (command.match(ENV_NAME) ?? []).some((name) => name.toLowerCase() !== ENV_EXAMPLE);
}

// Ways to load .env values into a process without naming the file: dotenv's preload or
// config() call (dotenv/config, require('dotenv').config()), @next/env's loader, Node's
// --env-file(-if-exists) and loadEnvFile. The match is on the bare words, so a space
// before "(" doesn't get past it; to search code for one of these words, use the Grep
// tool, which the guard checks by path only.
const ENV_LOADER = /dotenv\S*config|loadEnvConfig|--env-file|loadEnvFile/i;

/** True when a Bash or PowerShell command uses a known .env loader. */
export function commandLoadsEnv(command) {
  return typeof command === "string" && ENV_LOADER.test(command);
}

/** True when a command contains `git push` with --force, -f, --force-with-lease or a +refspec. */
export function isForcePush(command) {
  return gitSubcommandArgs(command, "push").some((args) => args.some(isForceArgument));
}

/**
 * True when a command contains `git add` with -f (alone or in a short-flag cluster) or --force,
 * including the shortened forms git accepts for it (--f, --fo, --for, --forc).
 */
export function isForceAdd(command) {
  return gitSubcommandArgs(command, "add").some((args) => {
    const end = args.indexOf("--");
    return (end === -1 ? args : args.slice(0, end)).some(
      (token) =>
        (token.length >= 3 && "--force".startsWith(token)) || /^-[a-z]*f[a-z]*$/i.test(token),
    );
  });
}

/**
 * The arguments after `git <subcommand>` in each segment of a chained command that runs it.
 * Splits on && || ; | and newlines, and looks only at the first `git` in each segment.
 */
function gitSubcommandArgs(command, subcommand) {
  if (typeof command !== "string") return [];
  return command.split(/&&|\|\||[;|\n]/).flatMap((segment) => {
    const tokens = segment.trim().split(/\s+/).map(unquote);
    const git = tokens.indexOf("git");
    if (git === -1) return [];

    let i = git + 1;
    // Skip git's global options, such as -C <dir> and -c <key=value>.
    while (i < tokens.length && tokens[i].startsWith("-")) {
      i += tokens[i] === "-C" || tokens[i] === "-c" ? 2 : 1;
    }
    return tokens[i] === subcommand ? [tokens.slice(i + 1)] : [];
  });
}

function unquote(token) {
  return token.replace(/^['"]+|['"]+$/g, "");
}

function isForceArgument(token) {
  if (token.startsWith("--")) return /^--force(-with-lease|-if-includes)?(=.*)?$/.test(token);
  if (token.startsWith("-")) return /^-[a-z]*f[a-z]*$/i.test(token);
  return token.startsWith("+");
}

/** Decides one PreToolUse call: `{ allow: true }` or `{ allow: false, reason }`. */
export function decide(input) {
  const tool = input?.tool_name;
  const toolInput = input?.tool_input ?? {};

  if (Object.hasOwn(FILE_TOOLS, tool)) {
    if (FILE_TOOLS[tool].some((field) => isEnvPath(toolInput[field]))) {
      return { allow: false, reason: ENV_REASON };
    }
    return { allow: true };
  }

  if (SHELL_TOOLS.has(tool)) {
    if (commandTouchesEnv(toolInput.command) || commandLoadsEnv(toolInput.command)) {
      return { allow: false, reason: ENV_REASON };
    }
    if (isForcePush(toolInput.command)) return { allow: false, reason: FORCE_PUSH_REASON };
    if (isForceAdd(toolInput.command)) return { allow: false, reason: FORCE_ADD_REASON };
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
    process.stderr.write("pre-tool guard: hook input is not valid JSON; refusing.\n");
    process.exit(2);
  }
  if (input === null || typeof input !== "object") {
    process.stderr.write("pre-tool guard: hook input is not an object; refusing.\n");
    process.exit(2);
  }

  const result = decide(input);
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
    process.stderr.write("pre-tool guard: the hook failed; refusing.\n");
    process.exit(2);
  }
}
