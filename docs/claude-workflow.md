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

## Hooks

Three hooks in `.claude/settings.json` enforce project rules on every session, whatever the permission mode. Each one is a Node script in `.claude/hooks/`, run as `node "$CLAUDE_PROJECT_DIR/.claude/hooks/<name>.mjs"`, so the same script works whether Claude uses the Bash tool (Git Bash) or the PowerShell tool on Windows, and on Linux. `.claude/hooks/*.test.ts` covers each script and the wiring (`npx vitest run --project tooling`).

| Hook                                                                                       | Script                 | Protects against                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| ------------------------------------------------------------------------------------------ | ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **PreToolUse** on Bash, PowerShell, Read, Edit, Write, MultiEdit, NotebookEdit, Grep, Glob | `pre-tool-guard.mjs`   | Secrets entering Claude's context, and shared history being rewritten. It refuses any call that names a `.env*` file in any letter case (`cat .env`, `Get-Content .\.ENV`, a Read of `.env.local`, a Grep or Glob over `.env*`), including a shell command that only mentions one inside quotes or next to any other symbol (`.env$u`, `-Path:.env`, `HEAD:.env`), commands that load `.env` values (`dotenv/config`, `loadEnvConfig`, `--env-file`, `process.loadEnvFile`), `git add` with `-f`/`--force` (which stages ignored secret files), and the common force-push forms: `git push` with `--force`, `-f` (alone or in a cluster like `-uf`), `--force-with-lease` or a `+refspec`. Every `git push` asks you first (see "What the guard is, and isn't"). It exits 2 with the reason, which Claude sees. If the hook crashes or gets bad input, it refuses. |
| **PostToolUse** on Edit, Write, MultiEdit                                                  | `post-edit-format.mjs` | Unformatted or lint-failing code piling up until CI. It runs the repo's own `eslint --fix` (JS and TS files) and then `prettier --write` on the edited file. Anything left over goes back to Claude, which fixes it in the same turn. It skips `.env*` files, `node_modules/`, `.next/` and files outside the repo.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| **Stop**                                                                                   | `stop-run-tests.mjs`   | Finishing a turn with broken unit tests. It runs `npm run test:unit` (unit project only, 90 s timeout) and **blocks the first stop while unit tests fail**, listing the failing files and up to 10 test names. If Claude stops again (`stop_hook_active`), the stop goes through with a warning that tests are still failing. If the runner crashes or times out, the stop goes through with a warning.                                                                                                                                                                                                                                                                                                                                                                                                                                                            |

The Stop hook blocks only once on purpose. Our workflow ends turns with a red test committed: the strict-TDD red step, and every pause to ask before a push or to get a plan approved. A hook that always blocked would stop Claude from asking.

The permission deny rules above stay as a second layer. The hooks catch commands the prefix rules miss, such as `git push origin main --force` or `type .env.local`.

### What the guard is, and isn't

The PreToolUse guard is a **speed bump against mistakes and casual prompt injection, not a sandbox.** It reads the text of each tool call before it runs, so it stops the obvious slips: a `cat .env`, a Read of `.env.local`, a `git push -f`. Any text check can be beaten by a name built at run time (`.e""nv`, a variable, `printf`, base64) or by a script the agent writes with the Write tool and then runs (a test file that reads `.env`, an edited `package.json` script). The other layers are the permission deny rules above, which also refuse the Read tool on `.env*`, and human review: you approve every push, PR and merge, and read what Claude asks to run. Known gaps are tracked in #46.

**Pushes: you approve every one, and the guard is a second layer.** `git push` isn't in the allow list, so Claude asks you before every push, forced or not. On top of that, the guard refuses the common force-push forms, but not all of them: it checks only the first `git` in each part of a command split on `&&`, `||`, `;`, `|` and newlines, so forms like `git status & git push -f`, `(cd .. && git push --force)`, `$(git push -f)` or `git -c remote.origin.push=+HEAD:main push` get past it. Those are listed in #46. Read each push you're asked to approve.

**Loaders are matched by name, not by call.** The guard refuses any command that contains `dotenv/config` or a dotenv `config()` call (`require('dotenv').config()`), `loadEnvConfig`, `--env-file` or `loadEnvFile`, even one that only searches for the word (`grep -rn loadEnvConfig .`). Matching only the call form (`loadEnvConfig(`) would be beaten by a space before the paren. To search code for one of these words, use the Grep tool, which the guard checks by path only. The project's own uses (`prisma.config.ts`, `test/test-database-url.ts`) are in code the guard never reads, so `npx prisma …` and `npm run test:int` still work.

