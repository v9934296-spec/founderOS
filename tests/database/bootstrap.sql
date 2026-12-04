-- Run only on a freshly initialized disposable PostgreSQL cluster.
-- This bootstrap supplies the Supabase role and claim interfaces for direct SQL tests.
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
create schema auth;
create table auth.users (id uuid primary key);
create table auth.sessions (id uuid primary key, user_id uuid references auth.users, not_after timestamptz);
create function auth.jwt() returns jsonb language sql stable
  as $$ select nullif(current_setting('request.jwt.claims', true), '')::jsonb $$;
create function auth.uid() returns uuid language sql stable
  as $$ select (auth.jwt()->>'sub')::uuid $$;
grant usage on schema auth to authenticated, anon;
