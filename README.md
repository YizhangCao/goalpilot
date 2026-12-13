This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## GoalPilot setup

### Environment variables

Real values live only in local, gitignored files. Never commit them.

| File              | Variable             | What it is                                                                                                                                           |
| ----------------- | -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| `.env.local`      | `DATABASE_URL`       | Postgres (Neon) connection string for development                                                                                                    |
| `.env.local`      | `AUTH_SECRET`        | Auth.js session secret, at least 32 characters (`npx auth secret` generates one)                                                                     |
| `.env.local`      | `AUTH_GOOGLE_ID`     | Google OAuth client ID (scopes `openid email profile` only)                                                                                          |
| `.env.local`      | `AUTH_GOOGLE_SECRET` | Google OAuth client secret                                                                                                                           |
| `.env.test.local` | `TEST_DATABASE_URL`  | A **separate** database (e.g. a Neon `test` branch). Integration and E2E tests wipe it. Next.js skips `.env.local` in test mode, so it must go here. |

### Commands

- `npm run db:migrate`: create and apply a migration (`prisma migrate dev`)
- `npm test`: all Vitest projects (`unit`, `ui`, `int`); `npm run test:coverage` enforces 70% lines and branches
- `npm run test:e2e`: Playwright against `next dev` on port 3100, pointed at the test database
- `npm run format`: format the repo with Prettier

### CI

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

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
