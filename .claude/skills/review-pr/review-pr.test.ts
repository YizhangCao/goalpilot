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

// The text from `heading` (matched with startsWith) up to the next heading of the same or
// higher level. Headings inside fenced code (the review template) are ignored.
function section(body: string, heading: string) {
  const lines = body.split("\n");
  let inFence = false;
  let start = -1;
  let level = 0;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (/^\s*(```|~~~)/.test(line)) {
      inFence = !inFence;
      continue;
    }
    if (inFence) continue;
    const h = /^(#{1,6})\s/.exec(line);
    if (!h) continue;
    if (start === -1) {
      if (line.startsWith(heading)) {
        start = i;
        level = h[1].length;
      }
    } else if (h[1].length <= level) {
      return lines.slice(start, i).join("\n");
    }
  }
  return start === -1 ? "" : lines.slice(start).join("\n");
}

// Paragraphs and top-level list items: split at blank lines and before any line that starts
// a new top-level bullet or numbered item (indented sub-items stay with their parent).
function blocks(text: string) {
  return text.split(/\n[ \t]*\n|\n(?=(?:[-*+]|\d+\.)[ \t])/);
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

  it("puts a changed file's path into a command only if it passes a path rule that allows Next.js route folders and rejects shell metacharacters, always single-quoted", () => {
    const { body } = loadSkill();
    const ruleLine = body.split("\n").find((line) => line.includes("Path rule")) ?? "";
    const spans = [...ruleLine.matchAll(/`([^`]+)`/g)].map((m) => m[1]);
    const pattern = spans.find((span) => span.startsWith("^") && span.endsWith("$"));
    expect(pattern).toBeDefined();
    const rule = new RegExp(pattern ?? "(?!)");
    const mustAccept = [
      "src/lib/x.ts",
      "src/app/api/goals/[id]/route.int.test.ts",
      "src/app/blog/[...slug]/page.tsx",
      "src/app/shop/[[...slug]]/page.tsx",
      "src/app/(marketing)/about/page.tsx",
      "src/app/@modal/page.tsx",
      ".github/workflows/ci.yml",
    ];
    const mustReject = [
      "a'b.ts",
      "a$(x).ts",
      "a`b.ts",
      "a b.ts",
      "a\nb.ts",
      "src/[a b]/x.ts",
      "src/[$x]/x.ts",
      "src/(a'b)/x.ts",
      "src/[id/x.ts",
      "",
    ];
    expect(mustAccept.filter((path) => !rule.test(path))).toEqual([]);
    expect(mustReject.filter((path) => rule.test(path))).toEqual([]);
    expect(body).toMatch(/single-quote/i);
    expect(body).toMatch(/git show '[^'\n]*:[^'\n]*'/);
    const otherCharacter = body.split("\n").find((line) => /any other character/i.test(line)) ?? "";
    expect(otherCharacter).toMatch(/gh pr diff/);
    expect(otherCharacter).toMatch(/finding/i);
  });

  it("tests a guard only by copying it into a scratchpad script and diffing the copy against the original line, never importing the PR's code", () => {
    const { body } = loadSkill();
    const hardRules = section(body, "## Hard rules");
    const guardRule =
      blocks(hardRules).find((b) => /scratchpad/i.test(b) && /\bcop(?:y|ies)\b/i.test(b)) ?? "";
    expect(guardRule).toMatch(/scratchpad/i);
    expect(guardRule).toMatch(/\bdiff/i);
    expect(guardRule).toMatch(/\bnever\b[^\n]*\bimport/i);
  });

  it("marks a probe that is denied as unconfirmed", () => {
    const { body } = loadSkill();
    const hardRules = section(body, "## Hard rules");
    const rule = blocks(hardRules).find((b) => /\bdenied\b/i.test(b)) ?? "";
    expect(rule).toMatch(/denied/i);
    expect(rule).toMatch(/unconfirmed/i);
  });

  it("counts edits the user dictates in the approving message as approved and shows any other change again", () => {
    const { body } = loadSkill();
    const rule = blocks(body).find((b) => /approving message/i.test(b)) ?? "";
    expect(rule).toMatch(/approving message/i);
    expect(rule).toMatch(/show it again/i);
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

  it("raises a missing AI disclosure in the PR body as a non-blocking Context finding, since the review itself carries the disclosure", () => {
    const { body } = loadSkill();
    const context = section(body, "### C: Context");
    expect(context).toContain("AI disclosure");
    expect(context).toContain("in the review");
    const prBodyLines = context.split("\n").filter((line) => line.includes("PR body"));
    expect(prBodyLines.some((line) => line.includes("non-blocking"))).toBe(true);
    expect(body).not.toContain(
      "a PR body without the AI disclosure the Definition of Done requires",
    );
  });

  it("re-reads the PR's head commit right before posting and stops if it moved", () => {
    const { body } = loadSkill();
    const post = section(body, "## 4.");
    const viewCommand = "gh pr view $ARGUMENTS --json headRefOid";
    const viewLine = post.split("\n").find((line) => line.includes(viewCommand)) ?? "";
    expect(viewLine).toContain(viewCommand);
    expect(viewLine).toMatch(/stop/i);
    const firstPost = post.indexOf("gh pr review $ARGUMENTS --");
    expect(firstPost).toBeGreaterThanOrEqual(0);
    expect(post.indexOf(viewCommand)).toBeLessThan(firstPost);
  });

  it("finds the posted review's URL from the reviews API", () => {
    const { body } = loadSkill();
    expect(body).toContain("gh api --paginate repos/{owner}/{repo}/pulls/$ARGUMENTS/reviews");
    expect(body).toContain("html_url");
  });

  it("gives the security-reviewer the diff through a scratchpad file path, not inline", () => {
    const { body } = loadSkill();
    const arch = section(body, "### A: Architecture and security");
    const handoff = blocks(arch).find((b) => b.includes("gh pr diff")) ?? "";
    expect(handoff).toContain("gh pr diff");
    expect(handoff).toMatch(/scratchpad/i);
    expect(handoff).toMatch(/path/i);
  });

  it("spot-checks the security-reviewer's findings", () => {
    const { body } = loadSkill();
    const arch = section(body, "### A: Architecture and security");
    expect(arch).toMatch(/spot-check/i);
  });

  it("checks new dependencies with npm view and the lockfile, and runs no other npm command", () => {
    const { body } = loadSkill();
    const arch = section(body, "### A: Architecture and security");
    const viewLine = arch.split("\n").find((line) => line.includes("npm view")) ?? "";
    expect(viewLine).toContain("npm view");
    for (const field of ["dist.integrity", "license", "maintainers", "repository.url"]) {
      expect(viewLine).toContain(field);
    }
    expect(viewLine).toMatch(/\btime\b/);
    for (const word of ["lockfile", "devOptional", "transitive"]) {
      expect(arch).toContain(word);
    }
    expect(body).toContain("^(@[a-z0-9][a-z0-9-._~]*/)?[a-z0-9][a-z0-9-._~]*$");
    expect(section(body, "## Hard rules")).toMatch(/only npm command/i);
    expect(
      unguardedLines(
        body,
        /\bnpx\b|\bnpm (?:install|ci|run|exec)\b/,
        /\bnever\b|\bdon't\b|\bno\b/i,
      ),
    ).toEqual([]);
  });

  it("says why when it skips the security-reviewer", () => {
    const { body } = loadSkill();
    const arch = section(body, "### A: Architecture and security");
    const skipLines = arch.split("\n").filter((line) => /\bskip(?:s|ped|ping)?\b/i.test(line));
    expect(skipLines.length).toBeGreaterThan(0);
    expect(skipLines.some((line) => /\bwhy\b|reason/i.test(line))).toBe(true);
  });

  it("treats a problem tracked in an open issue as non-blocking unless the PR adds a new class of it", () => {
    const { body } = loadSkill();
    expect(body).toContain("tracked in #");
    const rule = blocks(body).find((b) => b.includes("tracked in #")) ?? "";
    expect(rule).toMatch(/\bopen\b/i);
    expect(rule).toContain("non-blocking");
    expect(rule).toMatch(/new class/i);
  });

  it("labels a finding that depends on an existing setting or decision as Needs an owner decision, in the must fix or answer list", () => {
    const { body } = loadSkill();
    expect(body).toContain("Needs an owner decision");
    const candidates = blocks(body).filter((b) => b.includes("Needs an owner decision"));
    expect(candidates.some((b) => /must fix or answer/i.test(b))).toBe(true);
  });

  it("uses Line: n/a for a finding about the PR body or a generated file", () => {
    const { body } = loadSkill();
    expect(body).toContain("Line: n/a");
    const rule = blocks(body).find((b) => b.includes("Line: n/a")) ?? "";
    expect(rule).toContain("PR body");
    expect(rule).toMatch(/generated/i);
  });

  it("has an optional Owner's answers section in the template, used only on the reviewer's own PR and left out on a partner's PR", () => {
    const { body } = loadSkill();
    const template = /```[\w-]*\n(?:[ \t]*\n)*(AI-assisted review:[\s\S]*?)\n```/.exec(body);
    expect(template).not.toBeNull();
    expect(template?.[1] ?? "").toMatch(/^## Owner['’]s answers/m);
    const outside = body.replace(template?.[0] ?? "", "");
    const rule = blocks(outside).find((b) => /Owner['’]s answers/.test(b)) ?? "";
    expect(rule).toMatch(/own PR/i);
    expect(rule).toMatch(/partner/i);
  });

  it("on the reviewer's own PR posts --comment with one line under the verdict saying why, and that the blocking findings still stand", () => {
    const { body } = loadSkill();
    const candidates = blocks(body).filter(
      (b) => /own (PR|pull request)/i.test(b) && b.includes("--comment"),
    );
    expect(candidates.length).toBeGreaterThan(0);
    expect(candidates.some((b) => /under the verdict/i.test(b) && /still stand/i.test(b))).toBe(
      true,
    );
  });

  it("lists what the author must fix or answer before merge separately from the review body", () => {
    const { body } = loadSkill();
    const draft = section(body, "## 3.");
    expect(draft).toContain("must fix or answer");
    const lines = draft.split("\n").filter((line) => line.includes("must fix or answer"));
    expect(lines.some((line) => /separate/i.test(line))).toBe(true);
  });

  it("says the review is also the partner review when the PR is the other team member's", () => {
    const { body } = loadSkill();
    expect(body).toContain("This is also the partner review");
    const line = body.split("\n").find((l) => l.includes("This is also the partner review")) ?? "";
    expect(line).toMatch(/other team member|partner's PR/i);
  });

  it("is version 2 in both the frontmatter and the title", () => {
    const { frontmatter, body } = loadSkill();
    expect(frontmatter).toMatch(/^version: 2$/m);
    const h1 = body.split("\n").find((line) => /^# /.test(line)) ?? "";
    expect(h1).toBe("# /review-pr (version 2)");
  });

  it("needs its own /review-pr <n> for each PR, typed one at a time in order", () => {
    const { body } = loadSkill();
    expect(body).toContain("/review-pr <n>");
    const rule = blocks(body).find((b) => b.includes("/review-pr <n>")) ?? "";
    expect(rule).toMatch(/each PR/i);
    expect(rule).toMatch(/in order|one at a time/i);
  });

  it("copies only regex literals and string or array literals into a guard probe, never a function, writes the harness itself, sandboxes it as an .mjs file under node --permission with --disallow-code-generation-from-strings and a timeout, says the sandbox doesn't block network or environment access, and marks anything else unconfirmed", () => {
    const { body } = loadSkill();
    const hardRules = section(body, "## Hard rules");
    const guardRule =
      blocks(hardRules).find((b) => /scratchpad/i.test(b) && /\bcop(?:y|ies)\b/i.test(b)) ?? "";
    expect(guardRule).toMatch(/regex literals/i);
    expect(guardRule).toMatch(/string or array literals/i);
    expect(guardRule).toMatch(/\bnever copy\b[^.\n]*\bfunctions?\b/i);
    expect(guardRule).toMatch(/harness/i);
    expect(guardRule).toContain("node --permission");
    expect(guardRule).toContain("--disallow-code-generation-from-strings");
    expect(guardRule).toContain(".mjs");
    expect(guardRule).toMatch(/timeout/i);
    const limits = guardRule
      .split("\n")
      .filter((line) => /network/i.test(line) && /environment/i.test(line));
    expect(limits.some((line) => /not|doesn't/i.test(line))).toBe(true);
    expect(guardRule).toMatch(/unconfirmed/i);
    expect(guardRule).not.toContain("functions that use nothing but their own arguments");
  });

  it("runs npm view against the public registry from the scratchpad, treats a lockfile resolved URL outside that registry as blocking, and stops if the working tree is on the PR's branch", () => {
    const { body } = loadSkill();
    const arch = section(body, "### A: Architecture and security");
    const viewLine = arch.split("\n").find((line) => line.includes("npm view")) ?? "";
    expect(viewLine).toContain("--registry=https://registry.npmjs.org/");
    expect(viewLine).toMatch(/scratchpad/i);
    expect(arch).toContain("resolved");
    const resolvedLines = arch.split("\n").filter((line) => line.includes("resolved"));
    expect(
      resolvedLines.some(
        (line) =>
          line.includes("https://registry.npmjs.org/") && /(?<!non-)\bblocking\b/.test(line),
      ),
    ).toBe(true);
    const read = section(body, "## 1.");
    const branchCheck = blocks(read).find(
      (b) =>
        b.includes("headRefName") && b.includes("git branch --show-current") && /stop/i.test(b),
    );
    expect(branchCheck).toBeDefined();
  });

  it("checks package names with a rule that accepts real npm names and rejects names starting with a dash, flags and shell metacharacters", () => {
    const { body } = loadSkill();
    const arch = section(body, "### A: Architecture and security");
    const spans = [...arch.matchAll(/`([^`\n]+)`/g)].map((m) => m[1]);
    const pattern = spans.find((span) => span.startsWith("^(@") && span.endsWith("$"));
    expect(pattern).toBeDefined();
    const rule = new RegExp(pattern ?? "(?!)");
    const mustAccept = ["zod", "@prisma/client", "server-only", "fast-check", "@types/node"];
    const mustReject = ["-x", "--registry", "@-x/y", "@scope/-y", "a b", "a'b", "a;b", "A", ""];
    expect(mustAccept.filter((name) => !rule.test(name))).toEqual([]);
    expect(mustReject.filter((name) => rule.test(name))).toEqual([]);
  });

  it("takes the dependency version from its lockfile entry and treats npm:, git and file: specs as blocking", () => {
    const { body } = loadSkill();
    const arch = section(body, "### A: Architecture and security");
    expect(arch).toContain("lockfile entry");
    const specLines = arch.split("\n").filter((line) => line.includes("npm:"));
    expect(
      specLines.some((line) => /(?<!non-)\bblocking\b/.test(line) && /git|file:/.test(line)),
    ).toBe(true);
  });

  it("makes dictated edits word for word and shows the draft again if an edit changes a count, the event or a finding's blocking status", () => {
    const { body } = loadSkill();
    const rule = blocks(body).find((b) => /approving message/i.test(b)) ?? "";
    expect(rule).toMatch(/word for word/i);
    expect(rule).toMatch(/\bcount\b(?! as approved)/i);
    expect(rule).toMatch(/\bthe event\b(?! shown)/i);
    expect(rule).toMatch(/blocking/i);
  });

  it("finds the review URL by paging through all reviews and matching the reviewed commit and the reviewer's login, not by taking the last one", () => {
    const { body } = loadSkill();
    const command = "gh api --paginate repos/{owner}/{repo}/pulls/$ARGUMENTS/reviews";
    expect(body).toContain(command);
    const line = body.split("\n").find((l) => l.includes(command)) ?? "";
    expect(line).toContain("commit_id");
    expect(line).toContain("user.login");
    expect(body).not.toContain("--jq '.[-1].html_url'");
  });

  it("accepts the PR number only if it is digits only", () => {
    const { body } = loadSkill();
    expect(section(body, "## 1.")).toContain("^[0-9]+$");
  });

  it("checks every PR commit, not just the head, against the current HEAD, and warns that a PR branch's .claude settings and hooks load at session start, before this check", () => {
    const { body } = loadSkill();
    const read = section(body, "## 1.");
    const branchCheck = blocks(read).find((b) => b.includes("git branch --show-current")) ?? "";
    expect(branchCheck).toContain("git branch --show-current");
    expect(branchCheck).toContain("commits[].oid");
    expect(
      blocks(read).some(
        (b) => /\.claude\//.test(b) && /hooks|settings/i.test(b) && /session start/i.test(b),
      ),
    ).toBe(true);
  });

  it("allows the reviewer's own login in a command only if it matches ^[A-Za-z0-9-]+$", () => {
    const { body } = loadSkill();
    const hardRules = section(body, "## Hard rules");
    const rule =
      blocks(hardRules).find((b) => b.includes("The only values that go into a command")) ?? "";
    expect(rule).toContain("The only values that go into a command");
    expect(rule).toContain("your own login");
    expect(rule).toContain("^[A-Za-z0-9-]+$");
  });

  it("says the review may be on a newer commit and shows no URL if the reviews lookup returns no line", () => {
    const { body } = loadSkill();
    const post = section(body, "## 4.");
    const line = post.split("\n").find((l) => /if no line comes back/i.test(l)) ?? "";
    expect(line).toMatch(/if no line comes back/i);
    expect(line).toMatch(/newer commit/i);
    expect(line).toMatch(/don't show/i);
  });

  it("never lets a dictated deletion remove the disclosure line or the verdict line, and shows the draft again if one takes the blocking count to 0 on the reviewer's own PR", () => {
    const { body } = loadSkill();
    const rule = blocks(body).find((b) => /approving message/i.test(b)) ?? "";
    expect(rule).toMatch(/disclosure line/i);
    expect(rule).toMatch(/verdict line/i);
    expect(rule).toMatch(/blocking count (?:drops|falls) to 0/i);
    expect(rule).toMatch(/own PR/i);
  });

  it("reports a guard probe that times out as a possible ReDoS finding and never reruns it with a longer timeout", () => {
    const { body } = loadSkill();
    const hardRules = section(body, "## Hard rules");
    const guardRule =
      blocks(hardRules).find((b) => b.includes("**Testing a guard in the PR**")) ?? "";
    expect(guardRule).toContain("**Testing a guard in the PR**");
    expect(guardRule).toMatch(/times? out/i);
    expect(guardRule).toMatch(/ReDoS/i);
    expect(guardRule).toContain("longer timeout");
    // "longer timeout" may appear only after never / don't / do not in the same clause.
    expect(unguardedLines(guardRule, /longer timeout/i, /\b(?:never|don't|do not)\b/i)).toEqual([]);
  });

  it("stops if the current HEAD contains the PR's head commit, checked with git merge-base --is-ancestor exiting 0", () => {
    const { body } = loadSkill();
    const read = section(body, "## 1.");
    const branchCheck = blocks(read).find((b) => b.includes("git branch --show-current")) ?? "";
    expect(branchCheck).toContain("git branch --show-current");
    expect(branchCheck).toContain("git merge-base --is-ancestor");
    expect(branchCheck).toContain("headRefOid");
    expect(branchCheck).toMatch(/exit (?:code |status )?0/i);
    expect(branchCheck).toMatch(/stop/i);
  });

  it("allows arrays in a guard probe to hold only string or regex literals, with no spreads, calls or identifiers", () => {
    const { body } = loadSkill();
    const hardRules = section(body, "## Hard rules");
    const guardRule =
      blocks(hardRules).find((b) => b.includes("**Testing a guard in the PR**")) ?? "";
    expect(guardRule).toContain("**Testing a guard in the PR**");
    expect(guardRule).not.toContain("arrays that hold only such literals");
    expect(guardRule).toMatch(/regex literals/i);
    expect(guardRule).toMatch(/spread/i);
    expect(guardRule).toMatch(/call/i);
    expect(guardRule).toMatch(/identifier/i);
  });

  it("counts Needs an owner decision findings in the verdict line, in the dictated-edit rule and in the own-PR note", () => {
    const { body } = loadSkill();
    const verdict = body.split("\n").find((line) => line.startsWith("**Verdict:**")) ?? "";
    expect(verdict).toContain("Needs an owner decision: <n>");
    const editRule = blocks(body).find((b) => /approving message/i.test(b)) ?? "";
    expect(editRule).toContain("Needs an owner decision");
    expect(editRule).toMatch(/blocking count (?:drops|falls) to 0/i);
    const ownPr =
      blocks(section(body, "## 3.")).find((b) => b.startsWith("4. **Your own PR:**")) ?? "";
    expect(ownPr).toMatch(/Your own PR/);
    expect(ownPr).toContain("Needs an owner decision");
  });

  it("stops unless the PR's headRefOid matches ^[0-9a-f]{40}$", () => {
    const { body } = loadSkill();
    const read = section(body, "## 1.");
    expect(read).toContain("^[0-9a-f]{40}$");
    const rule = blocks(read).find((b) => b.includes("^[0-9a-f]{40}$")) ?? "";
    expect(rule).toContain("headRefOid");
    expect(rule).toMatch(/stop/i);
  });

  it("says a PR that changes /review-pr is reviewed with the version on main, since the branch check stops it reviewing its own PR", () => {
    const { body } = loadSkill();
    const read = section(body, "## 1.");
    const branchCheck = blocks(read).find((b) => b.includes("git branch --show-current")) ?? "";
    expect(branchCheck).toMatch(/changes? (?:to )?(?:this skill|`?\/review-pr`?)/i);
    expect(branchCheck).toMatch(/version (?:of [^.]*)?on `?main`?/i);
  });
});
