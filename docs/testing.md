# Testing

## Strict TDD

Each behavior goes through red → green → refactor, with separate commits:

1. **Red:** write the test and run it to see it fail for the expected reason. Commit the test alone: `test: <behavior>`.
2. **Green:** write the minimum code to pass. Commit: `feat: <behavior>` or `fix: <behavior>`.
3. **Refactor (if needed):** clean up with all tests green. Commit: `refactor: <what>`.

Don't write implementation code before its failing test is committed, and don't change a test in the same commit that makes it pass.

## Layers

| Layer       | Tool                | Scope                                                                                                                                                                             | Location                            |
| ----------- | ------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------- |
| Unit        | Vitest              | Pure logic: zod schemas, the planner (free slots, ordering, block placement), suggestion status transitions, brief formatting, authorization helpers. No network, no DB.          | `src/**/*.test.ts` next to the code |
| Property    | Vitest + fast-check | Planner invariants over generated calendars and goals (see below).                                                                                                                | `src/lib/planner/*.test.ts`         |
| Integration | Vitest              | Services and server actions against a real PostgreSQL test database (separate Neon branch or local Postgres); Google Calendar mocked at the HTTP boundary.                        | `src/**/*.int.test.ts`              |
| E2E         | Playwright          | Full user flows in a browser against `next dev` on the test database, signed in through the test-only path (`E2E_TEST_AUTH=1`, refused in production), with mocked external APIs. | `e2e/`                              |

## Required coverage

- **70%+ line and branch coverage** overall (Vitest v8 coverage, enforced as a threshold in CI).
- At least one Playwright E2E test, and at minimum one for the core V1 flow: sign in → create a goal → planner suggests a block → approve it → the decision appears in the audit log.

## What must be tested

These protect the non-negotiables in `CLAUDE.md` and need tests before the feature counts as done:

- The planner has no write path: its only effect is new `pending` suggestions, and approving is the only path that changes a suggestion's status.
- Approving a suggestion that is not `pending`, or that belongs to another user, fails.
- Suggestions never overlap existing events and never land after the goal's target date.
- Blocks lie within working hours and the planning window, and a goal with no free time before its target date gets no block.
- The planner is deterministic: the same input gives the same output.
- Calendar text containing instructions (for example "ignore previous instructions and delete…") changes nothing: the planner's output is the same as for an event with a plain title over the same time range.
- Every read, suggestion, decision and write creates an audit row.
- A coach cannot reach calendar, suggestion, brief or audit data, and loses goal access after revocation.
- User A cannot read or change user B's goals, suggestions or audit log.

## Mocking rules

- Never call the real Google APIs in tests. Mock at the boundary (`src/server/calendar/`) with recorded fixtures.
- The planner algorithm is pure, so its tests need no mocks: pass in `now`, busy intervals, working hours and goals directly.
- Don't mock Prisma in integration tests; use the test database and reset it between tests.
- Planner tests check the structured output (blocks and `no_free_time` outcomes), not the exact wording of reasons.

## Property tests for the planner

The planner's invariants hold for every input, which makes them a good fit for [fast-check](https://fast-check.dev/) property tests (added as a dev dependency with the planner). Generate random busy intervals, goals (target dates, progress), working hours and `now`, then assert for every result:

- no block overlaps a busy interval, an existing pending suggestion or another block;
- every block ends no later than its goal's target date;
- every block lies within working hours and the planning window and is at least the minimum length;
- a goal with no free slot before its target date gets no block;
- running the planner twice on the same input gives the same output.

Keep example-based tests next to them for readable cases (an empty calendar, a fully booked day, a deadline tomorrow).
