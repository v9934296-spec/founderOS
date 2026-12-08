# Founder productivity workflow

Open the project by name on the Projects page. Record its objectives, architecture, implementation state, and blockers. Project context changes append a snapshot. Decisions, evidence, tickets, and completion reports have their own entries. The project page also shows active tasks and completed task counts.

Supply evidence with a commit, file and line reference, test output, or another identifiable artifact. Mark evidence founder-verified only after independently checking it. An assessment can use a numeric rating only when it cites checked evidence from that project. Unverified and unknown ratings have no number. The scorecard shows the weighted average for verified areas and their share of the total weight.

With live AI disabled, copy the project context and schema from **Import an assessment**. Use the copied prompt in an authorized review workflow, then paste the resulting JSON into the same form. This path exercises the same validation and rendering as a live review. After separately approving live use, the six expert profiles use the Chief of Staff's existing bounded request, budget, and deduplication path. The request includes saved project context, evidence, recent decisions, active tasks, prior ratings, the latest completion report, and its ticket criteria. Up to eight evidence items are ranked locally by overlap with the review focus and included in full. If the assembled request exceeds the configured context limit, FounderOS asks for a smaller scope or a larger context limit before submitting anything. Reviews submit no action tools.

Choose a finding, confirm its scope and repository-specific verification commands, and save the Codex ticket. Copy it in one click. Back in FounderOS, select a reported result for every acceptance criterion and attach the Codex report. Flag missing checks as unverified and create follow-up tasks from them. A completion report is self-reported even when every check is marked passed. Save independently checked evidence separately before reassessing. The review shows previous and current ratings side by side.

## Local development activation

The persistent development stack on this machine is under `~/.local/share/founderos-dev` in Ubuntu WSL. It uses PostgreSQL 16, Supabase Auth 2.199.0, and PostgREST 16.6. PostgreSQL uses a private Unix socket. The local gateway exposes the development Auth and Data APIs on Windows loopback port 55583. The Playwright database and signer are separate and use port 55593.

The local founder account is `founder@founderos.local`. Its generated password is stored in the owner-only WSL file `~/.local/share/founderos-dev/founder-login`. The ignored Windows `.env.local` contains the development Supabase settings and keeps live AI disabled. The existing OpenAI key is available from the process environment. The development budget currently allows USD 10 per UTC month, USD 1 per run, and up to two attempts. These are editable Settings values. Local limits allow 65,536 estimated input tokens, 12,288 output tokens, and 90 seconds per attempt.

If WSL was restarted, open an Ubuntu shell and run:

```bash
cd ~/.local/share/founderos-dev
./start.sh
```

In the FounderOS checkout on Windows, run:

```cmd
npm run dev -- --hostname 127.0.0.1 --port 3000
```

