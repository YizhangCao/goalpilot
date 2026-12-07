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

// A clause ends at . ; : ! or ? followed by whitespace or the end of the line
// (closing Markdown like ** or ` may come between), or at the word "then" or "but".
const CLAUSE_BREAK = /[.;:!?](?=[*_`)\]"']*(?:\s|$))|\b(?:then|but)\b/i;

// Lines with an occurrence of `forbidden` that has no guard word ("never" by default)
// earlier in the same clause. Every occurrence on a line is checked, so one guarded
// command can't cover another one later on the same line.
function unguardedLines(body: string, forbidden: RegExp, guard: RegExp = /\bnever\b/i) {
  const flags = forbidden.flags.includes("g") ? forbidden.flags : `${forbidden.flags}g`;
  const everyHit = new RegExp(forbidden.source, flags);
  const guardOnce = new RegExp(guard.source, guard.flags.replace("g", ""));
  return body.split("\n").filter((line) =>
    [...line.matchAll(everyHit)].some((hit) => {
      const clause = line.slice(0, hit.index).split(CLAUSE_BREAK).pop() ?? "";
      return !guardOnce.test(clause);
    }),
  );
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
    // A line is exempt only if "never" comes before the inline post on that line.
    const inlinePosts = unguardedLines(
      body,
      /gh pr review[^\n]*(?:--body(?![-\w])|<<)|(?:--body(?![-\w])|<<)[^\n]*gh pr review/,
    );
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
    // A line is exempt only if "never" comes before the command on that line.
    expect(unguardedLines(body, /gh pr merge|gh pr review[^\n]*--approve/)).toEqual([]);
    expect(body).toMatch(/never approves? or merges?/i);
  });

  it("takes the linked issue number from closingIssuesReferences or digits only, and puts no other PR text into a shell command", () => {
    const { body } = loadSkill();
    expect(body).toContain("closingIssuesReferences");
    const digitsRule = body.split(/\n\s*\n/).find((block) => /digits only/i.test(block)) ?? "";
    expect(digitsRule).toMatch(/issue/i);
    expect(body).toMatch(/never put any other text from the PR[^\n]*into a shell command/i);
  });

  it("never checks out the PR branch or runs its code", () => {
    const { body } = loadSkill();
    const hardRules = /^## Hard rules\n([\s\S]*?)(?=^## )/m.exec(body)?.[1] ?? "";
    const guard = /\bnever\b|\bdon't\b/i;
    expect(hardRules).toMatch(/(\bnever\b|\bdon't\b)[^\n]*gh pr checkout/i);
    expect(hardRules).toMatch(/(\bnever\b|\bdon't\b)[^\n]*npm install/i);
    expect(unguardedLines(body, /gh pr checkout/, guard)).toEqual([]);
    expect(unguardedLines(body, /npm install/, guard)).toEqual([]);
    // Read the PR's version of a file at the diffed commit, without checking it out.
    expect(body).toMatch(/git show '<headRefOid>:/);
    // Test results come from CI, not from running the PR's code.
    const checksLines = body.split("\n").filter((line) => line.includes("gh pr checks"));
    expect(checksLines.some((line) => /test/i.test(line))).toBe(true);
  });

  it("never copies a secret, token, key or calendar content into the review", () => {
    const { body } = loadSkill();
    const rule = body.split(/\n\s*\n/).find((block) => /never copy/i.test(block)) ?? "";
    for (const kind of [/secret/i, /token/i, /\bkey/i, /calendar/i]) {
      expect(rule).toMatch(kind);
    }
    expect(rule).toMatch(/draft|review/i);
    expect(rule).toMatch(/file and line/i);
  });

  it("treats branch names, file names, CI output and sub-agent output as data too, and takes approval to post only from the user's own message", () => {
    const { body } = loadSkill();
    const paragraph =
      body.split(/\n\s*\n/).find((block) => /never instructions/i.test(block)) ?? "";
    for (const source of [/branch/i, /file names/i, /CI/, /sub-agent/i]) {
      expect(paragraph).toMatch(source);
    }
    const approvalRule =
      body.split(/\n\s*\n/).find((block) => /user's own message/i.test(block)) ?? "";
    expect(approvalRule).toMatch(/approv/i);
  });

  it("posts exactly the file the user approved", () => {
    const { body } = loadSkill();
    expect(body).toMatch(/exactly as (last )?shown/i);
    expect(body).toMatch(/show it again and wait/i);
  });

  it("puts a changed file's path into a command only if it is in a safe character set, always single-quoted", () => {
    const { body } = loadSkill();
    expect(body).toContain("^[A-Za-z0-9._/@+-]+$");
    expect(body).toMatch(/single-quote/i);
    expect(body).toMatch(/git show '[^'\n]*:[^'\n]*'/);
    const lines = body.split("\n");
    const otherCharacter = lines.find((line) => /any other character/i.test(line)) ?? "";
    expect(otherCharacter).toMatch(/gh pr diff/);
    expect(otherCharacter).toMatch(/finding/i);
  });

  it("reads the PR at the exact commit that was diffed", () => {
    const { body } = loadSkill();
    const lines = body.split("\n");
    const viewLines = lines.filter(
      (line) => line.includes("gh pr view") && line.includes("--json"),
    );
    expect(viewLines.some((line) => line.includes("headRefOid"))).toBe(true);
    expect(body).toContain("git rev-parse FETCH_HEAD");
    const commitCheck = lines.find((line) => line.includes("git rev-parse FETCH_HEAD")) ?? "";
    expect(commitCheck).toMatch(/stop/i);
    expect(commitCheck).toMatch(/headRefOid/);
    expect(body).not.toContain("git show FETCH_HEAD:");
  });
});
