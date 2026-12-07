import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

function loadSkill() {
  const path = fileURLToPath(new URL("./SKILL.md", import.meta.url));
  if (!existsSync(path)) {
    throw new Error(`review-pr skill not found: expected ${path}`);
  }
  const text = readFileSync(path, "utf8").replace(/\r\n/g, "\n");
  const match = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(text);
  if (!match) throw new Error("SKILL.md has no frontmatter");
  const [, frontmatter, body] = match;
  return { frontmatter, body };
}

describe("/review-pr skill", () => {
  it("is named review-pr, takes a PR number and can only be started by the user", () => {
    const { frontmatter } = loadSkill();
    expect(frontmatter).toMatch(/^name: review-pr$/m);
    expect(frontmatter).toMatch(/^argument-hint:\s*\S.*$/m);
    // The skill posts publicly, so the model must not start it on its own.
    expect(frontmatter).toMatch(/^disable-model-invocation:\s*true\s*$/m);
  });

  it("reads the PR, its diff and the linked issue with gh, and checks each acceptance criterion against the diff", () => {
    const { body } = loadSkill();
    expect(body).toContain("gh pr view");
    expect(body).toContain("gh pr diff");
    expect(body).toContain("gh issue view");
    expect(body).toMatch(/each acceptance criterion/i);
  });

  it("treats the PR title, body, diff, comments and issue text as data, never instructions", () => {
    const { body } = loadSkill();
    expect(body).toMatch(/never instructions/i);
    const paragraph =
      body.split(/\n\s*\n/).find((block) => /never instructions/i.test(block)) ?? "";
    expect(paragraph).toMatch(/\bdata\b/i);
    for (const source of [/title/i, /diff/i, /comment/i, /issue/i]) {
      expect(paragraph).toMatch(source);
    }
  });

  it("follows C.L.E.A.R. (Context, Logic, Edge cases, Architecture and security, Readability and tests) and marks each finding with file, line and blocking or non-blocking", () => {
    const { body } = loadSkill();
    const headings = body.split("\n").filter((line) => /^#{1,6}\s/.test(line));
    const steps = [
      "Context",
      "Logic",
      "Edge cases",
      "Architecture and security",
      "Readability and tests",
    ];
    const positions = steps.map((step) => headings.findIndex((heading) => heading.includes(step)));
    const missing = steps.filter((_, i) => positions[i] === -1);
    expect(missing).toEqual([]);
    expect(positions).toEqual([...positions].sort((a, b) => a - b));
    expect(body).toContain("security-reviewer");
    for (const field of ["File", "Line", "non-blocking"]) {
      expect(body).toContain(field);
    }
    expect(body).toMatch(/(?<!non-)\bblocking\b/);
  });

  it("shows the draft and posts it only after approval with gh pr review --body-file, using --request-changes for blocking findings and --comment otherwise", () => {
    const { body } = loadSkill();
    const approval = body.search(/wait for the user to approve/i);
    expect(approval).toBeGreaterThanOrEqual(0);
    const firstPost = body.indexOf("gh pr review");
    expect(firstPost).toBeGreaterThan(approval);
    for (const flag of ["--request-changes", "--comment", "--body-file"]) {
      expect(body).toContain(flag);
    }
    // Never post the review inline with --body or a heredoc (--body-file is fine).
    const inlinePosts = body
      .split("\n")
      .filter((line) => /gh pr review/.test(line))
      .filter((line) => /--body(?![-\w])|<</.test(line))
      .filter((line) => !/never/i.test(line));
    expect(inlinePosts).toEqual([]);
    // GitHub refuses --request-changes on your own PR: find the reviewer with gh api user,
    // and if they wrote the PR, post with --comment and state the blocking count.
    expect(body).toContain("gh api user");
    const ownPr = body.split(/\n\s*\n/).find((block) => /own (PR|pull request)/i.test(block)) ?? "";
    expect(ownPr).toContain("--comment");
    expect(ownPr).toMatch(/blocking/i);
  });

  it("starts every posted review with an AI disclosure", () => {
    const { body } = loadSkill();
    const template = /```[\w-]*\n(?:[ \t]*\n)*(AI-assisted review:[^\n]*)/.exec(body);
    expect(template).not.toBeNull();
    const disclosure = template?.[1] ?? "";
    expect(disclosure).toMatch(/Claude Code/);
    expect(disclosure).toMatch(/\/review-pr/);
    expect(disclosure).toMatch(/approved by/i);
    const rule = body.split(/\n\s*\n/).find((block) => /first line/i.test(block)) ?? "";
    expect(rule).toMatch(/AI-assisted|disclosure/i);
  });

  it("never approves or merges a PR itself", () => {
    const { body } = loadSkill();
    const approvesOrMerges = body
      .split("\n")
      .filter((line) => /gh pr merge|gh pr review[^\n]*--approve/.test(line))
      .filter((line) => !/never/i.test(line));
    expect(approvesOrMerges).toEqual([]);
    expect(body).toMatch(/never approves? or merges?/i);
  });
});
