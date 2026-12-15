# GoalPilot

**A goal planner that plans with you, not for you.**

GoalPilot is for grad students, job seekers and early-career professionals juggling several deadlines at once. You set goals with a target date and progress. GoalPilot reads only the busy times on your calendar, finds free slots before each goal's deadline, and proposes time blocks, nearest deadline and most remaining work first. Every proposal waits in an approval queue: nothing changes until you approve it, and every read, suggestion and decision is written to an audit log you can see.

The planner is deterministic. The app calls no language model at runtime, so the same calendar, goals and time always give the same suggestions.

Team: Yizhang Cao, Yikang Liu. Requirements are in the [PRD](docs/PRD.md).

## Production

https://goalpilot-cs-6983.vercel.app (how it deploys: [Deploy](#deploy)).

## What works today

The core V1 flow is on `main` and in production:

1. **Sign in with Google** (`openid email profile` only; no calendar scope yet).
2. **Goals** on `/goals`: create, edit, update progress and delete goals with a target date, sorted by target date.
3. **Calendar source** on `/settings`: the built-in demo calendar, an uploaded `.ics` file (up to 1 MB, exported from any calendar app), or Not connected. An uploaded file is read once: recurring events are expanded for the next 31 days, and only start and end times are stored, never event titles or descriptions. The planner reads only busy time ranges from the source.
4. **Plan my week** on `/goals`: the deterministic planner proposes time blocks for the next 7 days and saves them as pending suggestions. Goals with no free time before their deadline are listed instead.
5. **Approval queue** on `/queue`: approve or reject each suggestion. Approving re-checks the slot against the calendar, and a slot that is no longer free is marked as a conflict. In V1, approval records the decision and writes nothing to a calendar.
6. **Audit log** on `/audit`: every calendar read, suggestion and decision, newest first, filterable by type. It can't be edited or deleted.
7. **Coach access** on `/coaching`: invite a coach with a one-time link (valid for 7 days; no email is sent) and revoke access at any time. An active coach sees your goal titles, target dates and progress on `/coach` and can comment on each goal; you see their comments under the goal on `/goals`. Coaches can't change your goals and never see your calendar, suggestions or audit log, and this is enforced in the data layer.

