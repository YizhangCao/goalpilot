# CS Project 3 plan

Due **Dec 15, 11:59pm**. One item per session; target dates are guides, and earlier is fine. Free services only: no paid API keys or tokens.

Yikang owns #29, #30, #28, #10 and #31.

- [x] 1. **[Dec 6] Housekeeping.** Add Definition of Done notes to PR #38 and merge it. Create Sprint 2 issues #39 (AI PR review in CI via GitHub Models), #40 (Gitleaks pre-commit hook), #41 (auto-memory and CLAUDE.md evolution), #42 (README rewrite with Mermaid) and #43 (Stryker, stretch). Move #32 into Sprint 2 (sign-in only). Narrow #26 to production deploy on merge to main. Update `sprint-2.md`. Create this plan.
- [x] 2. **[Dec 6] #19 hooks** in `.claude/settings.json`: PreToolUse/PostToolUse and a Stop hook that runs the tests; Windows and Linux; real refusal and Stop-failure excerpts in `docs/process/sessions/`.
- [x] 3. **[Dec 7] #21 `/review-pr` skill** (C.L.E.A.R., AI disclosure, posted with `gh pr review --body-file`, never inline: the #19 guard refuses shell commands that name `.env*` files). Fresh session reviews the #19 PR with it; v2 with `versions/v1.md` and `CHANGELOG.md` if needed.
- [x] 4. **[Dec 7] #39 AI PR review in CI** with GitHub Models (`actions/ai-inference` pinned to a SHA, `GITHUB_TOKEN` only, never fails CI). Link the comment it posts.
- [x] 5. **[Dec 8] #27 setup:** worktrees `../goalpilot-15` and `../goalpilot-22` from main, `npm ci` in each; Yizhang copies `.env.local`.
- [x] 6. **[Dec 8–9] #15 deterministic planner** with fast-check property tests. First red step by test-writer; #20 comment, tick criterion 3, close #20.
- [x] 7. **[Dec 8–9] #22 audit log** (parallel worktree, #22's files only).
- [x] 8. **[Dec 9] Finish #27:** `docs/claude-workflow.md` section with real `git worktree list` and `git log --graph` excerpts; remove the worktrees. (Done in `docs/process/worktrees.md`, PR #57.)
- [x] 9. **[Dec 9] #23** calendar source interface and demo calendar.
- [x] 10. **[Dec 10] #24** save planner suggestions to the approval queue.
- [x] 11. **[Dec 10] #25** approval queue UI.
- [x] 12. **[Dec 11] #32** Auth.js Google sign-in (`proxy.ts`), test-only E2E sign-in that can't run in production; E2E sign in → goal → suggestion → approve → audit log. New variables: Claude lists the names; Yizhang edits `.env.example` by hand (the `Read(./.env.*)` deny rule stays, see #46).
- [ ] 13. **[Dec 11] #26** production deploy on merge to main; URL in README, evidence in `docs/`.
- [x] 14. **[Dec 12] #40** Gitleaks pre-commit hook; **#41** auto-memory and CLAUDE.md evolution section (placeholder for the `/memory` screenshot).
- [x] 15. **[Dec 12]** Sprint 2 retrospective with real numbers; short Sprint 3 (Dec 12–15) in `docs/process/sprint-3.md`.
- [ ] 16. **[Dec 13] #42** README rewrite with a Mermaid architecture diagram; **#43** Stryker on `src/lib` (stretch).
- [x] 17. **[Dec 13]** Audit `main` against the rubric item by item, with evidence links; add anything missing here.
- [ ] 18. **[Dec 14]** Blog post draft (`docs/blog/draft.md`) and a 5–10 minute video script with a shot list.
