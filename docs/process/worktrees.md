# Parallel work with git worktrees (#27)

On Dec 9 we built two Sprint 2 issues at the same time, each in its own `git worktree`, branch and Claude Code session:

| Worktree               | Issue                                   | Branch                                                 | PR  |
| ---------------------- | --------------------------------------- | ------------------------------------------------------ | --- |
| `D:\code\goalpilot-15` | #15 deterministic planner               | `feature/15-deterministic-planner-suggest-time-blocks` | #53 |
| `D:\code\goalpilot-22` | #22 audit log: append-only `AuditEvent` | `feature/22-audit-log-append-only-auditevent`          | #54 |

The main checkout (`D:\code\goalpilot`) stayed on another branch (`feature/21-…`, PR #49) and was used only for coordination.

## Commands

Setup, from the main checkout (Git Bash):

```bash
git fetch origin
git worktree add --detach ../goalpilot-15 origin/main
git worktree add --detach ../goalpilot-22 origin/main
```

Then, in each new folder:

1. Copy `.env.local` and `.env.test.local` from the main checkout by hand. They are gitignored, so a new worktree doesn't have them, and the agent never reads or copies `.env*` files.
2. `npm ci`. `node_modules` is per folder. Its `postinstall` (`prisma generate`) fails until the env files exist; after copying them, run `npx prisma generate` once.
3. Start Claude Code **inside the worktree**: `cd /d/code/goalpilot-15 && claude`. The session's start folder decides which hooks, `$CLAUDE_PROJECT_DIR`, sub-agent guards and memory folder it uses.
4. `/add-feature 15` (or `22`). The skill creates the branch from the current detached HEAD with `git switch -c`.

`git worktree list` while both sessions ran (screenshots: [worktree list](screenshots/2026-12-09-worktree-list.png), [both sessions side by side](screenshots/2026-12-09-worktrees-parallel.png)):

```
D:/code/goalpilot     70f17a7 [feature/21-skill-review-pr-posts-clear-review]
D:/code/goalpilot-15  cfaab01 (detached HEAD)
D:/code/goalpilot-22  cfaab01 (detached HEAD)
```

and after both branches were pushed:

```
D:/code/goalpilot     c61b8bc [main]
D:/code/goalpilot-15  e48692b [feature/15-deterministic-planner-suggest-time-blocks]
D:/code/goalpilot-22  acf3009 [feature/22-audit-log-append-only-auditevent]
```

Removal, once both PRs are merged:

```bash
git worktree remove ../goalpilot-15
git worktree remove ../goalpilot-22
git worktree prune
```

`git worktree remove` refuses a worktree with uncommitted changes, which is the check we want. The branches stay in the repository; removing a worktree only deletes its folder.

## Why #15 and #22 were paired

Neither needs the other's code, and they touch different files:

- **#15** changes only `src/lib/planner/` (new), `package.json` and `package-lock.json` (fast-check, dev dependency) and the Decision 5 section of `docs/architecture.md`.
- **#22** changes only `prisma/` (new `AuditEvent` model and migration), `src/server/services/audit.ts`, `src/lib/schemas/audit.ts`, `src/components/audit-list.tsx`, the `/audit` page, an E2E helper and their tests.

Each session's prompt listed the other's files as off limits. The planner is a pure function with no I/O, so it needs no audit rows yet; the planner service that will write them is #24, which comes after both.

## How the work went

Both sessions started within two minutes of each other and ran on their own.

```
* e48692b docs(architecture): describe the planner's input checks
* b56b377 fix(planner): reject settings and goals out of range
  …  (27 more #15 commits, test before feat in each cycle)
* 8b77294 test(planner): no block overlaps busy intervals, pending suggestions or other blocks
| * acf3009 fix(audit): re-check stored summaries before rendering them
| * c2b6b45 test(audit): re-check stored summaries before rendering them
|   …  (9 more #22 commits)
| * 78b5c62 test(audit): AuditEvent model with owner, type, summary and createdAt
|/
* cfaab01 Merge pull request #48 from YizhangCao/yikang/11-goal-list-loses-keyboard-focus
```

- #15: 29 commits, 11 criteria. The first red step was written by the `test-writer` sub-agent (8b77294). `security-reviewer` found 4 low issues, all fixed test-first before the push.
- #22: 12 commits, 5 criteria. `security-reviewer` found 3 low and 2 info; the in-scope one was fixed test-first, the rest went to #55.
- Both PRs were green on the first CI run, apart from a Vercel preview deploy for #54 that failed because the Neon branch limit was full (see below).

## Shared resources, and how we kept them apart

A worktree shares the repository, not the machine. These are shared between all worktrees, and each caused or nearly caused a problem:

- **The test database.** Both worktrees' `.env.test.local` point at the same Neon test database, and the integration setup runs `prisma migrate deploy` on it. We let only the #22 session run integration and E2E tests; #15 ran unit tests, lint, typecheck and build locally and left the rest to CI.
- **The E2E port.** `playwright.config.ts` uses a fixed port (3100), so two worktrees can't run Playwright at once. Same answer: only #22 ran E2E.
- **`git stash`.** The stash is per repository, not per worktree. A `git stash` in one session could be popped by the other, so both sessions used `git restore -- <file>` for mutation checks, and #15 set uncommitted code aside by copying it to its scratchpad.
- **Migrations.** Both branches start from the same last migration. Only #22 added one; its folder name (`20261209000000_add_audit_event`) sets the apply order. #23, started later in the main checkout, generated its migration after that timestamp on purpose.
- **Neon preview branches.** The Vercel–Neon integration creates a database branch per PR. Two new PRs at once filled the free branch limit, and #54's preview deploy failed until we deleted the preview branches of merged PRs and redeployed.

Not shared, so each worktree needed its own: `node_modules`, the generated Prisma client (`src/generated/prisma`, so a schema change in one worktree is invisible in the other until `npx prisma generate` runs there), `.next/`, and the gitignored env files.

## Integration

Both branches came back to `main` through ordinary PRs, each reviewed by Yikang with `/review-pr` and merged with a merge commit. Screenshots: [#53's body](screenshots/2026-12-09-pr53-body.png), [#53's checks](screenshots/2026-12-09-pr53-checks-green.png), [#54's body](screenshots/2026-12-09-pr54-body.png), [#54's checks](screenshots/2026-12-09-pr54-checks-green.png).

After #49 merged on Dec 10, a test merge of each branch into the new `main` (`git merge-tree --write-tree origin/main origin/<branch>`) was clean for both. The pair never conflicted with each other. The conflict came from a third PR that merged first.

The merges on Dec 12 (Pacific time), in order:

| Time  | PR  | What happened                                                                                                                                                                                                                  |
| ----- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 21:35 | #60 | Google sign-in (#32) merged. It added the Auth.js tables (`User`, `Account`, `Session`, `VerificationToken`) to `prisma/schema.prisma`, right after `Goal`, and replaced the `getCurrentOwnerId()` stub with the real session. |
| 21:36 | #53 | The planner merged cleanly with no update from `main`. It touches only `src/lib/planner/`, the lockfile and the Decision 5 section of `docs/architecture.md`, none of which #60 changed (`bb4ead6`).                           |
| 21:46 | #54 | `origin/main` merged into the audit-log branch (`2d7a9ba`). One textual conflict, below.                                                                                                                                       |
| 22:26 | #54 | After three follow-up commits and a green CI, the audit log merged (`36d4907`).                                                                                                                                                |

**The textual conflict: `prisma/schema.prisma`.** #22 had added `AuditEventType` and `AuditEvent` after `Goal`, the same place #60 added the Auth.js tables. We kept both sides: `main`'s Auth.js tables first, then the audit models. The `AuditEvent.ownerId` comment now points to #55, where its relation to `User` is tracked, instead of "until Auth.js lands". No migration was edited. #22's `20261209000000_add_audit_event` sorts before #60's `20261210100000_add_auth`. The two touch different tables, and `prisma migrate deploy` applies a pending migration even if a newer one has already run.

**The conflicts git didn't see.** #60 changed how every page gets the signed-in user, so #22's code merged cleanly but no longer worked. Two things needed fixing, each test first, before #54 could merge:

- The audit E2E spec still assumed the old stub. It now signs in through the E2E fixture (`6d90494`), with a check that `/audit` renders with no console errors (`159b802`).
- With `cacheComponents` on, `/audit` read the session before opting into request time, and `next dev` failed with "encountered the unstable value `crypto.getRandomValues()` while prerendering". The page now awaits `connection()` first (`df8ec6d`). Later pages (`/coach/[userId]` in #63) hit the same problem, and `src/app/request-time-pages.test.ts` now checks every page that reads the session.

## What we'd do differently

- **Start the session from inside the worktree, and say so in the first message.** Our first attempt launched both sessions from the main checkout (`cd D:\code\goalpilot-15; claude` in Git Bash silently drops the backslashes and stays put), and one plan was drafted against the wrong folder. Use forward slashes in Git Bash (`cd /d/code/goalpilot-15 && claude`) and check the path in Claude Code's banner.
- **Give each worktree its own test database** (a Neon branch per worktree) if both need integration tests. Running them from one session at a time worked, but it made #15 rely on CI for its integration and coverage numbers.
- **Make the E2E port configurable** (`PORT` env var with 3100 as the default), so two worktrees can each run Playwright.
- **Pair a pure-library issue with a database issue,** as we did. Two issues that both change `prisma/schema.prisma` or `package-lock.json` would conflict on merge even if their features are independent.
- **Clean up Neon preview branches when a PR merges,** not when the limit is hit.
- **Check for overlap with every open PR, not only the paired one.** We checked #15 against #22, but #54's only conflict came from #60. Before merging, run `git merge-tree` against current `main` with the other open PRs in mind, and expect `prisma/schema.prisma` to be the hot spot.
- **After merging `main` in, run the full suite, E2E included, before calling a merge clean.** #54's schema conflict took minutes. The sign-in change (the E2E spec, the `connection()` fix) took three more commits, and only tests found it.
- **Remove worktrees as soon as their PR merges.** `goalpilot-15` and `goalpilot-22` stayed on disk until Dec 14 (see below).

## Cleanup

On Dec 14, after #53 and #54 had merged, the stale worktrees were removed with `git worktree remove` (it refuses a folder with uncommitted changes) and `git worktree prune`:

| Worktree               | State before removal                                                       | Removed                                         |
| ---------------------- | -------------------------------------------------------------------------- | ----------------------------------------------- |
| `D:/code/goalpilot-15` | Clean, detached at `2059247` (in `main`)                                   | Yes                                             |
| `D:/code/goalpilot-22` | Clean, `feature/22-audit-log-append-only-auditevent` at `df8ec6d` (merged) | Yes                                             |
| `D:/code/goalpilot-32` | Clean, `feature/32-google-sign-in-with-authjs` at `0598288` (merged)       | Unregistered; folder left (a file still in use) |

The branches stay in the repository. Removing a worktree deletes only its folder. Git unregistered `goalpilot-32` but couldn't delete its folder, which still held ignored files (`node_modules/`, `.next/`) that another program had open. It no longer appears in `git worktree list`, and the folder can be deleted by hand once that program is closed.
