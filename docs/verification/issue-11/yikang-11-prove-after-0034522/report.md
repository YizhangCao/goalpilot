# Issue #11: Goal list loses keyboard focus after Edit, Save, Cancel and Delete

Branch `yikang/11-prove-after` at `0034522`, checked on 2026-12-06. The app code is exactly the fix branch `yikang/11-goal-list-loses-keyboard-focus` at `57cf871`; the two commits on top add only `.claude/skills/prove-feature/`.

| #   | Criterion                                                                                                                                                                                                     | Kind                  | Verdict | Evidence                                                                                                                                                                                                                                             |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------- | ------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Opening the edit form (Enter or click on **Edit**) moves focus to that form's Title field.                                                                                                                    | browser               | PASS    | `1-edit-focuses-title.png`                                                                                                                                                                                                                           |
| 2   | After a successful **Save**, focus moves to that goal's **Edit** button.                                                                                                                                      | browser               | PASS    | `2-save-focuses-edit.png`                                                                                                                                                                                                                            |
| 3   | After **Cancel**, focus moves to that goal's **Edit** button.                                                                                                                                                 | browser               | PASS    | `3-cancel-focuses-edit.png`                                                                                                                                                                                                                          |
| 4   | After a failed Save (validation error), the form stays open and focus is not on `<body>`.                                                                                                                     | browser               | PASS    | `4-failed-save-focus.png`                                                                                                                                                                                                                            |
| 5   | After a delete is confirmed, focus moves to the next goal's **Edit** button, or to the previous goal's if the last one was deleted, or to the **New goal** Title field if the list is now empty.              | browser               | PASS    | `5a-delete-middle-focuses-next.png`, `5b-delete-last-focuses-previous.png`, `5c-delete-only-focuses-new-title.png`                                                                                                                                   |
| 6   | Dismissing the delete confirm leaves focus on **Delete** (already true, keep it).                                                                                                                             | browser               | PASS    | `6-dismiss-keeps-delete.png`                                                                                                                                                                                                                         |
| 7   | Component tests (Testing Library + `user-event`) cover each case with `toHaveFocus()`, and `e2e/goals.spec.ts` checks at least the Edit → Title and Save → Edit cases. The failing tests are committed first. | not browser-checkable | n/a     | The fix branch: `goal-list.test.tsx` and `goal-form.test.tsx` use `toHaveFocus()` for every case; `e2e/goals.spec.ts` checks Edit → Title, Save → Edit and the failed Save with `toBeFocused()`; each `test:` commit comes before its `fix:` commit. |

## What was seen

Same setup as run 1: three goals, `[verify] Goal A`, `B` and `C`, created through the page's own `POST /api/goals`, with focus read from `document.activeElement` after each step.

1. Enter on Goal A's **Edit**: focus on the Edit goal form's Title input (value `[verify] Goal A`). Opening Goal B's form by click later also focused its Title.
2. Progress 20, **Save**: the form closed, Goal A showed 20%, and focus was on Goal A's **Edit**.
3. Goal B, **Cancel**: focus on Goal B's **Edit**.
4. Goal B, empty Title, **Save**: the form stayed open with "Title is required", and focus stayed on **Save** (`aria-disabled="false"` once the request finished).
5. Confirmed deletes: deleting B (middle) focused C's **Edit**; deleting C (now last) focused A's **Edit**; deleting A (the only one) showed "No goals yet" and focused the New goal Title (`#new-goal-title`).
6. Dismissed the confirm on Goal B's **Delete**: focus stayed on that **Delete**, and all 3 goals remained.

## E2E test

`e2e/issue-11.spec.ts` (reused from run `yikang-11-prove-before-6c190b3`, unchanged): passed, 6 tests. It is byte-identical to the copy in that run's folder. Prettier and ESLint passed on it before the run. A copy of the spec as it ran is in this folder as `issue-11.spec.ts`.

The same spec failed 5 of its 6 tests before the fix. In run 1 the delete test stopped at case 5a, so cases 5b and 5c (lines 102–112) ran for the first time here, and passed.

## Console errors

One error: `Failed to load resource: the server responded with a status of 400 (Bad Request)` on `PATCH /api/goals/<id>`. It comes from the deliberately invalid Save in criterion 4, so it is expected.

## Process notes

- The first attempt at criterion 1 was invalid: the focus helper ran before the goal list had streamed in, so nothing was focused before Enter and no form opened. It was redone with the helper scoped to the `Goals` list, and the screenshot was replaced under the same name.
- Run 1's spec was taken from commit `dd58a3b` into the working tree before the run, so the tree had one intended untracked file at step 2.

**PROVEN**
