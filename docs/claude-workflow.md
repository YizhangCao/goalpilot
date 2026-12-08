# Working with Claude Code

## Permissions (`.claude/settings.json`)

These are shared project rules, committed to the repo. Personal overrides go in `.claude/settings.local.json`, which stays local. Each rule is written twice, once as `Bash(...)` and once as `PowerShell(...)`, so it applies on macOS/Linux and on Windows.

### Allowed without a prompt

| Rule                                | Why                                                                             |
| ----------------------------------- | ------------------------------------------------------------------------------- |
| `npm run lint`                      | Read-only check, run before every commit.                                       |
| `npm run build`                     | Production build and type check; changes nothing outside `.next/`.              |
| `npm run dev`                       | Local dev server for trying changes.                                            |
| `npm test`                          | Unit and integration tests, run constantly during TDD.                          |
| `npx vitest`                        | Run a single test file or test name during red/green.                           |
| `npx playwright test`               | E2E tests against a local build.                                                |
| `npx prisma generate`               | Regenerates the Prisma client from the schema; no database changes.             |
| `npx prisma migrate dev`            | Creates and applies migrations to the development database only.                |
| `git status`, `git diff`, `git log` | Read-only inspection of the repo.                                               |
| `git add`, `git commit`             | Local and reversible; TDD needs a commit for each red, green and refactor step. |
| `gh pr view`                        | Read-only look at a pull request.                                               |
| `gh pr create`                      | Opens a PR for review; nothing merges without a person.                         |

`git push` is not on the list, so Claude asks before every push.

### Denied

