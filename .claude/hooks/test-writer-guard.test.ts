import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { decide, isAllowedBashCommand, isTestFilePath } from "./test-writer-guard.mjs";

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

  describe("allows only test and read-only git commands", () => {
    it.each([
      "npx vitest run src/lib/planner/plan.test.ts",
      'npx vitest run src/lib/planner/plan.test.ts -t "no block overlaps a busy interval"',
      "npm test",
      "npm run test:unit",
      "npm run test:int",
      "npx playwright test e2e/core-flow.spec.ts",
      "git status --short",
      "git diff",
      "git log --oneline -5",
      "npx vitest run --project unit",
      "npx vitest run --reporter=verbose src/lib/planner/plan.test.ts",
      'npm test -- src/lib/planner/plan.test.ts -t "no block overlaps"',
      'npx playwright test --project=chromium -g "core flow"',
      "git diff --stat main...HEAD",
      "git diff --name-status main...HEAD -- src",
    ])("allows %s", (command) => {
      expect(isAllowedBashCommand(command)).toBe(true);
    });
  });

  describe("refuses commands with shell operators or other commands", () => {
    it.each([
      "npx vitest run; rm src/lib/planner/plan.ts",
      "npx vitest run && git commit -m x",
      "npx vitest run || true",
      "npx vitest run | tee out.txt",
      "npx vitest run > src/lib/planner/plan.ts",
      "npx vitest run < input",
      "npx vitest run `touch src/x.ts`",
      "npx vitest run $(touch src/x.ts)",
      "npx vitest run\ntouch src/x.ts",
      "git diff --output=src/lib/planner/plan.ts",
      "git add .",
      "git commit -m test",
      "git checkout -- src",
      "npm install left-pad",
      "npx prettier --write .",
      "node -e \"require('fs').writeFileSync('src/x.ts','')\"",
      "cat .env",
      "npx vitestrun",
      "",
    ])("refuses %j", (command) => {
      expect(isAllowedBashCommand(command)).toBe(false);
    });
  });

  describe("refuses test-runner and git flags that write files or load other config", () => {
    it.each([
      "npx vitest run --reporter=json --outputFile=src/server/db.ts",
      "npm test -- --outputFile=src/server/db.ts",
      "npx vitest run --coverage.enabled --coverage.reportsDirectory=src",
      "npx vitest run --coverage",
      "npx vitest run --config evil.config.ts",
      "npx vitest run -c evil.config.ts",
      "npx vitest run --root src",
      "npx vitest run --dir src",
      "npx vitest run -u",
      "npx vitest run --update",
      'npx vitest run -t "x" --outputFile=src/a.ts',
      "npx playwright test --config evil.config.ts",
      "npx playwright test --update-snapshots",
      "npx playwright test --output=src",
      "npm test --prefix ../other",
      "git log --output=src/x.ts",
      "git diff --ext-diff",
      "npx vitest run \\-\\-outputFile=src/a.ts",
      "npx vitest run {--outputFile=src/a.ts,}",
    ])("refuses %j", (command) => {
      expect(isAllowedBashCommand(command)).toBe(false);
    });
  });

  describe("refuses commands that would print .env files", () => {
    it.each([
      "git diff --no-index /dev/null .env",
      "git diff -- .env",
      "git diff HEAD -- .env.local",
      "git log -- e2e/.env",
      "git diff HEAD:.env",
      'git diff -- ".env"',
      "npx vitest run .env.test",
    ])("refuses %j", (command) => {
      expect(isAllowedBashCommand(command)).toBe(false);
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

    it("refuses a Bash command outside the allowlist", () => {
      const input = { tool_name: "Bash", tool_input: { command: "git commit -m x" } };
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
  });
});
