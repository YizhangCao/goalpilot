# Issue #10: Goal form shows raw zod messages for invalid progress

Branch `yikang/hw5-prove-feature` at `01deab3`, checked on 2026-12-06.

| #   | Criterion                                                                                                                                         | Kind                  | Verdict | Evidence                                                                                                                                         |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1   | Progress above 100 or below 0 shows "Progress must be between 0 and 100" on both the New goal and Edit goal forms.                                | browser               | FAIL    | `1-progress-out-of-range-new.png`, `1-progress-out-of-range-edit.png`                                                                            |
| 2   | A non-whole number (for example `12.5`) shows "Progress must be a whole number".                                                                  | browser               | FAIL    | `2-progress-not-whole-number.png`                                                                                                                |
| 3   | The messages come from `goalCreateSchema` / `goalUpdateSchema`, so `POST /api/goals` and `PATCH /api/goals/:id` return them in `fields.progress`. | not browser-checkable | n/a     | Code structure and API response: check with schema unit tests in `src/lib/schemas/goal.test.ts` and route tests for `POST` / `PATCH /api/goals`. |
| 4   | The field still gets `aria-invalid="true"` and `aria-describedby` pointing to the message.                                                        | browser               | PASS    | `4-aria-invalid-describedby.png`                                                                                                                 |
| 5   | Unit tests in `src/lib/schemas/goal.test.ts` cover the out-of-range and non-integer messages (red commit first, per `docs/testing.md`).           | not browser-checkable | n/a     | Unit tests and git history: run `npx vitest run src/lib/schemas/goal.test.ts` and read the commit order.                                         |
| 6   | No other user-facing goal error shows zod's default wording (check targetDate, description and status too).                                       | browser               | FAIL    | `6-target-date-default-message.png`                                                                                                              |

## Failures

**1.** On the New goal form I entered title `[verify] progress range`, target date `2027-01-15` and Progress `150`, then clicked **Add goal**. The page showed "Too big: expected number to be <=100". With Progress `-5` it showed "Too small: expected number to be >=0". On the Edit goal form of a valid `[verify]` goal, Progress `150` then **Save** showed "Too big: expected number to be <=100". The issue expects "Progress must be between 0 and 100" in every case.

**2.** On the New goal form, Progress `12.5` then **Add goal** showed "Invalid input: expected int, received number". The issue expects "Progress must be a whole number".

**6.** On the New goal form, title `[verify] empty date` with the target date left empty, then **Add goal**, showed "Invalid input" under Target date. That is zod's default wording; the issue expects a plain-language message. Description (`maxlength=2000`, the schema's limit), title (`maxlength=200`) and status (a select of the three valid values) can't be given an invalid value through the form, so no error for them can be reached in the browser.

## E2E test

`e2e/issue-10.spec.ts`: failed, 4 tests (3 failed, 1 passed), matching the browser verdicts.

> Note added after the run: the test as run here is kept in this folder as `issue-10.spec.ts`. A corrected version (its `openEditForm` helper now resets Progress) was committed to PR #47; see `../fix-branch/report.md`.

- Criterion 1: failed. "Progress must be between 0 and 100" not found on the New goal form.
- Criterion 2: failed. "Progress must be a whole number" not found.
- Criterion 4: passed.
- Criterion 6: failed. The target date message was "Invalid input".

The first run could not launch Chromium because Playwright 1.65.1's browser binary was not installed. The result above is from the re-run after `npx playwright install chromium`.

Process note: `npx playwright test` starts its own `next dev` (port 3100), and Next.js refuses a second dev server in the same folder. So step 5 (delete `[verify]` records, close the browser, stop the dev server) ran before the E2E run, not after it.

## Console errors

Five `Failed to load resource: the server responded with a status of 400 (Bad Request)` errors, one for each invalid submit (`POST /api/goals` four times, `PATCH /api/goals/<id>` once). These are the expected validation responses. No other errors.

**NOT PROVEN**: criteria 1, 2 and 6 failed.
