import { describe, expect, it } from "vitest";
import { runPreCommit } from "./gitleaks-staged.mjs";

type SpawnResult = { status: number | null; signal: string | null; error?: NodeJS.ErrnoException };
type SpawnCall = { command: string; args: string[] };

function fakeSpawn(result: SpawnResult) {
  const calls: SpawnCall[] = [];
  const spawn = (command: string, args: string[]) => {
    calls.push({ command, args });
    return result;
  };
  return { spawn, calls };
}

function run(result: SpawnResult) {
  const { spawn, calls } = fakeSpawn(result);
  const lines: string[] = [];
  const code = runPreCommit({ spawn, log: (line: string) => lines.push(line) });
  return { code, calls, output: lines.join("\n") };
}

describe("pre-commit hook: Gitleaks on staged changes", () => {
  it("runs gitleaks on staged changes with redaction", () => {
    const { calls } = run({ status: 0, signal: null });

    expect(calls).toHaveLength(1);
    expect(calls[0].command).toBe("gitleaks");
    expect(calls[0].args[0]).toBe("git");
    expect(calls[0].args).toEqual(expect.arrayContaining(["--pre-commit", "--staged", "--redact"]));
  });

  it("blocks the commit when gitleaks reports a finding", () => {
    const { code, output } = run({ status: 1, signal: null });

    expect(code).not.toBe(0);
    expect(output).toMatch(/commit blocked/i);
  });

  it("allows the commit when gitleaks finds nothing", () => {
    const { code } = run({ status: 0, signal: null });

    expect(code).toBe(0);
  });

  it("blocks the commit when gitleaks fails to run for a reason other than not being installed", () => {
    const error = Object.assign(new Error("spawn gitleaks EACCES"), { code: "EACCES" });
    const { code, output } = run({ status: null, signal: null, error });

    expect(code).not.toBe(0);
    expect(output).toMatch(/commit blocked/i);
  });

  it("blocks the commit when gitleaks is killed by a signal", () => {
    const { code } = run({ status: null, signal: "SIGTERM" });

    expect(code).not.toBe(0);
  });
});
