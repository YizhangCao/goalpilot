# HW5 evidence: the skill and the MCP server in action

## The skill and the MCP server

These pages show real output, rendered as-is and captured through the Playwright MCP server. Nothing in them is typed by hand.

| Screenshot                                                     | What it shows                                                                                                                                                                                                                                               | Source                                                                                                   |
| -------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| [01-mcp-config.png](screenshots/01-mcp-config.png)             | The Playwright MCP server at local scope, connected, pinned to `@playwright/mcp@0.0.86`; the `/prove-feature` frontmatter whose `allowed-tools` are the MCP browser tools; the skill folder with v2 (`SKILL.md`), v1 (`versions/v1.md`) and `CHANGELOG.md`. | `claude mcp get playwright`, `head` and `ls` in the issue #11 worktree, 2026-12-06                       |
| [02-run1-mcp-calls.png](screenshots/02-run1-mcp-calls.png)     | `/prove-feature 11` on `main`'s code: all 55 MCP calls in order. Every focus reading is `<body>` (red) except after a dismissed delete confirm (green). Calls 10–12 are the run's own mistake: the wrong argument name, recorded in the report.             | The session transcript, every Playwright MCP call up to `browser_close`                                  |
| [03-run3-mcp-calls.png](screenshots/03-run3-mcp-calls.png)     | The same check on the fix branch: 55 MCP calls, every focus reading on the expected control. Calls 4–7 are one invalid first attempt (the helper ran before the list streamed in), redone in calls 9–12.                                                    | Same transcript, second run                                                                              |
| [04-e2e-before-after.png](screenshots/04-e2e-before-after.png) | The spec the skill wrote in run 1, run unchanged on both branches: 5 failed / 1 passed before the fix, 6 passed after it.                                                                                                                                   | Fresh `npx playwright test e2e/issue-11.spec.ts` on `yikang/11-prove-before` and `yikang/11-prove-after` |

## What the skill saw in the browser

These are the screenshots and reports `/prove-feature` saved itself, one folder per run:

- Issue #10, v1: [`main`](../verification/issue-10/main/report.md) (NOT PROVEN), [fix branch](../verification/issue-10/fix-branch/report.md) (PROVEN)
- Issue #11, v2: [before the fix](../verification/issue-11/yikang-11-prove-before-6c190b3/report.md) (NOT PROVEN), [after the fix](../verification/issue-11/yikang-11-prove-after-0034522/report.md) (PROVEN)

The fix itself is PR #48. MCP setup: [`mcp-setup.md`](mcp-setup.md). Decisions: [`decisions.md`](decisions.md). Retrospective: [`retrospective.md`](retrospective.md).