Coming later (V2): read-only Google Calendar (#33), calendar writes after approval and the daily brief.

## Architecture

```mermaid
flowchart TB
  browser["Browser"]

  subgraph vercel["Vercel"]
    app["Next.js App Router<br/>pages, server actions, route handlers"]
    auth["Auth.js<br/>Google sign-in"]
    services["Services<br/>src/server/services"]
    plannerService["Planner service"]
    planner["Deterministic planner<br/>src/lib/planner: pure function, no LLM"]
    queue["Approval queue<br/>pending suggestions"]
    audit["Audit log<br/>append-only AuditEvent rows"]
    cron["Vercel Cron<br/>daily brief (V2)"]
  end

  calendar["Calendar source: demo calendar or<br/>an uploaded .ics file now;<br/>Google Calendar read-only (#33) later"]
  neon[("Neon PostgreSQL<br/>via Prisma")]

  browser --> app
  app --> auth
  app --> services
  services --> plannerService
  plannerService -- "reads busy intervals only" --> calendar
  plannerService -- "busy intervals + goals" --> planner
  planner -- "proposed blocks (plain data)" --> plannerService
  plannerService -- "saves as pending only" --> queue
  browser -- "approve / reject (server action)" --> queue
  queue -- "re-checks the slot before approving" --> calendar
  queue -. "V2: create the event after approval" .-> calendar
  plannerService -- "read, suggestion" --> audit
  queue -- "read, decision, write" --> audit
  services --> neon
  queue --> neon
  audit --> neon
  cron -. "V2: blocks come from the planner" .-> plannerService
```

- **No language model at runtime.** The planner is a pure function (no I/O, no clock reads, no randomness), so the same input always gives the same blocks.
- **The planner only drafts.** Its only effect is new `pending` suggestions. Approving an item in the queue is the only path to a write; in V1 approval records the decision and writes nothing to the calendar.
- **Calendar text is data, never instructions.** The planner reads only time ranges, and suggestion reasons come from templates.
- **Everything is audited.** Every read, suggestion, decision and write appends an audit row, and the app has no path to edit or delete one.

See [`docs/architecture.md`](docs/architecture.md) for the full design and its decisions.

## Run locally

You need Node.js 22, npm, and a Postgres database (we use [Neon](https://neon.tech)).

1. Install dependencies: `npm ci`. The `postinstall` step runs `prisma generate`.
2. Create `.env.local` with the variables listed in [`.env.example`](.env.example) (names only) and in the table below. Real values live only in local, gitignored files. Never commit them.
3. Apply the migrations: `npm run db:migrate`.
4. Start the dev server: `npm run dev`, then open http://localhost:3000.

### Environment variables

| File              | Variable             | What it is                                                                                                                                           |
| ----------------- | -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| `.env.local`      | `DATABASE_URL`       | Postgres (Neon) connection string for development                                                                                                    |
| `.env.local`      | `AUTH_SECRET`        | Auth.js session secret, at least 32 characters (`npx auth secret` generates one)                                                                     |
| `.env.local`      | `AUTH_GOOGLE_ID`     | Google OAuth client ID (scopes `openid email profile` only)                                                                                          |
| `.env.local`      | `AUTH_GOOGLE_SECRET` | Google OAuth client secret                                                                                                                           |
| `.env.test.local` | `TEST_DATABASE_URL`  | A **separate** database (e.g. a Neon `test` branch). Integration and E2E tests wipe it. Next.js skips `.env.local` in test mode, so it must go here. |

### Commands

- `npm run db:migrate`: create and apply a migration (`prisma migrate dev`, development only; production uses `prisma migrate deploy`, see [Deploy](#deploy))
- `npm test`: all Vitest projects (`unit`, `ui`, `int`, `tooling`); `npm run test:coverage` enforces 70% lines and branches
- `npm run test:e2e`: Playwright against `next dev` on port 3100, pointed at the test database
- `npm run format`: format the repo with Prettier

## Sign-in (Google)

Sign-in uses Auth.js v5 with Google only (#32, PR #60): scopes `openid email profile`, no passwords, and database sessions stored through the Prisma adapter. Calendar access comes later with #33.

- Set `AUTH_SECRET`, `AUTH_GOOGLE_ID` and `AUTH_GOOGLE_SECRET` in `.env.local` (see the table above). They are validated in `src/server/env.ts` and stay server-side.
- Signed-out visitors to any page except `/` and `/sign-in` are redirected to `/sign-in`, then sent back to the page they asked for, but only if it is a same-origin path. API routes answer 401 instead.
- The real check is on the server: every service call resolves the session user and fails without one. The redirect is only a convenience.
- E2E tests sign in through a test-only route that works only with `E2E_TEST_AUTH=1`, outside production and with `VERCEL` unset. `vercel env pull` writes `VERCEL="1"` into `.env.local`, which turns it off; remove that line to run E2E locally.

The design is in [`docs/architecture.md`](docs/architecture.md#sign-in).

## Tests

We follow strict TDD: the failing test is committed alone, then the code that makes it pass, then any refactor. [`docs/testing.md`](docs/testing.md) has the rules and what must be tested.

| Layer       | Tool                | Where                                 |
| ----------- | ------------------- | ------------------------------------- |
| Unit and UI | Vitest              | `src/**/*.test.ts(x)`, next to code   |
| Property    | Vitest + fast-check | planner invariants, `src/lib/planner` |
| Integration | Vitest + Postgres   | `src/**/*.int.test.ts`                |
| E2E         | Playwright          | `e2e/`                                |

## CI

`.github/workflows/ci.yml` runs on every pull request and on every push to `main`. It needs no repository secrets: the database jobs use a `postgres:17` service container. Every job installs dependencies with `npm ci` (npm cache on). To run a job locally:

| Job                | What it checks                                                    | Run it locally                                                                                      |
| ------------------ | ----------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| ESLint             | Lint rules                                                        | `npm run lint`                                                                                      |
| Prettier           | Formatting                                                        | `npm run format:check` (fix with `npm run format`)                                                  |
| Typecheck          | `next typegen`, then `tsc --noEmit`                               | `npm run typecheck`                                                                                 |
| Tests and coverage | Unit, UI and integration tests; fails under 70% lines or branches | `npm run test:coverage` (needs `TEST_DATABASE_URL`)                                                 |
| Integration tests  | `*.int.test.ts` against Postgres                                  | `npm run test:int` (needs `TEST_DATABASE_URL`)                                                      |
| Playwright E2E     | Browser flows; uploads the HTML report and traces when it fails   | `npx playwright install chromium` once, then `npm run test:e2e` (needs `TEST_DATABASE_URL`)         |
| npm audit          | No high or critical advisories in dependencies                    | `npm audit --audit-level=high`                                                                      |
| Gitleaks           | No secrets anywhere in the git history                            | [Install Gitleaks](https://github.com/gitleaks/gitleaks#installing), then `gitleaks git --redact .` |

Gitleaks also runs locally as a git pre-commit hook on staged changes. `npm install` installs the hook; you install the Gitleaks binary (`winget install --id Gitleaks.Gitleaks --exact --version 8.30.1` on Windows). See "Git pre-commit hook: Gitleaks" in [`docs/claude-workflow.md`](docs/claude-workflow.md).

`.github/workflows/codeql.yml` runs CodeQL (`javascript-typescript`) on every pull request, on every push to `main` and weekly, with only the built-in `GITHUB_TOKEN`. Its alerts appear under Security → Code scanning. To run it locally, install the [CodeQL CLI](https://docs.github.com/en/code-security/codeql-cli) and run `codeql database create db --language=javascript-typescript`, then `codeql database analyze db --format=sarif-latest --output=codeql.sarif`.

`.github/workflows/ai-review.yml` posts an automated C.L.E.A.R. review on every pull request with Google Gemini (`gemini-3.5-flash-lite`), on a free Google AI Studio key in the `GEMINI_API_KEY` repository secret. It never fails CI: on a rate limit, a model error, a diff over 500,000 characters or a missing key it posts "review skipped" instead. We use Gemini because it's free: `claude-code-action` needs a paid Anthropic key, and GitHub Models, the first plan, was retired on July 30, 2026. Details and the security design are in [`docs/claude-workflow.md`](docs/claude-workflow.md#ai-pr-review-in-ci).

`package.json` overrides `effect` to 3.22.6 because Prisma pins a version with a high-severity advisory. Remove the override once Prisma ships a fix.

## Deploy

**Production:** https://goalpilot-cs-6983.vercel.app

Vercel's Git integration deploys the app:

- **Production:** every merge to `main` deploys to production, against the Neon production database.
- **Preview:** every pull request gets a preview deploy.

Evidence: a real Google sign-in on the production domain, signed in on `/goals`, is in `docs/process/screenshots/2026-12-13-prod-signed-in-goals.png`, added by PR #57 (not on `main` until #57 merges).

Vercel runs `npm run vercel-build` instead of `npm run build`. It runs `scripts/vercel-build.mjs`, then `next build`:

- On a **production** build of a commit on `main` (`VERCEL_ENV=production` and `VERCEL_GIT_COMMIT_REF=main`) the script applies pending migrations with `prisma migrate deploy`. It uses `DATABASE_URL_UNPOOLED` when that's set, because migrations need a direct connection, and `DATABASE_URL` otherwise. If a migration fails, the build fails and the previous deploy stays live.
- **Preview builds don't migrate.** A PR that adds tables or columns may have pages that error on its preview until it merges and production migrates.
- **A production build from anywhere else fails.** A promoted preview from another branch, or `vercel --prod` from a laptop, stops with "Refusing a production build from ref …" and exits non-zero, so the previous deploy stays live. Production deploys go only through merges to `main`.
- Production never runs `prisma migrate dev`.
- **If a migration fails partway,** Prisma records it as failed and refuses later deploys until it's resolved. Check what it applied with `npx prisma migrate status`, then either undo those changes and run `npx prisma migrate resolve --rolled-back <migration>` (fix the migration in a new PR; the next merge applies it), or finish it by hand and run `npx prisma migrate resolve --applied <migration>`. Run these against the production branch's direct URL (`DATABASE_URL_UNPOOLED`), set only in that shell. See Prisma's [patching and hotfixing guide](https://www.prisma.io/docs/orm/prisma-migrate/workflows/patching-and-hotfixing).

Environment variables are set in Vercel (Settings → Environment Variables), never in the repo:

| Variable                                              | Production                                | Preview                                          |
| ----------------------------------------------------- | ----------------------------------------- | ------------------------------------------------ |
| `DATABASE_URL`                                        | Neon **production** branch (pooled)       | A separate Neon branch, never the production one |
| `DATABASE_URL_UNPOOLED`                               | Same production branch, direct connection | Optional; only used by production builds         |
| `AUTH_SECRET`, `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET` | Required                                  | Required                                         |
| `E2E_TEST_AUTH`                                       | **Never set**                             | **Never set**                                    |

`VERCEL_ENV` is set by Vercel itself. The Vercel Neon integration provides `DATABASE_URL` and `DATABASE_URL_UNPOOLED`.

## Free services only

The project uses no paid tokens or API keys, and the app never calls a language model at runtime (see the constraints in [Sprint 2](docs/process/sprint-2.md#constraints)). Where a paid tool is the usual choice, we use a free one:

| Need                 | Free substitute                                                                    | Instead of                                                                      |
| -------------------- | ---------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| AI PR review in CI   | Google Gemini on a free AI Studio key (#39, PR #52)                                | `claude-code-action`, which needs a paid key; GitHub Models was retired in 2026 |
| AI PR review locally | The `/review-pr` skill in Claude Code (#21), posting a C.L.E.A.R. review with `gh` | A paid review service                                                           |
| Code scanning        | CodeQL in GitHub Actions, with only the built-in `GITHUB_TOKEN`                    | A paid SAST tool                                                                |
| Secret scanning      | Gitleaks over the full git history in CI                                           | A paid secret scanner                                                           |
| Planning             | The deterministic planner in `src/lib/planner`                                     | An LLM call at runtime                                                          |

## Docs

- [PRD](docs/PRD.md): problem, users, roles, user stories and acceptance criteria, version scope
- [Architecture](docs/architecture.md): the drafts-only planner, untrusted calendar text, the audit log, coach access, the deterministic planner, the data model
- [Testing](docs/testing.md): strict TDD, test layers, required coverage, mocking rules
- [Security](docs/security.md): the OWASP Top 10 items that apply and what we do about each
- [Working with Claude Code](docs/claude-workflow.md): permissions, hooks, sub-agents and skills
- Process: [Sprint 1](docs/process/sprint-1.md), [Sprint 2](docs/process/sprint-2.md) (Definition of Done, standups), [P3 plan](docs/process/p3-plan.md), [session notes](docs/process/sessions/)

## License

[MIT](LICENSE)
