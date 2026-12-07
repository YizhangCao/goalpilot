# Issue #10: Goal form shows raw zod messages for invalid progress

Branch `yikang/10-progress-messages` at `c3f9ebc` (PR #47), checked on 2026-12-06.

| #   | Criterion                                                                                                                                         | Kind                  | Verdict | Evidence                                                                                                                |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------- | ------- | ----------------------------------------------------------------------------------------------------------------------- |
| 1   | Progress above 100 or below 0 shows "Progress must be between 0 and 100" on both the New goal and Edit goal forms.                                | browser               | PASS    | `1-progress-out-of-range-new.png`, `1-progress-out-of-range-edit.png`                                                   |
| 2   | A non-whole number (for example `12.5`) shows "Progress must be a whole number".                                                                  | browser               | PASS    | `2-progress-not-whole-number.png`                                                                                       |
| 3   | The messages come from `goalCreateSchema` / `goalUpdateSchema`, so `POST /api/goals` and `PATCH /api/goals/:id` return them in `fields.progress`. | not browser-checkable | n/a     | Route tests in `src/app/api/goals/route.int.test.ts` and `src/app/api/goals/[id]/route.int.test.ts` (commit `b122fb5`). |
| 4   | The field still gets `aria-invalid="true"` and `aria-describedby` pointing to the message.                                                        | browser               | PASS    | `4-aria-invalid-describedby.png`                                                                                        |
| 5   | Unit tests in `src/lib/schemas/goal.test.ts` cover the out-of-range and non-integer messages (red commit first, per `docs/testing.md`).           | not browser-checkable | n/a     | `goal.test.ts`; the test commits `75b6cb8` and `7184580` come before the fix commits `bc1837e` and `b192fe7`.           |
| 6   | No other user-facing goal error shows zod's default wording (check targetDate, description and status too).                                       | browser               | PASS    | `6-target-date-plain-message.png`                                                                                       |

## What I saw

**1.** New goal form, title `[verify] progress range`, target date `2027-01-15`: Progress `150` and then `-5`, each followed by **Add goal**, showed "Progress must be between 0 and 100". On the Edit goal form of a valid `[verify] edit target` goal, Progress `150` then **Save** showed the same message.

**2.** Progress `12.5` showed "Progress must be a whole number" on the New goal form (**Add goal**) and on the Edit goal form (**Save**).

**4.** After the 12.5 submit on the New goal form, the Progress input had `aria-invalid="true"` and `aria-describedby="_R_59bn5rlb_-progress-error"`; the element with that id holds "Progress must be a whole number" (read with `browser_evaluate`).

**6.** Title `[verify] empty date` with the target date left empty, then **Add goal**, showed "Target date is required" under Target date, and the field was marked invalid. Description (`maxlength=2000`), title (`maxlength=200`) and status (a select of the three valid values) can't be given an invalid value through the form, so their messages are checked by the unit tests in `goal.test.ts` instead.

## Failures

None.

## E2E test

`e2e/issue-10.spec.ts`: passed, 4 tests.

This is the spec from the run on `main`, with two changes:

- **A bug fix in the test.** The first run against this branch failed criterion 1 after its New goal form checks had passed: `openEditForm` filled only the title and date, so Progress still held `-5` from the step before, the "edit target" goal was rejected, and the Edit button never appeared. On `main` the test had stopped at its first assertion, so this line had never run. The helper now sets Progress to `10` before **Add goal**. On `main` the test still fails at its first assertion, before the helper, so the earlier verdict doesn't change.
- **Formatting.** One line reflowed to pass `prettier --check`.

As on `main`, the browser checks and cleanup ran before the E2E run, because `npx playwright test` starts its own `next dev` in the same folder.

## Console errors

Six `Failed to load resource: the server responded with a status of 400 (Bad Request)` errors, one for each invalid submit (`POST /api/goals` four times, `PATCH /api/goals/<id>` twice). These are the expected validation responses. No other errors.

**PROVEN**
