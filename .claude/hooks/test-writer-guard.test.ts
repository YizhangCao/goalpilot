import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { decide, isTestFilePath } from "./test-writer-guard.mjs";

const projectDir = "D:/code/goalpilot";
const script = fileURLToPath(new URL("./test-writer-guard.mjs", import.meta.url));

describe("test-writer guard", () => {
  describe("allows writing test files", () => {
    it.each([
      "src/lib/planner/plan.test.ts",
      "src/components/goal-form.test.tsx",
      "src/server/services/goals.int.test.ts",
      "e2e/core-flow.spec.ts",
      "e2e/fixtures/calendar.json",
      "D:/code/goalpilot/src/lib/schemas/goal.test.ts",
      "D:\\code\\goalpilot\\src\\lib\\schemas\\goal.test.ts",
      "d:\\code\\goalpilot\\e2e\\audit.spec.ts",
    ])("allows %s", (path) => {
      expect(isTestFilePath(path, projectDir)).toBe(true);
    });
  });

  describe("refuses writing non-test files", () => {
    it.each([
      "src/lib/planner/plan.ts",
      "src/components/goal-form.tsx",
      "vitest.config.mts",
      "package.json",
      ".env",
      "e2e/.env",
      ".claude/agents/test-writer.md",
      ".claude/hooks/test-writer-guard.mjs",
      "src/lib/test.ts",
      "src/lib/plan.test.ts.bak",
      "e2e/../src/lib/planner/plan.ts",
      "src/../../outside/plan.test.ts",
      "../outside/plan.test.ts",
      "C:/Windows/plan.test.ts",
      "/etc/plan.test.ts",
      "D:\\code\\goalpilot\\src\\server\\db.ts",
      "D:/code/goalpilot-other/src/plan.test.ts",
      "",
    ])("refuses %j", (path) => {
      expect(isTestFilePath(path, projectDir)).toBe(false);
    });
  });

  describe("refuses .env files in any letter case", () => {
    it.each(["e2e/.ENV", "e2e/.Env.local", "e2e/fixtures/.eNv.test", ".ENV"])(
      "refuses %j",
      (path) => {
        expect(isTestFilePath(path, projectDir)).toBe(false);
      },
    );
  });

  describe("refuses test files under .claude/, which guard the agents themselves", () => {
    it.each([
      ".claude/hooks/test-writer-guard.test.ts",
      ".claude/agents/agents.test.ts",
      ".claude/hooks/new.test.ts",
      ".CLAUDE/hooks/test-writer-guard.test.ts",
      "D:\\code\\goalpilot\\.claude\\agents\\agents.test.ts",
      "src/../.claude/agents/agents.test.ts",
    ])("refuses %j", (path) => {
      expect(isTestFilePath(path, projectDir)).toBe(false);
    });
  });

  describe("decides on a hook call", () => {
    it("allows Write to a test file", () => {
      const input = { tool_name: "Write", tool_input: { file_path: "src/a.test.ts" } };
      expect(decide(input, projectDir).allow).toBe(true);
    });

    it("refuses Edit of a source file and says why", () => {
      const input = { tool_name: "Edit", tool_input: { file_path: "src/a.ts" } };
      const result = decide(input, projectDir);
      expect(result.allow).toBe(false);
      expect(result.reason).toMatch(/test files/);
    });

    it("refuses NotebookEdit outside test files", () => {
      const input = { tool_name: "NotebookEdit", tool_input: { notebook_path: "src/a.ipynb" } };
      expect(decide(input, projectDir).allow).toBe(false);
    });

    it.each(["npx vitest run src/a.test.ts", "npm test", "git status", ""])(
      "refuses every Bash call, even %j",
      (command) => {
        const result = decide({ tool_name: "Bash", tool_input: { command } }, projectDir);
        expect(result.allow).toBe(false);
        expect(result.reason).toMatch(/no Bash/);
      },
    );

    it("allows read-only tools", () => {
      const input = { tool_name: "Read", tool_input: { file_path: "src/a.ts" } };
      expect(decide(input, projectDir).allow).toBe(true);
    });

    it("refuses a write call with no path", () => {
      expect(decide({ tool_name: "Write", tool_input: {} }, projectDir).allow).toBe(false);
    });
  });

  describe("blocks a refused call with exit code 2", () => {
    function runHook(stdin: string) {
      return spawnSync(process.execPath, [script], {
        input: stdin,
        encoding: "utf8",
        env: { ...process.env, CLAUDE_PROJECT_DIR: projectDir },
      });
    }

    it("exits 2 with a reason on stderr for a source file", () => {
      const result = runHook(
        JSON.stringify({ tool_name: "Write", tool_input: { file_path: "src/a.ts" } }),
      );
      expect(result.status).toBe(2);
      expect(result.stderr).toMatch(/test files/);
    });

    it("exits 0 for a test file", () => {
      const result = runHook(
        JSON.stringify({ tool_name: "Write", tool_input: { file_path: "src/a.test.ts" } }),
      );
      expect(result.status).toBe(0);
    });

    it("exits 2 when the input isn't valid JSON", () => {
      expect(runHook("not json").status).toBe(2);
    });

    it("exits 2 rather than failing open when the hook crashes", () => {
      // JSON null with no CLAUDE_PROJECT_DIR used to throw a TypeError (exit 1),
      // and Claude Code lets a call through on any exit code but 2.
      const env = { ...process.env };
      delete env.CLAUDE_PROJECT_DIR;
      const result = spawnSync(process.execPath, [script], {
        input: "null",
        encoding: "utf8",
        env,
      });
      expect(result.status).toBe(2);
      expect(result.stderr).toMatch(/refusing/);
    });
  });
});
