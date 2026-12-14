# Individual reflection: Yizhang Cao

On GoalPilot I was mostly the coordinator. I wrote the sprint plans and the P3 tracker, split the work into issues with acceptance criteria, and kept the merge order straight when a lot of PRs were waiting on each other. On the code side I built the planner, the audit log, the approval flow, Google sign-in and the production deploy, and I reviewed Yikang's coach and ICS import PRs.

The biggest thing I learned is that Claude Code is only as good as the context you give it. Our CLAUDE.md is short on purpose and imports the PRD, architecture, testing and security docs, so every session starts from the same rules. That worked for our own rules, but not for the framework. The model's idea of Next.js was older than Next.js 16, and the audit page shipped without `connection()` before reading the session. The E2E tests caught it only when I merged main into that branch. Pointing the agent at the docs in `node_modules` helped more than any amount of explaining in chat.

Strict TDD felt slow at first. Committing the failing test alone before any code seemed like ceremony. With an agent writing the code, it turned out to be the most useful rule we had. A test I have watched fail is something I can trust, and the commit history shows that order to anyone reviewing it. When a new test passed on the first try, our skill made the agent break the covering code on purpose to prove the test could fail.

Reviews mattered more than I expected. The worst bug we found was not in any single function. Clicking "Plan my week" twice doubled every goal's blocks, and approved slots could be suggested again. Yikang found it while reviewing, and it became #71. Every unit was correct, and my property tests on the pure planner could never see it. Reviewing Yikang's PRs with `/review-pr` taught me the other side: the skill drafts, but I still had to read each claim myself. Once the security-reviewer agent reported missing security headers that were already on main, because it had read a stale working tree. Copied into a review, that claim would have been wrong.

Some problems simply needed a person. Production sign-in failed because Vercel Authentication was protecting the production site and Google rejected the redirect URI. Both were dashboard settings the agent could not see. Deleting a merged base branch also closed a stacked PR, and fixing that meant understanding how GitHub retargets PRs, not writing code.

Keeping the app free of language models at runtime was a deliberate choice, and I'm glad we made it. Calendar text is untrusted, and a deterministic planner that reads only time ranges is much easier to test and explain than an agent that reads event titles.

Next time I would set up the production deploy and real sign-in in the first week, not the last. I would keep fewer PRs stacked at once. And I would ask for a "run it twice" style review earlier, since the bugs between parts were the ones our tests missed.
