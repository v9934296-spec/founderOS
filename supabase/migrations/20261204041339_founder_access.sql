create table public.workspace_founder (
  singleton boolean primary key default true check (singleton),
  user_id uuid not null unique references auth.users(id) on delete cascade
);
alter table public.workspace_founder enable row level security;
revoke all on public.workspace_founder from public, anon, authenticated, service_role;
grant select, insert on public.workspace_founder to service_role;

-- No arguments: identity and session come exclusively from the verified JWT.
create function founder_private.has_workspace_access() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.workspace_founder f
    join auth.sessions s on s.user_id = f.user_id
    where f.user_id = auth.uid()
      and s.id = (auth.jwt()->>'session_id')::uuid
      and (s.not_after is null or s.not_after > now())
      and not coalesce((auth.jwt()->>'is_anonymous')::boolean, false)
  )
$$;
revoke all on function founder_private.has_workspace_access() from public, anon;
grant usage on schema founder_private to authenticated;
grant execute on function founder_private.has_workspace_access() to authenticated;

create function public.has_workspace_access() returns boolean
language sql stable security invoker set search_path = '' as $$
  select founder_private.has_workspace_access()
$$;
revoke all on function public.has_workspace_access() from public, anon;
grant execute on function public.has_workspace_access() to authenticated;

do $$
declare relation text;
begin
  foreach relation in array array['projects','tasks','activity_logs','approvals','agent_runs','budget_settings'] loop
    execute format('create policy active_founder on public.%I as restrictive for all to authenticated
      using ((select founder_private.has_workspace_access()))
      with check ((select founder_private.has_workspace_access()))', relation);
  end loop;
end $$;
