# FounderOS architecture

Next.js App Router renders the workspace from Supabase. A request proxy refreshes SSR credentials and marks application responses private and non-cacheable. The server validates the current user before protected rendering and inside each mutation. React server actions parse user input with Zod. The application uses the public Supabase key with the user's authenticated session.

PostgreSQL is the authorization boundary. Restrictive RLS requires the assigned founder UUID and an active Supabase session. An expired or deleted session loses database access even if its access token is still signed and unexpired. The server checks the same rule after sign-in and before protected actions. Owner policies and composite foreign keys also enforce record isolation. Table grants narrow browser-accessible writes to supported fields. Triggers record activity in the same transaction as each change.

Project status and task project filters run in the database. Each valid task status can be selected, including reopening a completed task. Overview shows up to 10 recent projects and eight open high-priority tasks. Activity lists the latest 100 events. Budget limits use USD cents. The agent run cost column uses fixed-precision USD. The Chief of Staff records model usage and estimated costs in the run ledger. See [Chief of Staff operation](chief-of-staff.md).

## Direct PostgreSQL checks

Use a newly initialized PostgreSQL cluster on a dedicated loopback port. Run the bootstrap, migrations, and assertions against that disposable database with `psql -X -v ON_ERROR_STOP=1` in this order:

1. `tests/database/bootstrap.sql`
2. All migrations in `supabase/migrations/` in filename order
3. `tests/database/ownership.sql`
4. `tests/database/chief-of-staff.sql`
5. `tests/database/project-intelligence.sql`

The bootstrap supplies PostgreSQL implementations of the local test roles and the Auth claim functions. The assertions exercise real constraints, privileges, RLS, budget upserts and triggers. The Playwright tests with local Supabase separately cover the actual Auth and Data API layers. Never apply the bootstrap to an existing database.

## Reference

- [Supabase SSR client and session refresh](https://supabase.com/docs/guides/auth/server-side/creating-a-client)
- [Next.js Proxy convention](https://nextjs.org/docs/app/api-reference/file-conventions/proxy)
- [Tailwind CSS setup for Next.js](https://tailwindcss.com/docs/installation/framework-guides/nextjs)

## Docker Desktop recovery

On this Windows host, Docker could not write to its container metadata database and returned `input/output error`. The system drive had previously reached zero free space. The separate WSL VHD on A: also returned write and execution I/O errors. Verification used real Supabase Auth, PostgREST, and disposable PostgreSQL under Ubuntu WSL with a loopback routing proxy.

For the regular Docker workflow, check free space on the drive that stores Docker's disk image and move only files you own to reclaim space. Back up any Docker data you need using Docker's documented backup procedure. Restart Docker Desktop, confirm the engine responds to `docker info`, and retry `npx supabase start` from this repository. If the I/O error persists, use the Docker Desktop diagnostics or a healthy development machine. Preserve the existing VHD, images, and volumes. [Docker Desktop backup guidance](https://docs.docker.com/desktop/settings-and-maintenance/backup-and-restore/)
