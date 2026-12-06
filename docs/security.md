# Security (OWASP)

Only the items that apply to GoalPilot are listed, with what we do about each.

## OWASP Top 10 (2021)

| Item | Risk for us | What we do |
| --- | --- | --- |
| **A01 Broken Access Control** | A user reads another user's goals, suggestions or audit log; a coach reaches calendar data; an ID from the client is trusted. | Every service function takes the session user and scopes queries by owner or active `CoachLink`. Each planner run gets only the current user's calendar and goals, and goal IDs on planned blocks are re-checked against that user's goals. Coaches have no code path to calendar, suggestions, briefs or audit data, and never trigger a planner run. Tests cover cross-user and coach access. |
| **A02 Cryptographic Failures** | Leaked Google refresh tokens give access to the user's calendar. | HTTPS only (Vercel). Tokens stored only server-side in the database, never sent to the client or logged. Neon encrypts at rest. Secrets live in Vercel env vars. |
| **A03 Injection** | SQL injection; XSS or command-like text from calendar events (anyone who can send the user an invite controls the title and description). | Calendar and email content is data, never instructions: the planner reads only time ranges and ignores event text, and suggestion reasons come from templates, never from calendar text. Prisma parameterized queries only; no raw SQL with interpolation. React escaping; never `dangerouslySetInnerHTML` with calendar or email text. zod validation at every boundary, including Google API responses and planner output before it is saved. |
| **A04 Insecure Design** | An assistant that changes the user's calendar or goals on its own. | The planner only drafts: it returns plain data, the planner service saves it only as `pending` suggestions, and every write goes through the approval queue (see `architecture.md`). Minimal OAuth scopes. No automatic email sending. Planner input is bounded (fixed planning window, the user's own goals), so a run can't loop or grow without limit. |
| **A05 Security Misconfiguration** | Open cron route, verbose errors, over-broad OAuth scopes. | Cron route requires `CRON_SECRET`. Generic error messages to the client. Minimal Google scopes per version. Security headers set in `next.config.ts`. |
| **A06 Vulnerable Components** | Vulnerable npm packages. | Lockfile committed; `npm audit` and Dependabot; pinned Next.js version. |
| **A07 Identification and Authentication Failures** | Session hijacking, weak auth. | Auth.js with Google only (no passwords); secure, httpOnly, SameSite cookies; `AUTH_SECRET` set; sessions checked server-side on every action. |
| **A08 Software and Data Integrity Failures** | Tampered audit log; forged cron calls. | Audit log is append-only with no update or delete path. Cron requests authenticated. |
| **A09 Logging and Monitoring Failures** | Not knowing what the planner read or proposed; logging too much. | The audit log records every planner read, suggestion, decision and write. Server logs exclude tokens and calendar contents. |
| **A10 SSRF** | The server fetching URLs found in calendar or email content. | The server only calls fixed Google endpoints. Nothing fetches URLs taken from calendar or email text. |

## OWASP Top 10 for LLM Applications (2025)

These no longer apply: the app calls no language model at runtime and has no LLM SDK. The parts that still matter without a model are covered above:

- **Untrusted calendar text** (was LLM01 Prompt Injection) is still data, never instructions: see A03.
- **Acting without the user's approval** (was LLM06 Excessive Agency) is prevented by the drafts-only planner and the approval queue: see A04.
- **One user's data reaching another user or a coach** (was LLM02 Sensitive Information Disclosure) is handled by owner-scoped planner runs: see A01.

If the optional LLM planner described in `architecture.md` is ever turned on, LLM01, LLM02, LLM05, LLM06, LLM07 and LLM10 are back in scope and must be handled before it ships.
