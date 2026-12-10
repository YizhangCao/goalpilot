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

  it("asks gitleaks to exit with code 2 on a leak, so a leak is told apart from a gitleaks error", () => {
    const { calls } = run({ status: 0, signal: null });
    const args = calls[0].args;

    expect(args[args.indexOf("--exit-code") + 1]).toBe("2");
  });

  it("blocks the commit with the possible-secret message when gitleaks exits 2", () => {
    const { code, output } = run({ status: 2, signal: null });

    expect(code).not.toBe(0);
    expect(output).toMatch(/commit blocked/i);
    expect(output).toMatch(/possible secret/i);
    expect(output).not.toMatch(/failed to run/i);
  });

  it.each([1, 126])(
    "blocks the commit with a gitleaks-failed message when gitleaks exits %i",
    (status) => {
      const { code, output } = run({ status, signal: null });

      expect(code).not.toBe(0);
      expect(output).toMatch(/commit blocked/i);
      expect(output).toMatch(/Gitleaks failed to run/);
      expect(output).not.toMatch(/possible secret/i);
    },
  );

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

describe("pre-commit hook: Gitleaks not installed", () => {
  const notInstalled = Object.assign(new Error("spawn gitleaks ENOENT"), { code: "ENOENT" });

  it("prints install instructions when gitleaks is not installed", () => {
    const { output } = run({ status: null, signal: null, error: notInstalled });

    expect(output).toMatch(/gitleaks is not installed/i);
    expect(output).toContain("winget install --id Gitleaks.Gitleaks --exact --version 8.30.1");
    expect(output).toContain("brew install gitleaks");
    expect(output).toContain("https://github.com/gitleaks/gitleaks#installing");
    expect(output).toMatch(/CI/);
  });

  it("lets the commit through when gitleaks is not installed, because CI is the backstop", () => {
    const { code } = run({ status: null, signal: null, error: notInstalled });

    expect(code).toBe(0);
  });
});
