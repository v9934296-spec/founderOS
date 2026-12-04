# FounderOS architecture

Next.js App Router renders the workspace from Supabase. A request proxy refreshes SSR credentials and marks application responses private and non-cacheable. The server validates the current user before protected rendering and inside each mutation. React server actions parse user input with Zod. The application uses the public Supabase key with the user's authenticated session.

PostgreSQL is the authorization boundary. RLS uses the authenticated owner ID and denies anonymous sign-in identities. Composite foreign keys pair related record IDs with the owner ID. Table grants narrow browser-accessible writes to supported project, task, and budget fields. Triggers write activity in the same transaction as each change. The activity function lives in an unexposed schema with a fixed search path and revoked execution grants.

Project status and task project filters run in the database. Each valid task status can be selected, including reopening a completed task. Overview shows up to 10 recent projects and eight open high-priority tasks. Activity lists the latest 100 events. Budget limits use USD cents. The agent run cost column uses fixed-precision USD. Agent execution and API usage tracking are inactive in Phase 1.

## Direct PostgreSQL checks

Use a newly initialized PostgreSQL cluster on a dedicated loopback port. Run the three files against that disposable database with `psql -X -v ON_ERROR_STOP=1` in this order:

1. `tests/database/bootstrap.sql`
2. The migration in `supabase/migrations/`
3. `tests/database/ownership.sql`

The bootstrap supplies PostgreSQL implementations of the local test roles and the Auth claim functions. The assertions exercise real constraints, privileges, RLS, budget upserts and triggers. The Playwright tests with local Supabase separately cover the actual Auth and Data API layers. Never apply the bootstrap to an existing database.

## Reference

- [Supabase SSR client and session refresh](https://supabase.com/docs/guides/auth/server-side/creating-a-client)
- [Next.js Proxy convention](https://nextjs.org/docs/app/api-reference/file-conventions/proxy)
- [Tailwind CSS setup for Next.js](https://tailwindcss.com/docs/installation/framework-guides/nextjs)
