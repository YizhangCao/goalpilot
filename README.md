# GoalPilot

**A goal planner that plans with you, not for you.**

GoalPilot is for grad students, job seekers and early-career professionals juggling several deadlines at once. You set goals with a target date and progress. GoalPilot reads only the busy times on your calendar, finds free slots before each goal's deadline, and proposes time blocks, nearest deadline and most remaining work first. Every proposal waits in an approval queue: nothing changes until you approve it, and every read, suggestion and decision is written to an audit log you can see.

The planner is deterministic. The app calls no language model at runtime, so the same calendar, goals and time always give the same suggestions.

Team: Yizhang Cao, Yikang Liu. Requirements are in the [PRD](docs/PRD.md).

## Production

The production URL is listed under [Deploy](#deploy).

## Architecture

See [`docs/architecture.md`](docs/architecture.md) for the full design and its decisions.

## Run locally

You need Node.js 22, npm, and a Postgres database (we use [Neon](https://neon.tech)).

1. Install dependencies: `npm ci`. The `postinstall` step runs `prisma generate`.
2. Create `.env.local` with the variables below. [`.env.example`](.env.example) lists the names; real values live only in local, gitignored files. Never commit them.
3. Apply the migrations: `npm run db:migrate`.
4. Start the dev server: `npm run dev`, then open http://localhost:3000.

### Environment variables

| File              | Variable            | What it is                                                                                                                                           |
| ----------------- | ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| `.env.local`      | `DATABASE_URL`      | Postgres (Neon) connection string for development                                                                                                    |
| `.env.local`      | `DEV_OWNER_ID`      | Optional. The owner of all goals until Auth.js is wired up (defaults to `dev-user`; refused in production)                                           |
| `.env.test.local` | `TEST_DATABASE_URL` | A **separate** database (e.g. a Neon `test` branch). Integration and E2E tests wipe it. Next.js skips `.env.local` in test mode, so it must go here. |

### Commands

- `npm run db:migrate`: create and apply a migration (`prisma migrate dev`)
- `npm test`: all Vitest projects (`unit`, `ui`, `int`); `npm run test:coverage` enforces 70% lines and branches
- `npm run test:e2e`: Playwright against `next dev` on port 3100, pointed at the test database
- `npm run format`: format the repo with Prettier

## Sign-in (Google)

_Added with #32 (PR #60)._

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

`.github/workflows/codeql.yml` runs CodeQL (`javascript-typescript`) on every pull request, on every push to `main` and weekly, with only the built-in `GITHUB_TOKEN`. Its alerts appear under Security → Code scanning. To run it locally, install the [CodeQL CLI](https://docs.github.com/en/code-security/codeql-cli) and run `codeql database create db --language=javascript-typescript`, then `codeql database analyze db --format=sarif-latest --output=codeql.sarif`.

`package.json` overrides `effect` to 3.22.6 because Prisma pins a version with a high-severity advisory. Remove the override once Prisma ships a fix.

## Deploy

_Added with #26 (PR #61), including the production URL._

## Docs

- [PRD](docs/PRD.md): problem, users, roles, user stories and acceptance criteria, version scope
- [Architecture](docs/architecture.md): the drafts-only planner, untrusted calendar text, the audit log, coach access, the deterministic planner, the data model
- [Testing](docs/testing.md): strict TDD, test layers, required coverage, mocking rules
- [Security](docs/security.md): the OWASP Top 10 items that apply and what we do about each
- [Working with Claude Code](docs/claude-workflow.md): permissions, hooks, sub-agents and skills
- Process: [Sprint 1](docs/process/sprint-1.md), [Sprint 2](docs/process/sprint-2.md) (Definition of Done, standups), [P3 plan](docs/process/p3-plan.md), [session notes](docs/process/sessions/)
