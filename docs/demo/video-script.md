# GoalPilot demo video: script and shot list

Target length: **8 minutes 30 seconds** (allowed 7–9). Recorded by Yizhang alone, screen plus voice-over.

- Production: [goalpilot-cs-6983.vercel.app](https://goalpilot-cs-6983.vercel.app)
- Repo: [github.com/YizhangCao/goalpilot](https://github.com/YizhangCao/goalpilot)
- Blog draft: [docs/blog/draft.md](../blog/draft.md)

## Pre-recording checklist

**Data**

- [ ] Sign in to production with the demo Google account, not a personal one.
- [ ] Start from fresh account data: no goals, an empty queue and an empty audit log. Delete leftover goals from earlier runs (their suggestions go with them). The audit log keeps old rows by design, so if it isn't empty, use a new demo account.
- [ ] Settings shows **Not connected** before you start, so shot A3 can switch it.
- [ ] Click **Plan my week** once; one click is enough. Since PR #73 merged, a second click adds no duplicate blocks (#71), so it's safe to show that too.
- [ ] Pick a goal title and target date in advance: "Thesis draft", target date 5 days from today. Add a second goal due today with progress 0 for the no-free-time message (shot A5), and record after working hours end (18:00 Pacific) so it has no time left.

**Screen**

- [ ] Close every tab and window that shows email, Slack, the Vercel or Neon dashboards, `.env*` files or any token. Check the taskbar too.
- [ ] Hide the browser bookmarks bar (Ctrl+Shift+B), and use a browser profile with no other accounts signed in.
- [ ] Browser zoom 125%, terminal font 16 pt or larger, editor font 16 pt.
- [ ] Turn off notifications (Windows Focus).
- [ ] Prepare the tabs for Part B in order: CLAUDE.md on GitHub, the #63 review, the CI run and AI review comment on a merged PR, `docs/process/worktrees.md` on GitHub.
- [ ] Terminal open in `D:\code\goalpilot` on a clean `main`, with an empty scrollback.
- [ ] Dry run once with a timer.

## Part A: the app on production (about 4:10)

| #   | Time      | On screen                                                                             | Say                                                                                                                                                                                                                                                                              |
| --- | --------- | ------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A1  | 0:00–0:25 | Landing page at the production URL                                                    | "Hi, I'm Yizhang. This is GoalPilot, which Yikang Liu and I built. It reads the busy times on your calendar and suggests time blocks for your goals. But it never changes anything until you approve it."                                                                        |
| A2  | 0:25–0:45 | Click Sign in, pick the demo Google account, land on Goals                            | "Sign-in is Google only. For now the app asks only for your basic profile. Calendar access comes later and will be read-only."                                                                                                                                                   |
| A3  | 0:45–1:10 | Settings: switch Calendar source from Not connected to Demo calendar, save            | "Before the planner can run, I choose a calendar source. The demo calendar has sample busy times, so anyone can try it without connecting a real calendar. If nothing is connected, the planner refuses to plan and asks you to pick one."                                       |
| A4  | 1:10–1:40 | Goals: add "Thesis draft", target date in 5 days, progress 0; then the due-today goal | "I'll add a goal with a title, a target date and progress. And a second one that's due today."                                                                                                                                                                                   |
| A5  | 1:40–2:20 | Click Plan my week once. Show the result and the "No free time before …" line         | "Plan my week runs a deterministic planner. There's no language model. It finds free slots in working hours, puts the nearest deadline first, and gives each goal at most one block a day. The goal due today has no time left, so it says so instead of overlapping a meeting." |
| A6  | 2:20–2:45 | Approval queue: pending items with goal, time and reason                              | "Everything it suggests lands here as pending. Each item has a reason built from a template, like 'Free 2-hour window, deadline in 5 days, 100% left'. The reason never includes calendar text."                                                                                 |
| A7  | 2:45–3:20 | Approve one item, then reject another; both move to Decided with a time               | "I approve this one and reject that one. Before approving, the server re-reads the calendar. If the slot isn't free anymore, the item is marked as a conflict instead of approved. Decided items keep their status and decision time."                                           |
| A8  | 3:20–4:10 | Audit log: show All, then filter Read, Suggestion and Decision                        | "Everything the planner touches is in the audit log: each calendar read with its time range, each suggestion and each decision. You can filter by type, and there's no way to edit or delete entries in the app."                                                                |

## Part B: how we built it with Claude Code (about 4:00)

| #   | Time      | On screen                                                                                                  | Say                                                                                                                                                                                                                                                                            |
| --- | --------- | ---------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| B1  | 4:10–4:45 | `CLAUDE.md` on GitHub: Non-negotiables, then the `@docs/…` imports at the bottom                           | "We built this with Claude Code. CLAUDE.md is the starting context for every session. It has five non-negotiables, like 'the planner only drafts' and strict TDD, and it imports the PRD, architecture, testing and security docs."                                            |
| B2  | 4:45–5:25 | Terminal: `git log --oneline -6 -- src/server/services/approval.ts` showing test/feat pairs                | "Every behavior is two commits. First the failing test alone, then the code that makes it pass. Here's the approval service: test, feat, test, feat. Our /add-feature skill runs one cycle per acceptance criterion."                                                          |
| B3  | 5:25–6:05 | PR #63: the AI-assisted review, scroll the criteria table and one finding                                  | "Reviews go through our /review-pr skill in a separate session. It reads the PR without running its code and checks each acceptance criterion. It never approves or merges; a person does that. This one asked for tests that a coach can't reach the queue or the audit log." |
| B4  | 6:05–6:50 | A merged PR's Checks tab: all jobs green; then the Gemini AI review comment                                | "CI runs lint, the type check, unit and integration tests with a 70% coverage threshold (we're around 92), Playwright, npm audit, Gitleaks and CodeQL. An AI review job posts a comment on each PR. It uses Gemini on a free key, because we kept to free services."           |
| B5  | 6:50–7:30 | `docs/process/worktrees.md`: the worktree list screenshot and the Integration section                      | "We built the planner and the audit log at the same time in two git worktrees with two Claude sessions. Merging them back is where the real conflicts were, in the Prisma schema and the sign-in flow. This doc records what we'd do differently."                             |
| B6  | 7:30–8:05 | Claude Code: ask it to read `.env.local`; the PreToolUse guard refuses. Show `.claude/settings.json` hooks | "Hooks enforce the rules. This guard refuses to read .env files or force-push. Other hooks format every edited file and run the tests before Claude stops. And a Gitleaks pre-commit hook checks for secrets."                                                                 |
| B7  | 8:05–8:30 | README or production URL, then the repo                                                                    | "That's GoalPilot: a planner that drafts, a queue where you decide, and a log of everything. The link and the repo are in the description. Thanks for watching."                                                                                                               |

## Notes for recording

- In B6, the refusal message must be the only output on screen. Don't open any `.env*` file in any window, and check the frame before recording.
- If a step fails on production (for example a slow cold start), pause the recording and redo that shot; don't narrate around it.
- Keep each spoken line short. Read it once out loud during the dry run and cut words that trip.
