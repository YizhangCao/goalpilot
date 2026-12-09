import { describe, expect, it } from "vitest";
import { decideStop, failingTests, runStopHook, toRunResult } from "./stop-run-tests.mjs";

const projectDir = "D:/code/goalpilot";

type Failure = { file: string; name: string | null };
type RunResult =
  { kind: "passed" } | { kind: "failed"; failures: Failure[] } | { kind: "error"; message: string };
type SpawnResult = { status: number | null; signal: string | null; error?: Error };

const passingReport = {
  testResults: [
    {
      name: "D:\\code\\goalpilot\\src\\lib\\a.test.ts",
      status: "passed",
      assertionResults: [
        { fullName: "a adds", status: "passed" },
        { fullName: "a skips later", status: "skipped" },
      ],
    },
  ],
};

const failingReport = {
  testResults: [
    {
      name: "D:\\code\\goalpilot\\src\\lib\\a.test.ts",
      status: "failed",
      assertionResults: [
        { fullName: "a adds", status: "passed" },
        { fullName: "a subtracts", status: "failed" },
        { fullName: "a divides", status: "failed" },
      ],
    },
    {
      name: "d:/Code/GoalPilot/src/lib/b.test.ts",
      status: "failed",
      assertionResults: [{ fullName: "b parses", status: "failed" }],
    },
  ],
};

const failures: Failure[] = [
  { file: "src/lib/a.test.ts", name: "a subtracts" },
  { file: "src/lib/a.test.ts", name: "a divides" },
  { file: "src/lib/b.test.ts", name: "b parses" },
];

function manyFailures(count: number): Failure[] {
  return Array.from({ length: count }, (_, i) => ({
    file: i % 2 === 0 ? "src/lib/a.test.ts" : "src/lib/b.test.ts",
    name: `case-${String(i + 1).padStart(2, "0")}`,
  }));
}

function countOccurrences(text: string, needle: string) {
  return text.split(needle).length - 1;
}

function fakeRunner(result: RunResult | (() => RunResult)) {
  const calls: string[] = [];
  const runTests = (dir: string): RunResult => {
    calls.push(dir);
    return typeof result === "function" ? result() : result;
  };
  return { runTests, calls };
}

function stopInput(stopHookActive: boolean, cwd = projectDir) {
  return JSON.stringify({ stop_hook_active: stopHookActive, cwd });
}

function systemMessage(stdout: string): string {
  const parsed = JSON.parse(stdout) as { systemMessage?: unknown };
  expect(typeof parsed.systemMessage).toBe("string");
  return parsed.systemMessage as string;
}

