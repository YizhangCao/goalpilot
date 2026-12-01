# Playwright MCP demo: checking `/goals` in a real browser

Claude Code used the Playwright MCP server (setup in [`mcp-setup.md`](mcp-setup.md)) to test the goals page by hand. The test ran against `npm run dev` on 2026-12-01 with the dev owner stub (`getCurrentOwnerId`) and the local test database. All data shown is made up. Screenshots are in [`screenshots/`](screenshots/).

Tools used: `browser_navigate`, `browser_snapshot` (accessibility tree), `browser_fill_form`, `browser_click`, `browser_press_key`, `browser_handle_dialog`, `browser_evaluate` (to read `document.activeElement` and ARIA attributes), `browser_console_messages`, `browser_take_screenshot`, and `browser_run_code_unsafe` (to type whole strings with real `page.keyboard` events in the keyboard pass).

## Steps and what I saw

| # | Step | What I saw | Screenshot |
| --- | --- | --- | --- |
| 1 | Open `/goals` | Heading "Goals", a "New goal" form (Title, Description (optional), Target date, Progress = 0, **Add goal**) and the empty-state text "No goals yet. Add one above." No console errors or warnings. Every input has a proper label in the accessibility tree. | [01](screenshots/01-empty-state.png) |
| 2 | Create a goal: "Finish HW5 MCP demo", a description, target date 2026-12-15 | The goal appeared in the list right away, without a reload: "Due Dec 15, 2026 · Not started", the description, a progress bar at 0%, and **Edit** / **Delete** buttons. The form reset. | [02](screenshots/02-goal-created.png) |
| 3 | Change progress: **Edit**, Progress 60, Status "In progress", **Save** | The list showed "In progress" and 60%. The progress bar has `aria-valuenow="60"` and a fill width of 60%. | [03](screenshots/03-progress-updated.png) |
| 4 | Edit the title to "Finish HW5 Playwright MCP demo" | The edit form was pre-filled with the current values (progress 60, status In progress). After **Save**, the heading and the progress bar's accessible name ("Progress for Finish HW5 Playwright MCP demo") both changed. | [04](screenshots/04-edit-title-form.png), [05](screenshots/05-title-edited.png) |
| 5 | Validation: empty title, target date 2026-12-20, progress 150 | `POST /api/goals` returned 400, which shows as one expected "Failed to load resource" console entry. Both fields got `aria-invalid="true"` and an `aria-describedby` link to their message. Title: "Title is required" (good). Progress: **"Too big: expected number to be <=100"** (zod's default wording, see Bug 1). With 12.5: **"Invalid input: expected int, received number"**. No goal was created. | [06](screenshots/06-validation-errors.png) |
| 6 | Keyboard only: create a goal | After reloading I used only Tab, typing and Enter. Tab order: Title → Description → Target date (Tab steps through the mm / dd / yyyy parts) → Progress → **Add goal**. Chromium's default focus ring is visible. Pressing Enter in the Progress field submits the form, and "Keyboard-only goal" was created. | [07](screenshots/07-keyboard-created.png) |
| 7 | Keyboard only: edit (progress 100, status Done) | Tab reaches each goal's **Edit** and **Delete** in reading order, and Enter opens the edit form. **Focus then drops to `<body>`** (see A11y 1). Chromium remembers where focus was, so the next Tab still lands in the edit form's Title field. Arrow keys change the Status select, and Enter on **Save** saved. The goal showed 100% and "Done". After saving, focus was on `<body>` again. Escape does not close the edit form. | [08](screenshots/08-keyboard-edit-form.png), [09](screenshots/09-keyboard-edited.png) |
| 8 | Keyboard only: delete | Enter on **Delete** opens the native confirm: `Delete "…"? This can't be undone.` Dismissing it kept the goal and left focus on **Delete**. Accepting removed the goal. Focus went to `<body>`. | n/a |
| 9 | Delete the last goal and reload | Accepting the confirm brought back the empty state. After a reload it was still empty, so the delete was saved to the database. | [10](screenshots/10-deleted-after-reload.png) |

Create, edit progress/status/title, delete with confirm, and persistence across a reload all worked.

## Bugs and accessibility problems found

### Bug 1: raw zod messages for invalid progress → [issue #10](https://github.com/YizhangCao/goalpilot/issues/10)

`progress` in `src/lib/schemas/goal.ts` is `z.number().int().min(0).max(100)` with no custom messages, so users see "Too big: expected number to be <=100" and "Invalid input: expected int, received number". The title field already has a friendly message ("Title is required"). The issue lists acceptance criteria for "Progress must be between 0 and 100" and "Progress must be a whole number", with schema tests written first.

### A11y 1: focus is lost after Edit, Save, Cancel and Delete (WCAG 2.4.3 Focus Order) → [issue #11](https://github.com/YizhangCao/goalpilot/issues/11)

`GoalItem` swaps the view for the form (and back) by unmounting the focused button, and nothing moves focus afterwards. In each case `document.activeElement` was `<body>`. Chromium's sequential focus starting point hides the problem for sighted keyboard users, but screen readers announce nothing, and the next Tab position may differ in other browsers. Suggested fix: when the form opens, focus its Title field (or the form heading). After Save or Cancel, focus the goal's **Edit** button. After Delete, focus the next goal or the list heading.

### A11y 2: validation errors aren't announced, and focus isn't moved to them (WCAG 4.1.3 Status Messages, 3.3.1 Error Identification) → [issue #12](https://github.com/YizhangCao/goalpilot/issues/12)

The field messages are plain `<p>` elements linked with `aria-describedby`, which is correct for when the user returns to the field. But they aren't in a live region, and the form doesn't move focus to the first invalid field. During the request the submit button is `disabled`, so focus ends up on `<body>`. A screen reader user hears nothing after pressing **Add goal**. Suggested fix: on a 400 response, focus the first field with `aria-invalid="true"`.

### A11y 3 (minor): repeated "Edit" / "Delete" button names (WCAG 2.4.6 Headings and Labels) → [issue #13](https://github.com/YizhangCao/goalpilot/issues/13)

With several goals, a screen reader's list of buttons shows "Edit, Delete, Edit, Delete" with no way to tell them apart. Suggested fix: add visually hidden text, for example "Edit *Finish HW5 Playwright MCP demo*". The progress bar already includes the goal's title in its name.

A11y 1–3 are filed as [#11](https://github.com/YizhangCao/goalpilot/issues/11), [#12](https://github.com/YizhangCao/goalpilot/issues/12) and [#13](https://github.com/YizhangCao/goalpilot/issues/13), labeled `accessibility`, each with acceptance criteria.

### Not bugs

- Status and progress are separate fields, so "Done" at 0% is possible. US-1 allows either kind of progress, so this is a design question, not a defect.
- The 400 console entry in step 5 is the browser logging the expected validation response.

## How this differs from our scripted E2E test (`e2e/goals.spec.ts`)

| | Playwright MCP session (this demo) | Scripted E2E test |
| --- | --- | --- |
| **Who drives** | Claude decides each step after reading the accessibility snapshot of the page. | A fixed script in `e2e/goals.spec.ts`. |
| **Purpose** | Exploration: try things the script doesn't cover (progress 150 and 12.5, keyboard-only use, where focus goes) and judge whether the result is *good*, not just present. | Regression: prove the core flow (create, sort by date, edit, re-sort, delete with dismiss and accept, reload) still works on every run. |
| **Assertions** | Human-style judgment: "this message is zod's default wording", "focus fell to `<body>`". These checks aren't written down anywhere and won't run again. | Exact checks (`toHaveCount`, `toContainText("50%")`) that fail CI when something breaks. |
| **What it caught** | Bug 1 and A11y 1–3. The script passes despite all four: it only checks that "Title is required" appears, never tries an out-of-range progress, and clicks with the mouse. | Sort order and re-sorting after a date change, which this session didn't focus on. |
| **Repeatable** | No. Results depend on the session, and some steps needed a second try (for example, the MCP server and my own code both tried to handle the confirm dialog; using `browser_handle_dialog` alone fixed it). | Yes. Deterministic, runs headless in CI against `npm run build && npm start`, and resets the data in `beforeEach`. |
| **Environment** | Dev server, one visible Chromium window, data left over from earlier steps. | Production build, test database cleaned before each test. |
| **Cost** | Many tool calls and a lot of model tokens per run. | Seconds of CI time. |

The two work together. The MCP session finds problems and shows what the page really looks like (roles, labels, focus), and those findings should become scripted tests. For example, issue #10's criteria can become an E2E step that checks the progress message, and the focus fixes can become `expect(page.getByLabel("Title")).toBeFocused()` checks once they land.
