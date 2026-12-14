import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";

type Step = {
  name?: string;
  uses?: string;
  run?: string;
  with?: Record<string, unknown>;
  env?: Record<string, string>;
  "continue-on-error"?: boolean;
};
type Job = { permissions?: unknown; steps?: Step[] };
type Workflow = {
  on?: Record<string, { types?: string[] } | null>;
  permissions?: Record<string, string>;
  jobs?: Record<string, Job>;
};

const workflowPath = fileURLToPath(new URL("../workflows/ai-review.yml", import.meta.url));

function workflowText(): string {
  return readFileSync(workflowPath, "utf8");
}

function loadWorkflow(): Workflow {
  return parse(workflowText()) as Workflow;
}

function allSteps(): Step[] {
  return Object.values(loadWorkflow().jobs ?? {}).flatMap((job) => job.steps ?? []);
}

const FULL_SHA_PIN = /^[\w.-]+\/[\w.-]+(\/[\w./-]+)?@[0-9a-f]{40}$/;

describe("AI review workflow", () => {
  describe("trigger, single Gemini call and SHA pins", () => {
    it("runs on pull_request opened, synchronize and reopened", () => {
      const on = loadWorkflow().on ?? {};
      expect(Object.keys(on)).toEqual(["pull_request"]);
      expect([...(on.pull_request?.types ?? [])].sort()).toEqual([
        "opened",
        "reopened",
        "synchronize",
      ]);
    });

    it("pins every action to a full commit SHA", () => {
      const uses = allSteps()
        .map((step) => step.uses)
        .filter((value): value is string => value !== undefined);
      expect(uses.length).toBeGreaterThan(0);
      for (const action of uses) {
        expect(action).toMatch(FULL_SHA_PIN);
      }
    });

    it("calls Gemini from one github-script step and uses no agentic action", () => {
      const steps = allSteps();
      const scriptSteps = steps.filter((step) => step.uses?.startsWith("actions/github-script@"));
      expect(scriptSteps).toHaveLength(1);
      expect(String(scriptSteps[0].with?.script)).toContain("./.github/ai-review/review.cjs");
      expect(scriptSteps[0].env?.GEMINI_MODEL).toBeTruthy();

      const otherActions = steps
        .map((step) => step.uses ?? "")
        .filter((uses) => uses !== "" && !uses.startsWith("actions/github-script@"));
      expect(otherActions.every((uses) => uses.startsWith("actions/checkout@"))).toBe(true);
      expect(workflowText()).not.toMatch(/gemini-cli|run-gemini/i);
    });
  });

  describe("auth and permissions", () => {
    it("grants only contents: read, pull-requests: write, issues: read", () => {
      const workflow = loadWorkflow();
      expect(workflow.permissions).toEqual({
        contents: "read",
        "pull-requests": "write",
        issues: "read",
      });
      for (const job of Object.values(workflow.jobs ?? {})) {
        expect(job.permissions).toBeUndefined();
      }
    });

    it("uses no secret other than GEMINI_API_KEY, and only in the review step's env", () => {
      const secrets = [...workflowText().matchAll(/secrets\.([A-Za-z_][A-Za-z0-9_]*)/g)].map(
        (match) => match[1],
      );
      expect(secrets).toEqual(["GEMINI_API_KEY"]);

      const withSecret = allSteps().filter((step) =>
        JSON.stringify(step).includes("secrets.GEMINI_API_KEY"),
      );
      expect(withSecret).toHaveLength(1);
      expect(withSecret[0].uses).toMatch(/^actions\/github-script@/);
      expect(withSecret[0].env?.GEMINI_API_KEY).toBe("${{ secrets.GEMINI_API_KEY }}");
    });
  });

  describe("never fails CI", () => {
    it("the review step continues on error", () => {
      const reviewStep = allSteps().find((step) => step.uses?.startsWith("actions/github-script@"));
      expect(reviewStep?.["continue-on-error"]).toBe(true);
    });

    it("every job has a timeout of at most 10 minutes", () => {
      const jobs = Object.values(loadWorkflow().jobs ?? {}) as Array<
        Job & { "timeout-minutes"?: number }
      >;
      expect(jobs.length).toBeGreaterThan(0);
      for (const job of jobs) {
        expect(job["timeout-minutes"]).toBeGreaterThan(0);
        expect(job["timeout-minutes"]).toBeLessThanOrEqual(10);
      }
    });
  });

  describe("PR text and diff are data", () => {
    it("has no pull_request_target trigger", () => {
      expect(Object.keys(loadWorkflow().on ?? {})).not.toContain("pull_request_target");
      expect(workflowText()).not.toContain("pull_request_target");
    });

    it("runs no shell step, so no npm, npx or install step", () => {
      const steps = allSteps();
      expect(steps.filter((step) => step.run !== undefined)).toEqual([]);
      expect(workflowText()).not.toMatch(/\b(npm|npx|yarn|pnpm)\b/);
    });

    it("checks out only .github/ai-review without credentials", () => {
      const checkouts = allSteps().filter((step) => step.uses?.startsWith("actions/checkout@"));
      expect(checkouts).toHaveLength(1);
      expect(checkouts[0].with).toMatchObject({
        "sparse-checkout": ".github/ai-review",
        "sparse-checkout-cone-mode": false,
        "persist-credentials": false,
      });
      expect(checkouts[0].with).not.toHaveProperty("ref");
    });

    it("puts no PR title, body or head ref expressions in any step", () => {
      const expressions = [...workflowText().matchAll(/\$\{\{\s*(.*?)\s*\}\}/g)].map(
        (match) => match[1],
      );
      for (const expression of expressions) {
        expect(["github.event.pull_request.number", "secrets.GEMINI_API_KEY"]).toContain(
          expression,
        );
      }
    });
  });
});