describe("stop hook that runs unit tests", () => {
  describe("reads the failing tests from Vitest's JSON report", () => {
    it("returns no failures for an all-passing report", () => {
      expect(failingTests(passingReport, projectDir)).toEqual([]);
    });

    it("returns one entry per failed test with the file relative to the project, using forward slashes", () => {
      expect(failingTests(failingReport, projectDir)).toEqual(failures);
    });

    it("matches the project dir case-insensitively for Windows and forward-slash paths", () => {
      const report = {
        testResults: [
          {
            name: "D:\\CODE\\goalpilot\\src\\x.test.ts",
            status: "failed",
            assertionResults: [{ fullName: "x works", status: "failed" }],
          },
        ],
      };
      expect(failingTests(report, "d:\\code\\GoalPilot")).toEqual([
        { file: "src/x.test.ts", name: "x works" },
      ]);
    });

    it("reports a failed file with no failed tests, such as an import error, with a null name", () => {
      const report = {
        testResults: [
          {
            name: "D:/code/goalpilot/src/lib/broken.test.ts",
            status: "failed",
            message: "Failed to load url ./missing",
            assertionResults: [],
          },
        ],
      };
      expect(failingTests(report, projectDir)).toEqual([
        { file: "src/lib/broken.test.ts", name: null },
      ]);
    });

    it("ignores skipped and pending tests", () => {
      const report = {
        testResults: [
          {
            name: "D:/code/goalpilot/src/lib/c.test.ts",
            status: "passed",
            assertionResults: [
              { fullName: "c later", status: "skipped" },
              { fullName: "c todo", status: "pending" },
              { fullName: "c works", status: "passed" },
            ],
          },
        ],
      };
      expect(failingTests(report, projectDir)).toEqual([]);
    });
  });

  describe("turns the test run into passed, failed or error", () => {
    it("is passed when the runner exits 0 and the report has no failures", () => {
      const spawn: SpawnResult = { status: 0, signal: null };
      expect(toRunResult(spawn, JSON.stringify(passingReport), projectDir)).toEqual({
        kind: "passed",
      });
    });

    it.each([1, 0])(
      "is failed when the report has failures and the exit status is %s",
      (status) => {
        const spawn: SpawnResult = { status, signal: null };
        expect(toRunResult(spawn, JSON.stringify(failingReport), projectDir)).toEqual({
          kind: "failed",
          failures,
        });
      },
    );

    it("is an error whose message says it timed out when the runner times out", () => {
      const error = Object.assign(new Error("spawnSync npm ETIMEDOUT"), { code: "ETIMEDOUT" });
      const spawn: SpawnResult = { status: null, signal: "SIGTERM", error };
      const result = toRunResult(spawn, undefined, projectDir);
      expect(result.kind).toBe("error");
      if (result.kind !== "error") return;
      expect(result.message).toMatch(/timed out/i);
    });

    it("is an error when the runner was killed by a signal", () => {
      const spawn: SpawnResult = { status: null, signal: "SIGKILL" };
      expect(toRunResult(spawn, undefined, projectDir).kind).toBe("error");
    });

    it("is an error when the runner couldn't start", () => {
      const error = Object.assign(new Error("spawnSync npm ENOENT"), { code: "ENOENT" });
      const spawn: SpawnResult = { status: null, signal: null, error };
      expect(toRunResult(spawn, undefined, projectDir).kind).toBe("error");
    });

    it("is an error when the runner wrote no report", () => {
      const spawn: SpawnResult = { status: 1, signal: null };
      expect(toRunResult(spawn, undefined, projectDir).kind).toBe("error");
    });

    it("is an error when the report isn't valid JSON", () => {
      const spawn: SpawnResult = { status: 1, signal: null };
      expect(toRunResult(spawn, "{ not json", projectDir).kind).toBe("error");
    });

    it("is an error when the runner exits non-zero but the report shows no failures", () => {
      const spawn: SpawnResult = { status: 1, signal: null };
      expect(toRunResult(spawn, JSON.stringify(passingReport), projectDir).kind).toBe("error");
    });
  });

  describe("lets the stop through silently when unit tests pass", () => {
    it.each([false, true])("allows without a warning when stop_hook_active is %s", (active) => {
      expect(decideStop({ kind: "passed" }, active)).toEqual({ block: false });
    });

    it("exits 0 with empty stdout", () => {
      const { runTests } = fakeRunner({ kind: "passed" });
      const result = runStopHook(stopInput(false), runTests, { CLAUDE_PROJECT_DIR: projectDir });
      expect(result.exitCode).toBe(0);
      expect(result.stdout).toBe("");
    });
  });

  describe("blocks the first stop while unit tests fail", () => {
    it("blocks with a reason that names the command, each failing file once and the failing tests", () => {
      const decision = decideStop({ kind: "failed", failures }, false);
      expect(decision.block).toBe(true);
      if (!decision.block) return;
      expect(decision.reason).toContain("npm run test:unit");
      expect(countOccurrences(decision.reason, "src/lib/a.test.ts")).toBe(1);
      expect(countOccurrences(decision.reason, "src/lib/b.test.ts")).toBe(1);
      expect(decision.reason).toContain("a subtracts");
      expect(decision.reason).toContain("a divides");
      expect(decision.reason).toContain("b parses");
    });

    it("names a file that failed to load", () => {
      const decision = decideStop(
        { kind: "failed", failures: [{ file: "src/lib/broken.test.ts", name: null }] },
        false,
      );
      expect(decision.block).toBe(true);
      if (!decision.block) return;
      expect(decision.reason).toContain("src/lib/broken.test.ts");
    });

    it("lists at most 10 failing tests and says how many more there are", () => {
      const decision = decideStop({ kind: "failed", failures: manyFailures(15) }, false);
      expect(decision.block).toBe(true);
      if (!decision.block) return;
      const listed = manyFailures(15).filter((f) => decision.reason.includes(f.name as string));
      expect(listed.length).toBeLessThanOrEqual(10);
      expect(decision.reason).toMatch(/\b5 more\b/);
    });

    it("exits 2 with the reason on stderr and nothing on stdout", () => {
      const { runTests } = fakeRunner({ kind: "failed", failures });
      const result = runStopHook(stopInput(false), runTests, { CLAUDE_PROJECT_DIR: projectDir });
      expect(result.exitCode).toBe(2);
      expect(result.stdout).toBe("");
      expect(result.stderr).toContain("npm run test:unit");
      expect(result.stderr).toContain("src/lib/a.test.ts");
    });

    it("runs the tests in CLAUDE_PROJECT_DIR", () => {
      const { runTests, calls } = fakeRunner({ kind: "passed" });
      runStopHook(stopInput(false, "D:/somewhere/else"), runTests, {
        CLAUDE_PROJECT_DIR: projectDir,
      });
      expect(calls).toEqual([projectDir]);
    });

    it("runs the tests in the input's cwd when CLAUDE_PROJECT_DIR is unset", () => {
      const { runTests, calls } = fakeRunner({ kind: "passed" });
      runStopHook(stopInput(false, "D:/code/other-checkout"), runTests, {});
      expect(calls).toEqual(["D:/code/other-checkout"]);
    });
  });

  describe("lets the stop through when stop_hook_active is true", () => {
    it("allows with a warning that tests are still failing and lists the failing files", () => {
      const decision = decideStop({ kind: "failed", failures }, true);
      expect(decision.block).toBe(false);
      if (decision.block) return;
      expect(decision.warning).toMatch(/still failing/i);
      expect(decision.warning).toContain("src/lib/a.test.ts");
      expect(decision.warning).toContain("src/lib/b.test.ts");
    });

    it("exits 0 with the warning as a systemMessage on stdout", () => {
      const { runTests } = fakeRunner({ kind: "failed", failures });
      const result = runStopHook(stopInput(true), runTests, { CLAUDE_PROJECT_DIR: projectDir });
      expect(result.exitCode).toBe(0);
      const message = systemMessage(result.stdout);
      expect(message).toMatch(/still failing/i);
      expect(message).toContain("src/lib/a.test.ts");
    });
  });

  describe("never blocks when the runner crashes or times out", () => {
    it.each([false, true])(
      "allows with a warning carrying the error when stop_hook_active is %s",
      (active) => {
        const decision = decideStop({ kind: "error", message: "unit tests timed out" }, active);
        expect(decision.block).toBe(false);
        if (decision.block) return;
        expect(decision.warning).toContain("unit tests timed out");
        expect(decision.warning).toMatch(/not blocked/i);
      },
    );

    it.each([false, true])(
      "exits 0 with a systemMessage for an error run when stop_hook_active is %s",
      (active) => {
        const { runTests } = fakeRunner({ kind: "error", message: "unit tests timed out" });
        const result = runStopHook(stopInput(active), runTests, {
          CLAUDE_PROJECT_DIR: projectDir,
        });
        expect(result.exitCode).toBe(0);
        expect(systemMessage(result.stdout)).toContain("unit tests timed out");
      },
    );

    it.each([false, true])(
      "exits 0 with a systemMessage when the runner throws and stop_hook_active is %s",
      (active) => {
        const { runTests } = fakeRunner(() => {
          throw new Error("spawnSync npm ENOENT");
        });
        const result = runStopHook(stopInput(active), runTests, {
          CLAUDE_PROJECT_DIR: projectDir,
        });
        expect(result.exitCode).toBe(0);
        expect(systemMessage(result.stdout)).toContain("spawnSync npm ENOENT");
      },
    );

    it.each(["not json", "null"])(
      "exits 0 with a warning and runs no tests for input %j",
      (input) => {
        const { runTests, calls } = fakeRunner({ kind: "passed" });
        const result = runStopHook(input, runTests, { CLAUDE_PROJECT_DIR: projectDir });
        expect(result.exitCode).toBe(0);
        expect(systemMessage(result.stdout).length).toBeGreaterThan(0);
        expect(calls).toEqual([]);
      },
    );
  });
});
