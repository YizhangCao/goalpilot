import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { formatAndLint, planChecks } from "./post-edit-format.mjs";

const projectDir = "D:/code/goalpilot";
const script = fileURLToPath(new URL("./post-edit-format.mjs", import.meta.url));
const repoRoot = fileURLToPath(new URL("../..", import.meta.url));

type Tool = "eslint" | "prettier";
type ExecResult = { status: number | null; stdout: string; stderr: string };

const clean: ExecResult = { status: 0, stdout: "", stderr: "" };

function fakeExec(results: Partial<Record<Tool, ExecResult>> = {}) {
  const calls: { tool: Tool; args: string[] }[] = [];
  const exec = (tool: Tool, args: string[]): ExecResult => {
    calls.push({ tool, args });
    return results[tool] ?? clean;
  };
  return { exec, calls };
}

describe("post-edit format hook", () => {
  describe("skips files it must not touch", () => {
    it.each([undefined, null, 42, {}, ["src/a.ts"]])("skips non-string %j", (path) => {
      expect(planChecks(path, projectDir)).toBeNull();
    });

    it.each([
      "",
      "../outside/a.ts",
      "src/../../outside/a.ts",
      "C:/Windows/a.ts",
      "/etc/a.ts",
      "D:/code/goalpilot-other/src/a.ts",
      "D:\\code\\goalpilot-other\\src\\a.ts",
    ])("skips %j, which is empty or outside the project", (path) => {
      expect(planChecks(path, projectDir)).toBeNull();
    });

    it.each([
      ".env",
      ".env.local",
      ".ENV",
      ".Env.production",
      "config/.eNv.test",
      "D:\\code\\goalpilot\\.env.local",
      "d:/code/goalpilot/.ENV",
    ])("skips .env file %j in any letter case", (path) => {
      expect(planChecks(path, projectDir)).toBeNull();
    });

    it.each([
      "node_modules/next/dist/index.js",
      ".next/server/app/page.js",
      "D:\\code\\goalpilot\\node_modules\\zod\\index.ts",
      "src/../node_modules/x/a.js",
    ])("skips generated or installed file %j", (path) => {
      expect(planChecks(path, projectDir)).toBeNull();
    });
  });

  describe("runs ESLint only on JavaScript and TypeScript files", () => {
    it.each([
      "src/lib/planner/plan.ts",
      "src/components/goal-form.tsx",
      "src/server/env.ts",
      "src/lib/node-modules-helper.ts",
      "a.js",
      "a.jsx",
      "eslint.config.mjs",
      "a.cjs",
      "vitest.config.mts",
      "a.cts",
      ".claude/hooks/post-edit-format.mjs",
      "D:/code/goalpilot/src/a.ts",
      "D:\\code\\goalpilot\\src\\a.ts",
      "d:\\Code\\GoalPilot\\src\\a.ts",
    ])("plans ESLint and Prettier for %j", (path) => {
      expect(planChecks(path, projectDir)).toEqual({ eslint: true });
    });

    it.each([
      "docs/PRD.md",
      "package.json",
      "src/app/globals.css",
      "README",
      "D:\\code\\goalpilot\\docs\\testing.md",
    ])("plans Prettier only for %j", (path) => {
      expect(planChecks(path, projectDir)).toEqual({ eslint: false });
    });
  });

  describe("runs eslint --fix then Prettier and reports what remains", () => {
    it("runs eslint --fix before prettier --write on a TypeScript file", () => {
      const { exec, calls } = fakeExec();
      expect(formatAndLint("src/a.ts", projectDir, exec)).toEqual({ ok: true });
      expect(calls).toEqual([
        { tool: "eslint", args: ["--fix", "--no-warn-ignored", "src/a.ts"] },
        { tool: "prettier", args: ["--write", "--ignore-unknown", "src/a.ts"] },
      ]);
    });

    it("runs only Prettier on a Markdown file", () => {
      const { exec, calls } = fakeExec();
      expect(formatAndLint("docs/PRD.md", projectDir, exec)).toEqual({ ok: true });
      expect(calls).toEqual([
        { tool: "prettier", args: ["--write", "--ignore-unknown", "docs/PRD.md"] },
      ]);
    });

    it.each([".env.local", "../outside/a.ts", "node_modules/x/a.js"])(
      "runs nothing and passes for skipped file %j",
      (path) => {
        const { exec, calls } = fakeExec();
        expect(formatAndLint(path, projectDir, exec)).toEqual({ ok: true });
        expect(calls).toEqual([]);
      },
    );

    it("reports the problems ESLint couldn't fix, with the file path", () => {
      const { exec } = fakeExec({
        eslint: {
          status: 1,
          stdout: "1:17  error  Unexpected any  @typescript-eslint/no-explicit-any",
          stderr: "",
        },
      });
      const result = formatAndLint("src/a.ts", projectDir, exec);
      expect(result.ok).toBe(false);
      if (result.ok) return;
      expect(result.message).toContain("@typescript-eslint/no-explicit-any");
      expect(result.message).toContain("src/a.ts");
    });

    it("still runs Prettier when ESLint reports problems", () => {
      const { exec, calls } = fakeExec({ eslint: { status: 1, stdout: "error", stderr: "" } });
      formatAndLint("src/a.ts", projectDir, exec);
      expect(calls.map((call) => call.tool)).toEqual(["eslint", "prettier"]);
    });

    it("reports Prettier's error when it can't format the file", () => {
      const { exec } = fakeExec({
        prettier: { status: 2, stdout: "", stderr: "[error] docs/a.md: SyntaxError: boom (1:1)" },
      });
      const result = formatAndLint("docs/a.md", projectDir, exec);
      expect(result.ok).toBe(false);
      if (result.ok) return;
      expect(result.message).toContain("SyntaxError: boom");
    });

    it("treats a tool that didn't exit normally as failing", () => {
      const { exec } = fakeExec({ prettier: { status: null, stdout: "", stderr: "killed" } });
      expect(formatAndLint("src/a.ts", projectDir, exec).ok).toBe(false);
    });
  });

  describe("feeds remaining errors back to Claude with exit code 2", () => {
    let tempFile: string | undefined;

    afterEach(() => {
      if (tempFile) rmSync(tempFile, { force: true });
      tempFile = undefined;
    });

    function makeTempFile(content: string) {
      tempFile = join(repoRoot, "test", `tmp-post-edit-${randomUUID().slice(0, 8)}.ts`);
      writeFileSync(tempFile, content, "utf8");
      return tempFile;
    }

    function runHook(stdin: string, env: NodeJS.ProcessEnv = { CLAUDE_PROJECT_DIR: repoRoot }) {
      return spawnSync(process.execPath, [script], {
        input: stdin,
        encoding: "utf8",
        env: { ...process.env, ...env },
      });
    }

    function editInput(filePath: string, cwd = repoRoot) {
      return JSON.stringify({ tool_name: "Edit", tool_input: { file_path: filePath }, cwd });
    }

    it("exits 2 with ESLint's remaining error on stderr and leaves the file formatted", () => {
      const file = makeTempFile("export const a : any = 1");
      const result = runHook(editInput(file));
      expect(result.status).toBe(2);
      expect(result.stderr).toMatch(/no-explicit-any/);
      expect(readFileSync(file, "utf8")).toBe("export const a: any = 1;\n");
    }, 60_000);

    it("exits 0 after eslint --fix fixes every problem", () => {
      const file = makeTempFile("var x = 1\nexport { x }\n");
      const result = runHook(editInput(file));
      expect(result.status).toBe(0);
      expect(readFileSync(file, "utf8")).not.toContain("var ");
    }, 60_000);

    it("uses the input's cwd as the project dir when CLAUDE_PROJECT_DIR is unset", () => {
      const file = makeTempFile("export const a : any = 1");
      const relative = `test/${file.split(/[\\/]/).pop()}`;
      const env = { ...process.env };
      delete env.CLAUDE_PROJECT_DIR;
      const result = spawnSync(process.execPath, [script], {
        input: editInput(relative, repoRoot),
        encoding: "utf8",
        env,
      });
      expect(result.status).toBe(2);
      expect(result.stderr).toMatch(/no-explicit-any/);
    }, 60_000);

    it("exits 0 without checking a .env file", () => {
      const result = runHook(editInput(join(repoRoot, ".env.local")));
      expect(result.status).toBe(0);
    });

    it("exits 0 when the input isn't valid JSON, since the edit already happened", () => {
      expect(runHook("not json").status).toBe(0);
    });

    it("exits 0 on JSON null", () => {
      expect(runHook("null").status).toBe(0);
    });

    it("exits 0 when the input has no file path", () => {
      expect(runHook(JSON.stringify({ tool_name: "Write", tool_input: {} })).status).toBe(0);
    });
  });
});
