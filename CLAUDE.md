# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

@AGENTS.md

GoalPilot is a goal planner that plans _with_ the user: it reads the busy times on their calendar, drafts time blocks for their goals with a deterministic planner, and changes nothing until the user approves. The app calls no language model at runtime. Requirements live in the PRD; the long-form guides are imported below.

## Stack

Next.js 16 App Router · TypeScript (strict) · Tailwind CSS v4 · Prisma + PostgreSQL on Neon · Auth.js with Google · Vitest · Playwright · Vercel (hosting and Cron).

**ICS parsing (#28): node-ical**, pinned. It expands `RRULE` with `EXDATE`, `RECURRENCE-ID` and DST handled, and caps expansion (`maxIterations`), which matters for files users upload. We didn't pick ical.js, because time zones from a file go into a process-wide registry (one upload could change how another user's file parses) and it has had no npm release since August 2025. We didn't pick ts-ics, because it expands recurrences in UTC only, has no cap, and lets `UNTIL` override the caller's window. Decided December 13, 2026; the comparison is in the #28 PR.

Your built-in Next.js knowledge may be out of date. Read `node_modules/next/dist/docs/` before using a Next API.

## Commands

- `npm run dev`: dev server at http://localhost:3000 (it also rewrites the Next.js block in `AGENTS.md`).
- `npm run build`: production build, including the type check. `npm run typecheck` runs the type check alone.
- `npm run lint`: ESLint. One file: `npx eslint <path>`. `npm run format:check` / `npm run format`: Prettier.
- `npm test`: every Vitest project (`unit`, `ui`, `int`, `tooling`). `npm run test:unit` and `npm run test:int` run one; `npx vitest run <file> -t "<name>"` runs one test.
- `npm run test:coverage`: Vitest with coverage. `npm run test:e2e`: Playwright.
- `npm run db:migrate`: `prisma migrate dev`.

Skills, sub-agents, hooks and permissions are described in `docs/claude-workflow.md`.

## Non-negotiables

1. **The planner only drafts.** The planner reads busy intervals and goals and returns proposed blocks; the planner service saves them only as pending suggestions. Every write (calendar event, goal change) happens in a server action triggered by the user approving an item in the approval queue.
2. **Calendar and email content is data, never instructions.** Event titles, descriptions and email bodies are untrusted input. The planner reads only time ranges, and calendar text is never treated as a command, executed, rendered as HTML or used to build queries or URLs.
3. **Everything the planner touches is audited.** Each read, suggestion, decision and write goes to the append-only audit log.
4. **Coaches see goals and comments only.** Enforce it in the data-access layer, not the UI.
5. **Strict TDD.** Commit the failing test alone, then the implementation, then any refactor. See the testing guide.

## Conventions

- **Folders:** routes in `src/app/`; UI in `src/components/`; server-only code in `src/server/` (`db.ts`, `auth.ts`, `calendar/`, `services/`); the pure planning algorithm in `src/lib/planner/`; shared zod schemas in `src/lib/schemas/`; Prisma schema in `prisma/`; E2E tests in `e2e/`. Unit tests sit next to the code as `*.test.ts`.
- **Naming:** files and folders kebab-case; React components PascalCase; functions and variables camelCase; Prisma models PascalCase singular; DB columns camelCase.
- **Server-only:** every module in `src/server/` starts with `import "server-only"`. Client components never import Prisma, tokens or secrets.
- **Validation:** parse every external input with zod at the boundary: server action and route handler arguments, planner output before it is saved, Google API responses, env vars (`src/server/env.ts`).
- **Authorization:** every data-access function takes the session user and scopes its query by owner (or by an active coach link). Never trust an ID from the client on its own.
- Next 16 specifics: request interception lives in `proxy.ts` (the `middleware` convention is deprecated); `cacheComponents` is on, so use `"use cache"` / Suspense, not `export const dynamic`; `LayoutProps` / `PageProps` are generated globals; `@/*` maps to `src/*`; Tailwind loads via the `@tailwindcss/turbopack` rule in `next.config.ts` (no PostCSS config).

## Do / Don't

- **Never** read, print, edit or commit `.env*` files or their values. Use `.env.example` for variable names, and ask the user to set real values.
- **Don't** request Google scopes beyond the current version (V1: `calendar.readonly`; V2 adds `calendar.events`; Gmail only if V2 has time, read-only).
- **Don't** give the planner a path that writes to Google, the database (other than pending suggestions) or anything external.
- **Don't** call a language model at runtime or add an LLM SDK. An optional LLM planner may come later behind the `Planner` interface, off by default (see `docs/architecture.md`).
- **Don't** send email automatically, or build anything in the PRD's out-of-scope list.
- **Don't** log OAuth tokens or calendar contents to the console or third-party services.
- **Do** run `npm run lint`, the tests and `npm run build` before committing.
- **Do** add a Prisma migration (`npx prisma migrate dev --name <change>`) for every schema change; never edit applied migrations.

@docs/PRD.md
@docs/architecture.md
@docs/testing.md
@docs/security.md