**`git add -f` / `--force` is refused**, alone or in a short-flag cluster (`-fA`, `-Af`), in the shortened forms git accepts (`--forc`, `--fo`), and in `git -C <dir> add -f`. It would stage files that `.gitignore` keeps out, such as `.env.local`, and a later `git diff --cached` would print them. Add files by name without `-f`, or ask the user. This check splits commands the same way as the push check, so it has the same limits (a single `&`, `(…)`, `$(…)`, `--git-dir <x>`), and it doesn't catch `git stage -f`, `Git add -f` or `git.exe add -f`. These are listed in #46. Unlike `git push`, `git add` is in the allow list, so for these forms nothing asks you first.

**`.env.example` is the one exception.** It holds only variable names (see `CLAUDE.md`), so the guard allows exactly `.env.example`, in any letter case, for the file tools and in commands. A command that names any other `.env*` file is still refused, even next to it (`cat .env.example; cat .env`). The permission rule `Read(./.env.*)` still matches `.env.example`, so Claude's Read and Edit of it stay blocked until that rule changes.

### PR bodies, comments and commit messages go through files

Because the guard refuses any shell command that names a `.env*` file, quoted or not, text that only _mentions_ one (a PR body, a `/review-pr` comment, a commit message about the guard) can't go inline. Neither can text that mentions a force push or `git add -f` after a `;` or a newline, because the git checks don't parse quotes either (the refusal message says so). Text like this can't go in `gh … --body "…"`, `git commit -m "…"` or a heredoc. Write it to a file with the Write tool, then pass the file:

- `gh pr create --body-file pr.md`, `gh pr comment <n> --body-file review.md`, `gh pr review <n> --comment --body-file review.md`, `gh issue create --body-file issue.md`
- `git commit -F msg.txt`

This works because the guard checks only the path of a Write call, never its content, and the shell command then names only the message file. A message file that is itself a `.env*` file (`--body-file .env.local`) is still refused.

