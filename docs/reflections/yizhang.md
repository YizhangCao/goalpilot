# Individual reflection: Yizhang Cao

On GoalPilot I ended up as the coordinator, for both people and agents. I wrote the sprint plans and the P3 tracker, turned features into issues with acceptance criteria, and kept track of the merge order when half a dozen PRs were waiting on each other. On the code side I built the planner, the audit log, the approval queue, Google sign-in and the production deploy, and I reviewed Yikang's coach and calendar import PRs.

The way I used Claude Code changed a lot over the project. At first I had one session do everything. By the end I ran one session as a coordinator that read the other session's transcript, checked its work against GitHub and wrote its next prompt, while a second session did the actual coding. That split helped more than I expected. The coding session was always sure its own plan was right, and the coordinator caught things it missed, like a retro table that hid half of Yikang's work.

The biggest lesson is that Claude Code is only as good as its context. Our CLAUDE.md is short and imports the PRD and the architecture, testing and security docs, so every session starts with the same rules. That covered our own rules, but not the framework. The model's picture of Next.js was older than Next.js 16, and our audit page shipped without `connection()` before reading the session. We only found out when the E2E tests ran after I merged main into that branch. Telling the agent to read the docs in `node_modules` fixed more than any explanation I typed in chat.

Strict TDD seemed like extra ceremony at the start. Committing a failing test by itself, before any code, felt slow. With an agent writing the code, it became the rule I trusted most. If I've seen a test fail, I believe it when it passes, and anyone reading the git history can see the order. When a new test passed on its first run, our skill made the agent break the code on purpose to prove the test could fail.

Reviews caught what tests didn't. The worst bug wasn't in any one function: clicking "Plan my week" twice doubled every goal's blocks. Yikang found it in review, and my property tests on the pure planner could never have seen it. The AI tools needed checking too. The security-reviewer agent once reported missing security headers that were already on main, because it had read an old working tree.

Some problems just needed a person. Production sign-in failed because of two dashboard settings, Vercel Authentication and the Google redirect URI, and Claude couldn't see either one. The same went for the stacked PR that GitHub closed when I deleted its base branch. Fixing that meant understanding how GitHub retargets PRs, not writing more code.

Next time I'd deploy and test real sign-in in the first week instead of the last, stack fewer PRs, and ask "what happens if you do it twice?" much earlier. I'd also start the blog and video in the middle of the last sprint, not on its final two days.
