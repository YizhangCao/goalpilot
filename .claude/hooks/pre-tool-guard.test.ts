import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { commandTouchesEnv, decide, isEnvPath, isForcePush } from "./pre-tool-guard.mjs";

const script = fileURLToPath(new URL("./pre-tool-guard.mjs", import.meta.url));

describe("pre-tool guard", () => {
  describe("recognizes .env files in any letter case", () => {
    it.each([
      ".env",
      ".env.local",
      ".ENV",
      ".Env.production",
      ".env.example",
      "config/.env",
      "./.env.local",
      "e2e/fixtures/.eNv.test",
      "D:\\code\\goalpilot\\.env.local",
      "D:/code/goalpilot/.env",
      ".\\.ENV",
      "**/.env*",
    ])("treats %j as a .env file", (path) => {
      expect(isEnvPath(path)).toBe(true);
    });

    it.each([
      "src/server/env.ts",
      "env.ts",
      "docs/environment.md",
      ".envrc-notes/readme.md",
      "D:\\code\\goalpilot\\src\\server\\env.ts",
      "",
    ])("does not treat %j as a .env file", (path) => {
      expect(isEnvPath(path)).toBe(false);
    });

    it.each([undefined, null, 42, {}, [".env"]])(
      "does not treat non-string %j as a .env file",
      (path) => {
        expect(isEnvPath(path)).toBe(false);
      },
    );
  });

  describe("recognizes shell commands that touch .env files", () => {
    it.each([
      "cat .env",
      "cat ./.env.local",
      "type .env.local",
      "Get-Content .\\.ENV",
      'Get-Content -Path ".env.production"',
      "less config/.env",
      "cp .env.example .env.local",
      "echo x >> .env",
      "node -e \"require('fs').readFileSync('.env')\"",
    ])("flags %j", (command) => {
      expect(commandTouchesEnv(command)).toBe(true);
    });

    it.each([
      'node -e "console.log(process.env.NODE_ENV)"',
      "echo $env:PATH",
      "node src/server/env.ts",
      "npm run dev",
      "git status",
      "grep -r environment docs",
      "",
    ])("does not flag %j", (command) => {
      expect(commandTouchesEnv(command)).toBe(false);
    });

    it.each([undefined, null, 7])("does not flag non-string %j", (command) => {
      expect(commandTouchesEnv(command)).toBe(false);
    });
  });

  describe("recognizes force pushes", () => {
    it.each([
      "git push --force",
      "git push -f",
      "git push origin main --force",
      "git push --force-with-lease",
      "git push -uf origin x",
      "git push origin +main",
      "git push origin +HEAD:main",
      "npm test && git push -f",
      "npm test; git push --force",
      "npm test || git push --force origin main",
      "git -C ../repo push --force",
    ])("flags %j", (command) => {
      expect(isForcePush(command)).toBe(true);
    });

    it.each([
      "git push",
      "git push -u origin feature/19-x",
      "git push origin main",
      "git status --force",
      'git commit -m "fix"',
      "",
    ])("does not flag %j", (command) => {
      expect(isForcePush(command)).toBe(false);
    });

    it.each([undefined, null, 1])("does not flag non-string %j", (command) => {
      expect(isForcePush(command)).toBe(false);
    });
  });

  describe("refuses file tools that name a .env file and says why", () => {
    it.each([
      { tool_name: "Read", tool_input: { file_path: ".env" } },
      { tool_name: "Read", tool_input: { file_path: "D:\\code\\goalpilot\\.env.local" } },
      { tool_name: "Read", tool_input: { file_path: ".ENV" } },
      { tool_name: "Edit", tool_input: { file_path: ".env.example" } },
      { tool_name: "Write", tool_input: { file_path: "config/.Env.production" } },
      { tool_name: "MultiEdit", tool_input: { file_path: ".env" } },
      { tool_name: "NotebookEdit", tool_input: { notebook_path: ".env.ipynb" } },
      { tool_name: "Grep", tool_input: { pattern: "SECRET", path: ".env" } },
      { tool_name: "Grep", tool_input: { pattern: "SECRET", glob: ".env*" } },
      { tool_name: "Glob", tool_input: { pattern: "**/.env*" } },
      { tool_name: "Glob", tool_input: { pattern: "*", path: "config/.env.d" } },
    ])("refuses %j", (input) => {
      const result = decide(input);
      expect(result.allow).toBe(false);
      if (result.allow) return;
      expect(result.reason).toMatch(/\.env/);
      expect(result.reason).toMatch(/secret/i);
    });
  });

  describe("refuses shell commands that touch .env files and says why", () => {
    it.each([
      { tool_name: "Bash", tool_input: { command: "cat .env.local" } },
      { tool_name: "Bash", tool_input: { command: "cp .env.example .env.local" } },
      { tool_name: "PowerShell", tool_input: { command: "Get-Content .\\.ENV" } },
      { tool_name: "PowerShell", tool_input: { command: 'Get-Content -Path ".env.production"' } },
    ])("refuses %j", (input) => {
      const result = decide(input);
      expect(result.allow).toBe(false);
      if (result.allow) return;
      expect(result.reason).toMatch(/\.env/);
    });
  });

  describe("refuses force pushes and says why", () => {
    it.each([
      { tool_name: "Bash", tool_input: { command: "git push --force" } },
      { tool_name: "Bash", tool_input: { command: "npm test && git push -f" } },
      { tool_name: "PowerShell", tool_input: { command: "git push origin +main" } },
      { tool_name: "PowerShell", tool_input: { command: "git push --force-with-lease" } },
    ])("refuses %j", (input) => {
      const result = decide(input);
      expect(result.allow).toBe(false);
      if (result.allow) return;
      expect(result.reason).toMatch(/force push/i);
      expect(result.reason).toMatch(/history/i);
    });
  });

  describe("allows everything else", () => {
    it.each([
      { tool_name: "Read", tool_input: { file_path: "src/a.ts" } },
      { tool_name: "Read", tool_input: { file_path: "src/server/env.ts" } },
      { tool_name: "Edit", tool_input: { file_path: "docs/environment.md" } },
      { tool_name: "Grep", tool_input: { pattern: "process\\.env", path: "src" } },
      { tool_name: "Glob", tool_input: { pattern: "src/**/*.ts" } },
      { tool_name: "Bash", tool_input: { command: "npm test" } },
      { tool_name: "Bash", tool_input: { command: "git push -u origin feature/19-x" } },
      { tool_name: "PowerShell", tool_input: { command: "git push -u origin x" } },
      { tool_name: "WebSearch", tool_input: { query: ".env" } },
      { tool_name: "Read" },
    ])("allows %j", (input) => {
      expect(decide(input)).toEqual({ allow: true });
    });
  });

  describe("blocks a refused call with exit code 2", () => {
    function runHook(stdin: string) {
      return spawnSync(process.execPath, [script], { input: stdin, encoding: "utf8" });
    }

    it("exits 2 with the reason on stderr for reading a .env file", () => {
      const result = runHook(
        JSON.stringify({ tool_name: "Read", tool_input: { file_path: ".env" } }),
      );
      expect(result.status).toBe(2);
      expect(result.stderr).toMatch(/\.env/);
    });

    it("exits 2 with the reason on stderr for a force push", () => {
      const result = runHook(
        JSON.stringify({ tool_name: "Bash", tool_input: { command: "git push --force" } }),
      );
      expect(result.status).toBe(2);
      expect(result.stderr).toMatch(/force push/i);
    });

    it("exits 0 for an allowed call", () => {
      const result = runHook(
        JSON.stringify({ tool_name: "Bash", tool_input: { command: "npm test" } }),
      );
      expect(result.status).toBe(0);
    });

    it("exits 2 when the input isn't valid JSON", () => {
      expect(runHook("not json").status).toBe(2);
    });

    it("exits 2 rather than failing open on JSON null", () => {
      expect(runHook("null").status).toBe(2);
    });
  });

  describe("refuses any shell command that names a .env file, whatever the quoting", () => {
    it.each([
      // Quote desync: bash pairs the quotes as 'a', x'y -m ' and 'z', so `cat .env` runs
      // outside any quotes even though a flag-value scanner sees it inside a -m value.
      "git commit -m 'a' x'y -m '; cat .env; echo 'z'",
      "gh pr comment 1 --body 'ok' x'y --body '; cat .env.local; echo 'z'",
    ])("flags quote-desync bypass %j", (command) => {
      expect(commandTouchesEnv(command)).toBe(true);
    });

    it.each([
      'gh pr comment 45 --body "DoD: no .env* files committed"',
      "gh pr create --title \"Guard .env access\" --body 'Never read .env.local'",
      'gh pr review 45 --comment -b "Checked: Read(./.env) is denied"',
      "gh issue create --title x --body-file - <<'EOF'\nThe guard refuses cat .env\nEOF",
      "cat > /tmp/pr-body.md <<'EOF'\nThe deny rules cover Read(./.env.*)\nEOF\ngh pr create --body-file /tmp/pr-body.md",
      'git commit -m "docs: never read .env files"',
      "git commit -F - <<'EOF'\nfeat: refuse .env access\nEOF",
      "gh pr comment 45 --body @'\nNo .env* files committed\n'@",
      'gh pr comment 45 --body "no .env files" && git status',
    ])("flags text that mentions .env in %j", (command) => {
      expect(commandTouchesEnv(command)).toBe(true);
    });

    it.each([
      "gh pr comment 45 --body-file .env.local",
      'gh pr comment 45 --body "$(cat .env)"',
      'gh pr comment 45 --body "`cat .env`"',
      "node <<'EOF'\nrequire('fs').readFileSync('.env')\nEOF",
      "cat <<'EOF' | sh\ncat .env\nEOF",
      "cat > notes.md <<EOF\n$(cat .env)\nEOF",
      'gh pr comment 45 --body "fine" && cat .env.local',
      'gh pr comment 45 --body "$(Get-Content .env)"',
      "@'\nGet-Content .env\n'@ | Invoke-Expression",
      "cat .env",
      "Get-Content .env.local",
    ])("flags executed .env access in %j", (command) => {
      expect(commandTouchesEnv(command)).toBe(true);
    });
  });

  describe("allows text that mentions .env when it is passed by file", () => {
    it.each([
      "gh pr comment 1 --body-file review.md",
      'gh pr create --title "Add hooks" --body-file /tmp/pr-body.md',
      "gh pr review 45 --comment --body-file review.md",
      "git commit -F msg.txt",
      "git commit -F /tmp/msg.txt",
      "gh issue create --title x --body-file issue.md",
    ])("does not flag %j", (command) => {
      expect(commandTouchesEnv(command)).toBe(false);
    });

    it.each([
      "gh pr comment 1 --body-file .env.local",
      "git commit -F .env",
      "gh pr comment 1 -F ./.ENV.production",
    ])("flags %j, whose message file is itself a .env file", (command) => {
      expect(commandTouchesEnv(command)).toBe(true);
    });
  });

  describe("decides shell and Write calls that mention .env", () => {
    it("refuses a Bash git commit whose quotes desync around cat .env", () => {
      const result = decide({
        tool_name: "Bash",
        tool_input: { command: "git commit -m 'a' x'y -m '; cat .env; echo 'z'" },
      });
      expect(result.allow).toBe(false);
      if (result.allow) return;
      expect(result.reason).toMatch(/\.env/);
    });

    it("refuses a PowerShell gh comment whose quotes desync around cat .env.local", () => {
      const result = decide({
        tool_name: "PowerShell",
        tool_input: {
          command: "gh pr comment 1 --body 'ok' x'y --body '; cat .env.local; echo 'z'",
        },
      });
      expect(result.allow).toBe(false);
      if (result.allow) return;
      expect(result.reason).toMatch(/\.env/);
    });

    it("allows a Bash gh comment whose body comes from a file", () => {
      expect(
        decide({
          tool_name: "Bash",
          tool_input: { command: "gh pr comment 1 --body-file review.md" },
        }),
      ).toEqual({ allow: true });
    });

    it("allows a Write whose content mentions .env, since only the path is checked", () => {
      expect(
        decide({
          tool_name: "Write",
          tool_input: { file_path: "review.md", content: "Checked: .env.local is never read" },
        }),
      ).toEqual({ allow: true });
    });
  });
});