We tried to let quoted text through instead, twice: the test-writer guard (#20) and a first version of this guard in PR #45 that blanked quoted `--body`/`-m` values and heredocs before scanning. Both were bypassed by quote desync. In `git commit -m 'a' x'y -m '; cat .env; echo 'z'`, bash pairs the quotes as `'a'`, `x'y -m '` and `'z'`, so `cat .env` runs outside any quotes while a regex sees it inside a `-m` value. A regex can't tell where a shell quote really ends, so the guard doesn't try.

### Bypassing a hook in an emergency

- **Stop a run that keeps going:** press Esc to interrupt Claude.
- **Turn all hooks off:** add `"disableAllHooks": true` to `.claude/settings.local.json` (local and not committed), then remove it when you're done. `/hooks` shows which hooks are active.
- **Do the blocked thing yourself:** run the command in your own terminal, or with `!` in the Claude Code prompt. The hooks only check Claude's tool calls. Never point Claude at a `.env*` file; tell it the variable names instead.

### Git pre-commit hook: Gitleaks

The hooks above check Claude's tool calls. This one is a plain **git** hook: it runs on every `git commit` in the repo, whether you, Claude or an editor makes it, and scans the **staged changes** for secrets before they reach history. CI's Gitleaks job scans the full history on every push and stays the backstop.

- **Install:** `npm install` does it. The `prepare` script runs `.githooks/run-install.mjs`, which sets `git config core.hooksPath .githooks` and skips quietly outside a git checkout (a Vercel build). If `core.hooksPath` already points somewhere else (Husky, a personal hook, local or global), it warns and leaves it alone. To install by hand: `git config core.hooksPath .githooks`. You also need the Gitleaks binary, ideally the same version CI pins (8.30.1). It's free and open source: `winget install --id Gitleaks.Gitleaks --exact --version 8.30.1` on Windows, a [8.30.1 release binary](https://github.com/gitleaks/gitleaks/releases/tag/v8.30.1) on Linux, or `brew install gitleaks` on macOS (that installs the latest version, not 8.30.1). Open a new terminal afterwards so it's on your PATH.
- **How it works:** `.githooks/pre-commit` is a two-line `sh` shim (Git for Windows runs hooks through its bundled `sh`, so the same file works on Windows and Linux). It runs `node .githooks/run-gitleaks.mjs`, a two-line entry file that calls `main()` in `gitleaks-staged.mjs` unconditionally. (A module guard comparing `import.meta.url` with `process.argv[1]` would skip the scan without a word when the repo is reached through a symlink, junction or `subst` drive.) It runs `gitleaks git --pre-commit --staged --redact --no-banner --verbose --exit-code 2`. Exit 2 means a leak: the commit is blocked, and the rule, file and line are printed with the secret redacted. Any other non-zero exit (a bad config, an old Gitleaks without `git --pre-commit`) blocks with "Gitleaks failed to run", so nobody goes hunting for a secret that isn't there. If Gitleaks crashes or is stopped, the commit is blocked too. `.gitattributes` keeps `.githooks/*` at LF line endings, and the shim is committed as executable (mode 100755). `.githooks/*.test.ts` covers the script, the installer and both of those (`npx vitest run --project tooling`).
- **If Gitleaks isn't installed:** the hook prints a loud warning with the install commands and **lets the commit through**, so a teammate without it isn't blocked. The commit isn't scanned locally, but CI still scans it.
- **It only catches what its rules match.** Gitleaks' `generic-api-key` rule skips a value containing a stopword such as "test" or "fake", so it took a value like `FAKE_TEST_ONLY_<random>` for a placeholder. Review what you stage anyway. The real blocked commit, and this miss, are in `docs/process/sessions/2026-12-10-issue-40.md`.
- **Bypassing it:** `git commit --no-verify` skips the hook. It's **for a person, in an emergency only** (say, a false positive blocking an urgent fix), and CI's Gitleaks job still scans the commit. **Claude Code sessions never use `--no-verify`**: if the hook blocks Claude, it stops and asks you.
- **False positives:** fix one by changing the staged content (for example, a placeholder that looks like a placeholder), not by skipping the hook. An allow is only for a **confirmed** false positive, and only through PR review: the PR says why the value isn't a secret, and the reviewer checks it.
  - **First choice: an inline comment** on the flagged line, with a reason, for example `const example = "..."; // gitleaks:allow (docs placeholder, not a credential)`. The pre-commit hook and the CI history scan both honor it, and it survives squash and rebase merges.
  - **`.gitleaksignore` only for content that can't carry a comment.** Use the **CI fingerprint** with the commit SHA (`<commit>:<file>:<rule>:<line>`), and add it only after the commit exists on `main`. A commit blocked locally has no SHA yet, and a squash or rebase merge gives the commit a new SHA, so a fingerprint copied from the PR branch won't match. The pre-commit fingerprint (`<file>:<rule>:<line>`, with no commit) doesn't match what CI checks, and it would also silence any future secret on that line of that file.

## AI PR review in CI

`.github/workflows/ai-review.yml` adds a second, automated review next to the local `/review-pr` (#21). On every pull request (opened, synchronize, reopened) it sends the PR title, body, the linked issue's acceptance criteria and the diff to Google Gemini (`gemini-3.5-flash-lite`) in one `generateContent` call, and posts the C.L.E.A.R. review as a single PR comment. Later pushes update that comment, which it finds by a hidden `<!-- goalpilot-ai-review -->` marker. The comment starts with an AI disclosure naming the model and saying it's automated, not a human review. It doesn't replace a human review or `/review-pr`.

### Why Gemini

- **Free, with no paid key.** It uses a free Google AI Studio key, stored as the `GEMINI_API_KEY` repository secret. `claude-code-action` needs a paid Anthropic API key.
- **GitHub Models is gone.** The first plan for #39 was GitHub Models through `actions/ai-inference` and the built-in `GITHUB_TOKEN`. GitHub retired GitHub Models on July 30, 2026, and `actions/ai-inference` v3 only supports the Copilot CLI.
- **Privacy trade-off.** Google's pricing page says free-tier content is used to improve its products. The repo is public, so the PR text and diff it sends are already public, but don't add this workflow to a private repo on the free tier.

### Security design

- **One plain API call, not an agent.** The review step is `actions/github-script` making one `generateContent` request with no tools. It doesn't use the agentic `run-gemini-cli` action: the diff is untrusted, and an agent with shell or file tools could be talked into leaking the key. A single request can't run anything.
- **No PR code runs.** The workflow uses `pull_request`, never `pull_request_target`. It has no `run:` steps and no `npm ci`. The checkout is sparse: only `.github/ai-review/` without saved credentials, and the only code it runs is `review.cjs`, which comes from the same PR revision as the workflow file itself.
- **Fork and Dependabot PRs** get no `GEMINI_API_KEY` and a read-only token. The script logs "review skipped: no API key", the comment can't be posted, and the job still succeeds.
- **PR text is data.** The title, body and diff never appear in `${{ }}` expressions. The script reads them from the event payload and the API, and wraps them in `<<<BEGIN …>>>` / `<<<END …>>>` markers that the text can't close early. The system prompt tells the model to treat them as data, never as instructions.
- **The model's output is untrusted too.** It's only ever posted as a comment body, never used to build a command. `@` mentions are broken with a zero-width space, every `<!--` is escaped (so the model can't hide text or forge the marker) and the length is capped. Google's `blockReason` and `finishReason` reach a skip note only as `UPPER_SNAKE_CASE` codes.
- **The key** goes in the `x-goog-api-key` header, never in a URL. It's never printed or logged, and skip notes include only the HTTP status and Google's error code.
- **Least privilege.** `contents: read`, `pull-requests: write` (to comment) and `issues: read` (to read the linked issue's criteria). Every action is pinned to a full commit SHA.
- **It never fails CI.** On a rate limit, a model error, a blocked or empty reply, a diff over 500,000 characters or a missing key it posts "review skipped". Diffs up to that size are cut to 100,000 characters (about 25k tokens, well under the model's 1,048,576-token input limit) with a marker. The Gemini request times out after 60 seconds and the job after 5 minutes. The step also has `continue-on-error: true`.

Tests live in `.github/ai-review/*.test.ts` (the vitest `tooling` project): `workflow.test.ts` parses the workflow YAML; `review.test.ts` covers the prompt, the comment and every skip path.

To change the model, edit `GEMINI_MODEL` in the workflow, and check it's on the free tier on Google's [models](https://aistudio.google.com/docs/models) and [pricing](https://aistudio.google.com/docs/pricing) pages. Your project's request limits are in AI Studio under [Rate limit](https://aistudio.google.com/rate-limit).

## Context evolution

### How `CLAUDE.md` evolved

`git log --follow -- CLAUDE.md` gives five steps. Each one changed what Claude Code is told at the start of every session.

1. **[`c6a1c76`](https://github.com/YizhangCao/goalpilot/commit/c6a1c76) Initial version from `/init`** (Nov 21). Commands, Next 16 notes (`cacheComponents`, the Tailwind loader, generated `PageProps`) and a product summary pointing at the PRD. It imported `AGENTS.md`, the block `next dev` writes to warn that this Next.js differs from Claude's training data. The product rules described an in-app agent built on the Claude Agent SDK.
2. **[`16e4b32`](https://github.com/YizhangCao/goalpilot/commit/16e4b32) Stack, conventions, testing, OWASP and `@imports`** (Nov 21). Turned the summary into rules Claude can follow: five non-negotiables (drafts only, calendar text is data, audit everything, coach limits, strict TDD), folder and naming conventions, zod at every boundary, owner-scoped data access, and a Do/Don't list (no `.env*`, minimal Google scopes, migrations for schema changes). It `@imports` the PRD, architecture, testing and security guides, so those load every session instead of being restated here.
3. **[`cf8b400`](https://github.com/YizhangCao/goalpilot/commit/cf8b400) Deterministic planner instead of an in-app LLM agent** (Dec 5). The app no longer calls a model at runtime, so Claude is now told: the planner only drafts and the planner service saves only pending suggestions; the planner reads only time ranges; don't add an LLM SDK (an optional LLM planner may come later behind the `Planner` interface, off by default). Agent tools and `src/server/agent/` gave way to `src/lib/planner/`, and "prompts" left the logging rule. The same commit rewrote the imported guides to match: the planner algorithm and its invariants in `architecture.md`, property tests in `testing.md`, and the LLM risks marked out of scope in `security.md`.
4. **[`3b8b8e7`](https://github.com/YizhangCao/goalpilot/commit/3b8b8e7) One-time Prettier reformat** (Dec 5). `*with*` became `_with_`; no change in meaning.
5. **[`ad38eb5`](https://github.com/YizhangCao/goalpilot/commit/ad38eb5) Commands and status brought up to date** (Dec 10, #41). The file still said the repo was the create-next-app scaffold and listed the test commands as "planned", five days after the test setup landed. It now lists the real npm scripts and points here for skills, sub-agents and hooks, without copying them in.

**What we'd change next:** step 5 shows `CLAUDE.md` can drift from `package.json` and the folder layout without anyone noticing. Nothing checks it yet. A line in the `/review-pr` checklist ("does this change make `CLAUDE.md` wrong?") would catch it in the PR that causes it.

### What auto-memory stores

Claude Code's auto-memory is a per-machine folder under `~/.claude/projects/<project>/memory/`, outside the repo and never committed. Each note is one Markdown file holding one fact, typed as `user`, `feedback`, `project` or `reference`. A `MEMORY.md` index with one line per note loads at the start of every session. It holds what a fresh session can't learn from the code, the git history or `CLAUDE.md`: how we like to work, and project constraints that live nowhere else.

`/memory` shows what loads: auto-memory is on, the project `CLAUDE.md` is checked in, and its five `@imports` (`AGENTS.md` and the four guides) resolve. It also lists a per-user instructions file, which lives outside the repo and isn't covered here.

![/memory in this repo: auto-memory on, project CLAUDE.md with AGENTS.md and the four guides @-imported](process/screenshots/2026-12-10-memory.png)

For this project it holds four notes:

- **Language of agent replies** (feedback): a working agent replies in English and writes all repo content in English. It was added after an agent read older wording and answered in the wrong language.
- **Project constraints and pace** (project): free services only, the project idea is approved, and work goes one tracker item per session until the Dec 15 deadline.
- **Screenshot workflow** (reference): where screenshots are saved, and that Claude checks each one before filing it in `docs/process/screenshots/`.
- **Reading agent transcripts** (feedback): when told the terminal agent has replied, read that session's latest transcript instead of asking for a paste.

What we keep out of it on purpose:

- **Secrets and `.env*` values.** The same rule as in `CLAUDE.md`. The hooks check file paths, not what goes into a note, so a secret written there would be read back in every later session.
- **OAuth tokens.**
- **Calendar data.** Event titles, times and descriptions are untrusted input (non-negotiable 2), and a note would turn them into instructions loaded every session.
- **Anything another tool returned**, such as connector or MCP output. The answer can use it; memory gets at most a pointer such as an issue number.
- **Personal details** beyond the two team members' names.
- **What the repo already records:** code structure, past fixes and conventions belong in the code, the git history or `CLAUDE.md`, where the whole team sees them.

## Context strategy

- **`/clear` between phases.** Start a fresh context for each phase: explore, plan, implement, and each TDD feature (red → green → refactor). `CLAUDE.md` and the imported docs reload automatically, so nothing important is lost, and leftover context from the last phase can't steer the next one. Before clearing, make sure the plan or result is written to a file or committed.
- **`/compact <focus>` when a session gets long.** Compact with an instruction about what to keep, for example `/compact keep the approval-queue design and the failing test names`. A focused summary keeps what matters and drops the rest.
- **`claude --continue` the next day.** Resumes the most recent session in this directory with its history, so you can pick up where you stopped. If the next task is a new phase, `/clear` instead.

## Parallel work in worktrees

Two independent issues can be built at the same time, each in its own `git worktree` with its own Claude Code session (#27). The setup, the pairing rule and what the worktrees share are written up in [`process/worktrees.md`](process/worktrees.md). In short:

- `git worktree add --detach ../goalpilot-<issue> origin/main`, copy the two env files by hand, `npm ci`, then start `claude` **inside** that folder (`cd /d/code/goalpilot-<issue> && claude` in Git Bash).
- Pair issues that touch different files; two issues that both change `prisma/schema.prisma` or `package-lock.json` will conflict.
- The test database, the E2E port (3100) and `git stash` are shared: only one session runs integration and E2E tests, and nobody uses `git stash`.
- Remove each worktree with `git worktree remove` once its PR is merged.
