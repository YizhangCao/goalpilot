import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

type CommandHook = { type: string; command?: string; timeout?: number };
type HookEntry = { matcher?: string; hooks?: CommandHook[] };
type Settings = {
  permissions?: { allow?: string[]; deny?: string[] };
  hooks?: Record<string, HookEntry[]>;
};

const COMMAND_FORM = /^node "\$CLAUDE_PROJECT_DIR\/\.claude\/hooks\/[a-z-]+\.mjs"$/;

function loadSettings(): Settings {
  const path = fileURLToPath(new URL("../settings.json", import.meta.url));
  return JSON.parse(readFileSync(path, "utf8")) as Settings;
}

function entriesFor(event: string): HookEntry[] {
  return loadSettings().hooks?.[event] ?? [];
}

function entryRunning(event: string, script: string): HookEntry | undefined {
  return entriesFor(event).find((entry) =>
    (entry.hooks ?? []).some((hook) => hook.command?.includes(`/.claude/hooks/${script}`)),
  );
}

// Claude Code treats a missing, empty or "*" matcher as matching every tool.
function matches(matcher: string | undefined, toolName: string): boolean {
  if (matcher === undefined || matcher === "" || matcher === "*") return true;
  return new RegExp(`^(?:${matcher})$`).test(toolName);
}

function allCommandHooks(): CommandHook[] {
  const hooks = loadSettings().hooks ?? {};
  return Object.values(hooks)
    .flat()
    .flatMap((entry) => entry.hooks ?? [])
    .filter((hook) => hook.type === "command");
}

describe("PreToolUse guard", () => {
  it("is configured to run pre-tool-guard.mjs", () => {
    expect(entryRunning("PreToolUse", "pre-tool-guard.mjs")).toBeDefined();
  });

  it.each([
    "Bash",
    "PowerShell",
    "Read",
    "Edit",
    "Write",
    "MultiEdit",
    "NotebookEdit",
    "Grep",
    "Glob",
  ])("runs on %s tool calls", (toolName) => {
    const entry = entryRunning("PreToolUse", "pre-tool-guard.mjs");
    expect(entry).toBeDefined();
    expect(matches(entry?.matcher, toolName)).toBe(true);
  });
});

describe("PostToolUse formatter", () => {
  it.each(["Edit", "Write", "MultiEdit"])("runs post-edit-format.mjs after %s", (toolName) => {
    const entry = entryRunning("PostToolUse", "post-edit-format.mjs");
    expect(entry).toBeDefined();
    expect(matches(entry?.matcher, toolName)).toBe(true);
  });

  it.each(["Read", "Bash", "PowerShell"])(
    "does not run post-edit-format.mjs after %s",
    (toolName) => {
      const entry = entryRunning("PostToolUse", "post-edit-format.mjs");
      expect(entry).toBeDefined();
      expect(matches(entry?.matcher, toolName)).toBe(false);
    },
  );
});

describe("Stop test runner", () => {
  it("runs stop-run-tests.mjs with a hook timeout longer than its own 90 s runner timeout", () => {
    const entry = entryRunning("Stop", "stop-run-tests.mjs");
    expect(entry).toBeDefined();
    const hook = (entry?.hooks ?? []).find((h) => h.command?.includes("stop-run-tests.mjs"));
    expect(hook?.timeout).toBeGreaterThanOrEqual(100);
  });
});

describe("hook commands work from Bash and PowerShell on Windows", () => {
  it("wires all three committed hook scripts", () => {
    const commands = allCommandHooks().map((hook) => hook.command ?? "");
    for (const script of ["pre-tool-guard.mjs", "post-edit-format.mjs", "stop-run-tests.mjs"]) {
      expect(commands.some((command) => command.includes(`/.claude/hooks/${script}`))).toBe(true);
    }
  });

  it("runs every command hook as node on a quoted $CLAUDE_PROJECT_DIR path, with no .sh or .ps1", () => {
    const hooks = allCommandHooks();
    expect(hooks.length).toBeGreaterThanOrEqual(3);
    for (const hook of hooks) expect(hook.command).toMatch(COMMAND_FORM);
  });

  it("points every command hook at a script that exists in .claude/hooks", () => {
    const hooks = allCommandHooks();
    expect(hooks.length).toBeGreaterThanOrEqual(3);
    for (const hook of hooks) {
      const name = /\/\.claude\/hooks\/([a-z-]+\.mjs)"$/.exec(hook.command ?? "")?.[1];
      expect(name).toBeDefined();
      expect(existsSync(fileURLToPath(new URL(`./${name}`, import.meta.url)))).toBe(true);
    }
  });
});

describe("permission deny rules stay alongside the hooks", () => {
  it.each([
    "Read(./.env)",
    "Read(./.env.*)",
    "Bash(git push --force *)",
    "PowerShell(git push --force *)",
  ])("still denies %s", (rule) => {
    expect(loadSettings().permissions?.deny ?? []).toContain(rule);
  });
});
