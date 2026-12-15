# Individual reflection: Yikang Liu

I built GoalPilot's second user role and second calendar source: coach access and comments (#29, #30) and the `.ics` import (#28). I was also the partner reviewer, with 19 reviews on 14 of Yizhang's PRs. Claude Code wrote most of my code; I decided what it should build and checked that it did.

## Design: coach access (#29, #30)

The PRD says coach limits are enforced on the server, not hidden in the UI. I took that literally.

- **One door.** `coaching.ts` is the only code through which a coach reaches another user's data. It reads goals through a field allow list (title, target date, progress, status; no description), and its only write is a comment. Tests check its exports, imports and writes, so a later change can't quietly widen it.
- **No probing.** A user who never invited the coach, a revoked link and another user's goal all return `null`, like something that doesn't exist.
- **Invites without email.** Sending email is out of scope, so the user shares a one-time link. Only the token's hash is stored, and accepting is one conditional update, so a link works once even if two coaches click it at once.
- **Revoking works at once,** because every coach read checks for an active link instead of remembering access.

## Design: uploaded calendar (#28)

A calendar file can contain anything, so I treated it as untrusted input.

- **Keep only time.** The file is parsed once, on upload, and only start and end times are stored. Errors are fixed messages that never quote the file.
- **The library was my call.** Claude compared three. ical.js keeps time zones in a process-wide table, so one upload could change how another user's file parses; ts-ics expands recurrences in UTC with no cap. I chose node-ical and recorded why in `CLAUDE.md`.
- **Measure, then limit.** Yizhang's review found that expansion had no total bound. I measured first: 7,000 copies of his example rule took about 175 ms, but one rule repeating every second took 0.4 s. So there are two limits: 5,000 events, checked before expansion, and a 2-second budget.
- **Missing time isn't free time.** If the import doesn't cover the week, the source throws a reconnect error instead of returning nothing, so nothing is planned from a partial calendar.
- **I dropped a requirement.** #28 asked to reject files with HTML in their fields. That text is never stored or shown, and calendar apps put HTML in descriptions, so the check would only refuse real files. Yizhang agreed.

## What I learned

- **Watch a test fail.** My #63 test that a coach gets nothing from the queue or audit log passed at once. It proved something only after I removed each owner filter and saw it turn red.
- **Test at the boundary.** My 1 MB upload test passed because its file was 1 KB short; an exactly 1 MB file failed.
- **Ask the same review questions.** What happens the second time, at scale, or as another user? In #73 that showed approved blocks counted as taken time, not as work done, so a goal could be planned twice.

## Next time

- Write behavioral tests before review asks for them.
- Write every standup on the day; in Sprint 2 I wrote only two on time.
