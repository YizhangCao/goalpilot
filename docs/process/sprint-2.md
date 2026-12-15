# Sprint 2: Dec 5 – Dec 12, 2026

P3 is due Dec 15. Dec 13–14 are kept free for the final demo, docs and fixes.

## Goal

A working V1 that needs no paid services: a user picks the demo calendar or imports an `.ics` file, the deterministic planner proposes time blocks, the user approves or rejects them in the queue, and every read, suggestion and decision appears in the audit log. All of this runs on a production Vercel deploy, behind a full CI pipeline (lint, format, types, tests, E2E, audit, Gitleaks, CodeQL), with Claude Code hooks, sub-agents and a `/review-pr` skill in daily use.

## Constraints

- **No paid tokens or paid services.** The app never calls a model at runtime. AI PR review runs locally in Claude Code (`/review-pr`, #21) and in CI with Google Gemini on a free Google AI Studio key (the `GEMINI_API_KEY` repository secret, #39). GitHub Models was retired on July 30, 2026, and `claude-code-action` needs a paid key. CI also runs free CodeQL and Gitleaks.
- **Calendar without credentials first:** demo calendar and ICS import. Google sign-in (#32, sign-in scopes only) is in this sprint; Google Calendar (#33) comes later.
- **Staffing:** Yizhang works the whole sprint. Yikang joins near the end; his issues are prepared and left unassigned until he starts.

## Committed issues

Points use 1 / 2 / 3 / 5 / 8. All issues below are in the [Sprint 2 milestone](https://github.com/YizhangCao/goalpilot/milestone/1) and carry a `points: N` label.

### Yizhang

| #   | Issue                                                                                                                                                                       | Points | Depends on              |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ | ----------------------- |
| #17 | CI: Prettier and GitHub Actions pipeline (ESLint, Prettier check, `tsc`, unit and UI tests, integration tests on a Postgres service, Playwright E2E, `npm audit`, Gitleaks) | 5      | none                    |
| #18 | CI: CodeQL code scanning                                                                                                                                                    | 1      | none                    |
| #19 | Claude Code hooks: PreToolUse guard, PostToolUse format and lint, Stop runs tests                                                                                           | 3      | #17 (Prettier)          |
| #20 | Sub-agents: `security-reviewer` and `test-writer`                                                                                                                           | 2      | none                    |
| #21 | Skill: `/review-pr` posts a C.L.E.A.R. review with `gh`, with AI disclosure                                                                                                 | 3      | #20                     |
| #15 | Deterministic planner: suggest time blocks from free calendar slots                                                                                                         | 5      | none                    |
| #23 | Calendar source interface and demo calendar                                                                                                                                 | 3      | #22 (audit rows)        |
| #22 | Audit log: append-only `AuditEvent` service and `/audit` page                                                                                                               | 5      | none                    |
| #24 | Save planner suggestions to the approval queue                                                                                                                              | 5      | #15, #23, #22           |
| #25 | Approval queue UI: approve, reject and conflict re-check                                                                                                                    | 5      | #24                     |
| #32 | Google sign-in with Auth.js (sign-in only: `openid email profile`)                                                                                                          | 3      | none                    |
| #26 | Production deploy on merge to main                                                                                                                                          | 2      | #32                     |
| #27 | Worktree-based parallel work, documented                                                                                                                                    | 1      | two independent issues  |
| #39 | CI: AI PR review with Google Gemini                                                                                                                                         | 3      | #21 (C.L.E.A.R. format) |
| #40 | Gitleaks pre-commit hook                                                                                                                                                    | 1      | none                    |
| #41 | Auto-memory and `CLAUDE.md` evolution, documented                                                                                                                           | 1      | none                    |
| #42 | README rewrite with an architecture diagram                                                                                                                                 | 2      | #26 (production URL)    |

**Yizhang total: 50 points** (41 when planned on Dec 5; see the Dec 5 changes note below). That is well above Sprint 1's output (two small features and a skill), so the milestone burn-down is checked every day. The first to slip would be the stretch items, then #41 and #27's write-up, not the core flow (#15 → #23 → #22 → #24 → #25) or sign-in and deploy (#32 → #26).

### Yikang (joins later, unassigned)

| #   | Issue                                                                            | Points | Depends on    |
| --- | -------------------------------------------------------------------------------- | ------ | ------------- |
| #28 | ICS file import as a calendar source                                             | 5      | #23           |
| #29 | Coach access: invite, accept, revoke and view goals (enforced in the data layer) | 5      | #32 (sign-in) |
| #30 | Coach comments on goals                                                          | 3      | #29           |
| #31 | C.L.E.A.R. review of a Sprint 2 PR with `/review-pr`                             | 1      | #21           |
| #10 | Goal form shows raw zod messages for invalid progress (`good first issue`)       | 1      | none          |

**Yikang total: 15 points.** ICS import moved here from Yizhang's list on Dec 5 to balance the split.

### Stretch (unassigned, labeled `stretch`)

Accessibility issues #11 (2), #12 (2) and #13 (1). Mutation testing with Stryker on `src/lib`, #43 (2).

### Not in this sprint

Labeled `later`, no milestone: #33 Google Calendar as a calendar source (`calendar.readonly`).

### Changes on Dec 5

- **AI PR review in CI (#39).** The "AI review runs only locally" constraint is removed. CI posts a C.L.E.A.R. review with one non-agentic Gemini API call on a free AI Studio key. The plan was GitHub Models, but it was retired on July 30, 2026 (found Dec 8). `/review-pr` (#21) stays the local review.
- **Google sign-in moved into the sprint (#32), narrowed to sign-in.** `getCurrentOwnerId()` throws in production, so production can't serve goals without real identity. #32 now asks only for `openid email profile`; Google Calendar stays in #33.
- **#26 narrowed to "production deploy on merge to main"** (3 → 2 points). The per-visitor signed cookie is dropped because #32 replaces the stub. #29 now depends on #32 instead of #26.
- **New issues for the P3 rubric:** #40 Gitleaks pre-commit hook, #41 auto-memory and `CLAUDE.md` evolution, #42 README rewrite with a Mermaid diagram, and #43 Stryker (stretch).
- **#20 stays open after PR #38 merged:** its last criterion needs test-writer's first real use, at #15's red step.
- The day-by-day plan to the Dec 15 deadline is in [`p3-plan.md`](p3-plan.md).

## Definition of Done

An issue is done when all of these hold:

**Process**

- [ ] Strict TDD: each acceptance criterion has a failing test committed alone, then the implementation, then any refactor (`docs/testing.md`).
- [ ] Opened as a PR that closes the issue. Reviewed with `/review-pr` (C.L.E.A.R.), with the AI disclosure in the review, and every finding fixed or answered before merge.
- [ ] CI is green: ESLint, Prettier check, `tsc`, unit, UI and integration tests, Playwright E2E, coverage at or above 70% lines and branches.
- [ ] The Vercel preview deploy builds and the feature works there.
- [ ] After the PR merges, its Neon preview branch is deleted, so the project stays under Neon's branch limit (a full limit makes preview deploys fail).
- [ ] Docs updated where behavior changed (`PRD.md`, `architecture.md`, README).

**Security**

- [ ] `npm audit --audit-level=high` reports nothing new; Gitleaks finds no secrets; CodeQL raises no new alerts.
- [ ] Every external input is parsed with zod at the boundary: route and server-action arguments, uploaded ICS files, planner output before it is saved.
- [ ] Every data-access function is scoped to the session owner (or an active coach link), and a test shows user A can't read or change user B's data.
- [ ] Coaches have no code path to calendar, suggestions or audit data, and a test proves it.
- [ ] Every read, suggestion, decision and write appends an audit row, and the app has no path to edit or delete audit rows.
- [ ] Calendar text (event titles, ICS content) is never rendered as HTML, used in queries or URLs, or treated as instructions.
- [ ] No secrets, tokens or calendar contents in code, logs, test fixtures or screenshots; no `.env*` files committed.
- [ ] No new paid service or runtime model call; no API key except the free `GEMINI_API_KEY` CI secret (#39).

## Standups

One short entry per working day: done since the last entry, next, blockers. Entries are added on the day; none are written in advance.

| Date   | Who     | Done                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | Next                                                                                                                                                                         | Blockers                                                                                                                                                                                                               |
| ------ | ------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Dec 5  | Yizhang | Replaced the in-app LLM agent with a deterministic planner in the docs (PR #16, issue #15). Mapped P3 requirements against `main`; wrote `sprint-1.md` and this plan; created the Sprint 2 milestone, labels and issues #17–#33. Merged PR #38 (security-reviewer and test-writer sub-agents; #20 stays open until #15's red step). Created #39–#43; moved #32 into Sprint 2 (sign-in only) and narrowed #26 to production deploy on merge; wrote `p3-plan.md`.                                                                                                             | #19 Claude Code hooks (item 2).                                                                                                                                              | No model API tokens, so all AI review runs locally (#21). Resolved later on Dec 5: #39 runs AI review in CI on free GitHub Models.                                                                                     |
| Dec 6  | Yizhang | #19 Claude Code hooks, PR #45: PreToolUse guard (`.env*` and force push, Bash and PowerShell), PostToolUse `eslint --fix` + Prettier, Stop runs unit tests and blocks the first stop while they fail; strict TDD with test-writer, real hook excerpts in `docs/process/sessions/`. Security review: fixed a Gitleaks canary in the #17 transcript before pushing; 5 low findings drafted as a follow-up issue. Renamed the #17 transcript to Dec 5.                                                                                                                         | #21 `/review-pr` skill (item 3), then review PR #45 with it in a fresh session.                                                                                              | None. PR #45 stays open until the `/review-pr` review.                                                                                                                                                                 |
| Dec 6¹ | Yikang  | HW5 on GoalPilot: Playwright MCP set up on macOS; `/prove-feature` skill v1, then v2 after two runs on #10. #10 (PR #47): plain-language messages for invalid progress and every goal field error, test-first, with a browser regression test. #11 (PR #48): keyboard focus returns to the right control after Edit, Save, Cancel and Delete in the goal list, test-first; `/prove-feature` v2 runs before and after the fix. HW5 retrospective as a two-page Quarto PDF.                                                                                                   | Partner review of PRs #47 and #48, then merge. Then #31: review a Sprint 2 PR with `/review-pr`.                                                                             | None. #28 waits on #23 and #29 on #32, so reviews come first.                                                                                                                                                          |
| Dec 7  | Yizhang | #21 /review-pr skill, PR open; reviews of #45/#47/#48 next                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | Fresh session: `/review-pr` on #45, #47 and #48 from this branch; link the reviews in #49 (criterion 6); v2 of the skill if the reviews show friction. Then #39 (item 4).    | None. The local test database credentials had gone stale (P1000) and were updated by Yizhang.                                                                                                                          |
| Dec 8  | Yizhang | #21 /review-pr: posted reviews of #45, #47 and #48 with v1 (Dec 7), then built v2 from that first run: 18 items in six test-first cycles, v1 kept in `versions/v1.md`, `CHANGELOG.md` added. Six security-review rounds fixed test-first; three low findings moved to #50. PR #49 body now links the three reviews (criterion 6).                                                                                                                                                                                                                                           | Partner review of #49 with `/review-pr 49`, then merge. Fix the two #45 review items (dotenv test row, `git add -f`) and merge #45. Then #39 (item 4).                       | None. #49 waits on Yikang's review.                                                                                                                                                                                    |
| Dec 9  | Yizhang | Merged PR #45 (#19 hooks) after fixing its review findings test-first; the rest went to #46. #39: GitHub Models was retired on July 30, 2026, so the issue was rewritten for Google Gemini on a free AI Studio key; PR #52 opened, and its first CI run posted a Gemini C.L.E.A.R. review. Answered Yikang's four review points on #49.                                                                                                                                                                                                                                     | Merge #49 once Yikang approves; partner review of #52 with `/review-pr 52`. Then #27 worktrees for #15 and #22 (items 5–7).                                                  | Neon preview branches from the Vercel integration filled the branch limit, and the test branch was deleted in a cleanup. Moved the test database to its own Neon database; local integration tests pass again.         |
| Dec 9  | Yikang  | Added the disclosure section to PRs #47 and #48 at Yizhang's request; both merged. Reviewed PR #49 (`/review-pr` skill) and posted the review: 0 blocking, 4 non-blocking.                                                                                                                                                                                                                                                                                                                                                                                                  | Check Yizhang's replies on the #49 review, then pick up the next Sprint 2 issue.                                                                                             | None.                                                                                                                                                                                                                  |
| Dec 10 | Yizhang | #27: built #15 and #22 in parallel in two worktrees, one Claude Code session each. #15 deterministic planner (PR #53, 29 commits, fast-check properties, first red step by test-writer) and #22 audit log (PR #54, 12 commits); both ran security-reviewer before pushing and fixed its findings test-first. Closed #20. Review follow-ups posted on #23, #24 and #32, the rest in #55. #23 calendar source: criteria 1, 2, 3 and 5 done locally; the E2E works around a `next dev` reload loop, filed as #56. Merged #49 after Yikang's approval.                          | Partner reviews of #52, #53 and #54 with `/review-pr`, then merge them. #23 criterion 4 once #54 is in, then its PR. #27 write-up; remove the worktrees. Then #24 (item 10). | #23 criterion 4 needs #54's audit service. #24 needs #53 and #54 on `main`.                                                                                                                                            |
| Dec 11 | Yizhang | #26 production deploy, PR #61 (9 commits, test-first): `vercel-build` runs `prisma migrate deploy` only on production builds of commits on `main`, so preview builds never migrate; static CSP and security headers in `next.config.ts`, with unit and E2E tests. security-reviewer found no high or medium issues; two lows fixed test-first, one (Google avatars in `img-src`) left for #60. All 12 checks green, including the Vercel preview; Vercel's production branch confirmed as `main`. #42 README rewrite: scaffold text replaced, Mermaid architecture diagram. | Finish #42 (free-services section, link check) and open its PR as a draft. Then the Sprint 2 retrospective and the Sprint 3 plan.                                            | #26 criterion 5 (production URL, deploy evidence) waits for #60. Local integration tests fail on `Goal_ownerId_fkey` because the local test database has #60's `add_auth` migration; CI's fresh database is the check. |
| Dec 12 | Yizhang | #42: free-services section; link check passed (17 links, 0 failed) after removing the link to `.env.example`, which isn't tracked. PR #62 opened as a draft; the Mermaid diagram renders on GitHub. Dec 11–12 screenshots added to PR #57. Wrote this retrospective and the Sprint 3 plan (`sprint-3.md`).                                                                                                                                                                                                                                                                  | Sprint 3: #23 criterion 4 and #24 stacked on the unmerged #54 and #53 branches, then #25, then #26 criterion 5 after #60.                                                    | Nine PRs wait on partner review (#52, #53, #54, #57, #58, #59, #60, #61, #62). #23 criterion 4, #24, #25 and #26 criterion 5 wait on merges.                                                                           |
| Dec 12 | Yikang  | Approved #49 after Yizhang's fixes (late Dec 9) and closed #31 with the review links. Merged main into #51 and kept both Dec 9 rows.                                                                                                                                                                                                                                                                                                                                                                                                                                        | `/review-pr` on #53, #54, #60, #58, #59 and #52. Then #29 once #60 merges, then #30.                                                                                         | #29 and #30 wait on #60 (#32); #28 waits on #23.                                                                                                                                                                       |

¹ Written on Dec 15 from commit and PR history.

## Retrospective

Written on Dec 12, from the Sprint 2 milestone and its `points: N` labels.

### Planned vs done

| Who     | Planned | Merged or closed             | In an open PR, waiting on review                 | Not started or partial     |
| ------- | ------- | ---------------------------- | ------------------------------------------------ | -------------------------- |
| Yizhang | 50      | 14 (#17, #18, #19, #20, #21) | 23 (#15, #22, #26, #27, #32, #39, #40, #41, #42) | 13 (#23 partial, #24, #25) |
| Yikang  | 15      | 2 (#10, #31)                 | 0                                                | 13 (#28, #29, #30)         |
| Stretch | —       | 2 (#11, Yikang, PR #48)      | 0                                                | 5 (#12, #13, #43)          |

- **Closed:** 18 of 65 committed points (14 + 2 + 2 stretch).
- **Code complete:** another 23 points are done and waiting in open PRs.
- **Two PRs leave one criterion open:** #26 (PR #61) and #42 (PR #62) each still need the production URL, which comes after #60 merges.
- **Yikang's late start was planned:** he joined near the end of the sprint, as the Staffing constraint said he would.

### What went well

- **CI and tooling came first.** The pipeline, CodeQL, hooks, both sub-agents and `/review-pr` were in place by Dec 10, and every later PR ran under them.
- **Strict TDD held on every feature PR.** security-reviewer ran before each push, and its findings were fixed test-first (#45, #49, #53, #54, #61).
- **Worktrees allowed parallel work.** #15 and #22 were built at the same time on Dec 10, one Claude Code session per worktree (#27).
- **Yikang's first PRs went through the full flow.** His PRs #47 and #48 and his review of #49 (#31) all used `/review-pr` and C.L.E.A.R.
- **The free-services rule held.** There are no paid keys, and the app calls no model at runtime.

### What didn't go well

- **Merges fell behind.** Nine PRs wait on partner review, and the core flow behind them (#23 criterion 4, #24, #25) can't land on `main` yet. With one reviewer arriving late, reviews bunched up at the end of the sprint.
- **Yizhang's plan was too big.** It was 50 points, well above Sprint 1's output of two small features and a skill. The core flow (#24, #25) is what slipped.
- **Neon branch limit.** Preview branches from the Vercel integration filled Neon's branch limit, and the test branch was deleted in a cleanup (Dec 9). The test database moved to its own Neon database, and the Definition of Done now says to delete a PR's preview branch after it merges.
- **GitHub Models retirement.** It was retired on July 30, 2026, and we found out only while building #39, which was rewritten for Google Gemini on a free AI Studio key.
- **Gitleaks missed the first canary.** In #40 (PR #58), the first canary was not flagged: Gitleaks' `generic-api-key` rule skips values containing stopwords, and the canary contained `FAKE_TEST_ONLY`. The miss was caught because we checked that the canary fired, and the commit was undone before any push.
- **Stale local test database.** The local test database still had #60's `add_auth` migration after we left that branch, so `main`'s integration tests failed locally on `Goal_ownerId_fkey`. CI's fresh database was the check for #61 and #62.
- **`.env.example` was never added.** `CLAUDE.md` and #42 point to it, but it was never tracked, so the README lists variable names in its own table.

### What we change in Sprint 3

- **Review and merge before new work.** Yikang reviews in a fixed order on Dec 14. Yizhang stacks dependent work on the unmerged branches instead of waiting for them.
- **Plan small.** Commit only the core flow and the P3 deliverables.
- **Check external services first.** Before planning around a service, confirm it still exists and check its free-tier limits.
- **Prove each security check fires.** Use canaries whose values the tool really flags, and record a probe for each check.
- **Track migration state across branches.** When a branch adds a migration, note that the local test database needs a reset (by the user) before running another branch's integration tests. CI's fresh database stays the check.
- **Add `.env.example`.** The user adds it, with names only.