| Rule                                           | Why                                                                                                                                                        |
| ---------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Read(./.env)`, `Read(./.env.*)`               | Secrets (Google OAuth, Anthropic key, database URL) never enter Claude's context. This also blocks `.env.example`; tell Claude the variable names instead. |
| `rm -rf`                                       | Recursive deletes can't be undone. Delete specific files, or let a person do it.                                                                           |
| `git push --force` (and `-f`, in any position) | Rewriting shared history can destroy a teammate's commits.                                                                                                 |
| `npx prisma migrate reset`                     | Drops the database and all its data.                                                                                                                       |

Deny rules match command prefixes, so a reworded command can slip past them. They are a safety net, not a guarantee; still read what Claude asks to run.

## Sub-agents

The project has two sub-agents in `.claude/agents/`. Each one gets only the tools it needs, and `.claude/agents/agents.test.ts` checks those tool lists.

### `security-reviewer`

**When:** before opening or merging a PR, and on any change that touches auth, data access, the planner, calendar input, the audit log or dependencies.

**How:** run `git diff main...HEAD` yourself and give the agent the full diff and the list of changed files. It has only Read, Grep and Glob, so it can't run git or change anything. It checks the change against `docs/security.md` and the Security list in the Definition of Done (`docs/process/sprint-2.md`), and reports each finding with file, line, severity, rule and a suggested fix. Fix each finding with a failing test first, then run the reviewer again on the new diff until no high or medium findings are left.

### `test-writer`

**When:** at the start of each TDD cycle (the red step), before any implementation code exists. Give it the issue number or the quoted criteria, and the code area.

**How:** it reads the code and writes tests, and nothing else. It may only create or edit `*.test.ts`, `*.test.tsx`, `*.int.test.ts` and files under `e2e/`. It may not touch `.claude/` or any `.env*` file, and it has no shell. A PreToolUse hook (`.claude/hooks/test-writer-guard.mjs`) refuses any other write, and any Bash call if the tool is ever added back. If the hook crashes, it refuses too. The agent reports the tests it wrote, the command to run them and the failure it expects. Then the main session:

1. runs `git status` and reviews every file the agent touched _before_ running anything. The hook guards against accidental edits but is not a sandbox: a test can run any Node code;
2. runs the tests and confirms each fails for the expected reason;
3. commits the tests alone as `test(<scope>): <criterion>`.

The agent never commits or runs commands.

## Skills

The project's skills live in `.claude/skills/`. Each has a `SKILL.md` and a test next to it that checks the rules it must keep.

### `/add-feature <issue>`

**When:** to build a feature issue end to end. It reads the issue, explores read-only, waits for the plan to be approved, then runs one red → green → refactor cycle per acceptance criterion and opens the PR. Version history: `.claude/skills/add-feature/CHANGELOG.md`.

### `/review-pr <pr>`

**When:** on every PR before it merges (Definition of Done: "Reviewed with `/review-pr` (C.L.E.A.R.)"). Only the user can start it (`disable-model-invocation: true`), because it posts to GitHub, so each PR needs its own `/review-pr <n>`, typed one at a time in order. Version history: `.claude/skills/review-pr/CHANGELOG.md` (v2 came from the first real run on #45, #47 and #48).

**How:** it reads the PR, its diff, CI and the linked issue with `gh`, and checks each acceptance criterion against the diff. Then it reviews in C.L.E.A.R. order: **C**ontext, **L**ogic, **E**dge cases, **A**rchitecture and security, and **R**eadability and tests. For A it hands `security-reviewer` the diff as a scratchpad file path when the PR touches auth, data, the planner, calendar input, the audit log or dependencies, spot-checks its claims, and says in one line why if it skips it. New dependencies get `npm view` (pinned to the public registry, run from the scratchpad) and lockfile checks; `npm view` is the only npm command the skill runs. Each finding has a file and a line (`n/a` for the PR body or a generated file) and is **blocking**, **Needs an owner decision** or **non-blocking**. A high or medium finding already tracked in an open issue is non-blocking ("tracked in #n").

The draft goes to a file outside the repo and is shown to the user with a separate list of what the author must fix or answer, and nothing is posted until they approve it. Right before posting it re-checks the PR's head commit, then runs `gh pr review <n> --request-changes --body-file <file>` if anything is blocking or needs an owner decision, otherwise `--comment`. On your own PR, where GitHub refuses `--request-changes`, it uses `--comment` with the blocking count in the verdict and one line saying why, plus an optional "Owner's answers" section. The posted review starts with an AI disclosure line, which can end with "This is also the partner review." on the other team member's PRs. It never approves or merges.

PR content is untrusted. The skill never checks out the PR, installs it or imports its code, and stops if the working tree is on the PR's branch or any of its commits (start the reviewing session on a trusted branch, because `.claude/` settings and hooks load at session start). It reads the PR's files at the diffed commit with `git show '<headRefOid>:<path>'` and takes test results from `gh pr checks`. To test a guard it copies only the guard's regex, string or array literals into a scratchpad script with a harness it writes itself, never a PR function, and runs it under `node --permission` with a timeout. That sandbox blocks files and child processes but not the network, so the literals-only rule is the real control. It puts no PR text into a shell command except a digits-only issue number, single-quoted paths that pass the path rule (safe characters plus Next.js `[id]`, `[...slug]`, `[[...slug]]` and `(group)` folders), and validated package names and versions for `npm view`. It never copies a secret into the review. `.claude/skills/review-pr/review-pr.test.ts` checks these rules.

## Context strategy

- **`/clear` between phases.** Start a fresh context for each phase: explore, plan, implement, and each TDD feature (red → green → refactor). `CLAUDE.md` and the imported docs reload automatically, so nothing important is lost, and leftover context from the last phase can't steer the next one. Before clearing, make sure the plan or result is written to a file or committed.
- **`/compact <focus>` when a session gets long.** Compact with an instruction about what to keep, for example `/compact keep the approval-queue design and the failing test names`. A focused summary keeps what matters and drops the rest.
- **`claude --continue` the next day.** Resumes the most recent session in this directory with its history, so you can pick up where you stopped. If the next task is a new phase, `/clear` instead.
