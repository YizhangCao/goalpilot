# HW5 Retrospective: Proving Features in a Real Browser

## What I built {#sec-what-i-built}

I built one custom skill, `/prove-feature <issue>`, and connected one MCP server, Playwright, to the GoalPilot repository. Our existing `/add-feature` skill takes an issue through strict TDD but stops once lint, unit tests and the build pass; nothing checked the page a user sees. `/prove-feature` reads an issue's acceptance criteria, starts the app, checks each criterion in a real Chromium browser through the MCP server, saves a screenshot per criterion, gives each a PASS or FAIL verdict, and turns the checks into a Playwright E2E spec. I ran it on `main` before each fix and on the fix branch after it, with the same spec both times (@tbl-runs).

| Issue                    | Version | Before the fix                | After the fix                            |
| ------------------------ | ------- | ----------------------------- | ---------------------------------------- |
| #10, validation messages | v1      | NOT PROVEN                    | PROVEN (PR #47)                          |
| #11, keyboard focus      | v2      | NOT PROVEN, spec fails 5 of 6 | PROVEN, same spec passes 6 of 6 (PR #48) |

: The four `/prove-feature` runs {#tbl-runs}

## How the skill changed my workflow {#sec-workflow}

**The definition of done moved.** Before, "done" meant green unit tests. In issue #11, the rule that focus must not fall to `<body>` after a failed Save had a component test that passed before any fix existed, because jsdom does not move focus off a button when it becomes disabled. Chromium does. Only the browser check caught it.

**One command replaced a manual checklist.** Each issue #11 run was 55 browser actions: creating test data, pressing keys, reading `document.activeElement`, taking screenshots, cleaning up. Doing that twice by hand, carefully, is the kind of work that gets skipped. Now it is one command and a report anyone can reread.

**Evidence fails first.** The habit I value most is "fail before, pass after, same spec". A reviewer can rerun both, so "this fixes #11" rests on something they can check, not on my word.

**The skill improved from its own runs.** v2's changes come from friction in the v1 runs, each tied to evidence in `CHANGELOG.md`. Two paid off on issue #11. Cleanup now runs before the E2E step, because the test runner starts its own dev server and Next.js refuses a second one in the same folder. And a failing test now reports which steps never ran: on `main` the delete test stopped at its first case, so the report flagged two delete cases as unchecked. They ran for the first time after the fix and passed; without the rule, a hidden failure there would have looked like a pass.

## What MCP integration enabled {#sec-mcp}

Before the MCP server, the agent could edit code and run tests but could not use the app. With Playwright MCP it navigates, clicks, types, handles confirm dialogs, reads the accessibility tree and console, evaluates `document.activeElement` and saves screenshots. That made three things possible:

- **Checking behaviour that only exists in a browser.** Focus order is the whole of issue #11, and the unit-test environment gets it wrong.
- **Exploring before scripting.** Issue #11 was found during an exploratory MCP walkthrough, before anyone wrote a test for it.
- **Evidence a human can review** without running anything: a screenshot and a verdict per criterion.

Setup had one real problem: the repository's shared MCP entry used a Windows-only command. I added my own entry at local scope, which wins on my machine and leaves my teammate's setup untouched. The session also had limits: element references go stale after each re-render, so v2 requires a fresh snapshot, and one check ran before the list had loaded and had to be redone.

## What I would build next {#sec-next}

My main lesson is that a rule written only in a skill's prose is the weakest kind of rule, because the agent can skip it. Effort is better spent on checks that fail loudly, keeping prose for judgement. I take this direction from the pstack skill set [@tan2026], which aims at "good, verifiable code" and starts every task with one mode skill that picks a playbook and runs other skills as the steps need them. So the next steps move rules out of text and into code.

- **Hooks.** A `commit-msg` hook for the wording and attribution rules I checked with `grep` by hand before every commit. A `SessionStart` hook that, in a fresh worktree, runs `prisma generate` and names any missing environment file; every new worktree failed this way. A `PostToolUse` hook that formats files on write, so no skill has to remember Prettier.
- **Sub-agents.** An independent verifier with only the Playwright tools and a fresh context, which runs `/prove-feature` without knowing what the fix was meant to do, since the agent that wrote a fix tends to read evidence as a pass. An adversarial reviewer that tries inputs the spec does not cover, such as double-clicks and keyboard-only paths.
- **More skills.** A small verification harness that owns "launch, seed `[verify]` data, drive, clean up" so `/prove-feature` stops re-deriving it, and a link from `/add-feature` so a branch is not offered for a PR until the browser check says PROVEN.

# References {.unnumbered}

::: {#refs}
:::
