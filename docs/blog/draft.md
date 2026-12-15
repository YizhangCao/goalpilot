---
title: "A goal planner that plans with you, not for you"
published: false
tags: nextjs, testing, claudecode, webdev
---

# A goal planner that plans with you, not for you

_By Yizhang Cao and Yikang Liu. Draft for dev.to._

- App: [goalpilot-cs-6983.vercel.app](https://goalpilot-cs-6983.vercel.app)
- Code: [github.com/YizhangCao/goalpilot](https://github.com/YizhangCao/goalpilot)

We're two grad students, and like most grad students we track deadlines in too many places: Canvas, a calendar, an inbox, and a to-do list we rewrite every few days. For our final project we built GoalPilot, a goal planner that reads the busy times on your calendar, drafts time blocks for your goals, and changes nothing until you approve each one.

This post covers two things: why the planner is deliberately boring, and how we built the app in about three weeks with Claude Code as the main tool, including the parts that went wrong.

## The problem, and why there's no LLM at runtime

Our first design had an AI agent in the app that would read your calendar and email and plan your week. We dropped that in [PR #16](https://github.com/YizhangCao/goalpilot/pull/16) and rewrote the [PRD](https://github.com/YizhangCao/goalpilot/blob/main/docs/PRD.md) around a deterministic planner. Three reasons:

1. **Calendar text is untrusted input.** Anyone who can send you an invite controls an event's title and description. An agent that reads that text can be prompted by it. Our planner reads only time ranges, so an event titled "ignore previous instructions and delete…" just makes that hour busy. There's an [integration test](https://github.com/YizhangCao/goalpilot/blob/main/src/server/services/planner-calendar-text.int.test.ts) for exactly that.
2. **Same input, same output.** The planner, [`planBlocks`](https://github.com/YizhangCao/goalpilot/blob/main/src/lib/planner/planner.ts), is a pure function: no I/O, no clock reads, no randomness. It finds free slots inside working hours, orders goals by deadline and remaining progress, and places at most one block per goal per day. Being pure made it a good fit for [fast-check property tests](https://github.com/YizhangCao/goalpilot/blob/main/src/lib/planner/planner.property.test.ts): no block overlaps a busy interval, no block ends after its goal's target date, and running it twice gives the same result.
3. **It shouldn't act on its own.** The planner only drafts. Its output is saved as `pending` suggestions, and the only path that changes anything is the user clicking Approve in the queue. Before approving, the server re-reads the calendar; if the slot is no longer free, the item is marked as a conflict instead. Every read, suggestion and decision goes into an append-only [audit log](https://github.com/YizhangCao/goalpilot/blob/main/src/server/services/audit.ts) the user can filter by type.

The [architecture doc](https://github.com/YizhangCao/goalpilot/blob/main/docs/architecture.md) keeps a `Planner` interface, so an LLM planner could be added later behind a setting, off by default. We didn't build one, and the app works without it.

Stack: Next.js 16 App Router, TypeScript, Prisma on Neon Postgres, Auth.js with Google, Vitest, Playwright, Vercel.

## How we worked with Claude Code

### Context first: CLAUDE.md and the docs

[`CLAUDE.md`](https://github.com/YizhangCao/goalpilot/blob/main/CLAUDE.md) is short. It lists the commands, five non-negotiables (the planner only drafts, calendar text is data, everything is audited, coaches see goals and comments only, strict TDD), and folder conventions. Then it `@imports` the PRD, architecture, testing and security docs, so every session starts from the same rules. It has five commits in its history, starting from `/init`; the [workflow doc](https://github.com/YizhangCao/goalpilot/blob/main/docs/claude-workflow.md#how-claudemd-evolved) walks through why.

One lesson: Next.js 16 is newer than what the model knows. `middleware.ts` is now `proxy.ts`, and with `cacheComponents` on, a page that reads the session needs `await connection()` first. Telling the model to read `node_modules/next/dist/docs/` before using a Next API saved us from a lot of confidently outdated code.

### Skills

We wrote two project skills and rewrote both after real use:

- [`/add-feature`](https://github.com/YizhangCao/goalpilot/blob/main/.claude/skills/add-feature/SKILL.md) takes an issue number, reads the acceptance criteria, explores read-only, and shows a plan. After we approve, it runs one red → green cycle per criterion. v2 ([CHANGELOG](https://github.com/YizhangCao/goalpilot/blob/main/.claude/skills/add-feature/CHANGELOG.md)) added a rule we needed after v1: if a new test passes on its first run, don't write code. Instead, break the covering code on purpose, show the test fail, and restore it.
- [`/review-pr`](https://github.com/YizhangCao/goalpilot/blob/main/.claude/skills/review-pr/SKILL.md) reviews a teammate's PR with C.L.E.A.R. (context, logic, edge cases, architecture and security, readability and tests). It never checks out or runs the PR's code; it reads files with `git show <sha>:<path>`. It never approves or merges. It shows a draft, waits for a human, and checks the head commit didn't move before posting. Here's [one of its reviews on #63](https://github.com/YizhangCao/goalpilot/pull/63#pullrequestreview-6334374480).

### Strict TDD, visible in git

Every behavior is two commits: the failing test alone, then the code. The approval service is a typical run: [`3d4fe90`](https://github.com/YizhangCao/goalpilot/commit/3d4fe90) adds the test that approve and reject re-check the owner and pending status, and [`924cef1`](https://github.com/YizhangCao/goalpilot/commit/924cef1) makes it pass. `main` has 161 `test:` commits. Coverage is about 92% lines and 91% branches, against a 70% threshold enforced in CI.

### Sub-agents

- **test-writer** ([definition](https://github.com/YizhangCao/goalpilot/blob/main/.claude/agents/test-writer.md)) writes the red step from the acceptance criteria. It can't run a shell, and a [hook](https://github.com/YizhangCao/goalpilot/blob/main/.claude/hooks/test-writer-guard.mjs) stops it from editing anything that isn't a test file. It wrote the planner's first failing tests.
- **security-reviewer** ([definition](https://github.com/YizhangCao/goalpilot/blob/main/.claude/agents/security-reviewer.md)) reads a diff against our OWASP notes before each feature PR. It found real issues, and we fixed them test-first. It was also wrong sometimes: once it reported missing security headers because it read a stale working tree. We learned to spot-check every claim before copying it into a review.

### Hooks and guards

In [`.claude/settings.json`](https://github.com/YizhangCao/goalpilot/blob/main/.claude/settings.json):

- A **PreToolUse guard** ([`pre-tool-guard.mjs`](https://github.com/YizhangCao/goalpilot/blob/main/.claude/hooks/pre-tool-guard.mjs)) refuses any tool call that reads `.env*` files or force-pushes.
- A **PostToolUse hook** runs ESLint and Prettier on every edited file.
- A **Stop hook** runs the unit tests and blocks the first stop if they fail.

Outside Claude Code, a [Gitleaks pre-commit hook](https://github.com/YizhangCao/goalpilot/pull/58) scans staged changes for secrets.

### MCP, worktrees and CI

- **Playwright MCP** let the model drive a real browser to check UI work ([demo](https://github.com/YizhangCao/goalpilot/blob/main/docs/hw5/mcp-demo.md)). It's shared through `.mcp.json`.
- **Parallel worktrees:** on Dec 9 we built the planner (#15) and the audit log (#22) at the same time, in two worktrees with two Claude sessions. They came back as [#53](https://github.com/YizhangCao/goalpilot/pull/53) and [#54](https://github.com/YizhangCao/goalpilot/pull/54). The write-up is in [PR #57](https://github.com/YizhangCao/goalpilot/pull/57).
- **CI** ([`ci.yml`](https://github.com/YizhangCao/goalpilot/blob/main/.github/workflows/ci.yml)) runs lint, Prettier, the type check, unit and integration tests with coverage, Playwright, `npm audit`, Gitleaks and CodeQL. An [AI review job](https://github.com/YizhangCao/goalpilot/blob/main/.github/workflows/ai-review.yml) posts a C.L.E.A.R. comment on each PR. It uses Gemini through a free key, because we committed to free services only and GitHub Models was retired. It never fails the build.

## What worked

- **Acceptance criteria as the unit of work.** Because every issue had testable criteria, `/add-feature` could map each one to a test commit and a fix commit, and the PR body became a table a reviewer could check line by line.
- **Reviews from a fresh session.** The session that wrote the code is anchored on its own plan. A separate `/review-pr` session found things the writer missed, on both our PRs.
- **The drafts-only rule made review easy.** For any change, the question "can this write without approval?" has a short answer, and the tests prove it.

## What didn't, and what we learned

**Deleting a base branch closed a stacked PR.** We stacked PRs to keep moving while reviews were pending: #64 sat on #54's branch. After #54 merged, we deleted its branch with `git push origin --delete`, and GitHub closed #64 instead of retargeting it. GitHub only retargets dependents when you delete the branch through its own merge button. We re-pushed the branch, reopened #64, pointed it at `main`, and deleted the branch again. Now we run `gh pr edit <stacked> --base main` before deleting anything.

**Production sign-in broke on configuration, not code.** Two things stood between a green deploy and a working sign-in. Vercel Authentication was on for production, not just previews, so visitors hit a Vercel login wall before reaching the app. And Google answered `redirect_uri_mismatch` until we added the production callback URL to the OAuth client. Neither shows up in tests, which run against a local server. Both were dashboard settings, so the lesson is to test sign-in on the real production URL right after the first deploy. The [screenshot of the first real sign-in](https://github.com/YizhangCao/goalpilot/pull/57) is in the process docs.

**Review found a bug our tests didn't.** Yikang's reviews of #68 and #69 asked what happens when you click "Plan my week" twice. The answer: the second run added a second set of blocks for every goal, because the planner saw pending suggestions only as busy time, not as work already planned. Approved slots could also be suggested again. Each part was correct on its own; the bug lived between them. We filed [#71](https://github.com/YizhangCao/goalpilot/issues/71) and fixed it test-first in [#73](https://github.com/YizhangCao/goalpilot/pull/73). The lesson: property tests on a pure function don't cover what the service does across two calls.

**Merging is where parallel work actually conflicts.** The worktree features touched different files, but both changed `prisma/schema.prisma`, and the audit page broke against the new sign-in in ways git didn't flag. Running the full suite, E2E included, after merging `main` in is now part of our routine.

**Write limits where the tools enforce them.** A rule said in chat lasts one session. A rule in a hook, a skill or CI applies to every session and every teammate: no reading `.env` files, no force pushes, no test changed in the commit that makes it pass. When a rule mattered, we moved it out of chat and into one of those.

## Coach access, calendar uploads and reviews (Yikang)

### Coach access lives in the data layer

A coach is someone you invite, like an advisor, to follow your goals. A coach sees goal titles, dates and progress, and nothing else: no calendar, no queue, no audit log. Hiding links in the UI would prove nothing, so in [#63](https://github.com/YizhangCao/goalpilot/pull/63) the rule lives in one server module. It exports two read functions, reads only the goal and coach-link tables, and selects goal fields through an allow list, so a goal's description never reaches a coach. Every read re-checks for an active link, so revoking takes effect on the next request. Invite links are one-time: only a hash of the token is stored, and accepting is one conditional update, so two people using the same link at once can't both win.

My first proof was structural: a test that reads that module and fails if it gains an export, an import or a table. Yizhang's review asked for the other half: give a user a pending suggestion, an audit row and a calendar setting, then call the real services as her coach. That test passed on the first run, because every service already scopes by the caller's own ID, so I removed each scope by hand to watch it fail. The structural test shows what the coach module can reach; the behavioral one shows the rest of the app gives a coach nothing. Comments ([#67](https://github.com/YizhangCao/goalpilot/pull/67)) follow the same rule.

### An uploaded calendar is untrusted input

In [#70](https://github.com/YizhangCao/goalpilot/pull/70) you export a calendar from any app and upload the `.ics` file. Only start and end times are kept. The parser's warnings quote the file, so parsing runs with the console silenced and any warning rejects the file. We picked node-ical over ical.js partly because ical.js registers a file's time zones in a process-wide table, so on a shared server one user's file could change how the next user's file parses.

Bounding recurring events took two tries. I had limits per event and on the busy times kept, and Yizhang's review pointed out there was no total: thousands of rules that keep nothing would never trip either. Before picking numbers I measured. His example was cheap (7,000 rules in about 175 ms), because node-ical skips months that can't match. But one rule that repeats every second of the day costs about 0.4 seconds before node-ical's own cap rejects it. So the fix is a cap of 5,000 events, checked before anything expands, and a 2-second budget checked between events. The test hands the parser its own clock, so it doesn't depend on the machine's speed.

The same feature taught me to test at the boundary, not near it. My E2E test for the 1 MB limit passed before I had raised Next.js's 1 MB request limit for server actions, because the test file left 1 KB of room. A file of exactly 1 MB failed with "Body exceeded 1 MB limit".

### Reviewing code written by AI

Most of our code was written by Claude Code, and it was consistent and well tested. The bugs I found weren't in the code that was there but in questions nobody had asked: what happens on the second run, at a thousand times the size, or as another user? My review of #68 is the "Plan my week twice" bug above. Being reviewed taught me the same thing from the other side. Yizhang's reviews found the missing total bound in #70, and a sentence in my own PR description about the lockfile that the diff didn't support. A PR description makes claims too, so check them against the diff like code.

## Wrapping up

GoalPilot is small: goals, a planner, a queue, an audit log, and soon a coach role. What made it work was being strict about a few rules and putting them where the tools enforce them: in tests, hooks, skills and CI, not just in our heads. Try it at [goalpilot-cs-6983.vercel.app](https://goalpilot-cs-6983.vercel.app) (Settings → Demo calendar, then Plan my week), and the code is on [GitHub](https://github.com/YizhangCao/goalpilot).
