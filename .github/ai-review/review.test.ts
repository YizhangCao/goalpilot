import { describe, expect, it } from "vitest";
import {
  MARKER,
  breakMentions,
  buildComment,
  buildGeminiRequest,
  buildPrompt,
  planUpsert,
  extractAcceptanceCriteria,
  findLinkedIssue,
  truncateDiff,
} from "./review.cjs";

const baseRequest = {
  apiKey: "test-key-not-real",
  model: "gemini-3.5-flash-lite",
  system: "system text",
  user: "user text",
};

describe("AI review script", () => {
  describe("single Gemini call", () => {
    it("builds one generateContent request with no tools", () => {
      const { url, init } = buildGeminiRequest(baseRequest);
      expect(url).toBe(
        "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent",
      );
      expect(init.method).toBe("POST");
      const body = JSON.parse(init.body);
      expect(body.systemInstruction.parts[0].text).toBe("system text");
      expect(body.contents).toEqual([{ role: "user", parts: [{ text: "user text" }] }]);
      expect(body).not.toHaveProperty("tools");
      expect(body).not.toHaveProperty("toolConfig");
    });
  });

  describe("auth", () => {
    it("sends the key in the x-goog-api-key header, never in the URL or body", () => {
      const { url, init } = buildGeminiRequest(baseRequest);
      expect(init.headers["x-goog-api-key"]).toBe("test-key-not-real");
      expect(url).not.toContain("test-key-not-real");
      expect(url).not.toContain("key=");
      expect(init.body).not.toContain("test-key-not-real");
    });
  });

  describe("prompt", () => {
    it.each([
      ["Closes #39", 39],
      ["closes #39 and more", 39],
      ["Fixes #7", 7],
      ["Resolves #120", 120],
      ["Summary\n\nresolved #4\n", 4],
    ])("finds the issue from %j", (body, issue) => {
      expect(findLinkedIssue(body)).toBe(issue);
    });

    it.each(["See #5", "", "Closes nothing", "Closes#5x"])(
      "finds no linked issue in %j",
      (body) => {
        expect(findLinkedIssue(body)).toBeNull();
      },
    );

    it("finds no linked issue in a missing body", () => {
      expect(findLinkedIssue(null)).toBeNull();
    });

    it("extracts the acceptance criteria section", () => {
      const issue = [
        "## Summary",
        "Some summary.",
        "",
        "## Acceptance criteria",
        "- [ ] First",
        "- [ ] Second",
        "",
        "---",
        "**Definition of Done:** elsewhere",
      ].join("\n");
      expect(extractAcceptanceCriteria(issue)).toBe("- [ ] First\n- [ ] Second");
    });

    it("stops the acceptance criteria section at the next heading", () => {
      const issue = "### Acceptance Criteria\n- one\n### Notes\n- not this";
      expect(extractAcceptanceCriteria(issue)).toBe("- one");
    });

    it("returns an empty string when the issue has no acceptance criteria", () => {
      expect(extractAcceptanceCriteria("## Summary\nNothing here")).toBe("");
      expect(extractAcceptanceCriteria(null)).toBe("");
    });

    it("keeps a diff within the budget unchanged", () => {
      expect(truncateDiff("small diff\n", 100)).toEqual({ text: "small diff\n", truncated: false });
    });

    it("trims the diff to the budget with a marker", () => {
      const diff = Array.from({ length: 50 }, (_, i) => `+line ${i}`).join("\n");
      const { text, truncated } = truncateDiff(diff, 100);
      expect(truncated).toBe(true);
      const [kept, marker] = text.split("\n[diff truncated");
      expect(kept.length).toBeLessThanOrEqual(100);
      expect(diff.startsWith(kept)).toBe(true);
      expect(marker).toContain(`of ${diff.length} characters`);
    });

    it("prompt includes title, body, criteria and diff and asks for C.L.E.A.R. with file and line", () => {
      const { system, user } = buildPrompt({
        title: "feat: add goals",
        body: "Closes #3. Adds the goals page.",
        criteria: "- [ ] A goal needs a title",
        diff: "diff --git a/src/x.ts b/src/x.ts\n+export const x = 1;",
      });
      expect(user).toContain("feat: add goals");
      expect(user).toContain("Adds the goals page.");
      expect(user).toContain("- [ ] A goal needs a title");
      expect(user).toContain("+export const x = 1;");
      for (const part of [
        "C.L.E.A.R.",
        "Context",
        "Logic",
        "Edge cases",
        "Architecture and security",
        "Readability and tests",
      ]) {
        expect(system).toContain(part);
      }
      expect(system).toMatch(/file and line/i);
    });

    it("says when there are no linked acceptance criteria", () => {
      const { user } = buildPrompt({ title: "t", body: "", criteria: "", diff: "d" });
      expect(user).toContain("(no linked issue acceptance criteria found)");
    });
  });

  describe("one comment with an AI disclosure", () => {
    const bot = { type: "Bot", login: "github-actions[bot]" };
    const human = { type: "User", login: "someone" };

    it("comment starts with the disclosure naming the model and 'automated, not a human review'", () => {
      const comment = buildComment({ model: "gemini-3.5-flash-lite", review: "## Context\nFine." });
      const firstLine = comment.split("\n")[0];
      expect(firstLine).toMatch(/^> \*\*AI disclosure:\*\*/);
      expect(firstLine).toContain("gemini-3.5-flash-lite");
      expect(firstLine).toContain("automated, not a human review");
      expect(comment).toContain("## Context\nFine.");
      expect(comment).toContain(MARKER);
    });

    it("updates the marked comment instead of adding one", () => {
      const comments = [
        { id: 1, body: "LGTM", user: human },
        { id: 2, body: `old review\n${MARKER}`, user: bot },
      ];
      expect(planUpsert(comments)).toEqual({ action: "update", commentId: 2 });
    });

    it("adds a comment when no marked bot comment exists", () => {
      expect(planUpsert([])).toEqual({ action: "create" });
      expect(planUpsert([{ id: 3, body: `quoting ${MARKER}`, user: human }])).toEqual({
        action: "create",
      });
    });

    it("breaks @-mentions in model output", () => {
      const text = breakMentions("Ping @alice and @org/team, cc @bob.");
      expect(text).not.toMatch(/@[A-Za-z0-9]/);
      expect(text.replaceAll("​", "")).toBe("Ping @alice and @org/team, cc @bob.");
    });

    it("strips the marker from model output and breaks its mentions", () => {
      const comment = buildComment({ model: "m", review: `${MARKER}\n@alice look` });
      expect(comment.split(MARKER)).toHaveLength(2);
      expect(comment).not.toMatch(/@alice/);
    });

    it("keeps the comment under GitHub's 65,536-character limit", () => {
      const comment = buildComment({ model: "m", review: "x".repeat(100_000) });
      expect(comment.length).toBeLessThanOrEqual(65_536);
      expect(comment).toContain(MARKER);
    });
  });
});
