# HW5 Retrospective: Proving Features in a Real Browser

## What I built {#sec-what-i-built}

I built one custom skill, `/prove-feature <issue>`, and connected the Playwright MCP server to our GoalPilot repository. Our `/add-feature` skill already took issues through strict TDD, but it stopped at lint, unit tests and the build, so nothing looked at the page a user sees. `/prove-feature` reads an issue's acceptance criteria, checks each one in a real Chromium browser with a screenshot and a PASS or FAIL verdict, then turns the checks into a Playwright E2E spec. I ran it before and after each fix, with the same spec both times (@tbl-runs).

| Issue                    | Version | Before the fix           | After the fix                |
| ------------------------ | ------- | ------------------------ | ---------------------------- |
| #10, validation messages | v1      | NOT PROVEN               | PROVEN (PR #47)              |
| #11, keyboard focus      | v2      | NOT PROVEN (5 of 6 fail) | PROVEN (6 of 6 pass, PR #48) |

: The four `/prove-feature` runs {#tbl-runs}

## How the skill changed my workflow {#sec-workflow}

_Done now means done in the browser._ Issue #11 showed that green unit tests are not enough. The rule that focus must not fall to `<body>` after a failed Save had a component test that passed before any fix existed, because jsdom does not move focus off a button when the button becomes disabled. Chromium does, and only the browser check caught it.

_A checklist became one command._ Each run on #11 took 55 browser actions, from seeding data to reading `document.activeElement`. By hand, that work gets skipped; now it is one command with a report anyone can reread.

_The evidence has to fail first._ The habit I value most is "fail before, pass after, same spec": a reviewer can rerun both instead of taking my word for the fix.

_The skill learned from its own runs._ Every change in v2 came from friction in the v1 runs; two paid off on #11. Cleanup now runs before the E2E step. And a failing run now lists steps that never ran, which flagged two unchecked delete cases on `main`.

## What MCP integration enabled {#sec-mcp}

Before the MCP server, the agent could edit code but not use the app. Now it can click, type and take screenshots, which made three things possible: checking behaviour that only exists in a browser, such as the focus order behind all of #11; exploring before anything is scripted, which is how #11 was found; and leaving evidence anyone can review. The one setup problem, a shared MCP entry with a Windows-only command, I fixed with my own local-scope entry.

## What I would build next {#sec-next}

My main lesson: a rule that lives only in a skill's prose is the weakest kind of rule, because the agent can skip it. The pstack skill set [@tan2026] points the same way: it aims at "good, verifiable code" and starts every task with one mode skill that runs other skills as the steps need them. Next, I would move rules into code. For _hooks_, a `commit-msg` hook for the wording rules I checked by hand, and a `SessionStart` hook that prepares a fresh worktree, where every new worktree of mine failed first. For _sub-agents_, a verifier that runs `/prove-feature` without knowing the fix, since an author reads evidence kindly. For _skills_, a harness that owns launching, seeding and cleanup, and a link so `/add-feature` offers no PR until the browser check says PROVEN.

# References {.unnumbered}

::: {#refs}
:::
