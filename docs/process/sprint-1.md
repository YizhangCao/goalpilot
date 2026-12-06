# Sprint 1: Nov 23 – Dec 4, 2026

Reconstructed on Dec 5 from git history, GitHub issues and PR comments. No sprint plan, board or standup notes were kept during this sprint, so this document only states what the record shows. Dates are local time (PST), as `git log` shows them.

## Before the sprint (Nov 20–22, HW4)

Not part of Sprint 1, but it sets the baseline:

- Scaffold, PRD, `CLAUDE.md`, permissions (`.claude/settings.json`) and the goals CRUD plan (Nov 20–21).
- Goals CRUD with strict TDD: zod schemas, owner-scoped service, API routes, the `/goals` page, a Playwright E2E test (PR #1).
- The approval-queue state machine with TDD (PR #2) and the HW4 session log (PR #3).
- Yikang reviewed PRs #1–#3 in PR comments and merged them on Nov 22. He couldn't be added as a formal reviewer until he accepted the collaborator invitation.

## Planned

There was no written sprint plan. Issues #4 and #5 were created on Dec 1 and closed the same day, so they record the work but weren't planned ahead. The goal, inferred from what was done: build and refine a TDD skill (`/add-feature`) for the HW5 assignment, use it on two V1 features, and add the Playwright MCP server. No story points were assigned.

## Shipped

All work landed on two days: 1 commit on Nov 30 and 31 commits on Dec 1. Nothing was committed from Dec 2 to Dec 4.

| Date           | PR            | What                                                                                                                | Evidence                                                |
| -------------- | ------------- | ------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------- |
| Nov 30 → Dec 1 | #6            | `/add-feature` skill v1                                                                                             | `.claude/skills/add-feature/`                           |
| Dec 1          | #7 (issue #4) | Approval queue: flag a suggestion whose slot is no longer free (`overlapsBusy`, `markConflict`)                     | 3 test → feat pairs, 2 test-only commits, 1 docs commit |
| Dec 1          | #8            | `/add-feature` skill v2, revised after the issue #4 run                                                             | `versions/v1.md`, `CHANGELOG.md`                        |
| Dec 1          | #9 (issue #5) | Validate the suggestion output (zod schema, own-goal and target-date checks, instruction-like text treated as data) | 6 test → feat pairs, 2 test-only commits                |
| Dec 1          | #14           | Playwright MCP server, a browser walkthrough of `/goals`, session exports                                           | `docs/hw5/`                                             |
| Dec 1          | none          | Issues filed from the MCP walkthrough: bug #10, accessibility #11–#13                                               | GitHub issues                                           |

Not done: no CI, no deploy beyond Vercel preview builds, no persistence for suggestions, no audit log, no calendar input of any kind.

## Reviews

PRs #6–#14 were opened and merged by Yizhang without a review, most within minutes. The only review activity in or near the sprint is Yikang's comments on PRs #1–#3 (Nov 22).

## Standups

None were held or recorded during this sprint.

## Retrospective

Written on Dec 5 by Yizhang, from the record above.

**What went well**

- The TDD history is clean and easy to audit: every behavior has its own `test(...)` commit before its `feat(...)` commit. The test-only commits are behaviors that already passed (for example "unknown fields are dropped").
- The skill improved through use: v2 fixed problems seen in the issue #4 run, and the issue #5 run went smoothly with it.
- The MCP walkthrough found four real defects (#10–#13) that the scripted E2E test passes over.

**What didn't**

- Work came in one burst (Dec 1) instead of steadily across the sprint, and there was no plan to measure progress against.
- No reviews after PR #3. Merging your own PR in minutes isn't review.
- No CI, so lint, tests and build ran only when someone remembered to run them.
- The design assumed the Claude Agent SDK. We learned late that we have no model API tokens, which forced the Dec 5 change to a deterministic planner (PR #16, issue #15).
- Yikang wasn't involved after Nov 22.

**Actions for Sprint 2**

1. Plan with a "Sprint 2" milestone and story points, and track the milestone daily.
2. Set up CI first (lint, format, types, tests, E2E, audit, secret and code scanning), so every later PR is checked.
3. Review every feature PR with `/review-pr` (C.L.E.A.R., with AI disclosure) before merging. Don't self-merge in minutes.
4. Write a short standup entry in `sprint-2.md` on each working day.
5. Use only free tools: no paid tokens or API keys.
6. Prepare issues for Yikang so he can start as soon as he joins.
