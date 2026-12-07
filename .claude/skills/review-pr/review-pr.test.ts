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
});
