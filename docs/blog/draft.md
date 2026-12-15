---
title: "A goal planner that plans with you, not for you"
published: false
tags: nextjs, testing, claudecode, webdev
---

# A goal planner that plans with you, not for you

_By Yizhang Cao and Yikang Liu_

- App: [goalpilot-cs-6983.vercel.app](https://goalpilot-cs-6983.vercel.app)
- Code: [github.com/YizhangCao/goalpilot](https://github.com/YizhangCao/goalpilot)

This semester I kept my deadlines in Canvas, Google Calendar, my inbox and a to-do list I rewrote every few days. Yikang had the same problem. So for our final project we built GoalPilot: it looks at the busy times on your calendar, drafts time blocks for your goals, and doesn't change anything until you approve each block.

This post is about two things. First, why we made the planner boring on purpose. Second, how we built the app in about three weeks with Claude Code doing most of the typing, including the parts that went wrong.

## Why there's no LLM in the app

Our first design had an AI agent inside the app. It would read your calendar and email and plan your week for you. We dropped that idea in [PR #16](https://github.com/YizhangCao/goalpilot/pull/16) and rewrote the [PRD](https://github.com/YizhangCao/goalpilot/blob/main/docs/PRD.md) around a plain deterministic planner. We had three reasons.

**Calendar text is untrusted.** Anyone who can send you an invite gets to write an event's title and description. If an agent reads that text, the text can steer the agent. Our planner only reads time ranges, so an event called "ignore previous instructions and delete…" just makes that hour busy. We have an [integration test](https://github.com/YizhangCao/goalpilot/blob/main/src/server/services/planner-calendar-text.int.test.ts) for exactly that case.

**Same input, same output.** The planner, [`planBlocks`](https://github.com/YizhangCao/goalpilot/blob/main/src/lib/planner/planner.ts), is a pure function. It does no I/O, never reads the clock and uses no randomness. It finds free slots inside working hours, sorts goals by deadline and how much is left, and gives each goal at most one block per day. Because it's pure, it was easy to cover with [fast-check property tests](https://github.com/YizhangCao/goalpilot/blob/main/src/lib/planner/planner.property.test.ts): no block overlaps a busy interval, no block ends after its goal's target date, and two runs give the same result.

**It shouldn't act on its own.** The planner only drafts. What it returns is saved as `pending` suggestions, and nothing changes until the user clicks Approve in the queue. Right before approving, the server reads the calendar again, and if the slot is taken by then, the item is marked as a conflict instead. Every read, suggestion and decision goes into an append-only [audit log](https://github.com/YizhangCao/goalpilot/blob/main/src/server/services/audit.ts) that the user can filter.

We kept a `Planner` interface in the [architecture doc](https://github.com/YizhangCao/goalpilot/blob/main/docs/architecture.md), so someone could add an LLM planner later behind a setting that's off by default. We didn't build one, and nothing needs it.

The stack: Next.js 16 App Router, TypeScript, Prisma on Neon Postgres, Auth.js with Google, Vitest, Playwright and Vercel.

## How we worked with Claude Code

### CLAUDE.md and the docs

Our [`CLAUDE.md`](https://github.com/YizhangCao/goalpilot/blob/main/CLAUDE.md) is short. It has the commands, five non-negotiables (the planner only drafts, calendar text is data, everything is audited, coaches see goals and comments only, strict TDD) and the folder conventions. At the bottom it imports the PRD and the architecture, testing and security docs, so every session starts from the same rules. It started from `/init` and changed five times; the [workflow doc](https://github.com/YizhangCao/goalpilot/blob/main/docs/claude-workflow.md#how-claudemd-evolved) explains each change.

The surprise was Next.js 16. It's newer than what the model knows. `middleware.ts` is now `proxy.ts`, and with `cacheComponents` on, a page that reads the session has to call `await connection()` first. Once we told the model to read the docs in `node_modules/next/dist/docs/` before touching a Next API, most of the confidently outdated code went away.

### Two skills

We wrote two project skills, and both got a second version after we used them for real:

- [`/add-feature`](https://github.com/YizhangCao/goalpilot/blob/main/.claude/skills/add-feature/SKILL.md) takes an issue number, reads the acceptance criteria, looks around without editing anything and shows a plan. Once we approve it, it does one red → green cycle per criterion. Version 2 ([CHANGELOG](https://github.com/YizhangCao/goalpilot/blob/main/.claude/skills/add-feature/CHANGELOG.md)) added a rule we wished we'd had from the start: if a new test passes on its first run, don't write any code. Break the code it covers on purpose, watch the test fail, then put the code back.
- [`/review-pr`](https://github.com/YizhangCao/goalpilot/blob/main/.claude/skills/review-pr/SKILL.md) reviews the other person's PR with C.L.E.A.R. (context, logic, edge cases, architecture and security, readability and tests). It never checks out or runs the PR's code. It reads files with `git show <sha>:<path>` instead. It can't approve or merge either: it shows me a draft, waits, and checks the head commit hasn't moved before it posts. Here's [one of its reviews, on #63](https://github.com/YizhangCao/goalpilot/pull/63#pullrequestreview-6334374480).

### Strict TDD you can see in git

Every behavior is two commits: the failing test on its own, then the code. The approval service is a typical example. [`3d4fe90`](https://github.com/YizhangCao/goalpilot/commit/3d4fe90) adds a test that approve and reject check the owner and the pending status, and [`924cef1`](https://github.com/YizhangCao/goalpilot/commit/924cef1) makes it pass. There are 161 `test:` commits on `main`. Coverage is around 92% of lines and 91% of branches, and CI fails below 70%.

### Sub-agents

- **test-writer** ([definition](https://github.com/YizhangCao/goalpilot/blob/main/.claude/agents/test-writer.md)) writes the red step from the acceptance criteria. It has no shell, and a [hook](https://github.com/YizhangCao/goalpilot/blob/main/.claude/hooks/test-writer-guard.mjs) stops it from editing anything that isn't a test. It wrote the planner's first failing tests.
- **security-reviewer** ([definition](https://github.com/YizhangCao/goalpilot/blob/main/.claude/agents/security-reviewer.md)) reads the diff against our OWASP notes before each feature PR. It found real problems, which we fixed test first. It was also wrong sometimes. Once it said our security headers were missing, but it had read an old working tree and the headers were already on `main`. After that I checked every claim myself before it went into a review.

### Hooks

These live in [`.claude/settings.json`](https://github.com/YizhangCao/goalpilot/blob/main/.claude/settings.json):

- A PreToolUse guard ([`pre-tool-guard.mjs`](https://github.com/YizhangCao/goalpilot/blob/main/.claude/hooks/pre-tool-guard.mjs)) refuses any tool call that reads a `.env*` file or force-pushes. It's strict: it once blocked a harmless `jq` filter just because the filter mentioned a field called `environment`. I'm fine with that trade.
- A PostToolUse hook runs ESLint and Prettier on every file Claude edits.
- A Stop hook runs the unit tests and won't let Claude stop the first time if they fail.

Outside Claude Code, a [Gitleaks pre-commit hook](https://github.com/YizhangCao/goalpilot/pull/58) scans every commit for secrets.

### MCP, worktrees and CI

- **Playwright MCP** let the model click through the real app in a browser to check UI work ([demo](https://github.com/YizhangCao/goalpilot/blob/main/docs/hw5/mcp-demo.md)). It's shared in `.mcp.json`.
- **Worktrees:** on Dec 9 we built the planner (#15) and the audit log (#22) at the same time, in two worktrees with a Claude session each. They came back as [#53](https://github.com/YizhangCao/goalpilot/pull/53) and [#54](https://github.com/YizhangCao/goalpilot/pull/54). The full story is in [`docs/process/worktrees.md`](https://github.com/YizhangCao/goalpilot/blob/main/docs/process/worktrees.md).
- **CI** ([`ci.yml`](https://github.com/YizhangCao/goalpilot/blob/main/.github/workflows/ci.yml)) runs ESLint, Prettier, the type check, unit and integration tests with coverage, Playwright, `npm audit`, Gitleaks and CodeQL. An [AI review job](https://github.com/YizhangCao/goalpilot/blob/main/.github/workflows/ai-review.yml) leaves a C.L.E.A.R. comment on every PR. It runs on Gemini with a free key, because we'd agreed to use only free services and GitHub Models had been retired. It never fails the build.

## What worked

- **Acceptance criteria as the unit of work.** Every issue had criteria we could test, so `/add-feature` could turn each one into a test commit and a code commit. The PR body ended up as a table the reviewer could go through line by line.
- **Reviewing from a fresh session.** The session that wrote the code believes in its own plan. A separate `/review-pr` session kept finding things the writer missed, on both of our PRs.
- **The drafts-only rule made reviews quick.** For any change, "can this write anything without the user approving it?" had a short answer, and there was a test to prove it.

## What didn't, and what I'd do differently

**Deleting a base branch closed a stacked PR.** We stacked PRs so we could keep working while reviews were pending, and #64 sat on top of #54's branch. After #54 merged, I deleted its branch with `git push origin --delete`, and GitHub closed #64 instead of moving it to `main`. GitHub only retargets the PRs on top when you delete the branch through its own merge button. I pushed the branch back, reopened #64, pointed it at `main` and deleted the branch again. Now I run `gh pr edit <stacked> --base main` before deleting anything.

**Production sign-in broke on settings, not code.** The deploy was green, but two things still stood in the way. Vercel Authentication was on for production, not just for previews, so visitors hit a Vercel login page before they ever saw the app. Then Google answered `redirect_uri_mismatch` until I added the production callback URL to the OAuth client. The first time, I added it and forgot to press Save. None of this shows up in tests, which run against a local server, and Claude couldn't see either dashboard. Test sign-in on the real URL right after the first deploy. Here's the [screenshot from the first real sign-in](https://github.com/YizhangCao/goalpilot/blob/main/docs/process/screenshots/2026-12-13-prod-signed-in-goals.png).

**Review found a bug our tests didn't.** Reviewing #68 and #69, Yikang asked a simple question: what happens if you click "Plan my week" twice? The second run added a whole second set of blocks for every goal, because the planner saw pending suggestions only as busy time, not as work that was already planned. Approved slots could be suggested again too. Every piece was correct on its own; the bug was in how they fit together. We filed [#71](https://github.com/YizhangCao/goalpilot/issues/71) and fixed it test first in [#73](https://github.com/YizhangCao/goalpilot/pull/73). My property tests on the pure planner could never have caught it, because they don't know what the service does across two calls.

**Merging is where parallel work really conflicts.** The two worktree features touched different files, but both changed `prisma/schema.prisma`, and the audit page broke against the new sign-in in a way git didn't flag. Now we run the whole suite, E2E included, every time we merge `main` into a branch.

**Put rules where the tools enforce them.** A rule I type in chat lasts one session. A rule in a hook, a skill or CI applies to every session and to both of us: no reading secrets files, no force pushes, no changing a test in the commit that makes it pass. Whenever a rule really mattered, we moved it out of chat into one of those.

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

GoalPilot is small: goals, a planner, a queue, an audit log and a coach role. What made it work wasn't a clever model. It was a few strict rules, written down where the tools enforce them: in tests, hooks, skills and CI, not just in our heads. You can try it at [goalpilot-cs-6983.vercel.app](https://goalpilot-cs-6983.vercel.app) (Settings → Demo calendar, then Plan my week), and the code is on [GitHub](https://github.com/YizhangCao/goalpilot).
