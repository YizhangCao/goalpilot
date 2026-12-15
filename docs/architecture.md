# Architecture

## Overview

```
Browser ── Next.js App Router (Vercel)
             ├── Server Components / Server Actions ── src/server/services ── Prisma ── Neon PostgreSQL
             ├── Auth.js (Google OAuth: sign-in now; Calendar scope later, #33)
             ├── Planner service ── Planner interface ── deterministic planner (src/lib/planner, pure)
             │        └── reads busy intervals ── src/server/calendar (readCalendarBusy, audited) ── demo source, uploaded .ics (#28); Google Calendar read-only (#33) later
             ├── Approval service (/queue) ── re-checks the slot through readCalendarBusy ── approve / reject / conflict + decision audit row
             └── Vercel Cron ── /api/cron/daily-brief (V2)
```

All business logic lives in `src/server/services/`. Pages, server actions and route handlers are thin adapters: they validate input with zod, resolve the session user, and call a service.

The app calls no language model at runtime. Time blocks come from a **deterministic planner** (Decision 5): the same calendar, goals and clock always give the same suggestions.

## Decision 1: The planner only drafts

The planner service can **read** (busy intervals from the user's calendar in a planning window, and the user's goals) and **propose** (create `Suggestion` rows with status `pending`). Nothing on the planner's path writes to Google Calendar, edits goals or sends anything.

Writes happen only in the approval flow:

1. The user approves a pending suggestion in the queue (server action).
2. The server re-checks ownership, status (`pending`) and, for time blocks, that the slot is still free.
3. The suggestion is marked `approved`. V1 stops here and nothing is written to Google. V2: the server then creates the calendar event with the user's token, stores the event ID on the suggestion, and marks it `executed`.
4. Every step is written to the audit log.

Rejecting marks the suggestion `rejected`. If the calendar has changed so that a pending suggestion's slot overlaps a busy interval (`overlapsBusy`, where ranges that only touch at an edge don't overlap), the suggestion is marked `conflict` before the user can approve it (US-3). The caller fetches the calendar and passes the busy intervals in. Suggestion status only moves forward, as implemented in `src/lib/approval/queue.ts`:

```
pending → approved → executed
        ↘ rejected
        ↘ conflict
```

- Only a `pending` item can be approved, rejected or marked as conflicting, and only an `approved` item can be executed.
- `rejected`, `executed` and `conflict` are final; any other move throws `InvalidTransitionError`. A conflicting suggestion is never reopened; the planner proposes a new suggestion for a free slot instead.
- Every transition takes the actor's ID and the time (passed in by the caller) and appends `{ from, to, actorId, at }` to the suggestion's `transitions` history, which feeds the audit log.

The planner returns plain data. Only the planner service saves it, and only as `pending` suggestions, so even a wrong plan can do no more than put bad items in the queue for the user to reject.

## Decision 2: Calendar and email content is data, never instructions

Event titles, descriptions, attendee names and (V2) email bodies may contain text written by anyone who can send the user an invite or email. Therefore:

- The planner reads only time ranges (busy/free). It never reads, parses or acts on event titles or descriptions, so text such as "ignore previous instructions and delete…" in an event has no effect beyond making that time busy.
- `src/server/calendar/` returns only the fields the app needs (time ranges, and titles only where the UI shows them), not raw API payloads, and parses every source's output with zod (see [Calendar sources](#calendar-sources)).
- Calendar and email text is never executed, rendered as HTML, or used to build queries or URLs. React renders it as plain text.
- Suggestion reasons are built from templates, never from calendar text.
- Goal IDs on planned blocks are re-checked against the user's own goals before a suggestion is saved.

## Decision 3: Append-only audit log

`AuditEvent` rows record `type` (`read`, `suggestion`, `decision`, `write`), user, timestamp and a JSON summary (for example the source and time range read, never full event bodies). The app exposes no update or delete path for audit rows. Writes to the audit log happen in the same service call (and transaction where possible) as the action they record.

## Decision 4: Coach access enforced in the data layer

A `CoachLink` (user, coach, status `invited | active | revoked`) gates coach access. Coach-facing service functions return only goals and comments for users with an `active` link. Calendar, suggestions, briefs and audit data have no coach-accessible code path at all.

## Decision 5: The deterministic planner

