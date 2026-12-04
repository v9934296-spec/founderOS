# FounderOS v0.1

Private founder workspace for project tracking, task prioritization, change history, and future agent budget settings.

## Local startup

1. Install Node.js 24 and npm. Run `npm ci`.
2. Start a disposable Supabase stack with Docker Desktop and `npx supabase start`. The CLI applies `supabase/migrations/` at startup. For an existing authorized Supabase environment, apply the checked-in migration through its normal migration workflow.
3. Copy `.env.example` to `.env.local`. Fill in the Supabase URL and the **publishable** key shown by the CLI or Supabase dashboard. Use an HTTPS endpoint for hosted Supabase. Leave OpenAI variables blank for Phase 1.
4. Create the founder account with an email and password through the Supabase administrative Users interface or the Auth Admin API. For local Supabase, use the Studio URL printed by the CLI. Confirm the email administratively for a local test account.
5. In the SQL editor, assign the founder by copying the user UUID from the administrative Users list. Run `insert into public.workspace_founder (user_id) values ('<founder-user-uuid>');` as the database administrator.
6. Run `npm run dev` and open [localhost:3000](http://localhost:3000).

Select **New project** in Projects to add an onboarding project. The name field suggests PuzzleFlow, AuditFlow, OnFlow, Ventriva, and A.I GAS. A repository URL is optional and is stored as a reference. Tasks can belong to a project or remain unassigned.

## Private authentication setup

The repository disables new sign-ups and anonymous sign-ins in its local Supabase configuration. For a hosted production project, turn off **Allow new users to sign up** and anonymous sign-ins in Supabase Auth, keep email/password sign-in enabled, and leave unused providers disabled. Provision only the founder account and verify that direct public registration is rejected before exposing the app. Serve the application over HTTPS. The production dashboard setting must be configured separately from the CLI config. [Supabase Auth configuration](https://supabase.com/docs/guides/auth/general-configuration)

The workspace requires both the assigned founder UUID and an active Supabase session. An empty founder assignment denies access. Keep service-role keys and test admin credentials out of `.env.local` and browser code. OpenAI variables are reserved for a future phase.

## Verification

```sh
npm run lint
npm run typecheck
npm test
npm run build
npx playwright install chromium
npm run test:e2e
```

For installed Microsoft Edge on Windows, set `FOS_BROWSER_CHANNEL=msedge` for the browser run. Without test credentials, Playwright checks missing setup and scoped redirects. The authenticated tests require a fresh, disposable loopback Supabase instance with the migration applied. Set these values in the test process only:

- `FOS_TEST_SUPABASE_URL` — local HTTP endpoint, for example `http://127.0.0.1:54321`.
- `FOS_TEST_SUPABASE_PUBLISHABLE_KEY` — local Supabase publishable key.
- `FOS_TEST_SUPABASE_ADMIN_KEY` — local Supabase administrative key for provisioning and removing two random test users.

The browser server uses ports 3170 and 3171. Run the production build before Playwright. Use an empty founder assignment and a short JWT lifetime (90 seconds) on the disposable instance so the expiration test can observe the real clock. Never aim the integration suite at a production or shared instance, including through a loopback tunnel.

See [architecture and verification notes](docs/architecture.md) for the direct PostgreSQL checks and Phase 1 behavior.