Visit [FounderOS local sign-in](http://127.0.0.1:3000/login). Use a private terminal to read the initial credential. Do not paste it into project materials, issues, or logs.

The browser tests use a disposable founder account and database. For custom runs, use the test configuration in the README and keep live AI disabled. The local service never needs a paid API request to verify sign-in, project editing, offline assessments, ticket generation, or follow-up tasks.

## Verification

- The private local founder signed in through the running app, checked the budget and disabled AI state, and signed out.
- The production build, lint, type checking, Git whitespace check, and all 45 unit tests passed. A mocked Responses result exercised evidence validation, project association, and cost estimation.
- All four migrations and the ownership, Chief of Staff, and project-journal SQL assertions passed. The journal assertions cover same-project links, source types, forged agent origin, append-only access, and automatic history persistence when a run finalizes.
- Eight Playwright scenarios passed across the full and targeted runs. The original full run passed seven. Its cross-owner fixture needed a service-role grant on the disposable database before the targeted run passed. The persistent development database did not receive that fixture grant.
- Neither the existing OpenAI key nor the local Supabase secret appeared in the client build. Live model behavior and review quality still require an explicitly authorized smoke test.

## FOS-005 activation record

The persistent development schema and founder sign-in were checked on `main` at baseline `b575741` with local changes. The app is available on Windows loopback. The quality-first settings route strategic work and project reviews to Sol, keep Luna for routine work, and reject over-limit requests before dispatch rather than shortening the selected evidence.

The two-model smoke test was preflighted at a combined USD 0.066663 ceiling. The one Luna request failed after 415 ms. The ledger recorded one attempt, no usage counters, and a conservative USD 0.001675 reservation. Sol inference was skipped. Non-billable model metadata lookups for both IDs returned HTTP 401 `invalid_api_key`. Live AI was turned off and no replacement key was created. This is a credential blocker for live activation. Local project and offline assessment workflows remain available.

### Resumed verification

The existing key was rechecked through the two non-billable model metadata endpoints. Both returned HTTP 401 again. This run submitted no inference requests and left live AI disabled. The existing key was reused for the check and no replacement was created.

The local founder signed in through the built app, confirmed positive saved budget limits and disabled agent requests, and signed out. A subsequent request to Agents redirected to sign-in. Lint, type checking, the production build, and 47 unit tests passed. A fresh PostgreSQL instance passed all four migrations and the ownership, Chief of Staff, and project-journal assertions. Playwright passed all eight scenarios in one run against the disposable Supabase stack. On this Windows host, Playwright teardown needs System32 on the test process PATH for taskkill.exe. The test server processes were stopped by verified PID after the scenarios passed, and the runner reported exit 0.

Local offline operation is available for founder review. Live acceptance requires working credentials for Sol and Luna, an explicitly budgeted smoke test, and founder review of its output and usage ledger. The workspace budget limits remain editable in Settings.

## FOS-005B verification checkpoint

Lint, strict type checking, the production build, and all 47 unit tests passed. All eight browser scenarios passed against disposable Supabase. A fresh PostgreSQL instance applied all four migrations and passed the ownership, Chief of Staff, and project-journal assertions.

Live acceptance is pending local configuration of the replacement OpenAI key. The prepared smoke test uses one request per model, synthetic project context, and a combined USD 0.065100 estimated ceiling. Live AI stays disabled until those requests and the recorded usage are verified.

## FOS-006 Flowteam integration

Flowteam uses hosted PostgreSQL 17.12 at project reference `fathktausuaeclrnfjgt`. The four source migrations from checkpoint `45f8e92` were applied in order. The Supabase connector assigned new timestamps during application. The four verified history entries were then aligned to the timestamps and names in Git without rerunning their SQL.

The Git-ignored `.env.flowteam.local` holds the hosted API URL and publishable key. It is separate from the loopback development configuration in `.env.local`. Put only Flowteam’s own server key in `SUPABASE_SECRET_KEY` in the hosted profile. Keep AI disabled until a hosted run is authorized and verified.

Hosted SQL checks passed in rolled-back transactions for ownership, Chief of Staff reservations and usage, and the project journal. All eight public tables have RLS. The public Data API rejected unauthenticated project reads and the workspace access RPC. The local loopback instance using the hosted profile rendered sign-in and redirected a protected page to sign-in.

Local regressions passed at checkpoint `45f8e92`: lint, strict type checking, production build, 47 unit tests, and eight browser scenarios against the disposable loopback service.

The only confirmed Flowteam account was assigned as founder, and the saved Flowteam server key passed both Auth admin and restricted RPC checks. A temporary hosted OTP session reached the protected workspace. A separate disposable account received no project rows and the password form denied it workspace access. The disposable account was removed.

The hosted browser test saved a project, context, imported assessment, Codex ticket, and completion. Reload and hosted database reads confirmed persistence. Browser sign-out revoked the hosted test session. The test project was removed. The loopback app at port 3001 was restarted using the hosted profile.

Public signup remains enabled at the Auth API. Anonymous sign-ins are disabled. The hosted profile has no OpenAI credential and live inference remains unverified. The usage RPC was checked with a denied, non-mutating call and usage accounting was checked in rolled-back SQL assertions.