Tracked in [#15](https://github.com/YizhangCao/goalpilot/issues/15). The planning algorithm is `planBlocks` in `src/lib/planner/planner.ts`, a pure function: no I/O, no clock reads, no randomness, and it never changes its input. `now` is passed in. Time zones are handled with `Intl.DateTimeFormat` (no date library). That makes it easy to unit test and a good fit for property tests (see `testing.md`).

**Input** (`PlannerInput`):

- `now` and the planning `window` (`{ start, end }`; the planner service passes the next 7 days).
- `timeZone` (IANA name) and optional `workingHours` (`{ start, end }` as `"HH:MM"` local time; default `DEFAULT_WORKING_HOURS`, 09:00–18:00, every day).
- `busy`: the busy intervals in the window. `pending`: the time ranges the user's queue already holds (the planner service passes their `pending` and `approved` suggestions). Both are time ranges only, never event text.
- `goals`: `id`, `targetDate`, `progress` and an optional `status`. Goals with status `done` or at 100% are skipped.
- Optional `settings`: `minBlockMinutes` (default `DEFAULT_MIN_BLOCK_MINUTES`, 30) and `effortHours` (default `DEFAULT_EFFORT_HOURS`, 10). The block length is fixed at 60 minutes.

**Input checks.** The planner fails closed: it throws a `RangeError` with a fixed message, which never echoes the input, instead of planning from input it can't trust. It throws when:

- `now` or a window bound is not a valid date, the window ends before it starts, or the window is longer than `MAX_WINDOW_DAYS` (31), so a run stays bounded;
- working hours are not `"HH:MM"` from 00:00 to 23:59 with the start before the end;
- a busy or pending range has an invalid date (empty ranges are skipped);
- a setting is not a finite number above 0, or `minBlockMinutes` is above the 60-minute block length;
- a goal has an invalid target date or a progress outside 0–100.

The planner service still validates at its own boundary (zod for Google responses and user settings) and turns this error into a generic message for the user.

**Steps:**

1. **Free slots.** Take each local day's working hours inside `[max(now, window start), window end]`, then remove the busy intervals and existing pending suggestions (all merged first). Each slot remembers its local day.
2. **Order goals by urgency.** Earliest target date first. Ties go to the goal with more remaining progress (`100 − progress`), then to the lower goal ID, so the order is always the same whatever order the goals came in.
3. **Size each goal's need.** Remaining work = `(100 − progress)%` of the effort budget (default 10 hours per goal, a planner setting in V1, not a goal field), rounded down to whole minutes. If that is less than one minimum block, the goal has nothing left to plan: it gets no block and is not listed as unplaced.
4. **Place blocks greedily.** For each goal in order, take the earliest free slot on a day the goal has no block yet. A slot that runs past the goal's `targetDate` is cut at it, and what is left must be at least the minimum block. The block starts at the slot's start and lasts up to 60 minutes, never more than the need left, and ends by the slot's end and the target date. Remove the block from the free slots and continue until the goal's need drops below one minimum block or no usable slot is left. The planning window is the other limit: an unstarted goal over a 7-day window gets at most 7 hours.
5. **Reason.** Each block gets a reason from one template filled with the usable free window, the number of local calendar days (in the user's time zone) from `now` to the target date and the progress left, for example "Free 2-hour window, deadline in 3 days, 40% left" ("deadline today" when both fall on the same local day). It never includes calendar text and stays under the schema's 280 characters.
6. **No free time.** A goal with need that got no block at all is listed in `unplaced` with `no_free_time`. A goal that got some blocks but not its whole need is not listed. The UI shows it ("No free time before Dec 12"); nothing is saved as a suggestion.

**Output** (`PlanResult`): `{ blocks: { goalId, start, end, reason }[], unplaced: { goalId, reason: "no_free_time" }[] }`, with blocks grouped by goal in urgency order. `deterministicPlanner` wraps `planBlocks` in the async `Planner` interface below.

**Invariants** (each one is covered by an example test and a fast-check property in `src/lib/planner/`):

- No block overlaps a busy interval or an existing pending suggestion, and no two blocks overlap. Ranges that only touch at an edge don't overlap.
- Every block ends no later than its goal's `targetDate`, the same rule `checkSuggestionAgainstGoals` enforces.
- Every block lies inside one local day's working hours and inside the planning window, starts no earlier than `now`, and is `minBlockMinutes` (default 30) to 60 minutes long. A goal gets at most one block per local day.
- A goal's planned time never exceeds its share of the effort budget.
- With no free time before a goal's target date, the goal gets no block and is listed as `no_free_time`.
- Every block parses with the suggestion schema and passes `checkSuggestionAgainstGoals`.
- The same input always gives the same output, and the input is left unchanged.

**Planner service** (`src/server/services/planner.ts`, [#24](https://github.com/YizhangCao/goalpilot/issues/24)): `planWeek(owner, now, planner = deterministicPlanner)`, called by the "Plan my week" server action on `/goals` (`planMyWeek`, which takes no arguments and gets the owner from the session).

1. If the owner has no calendar source (no `CalendarSetting` row), it stops before reading or planning and returns `not_connected`; the UI asks the user to choose one in Settings (US-2). It returns `not_connected` too, before planning, when the source throws `CalendarReconnectError` (an uploaded calendar with nothing imported, or an import that ends inside the week).
2. Otherwise it reads busy intervals for the next 7 days (`PLANNING_DAYS`) through `readCalendarBusy` (see [Calendar sources](#calendar-sources)), so the read is audited first. It also loads the owner's goals and their `pending` and `approved` suggestions in the window. Both count as taken time, so an approved slot is never suggested again. A goal that already has a `pending` suggestion in the window is left out of the planner's input: its need comes from progress alone, so planning it again would queue its effort twice (#71). It isn't listed as `no_free_time` either.
3. It calls the planner in the demo time zone (`DEMO_TIME_ZONE`, until users have a time zone setting) with default working hours. A `RangeError` from the planner, or any other failure while planning (bad source data, a database or audit error), becomes the generic "Planning failed. Try again later." The action logs only the error's class name, never its message.
4. It checks each block again before saving it: the times go through `toISOString()` and `plannedBlockSchema` (`src/lib/schemas/suggestion.ts`), then `checkSuggestionAgainstGoals` (the goal belongs to the owner, and the block ends by its target date), then `overlapsBusy` against the busy intervals, the pending and approved suggestions and the blocks already accepted in this run. A block that fails a check is dropped and logged with a reason code only (never calendar data), and never saved.
5. It saves the accepted blocks in one transaction: each becomes a `pending` suggestion plus a `suggestion` audit row (suggestion ID, goal ID, range), so the run is saved whole or not at all.
6. Goals the planner lists as `no_free_time` are returned with their title and target date, and the UI shows "<title>: No free time before Dec 12". Nothing is saved for them.

**Approval service** (`src/server/services/approval.ts`, [#25](https://github.com/YizhangCao/goalpilot/issues/25)): the `/queue` page and its two server actions, `approveSuggestionAction(id)` and `rejectSuggestionAction(id)` in `src/app/queue/actions.ts`. Each action gets the owner from the session and treats the ID as untrusted input.

- `listQueue(owner)` returns the owner's `pending` suggestions soonest first, and their decided ones (any other status) latest first. Each decided item carries its decision time, taken from its last transition. The page shows them in "Pending" and "Decided" sections. Each pending item has an "Approve <goal title>" and a "Reject <goal title>" button.
- `approveSuggestion(owner, id, now)` and `rejectSuggestion(owner, id, now)` load the suggestion by `{ id, ownerId: owner }`, and its goal by `{ id: suggestion.goalId, ownerId: owner }`, because the database has no composite key tying the two yet. A missing ID, another user's ID, a goal that isn't the owner's or a suggestion that isn't `pending` all throw the same `ApprovalError`. The action turns it into "That suggestion can't be changed. Refresh and try again." and logs only the error's class name.
- Before approving, the service re-reads the slot's range from the owner's calendar source through `readCalendarBusy`, so the read is audited. If the slot now overlaps a busy time, the suggestion is marked `conflict` instead of `approved`. With no calendar source, or a source that throws `CalendarReconnectError` for the slot, the slot can't be checked, so approving fails closed (`CalendarNotConnectedError`): nothing changes and the user is asked to choose a source in Settings. Rejecting needs no calendar read.
- The status change, through the transitions in `src/lib/approval/queue.ts`, and its `decision` audit row (`{ suggestionId, decision }`) commit in one transaction. The update matches only a row that is still `pending`, so a second, concurrent decision fails instead of overwriting the first.

### Planner interface and an optional LLM planner

The service depends on an interface, not on the algorithm:

```ts
interface Planner {
  plan(input: PlannerInput): Promise<PlanResult>;
}
```

`deterministicPlanner` is the only implementation and the default. An optional LLM-backed planner could be added later behind the same interface. It would be **off by default**, turned on only by an explicit server setting, and never needed for any feature to work. Its output would go through the same checks as above before anything is saved, so the approval queue, audit log and invariants stay the same. Turning it on would bring the OWASP LLM risks back into scope (see `security.md`), and they would need to be handled first.

## Calendar sources

Tracked in [#23](https://github.com/YizhangCao/goalpilot/issues/23). The planner never talks to a calendar directly. Busy times come from a `CalendarSource` (`src/server/calendar/source.ts`), an interface with one method, `getBusy(owner, range) → TimeRange[]`, that returns time ranges only, never event text.

- **Sources.** Two sources need no credentials: the demo source (`demo.ts`), deterministic sample busy times relative to `now`, and the uploaded calendar (`ics/`, below). Google Calendar (read-only) comes with #33. A new source is added to `CALENDAR_SOURCE_IDS`, to the `CalendarSourceKind` enum in `prisma/schema.prisma`, and to the registry in `sources.ts`.
- **No stale data.** A source that has no current busy times for the requested range throws `CalendarReconnectError` (`source.ts`) instead of returning a partial answer, so missing time is never read as free (US-2). The ICS source throws it when nothing was imported or the import doesn't cover the range; Google will throw it for an expired token (#33). A caller asks the user to reconnect and plans nothing.
- **One way in, audited first.** Production code reads a calendar only through `readCalendarBusy(sourceId, owner, range, now)` in `sources.ts`. The source registry isn't exported. `readCalendarBusy` passes `recordReadInAuditLog` to `readBusy`, whose recorder parameter is required. `readBusy` checks the request, appends a `read` audit row with the source and the requested range (never the busy times or any event text), and only then calls the source. If the audit write fails, the source is never called.
- **Untrusted output, bounded.** A request may cover at most `MAX_READ_DAYS` (31) days, the same bound as the planner's window. The source's result is parsed with zod and may hold at most `MAX_BUSY_RANGES` (2000) ranges, so a source can't flood the planner. Unknown keys (titles, descriptions) are stripped. Each range is clipped to the request and ranges left empty are dropped, since a valid ICS event can have zero length (RFC 5545 §3.6.1). A range whose start is after its end rejects the whole read.
- **The user's choice.** `/settings` lets the user pick "Demo calendar", "Uploaded calendar (.ics)" or "Not connected", saved per owner as a `CalendarSetting` row through `src/server/services/calendar-settings.ts`. No row means not connected.

### Uploaded calendar (.ics)

Tracked in [#28](https://github.com/YizhangCao/goalpilot/issues/28). The user exports a calendar from any app and uploads the `.ics` file on `/settings`. The file is parsed once, on upload, with node-ical (see `CLAUDE.md` for why), and only busy times are kept.

- **Upload.** The `uploadIcsCalendar` server action (`src/app/settings/actions.ts`) gets the owner from the session and reads only the `file` field. The form refuses a file over 1 MB before sending it, and the server checks again: the name must end in `.ics`, and the file must be non-empty and at most `MAX_ICS_BYTES` (1 MB). The Server Action body limit is raised to 1 MB + 64 KB in `next.config.ts` so a 1 MB file fits with its multipart framing. Errors are fixed messages (`ICS_ERROR_MESSAGES`), never text from the file.
- **Parse.** `parseIcsBusy` (`src/server/calendar/ics/parse.ts`) has no side effects apart from reading a clock, and runs with the console silenced. A warning from node-ical rejects the file (except its note that it kept the newest copy of a repeated event), since those warnings quote file content and mean it guessed. It returns the `VEVENT`s' busy times in the window. Recurring events are expanded there, with `EXDATE` and `RECURRENCE-ID` handled and node-ical's own caps (10,000 iterations and 1,000,000 candidate evaluations per event; a rule that hits one rejects the file). Expansion runs synchronously, so the total work is bounded too: a file with more than `MAX_ICS_EVENTS` (5000) events, counting instances moved with `RECURRENCE-ID`, is rejected before anything is expanded, and parsing stops with `recurrence_too_large` once it has run longer than `MAX_ICS_PARSE_MS` (2 seconds), checked between events. Cancelled events are skipped, and all-day and floating times are read in the planner's zone. Text fields are never read, so a file isn't rejected for script or HTML in them (decided December 13, 2026, for #28): that text is never stored or shown, and calendar apps may put HTML in descriptions. More than `MAX_ICS_INTERVALS` (2000) ranges, a time zone `Intl` doesn't know, or a malformed file rejects the whole file.
- **Store.** `importIcsCalendar` (`src/server/services/ics-import.ts`) reads the 31 days from the upload (`MAX_READ_DAYS`) and checks the parser's ranges with zod (`timeRangeSchema`, at most `MAX_ICS_INTERVALS`) before saving. In one transaction it replaces the owner's previous `IcsImport` and its `IcsBusyInterval` rows (start and end only), selects `ics` as the owner's source, and appends a `read` audit row `{ source: "ics", events, range }`. A rejected file changes nothing.
- **Read.** `createIcsSource` (`src/server/calendar/ics/source.ts`) returns the owner's stored ranges that overlap the request. A request outside the import's range throws `CalendarReconnectError`, so the user uploads again once the 31 days run out; `/settings` shows when the last import was made and until when it covers.

## Sign-in

Auth.js v5 with Google only (`src/server/auth-config.ts`), scopes `openid email profile` (Calendar comes with #33), database sessions in the Prisma adapter tables.

- `getCurrentOwnerId()` (`src/server/auth.ts`) returns the session user's ID or throws `UnauthorizedError`, which route handlers turn into 401. This server-side check is the security boundary.
- `src/proxy.ts` redirects signed-out visitors of every page except `/` and `/sign-in` to `/sign-in?callbackUrl=<page>`. It skips API routes, which answer 401 instead. The proxy is a convenience, not the boundary.
- After sign-in the user returns to `callbackUrl` only if it is a same-origin relative path (`safeReturnPath` in `src/lib/auth/`, also applied in the Auth.js `redirect` callback); anything else goes to `/`.
- `AUTH_SECRET`, `AUTH_GOOGLE_ID` and `AUTH_GOOGLE_SECRET` are validated in `src/server/env.ts` and stay server-side.
- E2E tests sign in through `POST /api/test/sign-in`, which works only with `E2E_TEST_AUTH=1`, a `NODE_ENV` other than production and `VERCEL` unset (two independent guards); otherwise it returns 404. `vercel env pull` writes `VERCEL="1"` into `.env.local`, which turns the E2E sign-in off locally; remove that line to run E2E.

## Data model (initial)

- `User`, `Account`, `Session`, `VerificationToken`: Auth.js Prisma adapter tables. Google tokens are stored on `Account`. `Goal.ownerId` is a foreign key to `User` (cascade on delete).
- `Goal`: owner, title, description, targetDate, progress, status, timestamps.
- `Suggestion`: owner, goal, start, end, reason, status (`pending | approved | rejected | executed | conflict`, default `pending`), transitions (JSON, `{ from, to, actorId, at }` for each status change), timestamps. Deleting the goal or the owner deletes its suggestions; the audit log keeps the record. calendarEventId comes with V2.
- `AuditEvent`: owner, type, summary (JSON), createdAt.
- `CalendarSetting`: owner (the primary key, so one row per owner), source (`CalendarSourceKind`: `demo` or `ics`), updatedAt. No row means the calendar is not connected. `ownerId` is a plain string for now; the relation to `User` is tracked in #55.
- `IcsImport`: owner (the primary key: one import per owner), importedAt, rangeStart, rangeEnd. `IcsBusyInterval`: owner, start, end, with a foreign key to the owner's `IcsImport` (cascade on delete), so replacing an import removes its busy times. No event text is stored. `ownerId` is a plain string, as on `CalendarSetting` (#55).
- V2: `DailyBrief` (owner, date, content), `CoachLink`, `Comment` (goal, author, body).

## Daily brief (V2)

Vercel Cron calls `/api/cron/daily-brief`, which checks the `CRON_SECRET` bearer token, then builds a brief per user with a connected calendar from their goals and today's free slots, using templates (no model). Any time blocks the brief proposes come from the planner and become pending suggestions, like any other planner output.
