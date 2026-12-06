// PreToolUse hook for the whole project (.claude/settings.json). It refuses
// any tool call that reads or edits a .env* file, and any git force push, from
// either the Bash or the PowerShell tool. A refused call exits 2, which blocks
// it; stderr says why. The permission deny rules stay as a second layer.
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

const ENV_REASON =
  "Blocked: .env* files hold secrets, and secrets never enter Claude's context. Ask the user to set or check the variable instead.";
const FORCE_PUSH_REASON =
  "Blocked: a force push rewrites shared history and can destroy a teammate's commits. Push normally, or ask the user.";

/** True when the path's last segment starts with ".env", in any letter case. */
export function isEnvPath(path) {
  if (typeof path !== "string" || path === "") return false;
  const segments = path.replace(/\\/g, "/").replace(/\/+$/, "").split("/");
  return segments[segments.length - 1].toLowerCase().startsWith(".env");
}

// ".env" as a word of its own: not preceded by a name character, so
// process.env and $env:PATH don't match.
const ENV_WORD = /(?:^|[\s'"`/\\=(<>|;&,])\.env[\w.*-]*(?=$|[\s'"`/\\;|&)<>,])/i;

/** True when a Bash or PowerShell command names a .env* file outside text that is only data. */
export function commandTouchesEnv(command) {
  return typeof command === "string" && ENV_WORD.test(stripInertText(command));
}

// Text that can run: command substitution in bash or PowerShell.
const EXPANDS = /\$\(|`/;
const TEXT_CONSUMER = /^\s*(?:gh|git)\s/;
const TEXT_FLAG_VALUE =
  /(\s(?:--body|-b|--title|-t|--message|-m|--notes))(\s+|=)('[^']*'|"(?:[^"\\]|\\.)*")/g;
const HEREDOC = /<<-?[ \t]*(['"]?)([A-Za-z_]\w*)\1([^\n]*)\n([\s\S]*?)\n[ \t]*\2[ \t]*(?=\n|$)/g;
const HERE_STRING = /@(['"])\r?\n([\s\S]*?)\r?\n\1@([^\n]*)/g;

/** The part of the command's current segment (after &&, ||, ;, | or a newline) before `index`. */
function segmentBefore(command, index) {
  return command
    .slice(0, index)
    .split(/&&|\|\||[;|\n]/)
    .pop();
}

/**
 * Blanks text that is never executed, so it can mention .env without being refused:
 * PR bodies, comments and commit messages passed to gh or git as quoted flag values,
 * heredocs fed to gh, git or `cat > file`, and PowerShell here-strings passed to gh or
 * git or assigned to a variable. Text that can run stays: $(...) or backticks, unquoted
 * heredocs that expand, and anything piped onward or fed to another program.
 */
function stripInertText(command) {
  let text = command.replace(HEREDOC, (match, quote, tag, rest, body, offset) => {
    if (rest.includes("|")) return match;
    if (!quote && EXPANDS.test(body)) return match;
    const header = segmentBefore(command, offset) + rest;
    const writesFile = /^\s*cat\b/.test(header) && header.includes(">");
    if (!TEXT_CONSUMER.test(header) && !writesFile) return match;
    return `<<${quote}${tag}${quote}${rest}\n\n${tag}`;
  });

  text = text.replace(HERE_STRING, (match, quote, body, rest, offset) => {
    if (/^\s*\|/.test(rest)) return match;
    if (quote === '"' && EXPANDS.test(body)) return match;
    const before = segmentBefore(text, offset);
    if (!TEXT_CONSUMER.test(before) && !/^\s*\$\w+\s*=\s*$/.test(before)) return match;
    return `@${quote}\n\n${quote}@${rest}`;
  });

  return text.replace(TEXT_FLAG_VALUE, (match, flag, separator, value, offset) => {
    if (value.startsWith('"') && EXPANDS.test(value)) return match;
    if (!TEXT_CONSUMER.test(segmentBefore(text, offset))) return match;
    return `${flag}${separator}""`;
  });
}

/** True when a command contains `git push` with --force, -f, --force-with-lease or a +refspec. */
export function isForcePush(command) {
  if (typeof command !== "string") return false;
  return command.split(/&&|\|\||[;|\n]/).some((segment) => {
    const tokens = segment.trim().split(/\s+/).map(unquote);
    const git = tokens.indexOf("git");
    if (git === -1) return false;

    let i = git + 1;
    // Skip git's global options, such as -C <dir> and -c <key=value>.
    while (i < tokens.length && tokens[i].startsWith("-")) {
      i += tokens[i] === "-C" || tokens[i] === "-c" ? 2 : 1;
    }
    if (tokens[i] !== "push") return false;

    return tokens.slice(i + 1).some(isForceArgument);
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
    if (commandTouchesEnv(toolInput.command)) return { allow: false, reason: ENV_REASON };
    if (isForcePush(toolInput.command)) return { allow: false, reason: FORCE_PUSH_REASON };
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
