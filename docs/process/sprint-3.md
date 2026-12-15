# Sprint 3: Dec 12 – Dec 15, 2026

P3 is due **Dec 15, 11:59 pm**. Dec 15 is kept for buffer and the final deliverables.

## Goal

Land Sprint 2's finished work on `main` and complete the core V1 flow on the production deploy:

- the nine open PRs are reviewed and merged;
- planner suggestions are saved to the approval queue (#24);
- the user approves or rejects them in the queue UI (#25);
- every read, suggestion and decision appears in the audit log;
- the README links the production URL (#26, #42).

## Constraints

- **No paid tokens or API keys.** This is unchanged from Sprint 2, and the app never calls a model at runtime.
- **Merge order matters.** Nine PRs wait on partner review, and later work depends on them. Dependent branches are stacked on the unmerged branches, then `main` is merged in after each base merges. No force pushes and no rewritten history.
- **Merges use merge commits**, after a `/review-pr` review by the partner.
- **Staffing:** Yizhang works Dec 12–13. Yikang works Dec 14 on reviews and merges. Dec 15 is shared.

## Committed issues

Points are each issue's full points from its `points: N` label; for an issue carried over part-done, only the open criteria remain.

### Yizhang (Dec 12–13)

| #   | Issue                                                 | Points | What's left                                                              | Depends on                  |
| --- | ----------------------------------------------------- | ------ | ------------------------------------------------------------------------ | --------------------------- |
| #23 | Calendar source interface and demo calendar           | 3      | Criterion 4 (audit rows for calendar reads), stacked on #54's branch     | #54 (audit service)         |
| #24 | Save planner suggestions to the approval queue        | 5      | All, stacked on #53 + #23                                                | #53, #23, #54               |
| #25 | Approval queue UI: approve, reject and conflict check | 5      | All                                                                      | #24                         |
| #26 | Production deploy on merge to main                    | 2      | Criterion 5: README production URL and evidence of a deploy from a merge | #60 merged, then #61 merged |
| #42 | README rewrite with an architecture diagram           | 2      | Merge `main` in after #60 and #61, keep their sections, link the URL     | #60, #61, #26 criterion 5   |

Not an issue: `.env.example` with variable names only, added by the user. Agents don't touch `.env*` files.

**Yizhang total: 17 points carried from Sprint 2.**

### Yikang (Dec 14)

Partner reviews with `/review-pr`, in this order, each merged with a merge commit once its findings are fixed or answered:

1. #53 deterministic planner (#15)
2. #54 audit log (#22)
3. #60 Google sign-in (#32)
4. #61 production deploy (#26)
5. #58 Gitleaks pre-commit hook (#40)
6. #59 auto-memory and `CLAUDE.md` evolution (#41)
7. #52 AI PR review with Gemini (#39)
8. #62 README rewrite (#42)
9. #57 worktrees write-up (#27)

Then his own PR #51 (Dec 9 standup) is reviewed and merged. His code PR is #13, "Goal Edit/Delete buttons have identical accessible names" (1 point, no dependencies).

**Yikang total: 1 point**, plus the nine reviews.

### Dec 15 (both)

Buffer for review fixes and merges, a rubric audit against the P3 requirements, the blog post and the video.

### Stretch

#43 Stryker on `src/lib` (2) and #12 accessibility (2).

### Not in this sprint

Scope cut: #28 ICS file import, #29 coach access and #30 coach comments move out of the sprint to `later`, joining #33 Google Calendar.

Update: #29 and #30 moved back into the sprint on Dec 13 (PRs #63 and #67), and #28 is in review as PR #70. #33 Google Calendar stays in `later`.

## GitHub changes (approved Dec 12)

The Sprint 2 milestone stays open.

- Create a "Sprint 3" milestone (due Dec 15) and move #23, #24, #25, #26, #42 and #13 into it.
- Remove #28, #29 and #30 from the Sprint 2 milestone and label them `later`.

## Definition of Done

Same as [Sprint 2's Definition of Done](sprint-2.md#definition-of-done).

## Standups

One short entry per working day: done since the last entry, next, blockers. Entries are added on the day; none are written in advance.

| Date   | Who     | Done                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | Next                                                                                                                                                                                                                                                     | Blockers                                                                                                                                         |
| ------ | ------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| Dec 13 | Yizhang | Answered Yikang's reviews of #53, #54 and #60 (fixes test-first, the rest tracked in #55) and merged #51, #60, #53, #54, #58, #52, #65 and #59. #23: criterion 4 (every calendar read writes a `read` audit row) and two security-review fixes; PR #64, stacked on #54 and retargeted to `main` after #54 merged; review round 1 fixed (architecture doc, empty ranges clipped), ESLint guard filed as #66. #26, PR #61 review round 1: a production build not from `main` now fails, the CSP E2E signs in, `.env.example` added; production migrations checked in the Neon console (`add_auth` already applied). #24: PR #68, stacked on #64, all 7 criteria test-first, security review with no high or medium findings. Partner review of Yikang's #65 with `/review-pr`. Moved #29 and #30 back into Sprint 3 (Yikang's PRs #63 and #67).                                                                                                                                                                                                                                    | #25 approval queue UI and the full-flow E2E, stacked on #24. After #61 merges: #26 criteria 5 and 6 (production URL, real Google sign-in) and #62's Deploy section. Review #63 and #67 when they leave draft.                                            | #61 and #64 wait on Yikang's second review; #68 and #25 wait on #64. Vercel previews fail when merged PRs' Neon preview branches aren't deleted. |
| Dec 13 | Yikang  | Partner reviews with `/review-pr`: comments on #53 and #54; changes requested, then approved, on #60, #61 and #64; approved #58, #59, #52, #68 and #69. All ten are merged. #13: PR #65 names the Edit/Delete buttons after their goal, test-first, merged. #29 (PR #63): coach invite, accept and revoke, and a read-only goal view for active coaches, enforced in the data layer; all criteria test-first; merged `main` after #68 (schema conflict; migrations replay with no drift); out of draft. #30 (PR #67): coaches comment on goals and users see the comments, refused without an active link; all criteria test-first; synced with #63, test updated for #65's button names; out of draft. #28 (PR #70): ICS import with node-ical (decision in `CLAUDE.md`): upload on `/settings` up to 1 MB, only start and end times stored, recurring events expanded 31 days ahead, a `read` audit row per import, no planning from stale data past the imported range; 4 E2E tests. The issue's HTML-rejection clause is dropped (reason in the PR). Out of draft, CI green. | Dec 14: answer Yizhang's reviews of #63, #67 and #70 and merge them; retarget #67 to `main` after #63 merges. Review #62 and #57 when they leave draft.                                                                                                  | #63, #67 and #70 wait on Yizhang's review; #67 also waits on #63.                                                                                |
| Dec 14 | Yizhang | Rubric audit (`docs/process/rubric-audit.md`, tracker item 17). Merged #61, #64, #68 and #69 after Yikang's approvals, retargeting each stacked PR to `main` first, so the core V1 flow is on `main`. Production is live and public: turned off Vercel Authentication for production, added the production callback URL to the Google OAuth client, and signed in with Google on production (screenshot in `screenshots/`). Filed #71 from Yikang's #68/#69 reviews and fixed it test-first in PR #73 (a second plan run no longer duplicates blocks, approved slots count as taken). Partner reviews with `/review-pr`: #63 request changes (behavioral tests that a coach can't reach the queue, audit or calendar), #67 approved, #70 request changes (cap on events per ICS file, zod at the upload boundary); non-blocking findings collected in #72.                                                                                                                                                                                                                       | #62's Deploy section with the production URL. Blog post draft. Video script and recording (Yizhang). Sprint 3 retrospective on Dec 15. Merge #73, #63, #67 and #70 once their reviews clear.                                                             | #73 waits on Yikang's review; #63 and #70 wait on his fixes; #67 waits on #63.                                                                   |
| Dec 14 | Yikang  | Answered Yizhang's reviews. #29 (PR #63): a behavioral test that an active coach gets nothing from the queue, the audit log or the calendar setting and can't approve or reject the user's suggestions (test-only, since the services already scope by owner; checked that it turns red when each `ownerId` scope is dropped). #28 (PR #70), review round 1, test-first: at most 5000 events per file, checked before anything is expanded; a 2-second parse budget checked between events; the parser's ranges checked with zod before saving and the upload field with `z.instanceof(File)`; `security.md` A04 updated. #28's criterion 4 amended as agreed, and #70's lockfile note corrected. Partner reviews with `/review-pr`: approved #73 and #57.                                                                                                                                                                                                                                                                                                                       | Dec 15: review #62; my section of the blog post (#74); my reflection; merge `main` into #70 if #73 merges first; help with the Sprint 3 retrospective.                                                                                                   | #63 and #70 wait on Yizhang's re-review; #67 waits on #63.                                                                                       |
| Dec 15 | Yikang  | Partner review of #62 with `/review-pr` (approved). Merged #73 and #62. Merged `main` into #63 and #70 (#70's conflicts with #73 in `planWeek` and `architecture.md` resolved, keeping both changes) and updated their READMEs: coach access in #63, the `.ics` upload and the diagram label in #70; lint, typecheck, tests and build pass locally. My section of the blog post, pushed to #74: coach access in the data layer, the uploaded calendar as untrusted input, and what reviewing taught me. Draft of my individual reflection.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | Answer Yizhang's re-reviews of #63 and #70. After #63 merges, resolve #67's conflict with it (one test file) and merge #67, then sync #70 with `main` (the README in-progress line). Finish the reflection, and the Sprint 3 retrospective with Yizhang. | #63 and #70 wait on Yizhang's re-review; #67 waits on #63.                                                                                       |
| Dec 15 | Yizhang | Round 2 review of #63 with `/review-pr`: the blocking finding is fixed with a behavioral test, approved and merged; retargeted #67 to `main`. Round 2 review of #70 started. On this PR: Cleanup table updated (the `goalpilot-32` folder is now removed) and the Sprint 3 scope note for #28–#30 from Yikang's review. Drafts on PR #74: blog post (Yikang wrote his section), video script and my reflection.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | Finish #70's review; merge #67 and #70 after Yikang syncs them with `main`, then #74. Record the video, publish the blog on dev.to, reflections, Sprint 3 retrospective, Showcase form.                                                                  | #67 and #70 conflict with `main` after #63 merged (a test file and a README line); Yikang resolves them.                                         |

## Retrospective (Dec 15)

Written on Dec 15, from the Sprint 3 milestone, its `points: N` labels, the standups above and the PR history. Work still open at the time of writing is marked pending.

**Sprint goal: met.** The nine Sprint 2 PRs are merged, and the core V1 flow (#23, #24, #25) is on `main` and in production: sign in with Google, choose the demo calendar, create a goal, plan the week, approve or reject in the queue, and see every read, suggestion and decision in the audit log. The README links the production URL (#26, #42, both closed).

### Planned vs done

| Who            | Planned | Merged or closed                         | Pending at writing time                                                                                                | Not started  |
| -------------- | ------- | ---------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- | ------------ |
| Yizhang        | 17      | 17 (#23, #24, #25, #26, #42)             | 0                                                                                                                      | 0            |
| Yikang         | 1       | 1 (#13, PR #65)                          | 0                                                                                                                      | 0            |
| Yizhang, added | —       | 3 (#71 via PR #73, 2; #27 via PR #57, 1) | 0                                                                                                                      | 0            |
| Yikang, added  | —       | 5 (#29 via PR #63)                       | 8: #30 (3, PR #67, approved, conflict with `main` being fixed) and #28 (5, PR #70, approved, sync with `main` pending) | 0            |
| Stretch        | —       | 0                                        | 0                                                                                                                      | 4 (#43, #12) |

- **Closed:** all 18 planned points, plus 8 added during the sprint (Yizhang 3, Yikang 5). Another 8 of Yikang's points are approved and waiting on his conflict fixes.
- **Added mid-sprint:** #29 and #30 moved back in on Dec 13, and #28 was built in the same days (not in the milestone). #71 came out of Yikang's reviews of #68 and #69. #27 was carried from Sprint 2 and closed when PR #57 merged.
- **Partner reviews (Yikang), with `/review-pr`:** the Sprint 2 PRs #52, #53, #54, #58, #59, #60 and #61; then #64, #68, #69, #73, #62 and #57. His reviews of #68 and #69 found the duplicate-blocks bug (#71).
- **Partner reviews (Yizhang), with `/review-pr`:** #65, #63 (two rounds), #67 and #70 (two rounds).
- **Pending:** #67 and #70 are approved but conflict with `main` after #63 merged (a test file and a README line); Yikang is resolving them. PR #74 (blog draft, video script, reflections), the video recording, publishing the blog on dev.to and the Showcase form are also still open.

### What went well

- **Reviews found real bugs.** Yikang's reviews of #68 and #69 found that a second "Plan my week" duplicated every goal's blocks and that approved slots could be suggested again (#71). Every unit test passed; the bug was between parts. It was fixed test-first in PR #73 before the video.
- **Two review rounds, each closed by tests.** #63's round 1 asked for behavioral proof that a coach can't reach the queue, audit log or calendar setting, and #70's asked for a total bound on ICS expansion and zod at the upload boundary. Both came back test-first, and round 2 approved them (Dec 15).
- **Stacked PRs kept work moving.** #64, #68 and #69 were built on unmerged branches, and each was retargeted to `main` before its base branch was deleted, so the core flow landed in order on Dec 14.
- **Production went live with real sign-in.** The deploy runs `prisma migrate deploy` on merges to `main`, the security headers are checked on production, and a real Google sign-in works there (screenshot in `screenshots/`).
- **Both partners reviewed.** Every feature PR merged this sprint had a `/review-pr` C.L.E.A.R. review from the other partner, and Yikang reviewed the docs PRs #57 and #62 too.

### What didn't go well

- **A stacked PR closed on us.** Deleting #54's branch after it merged closed #64, which was stacked on it (Dec 13). We re-pushed the branch, reopened #64 and pointed it at `main`. Since then every stacked PR is retargeted to `main` before its base branch is deleted (#68, #69).
- **Production sign-in needed two dashboard fixes.** Vercel Authentication kept the production URL behind Vercel's own login, and Google rejected the sign-in with `redirect_uri_mismatch` until the production callback URL was added and saved on the OAuth client. Neither was visible to an agent; both took a person checking the dashboards.
- **Scope came back in.** #28, #29 and #30 were cut on Dec 12 and moved back on Dec 13. That made the last two days a queue of review rounds and merge conflicts (#67, #70) on top of the deliverables.
- **Merge order slipped once.** #62 merged before #57, so #26 closed while its screenshot was still only on #57's branch. No harm in the end (#57 merged the same day), but the plan said the opposite order.
- **Deliverables were left to the last day.** The blog, video and reflections were drafted on Dec 14 and are being finished on Dec 15, the due date.

### What we'd change next time

- **Deploy and sign in on production in the first week**, so dashboard settings surface early instead of on the last weekend.
- **Freeze scope once it's cut**, or move it back with a written plan for when its reviews happen.
- **Keep fewer PRs stacked at once**, and write the retarget step into the merge checklist.
- **Test the whole flow twice early** ("plan twice, approve, plan again"), since the bugs between parts were the ones unit tests missed.
- **Start the blog and video in the first half of the last sprint.**
