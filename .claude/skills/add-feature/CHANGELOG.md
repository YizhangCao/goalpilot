# /add-feature changelog

Each change says which friction point it fixes and the evidence for it. Line numbers refer to the v1 run on issue #4, exported to `docs/hw5/sessions/01-v1-issue-4.md` (PR #7).

The previous version is kept unchanged in `versions/v1.md`.

## v2 (2026-12-01)

Based on the first real run of v1, on issue #4. That run finished in about 4 minutes, and the user stepped in once, to approve the plan, which the skill requires. The changes below fix what slowed it down, what it did out of order, and what v1 left unclear.

| # | Change | Friction point it fixes | Evidence |
| --- | --- | --- | --- |
| 1 | New hard rule: edit files with Edit and Write only, never with Python, `sed -i` or other scripts. | The green step for criterion 2 rewrote `queue.ts` with a Python heredoc. The diff showed a whole-file replacement instead of the 10 changed lines, so the real change couldn't be reviewed in the session. | Lines 287–293: `Bash(python - <<'EOF' p='src/lib/approval/queue.ts'…)` then `Updated src\lib\approval\queue.ts +79 -73`, although git counted only `10 ++++++++--`. |
| 2 | Mutation checks: one per test that passes on the first run; made with Edit in the covering file only; restored with `git restore -- <file>`, never `git checkout .`, `git stash` or `git reset`; then `git status --short` must show only the new test file. | v1 said only "do a quick mutation check … restore the code", with no method. The run mutated with `sed -i` and restored inside the same compound command, and the harness warned it couldn't tell edits from git moving the tree. Criterion 4 needed two mutations, which v1's singular "a mutation check" didn't anticipate. | Lines 373–382: `sed -i 's/  conflict: \[\],/…/'` …, then `(a git step in this command can move the working tree, so these may be its changes, not edits)`. Lines 423–432: "That covers the 'records' test. To check the 'refused records nothing' test too, I'll mutate…". |
| 3 | Red step: test names must read correctly for every case, with no "a" or "an" in front of `%s` in `it.each`. If the test changes after its red run, run it again before committing. | The criterion 2 test names came out as "an rejected item". The fix was made after the red run, and the renamed test was committed without being run again, so the committed test wasn't the one seen failing. The same naming bug happened in the HW4 approval-queue session. | Lines 264–266: "The generated test names read 'an rejected item', so I'll fix the wording before committing". Lines 268–285: the edit, then straight to "Green:" with no new run. HW4: `docs/hw4/sessions/03-tdd.md`, where "an rejected item" was also fixed. |
| 4 | Criteria are classified as **code** or **docs-only** during exploration. A docs-only criterion gets no test in the plan and a single `docs(<scope>):` commit. The PR table has a Kind column and a "feat / docs" column. | v1 assumed every criterion is test → feat. The plan listed a test file for a docs criterion ("Test (in queue.test.ts): Docs only"), and the PR table had to put a docs commit in the `feat` column. | Line 101: `Test (in src/lib/approval/queue.test.ts): Docs only`. PR #7 table: `5 \| Docs match the code \| none (docs only) \| 83a3858 (docs) \| none`. |
| 5 | Fast loop during the cycles (`npm run test:unit` for pure logic); the full `npm test`, with the database integration tests, runs once in step 6 or when integration-layer code changes. | v1 ran the full `npm test` at every green step, including the Neon integration tests, although issue #4 was pure unit logic. Each full run takes about 26 s, compared with under 4 s for unit and UI only, and it repeated at every step. | Line 204: "All 97 tests pass, including the integration project". Line 49: "Every criterion is a unit test. No integration or E2E tests are needed." Timing: `npm test` took 26.24 s on 2026-12-01; unit and UI took 3.36 s on 2026-11-30. |
| 6 | Step 2 records the repo's default branch. Step 7 warns, in the PR body and the final output, when the PR's base isn't the default branch, because `Closes #n` won't auto-close the issue then. | The PR said "Closes #4" and the run reported "It closes the issue", but after PR #7 merged into `main`, issue #4 stayed open, because the repo's default branch is still `master`. | Lines 518–519: "I opened PR #7 for issue #4 … It closes the issue". After the merge: `gh issue view 4` → `OPEN`; `gh repo view --json defaultBranchRef` → `master`. |
| 7 | The AI disclosure's human-review line no longer assumes a separate reviewer. It names who approved the plan and who reviewed and merged the diff. | v1's template always said "Reviewer sign-off on this PR is still pending". HW5 is individual and the user merges their own PRs, so that line was wrong in PR #7. | PR #7 body: "Reviewer sign-off on this PR is still pending." User, 2026-12-01: "HW5 is an individual assignment, so I merge my own PRs from now on." |

### Unchanged

The plan-approval stop (step 3) was the only place the user stepped in (line 116: `yes`). It worked as intended and stays. The first-run-pass handling, the verification before the last commit (lines 509–514) and the output format also worked and are kept, with the clarifications above.

## v1 (2026-11-30)

The first version, added in PR #6. See `versions/v1.md`.
