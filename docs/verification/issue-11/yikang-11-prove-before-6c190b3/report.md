# Issue #11: Goal list loses keyboard focus after Edit, Save, Cancel and Delete

Branch `yikang/11-prove-before` at `6c190b3`, checked on 2026-12-06. The app code is exactly `origin/main` (`40be81f`); the two commits on top add only `.claude/skills/prove-feature/`.

| #   | Criterion                                                                                                                                                                                                     | Kind                  | Verdict | Evidence                                                                                                           |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------- | ------- | ------------------------------------------------------------------------------------------------------------------ |
| 1   | Opening the edit form (Enter or click on **Edit**) moves focus to that form's Title field.                                                                                                                    | browser               | FAIL    | `1-edit-focuses-title.png`                                                                                         |
| 2   | After a successful **Save**, focus moves to that goal's **Edit** button.                                                                                                                                      | browser               | FAIL    | `2-save-focuses-edit.png`                                                                                          |
| 3   | After **Cancel**, focus moves to that goal's **Edit** button.                                                                                                                                                 | browser               | FAIL    | `3-cancel-focuses-edit.png`                                                                                        |
| 4   | After a failed Save (validation error), the form stays open and focus is not on `<body>`.                                                                                                                     | browser               | FAIL    | `4-failed-save-focus.png`                                                                                          |
| 5   | After a delete is confirmed, focus moves to the next goal's **Edit** button, or to the previous goal's if the last one was deleted, or to the **New goal** Title field if the list is now empty.              | browser               | FAIL    | `5a-delete-middle-focuses-next.png`, `5b-delete-last-focuses-previous.png`, `5c-delete-only-focuses-new-title.png` |
| 6   | Dismissing the delete confirm leaves focus on **Delete** (already true, keep it).                                                                                                                             | browser               | PASS    | `6-dismiss-keeps-delete.png`                                                                                       |
| 7   | Component tests (Testing Library + `user-event`) cover each case with `toHaveFocus()`, and `e2e/goals.spec.ts` checks at least the Edit → Title and Save → Edit cases. The failing tests are committed first. | not browser-checkable | n/a     | The fix branch's test files and its commit order (`test:` commit before each `fix:`/`feat:` commit).               |

## Failures

Setup: three goals, `[verify] Goal A`, `B` and `C` (target dates Mar 1, 2 and 3, 2027), created through the page's own `POST /api/goals`. Focus was read with `document.activeElement` after each step.

1. Focused Goal A's **Edit** button and pressed Enter. The edit form opened, but `document.activeElement` was `<body>`. Expected: the form's Title field.
2. In Goal A's edit form, set Progress to 20 and clicked **Save**. The form closed and the goal showed 20%, but focus was on `<body>`. Expected: Goal A's **Edit** button.
3. Opened Goal B's edit form and clicked **Cancel**. The form closed and focus was on `<body>`. Expected: Goal B's **Edit** button.
4. In Goal B's edit form, cleared Title and clicked **Save**. The form stayed open with "Title is required" and Title marked invalid, but focus was on `<body>`. Expected: anywhere but `<body>`. The likely cause, not confirmed in code: the Save button is disabled while saving, and a focused button that becomes disabled loses focus.
5. Deleted goals with the confirm accepted:
   - 5a: deleted Goal B (middle). Focus was on `<body>`. Expected: Goal C's **Edit** button.
   - 5b: deleted Goal C (now the last). Focus was on `<body>`. Expected: Goal A's **Edit** button.
   - 5c: deleted Goal A (the only one). "No goals yet" showed, and focus was on `<body>`. Expected: the **New goal** form's Title field.

## E2E test

`e2e/issue-11.spec.ts` (new): failed, 6 tests (5 failed, 1 passed). Prettier and ESLint passed on it before the run. A copy of the spec as it ran is in this folder as `issue-11.spec.ts`.

The criterion 6 test passed, as in the browser check. Each failing test stopped at its first focus assertion, so the rest of that test is unchecked until a run where it passes:

- "opening the edit form moves focus to its Title field": stopped at line 40, `expect(form.getByLabel("Title")).toBeFocused()`. This is the last assertion.
- "after a successful Save, focus moves to that goal's Edit button": stopped at line 56, `expect(item.getByRole("button", { name: "Edit" })).toBeFocused()`. This is the last assertion.
- "after Cancel, focus moves to that goal's Edit button": stopped at line 68, `toBeFocused()` on Goal B's **Edit**. This is the last assertion.
- "after a failed Save, the form stays open and focus is not on body": stopped at line 84, `expect(page.locator("body")).not.toBeFocused()`. This is the last assertion.
- "after a delete is confirmed, focus moves to the next goal, the previous goal or the New goal Title": stopped at line 99 (case 5a, Goal C's **Edit**). **Cases 5b and 5c (lines 102–112) never ran** and are unchecked.

The test ran twice with the same result. The second run was only to collect the stopped-at lines in a short format.

## Console errors

One error: `Failed to load resource: the server responded with a status of 400 (Bad Request)` on `PATCH /api/goals/<id>`. It comes from the deliberately invalid Save in criterion 4, so it is expected.

## Process notes

- The first Save attempt in criterion 2 used the wrong argument name for the MCP click tool, so nothing was clicked. The screenshot taken then was replaced, under the same name, by one taken after the real Save.
- The worktree needed `npx prisma generate` before the dev server could serve `/api/goals`.

**NOT PROVEN**: criteria 1, 2, 3, 4 and 5 fail.
