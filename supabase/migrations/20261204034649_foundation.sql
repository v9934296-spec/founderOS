create table public.projects (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 100),
  description text not null default '' check (char_length(description) <= 2000),
  repository_url text check (repository_url ~ '^https://' and char_length(repository_url) <= 2048),
  status text not null default 'planned' check (status in ('planned','active','paused','archived')),
  priority text not null default 'normal' check (priority in ('high','normal','low')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (owner_id, id)
);

create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  project_id uuid,
  title text not null check (char_length(btrim(title)) between 1 and 160),
  description text not null default '' check (char_length(description) <= 2000),
  status text not null default 'todo' check (status in ('todo','in_progress','done')),
  priority text not null default 'normal' check (priority in ('high','normal','low')),
  assigned_agent text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (owner_id, id),
  unique (owner_id, project_id, id),
  foreign key (owner_id, project_id) references public.projects(owner_id, id) on delete cascade
);

create table public.agent_runs (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  project_id uuid,
  task_id uuid,
  agent_type text not null check (btrim(agent_type) <> ''),
  status text not null check (status in ('queued','running','succeeded','failed','cancelled')),
  model text,
  input_tokens integer check (input_tokens >= 0),
  output_tokens integer check (output_tokens >= 0),
  estimated_cost numeric(14,6) check (estimated_cost >= 0),
  started_at timestamptz not null default now(),
  completed_at timestamptz check (completed_at >= started_at),
  error_message text,
  unique (owner_id, id),
  foreign key (owner_id, project_id) references public.projects(owner_id, id) on delete cascade,
  foreign key (owner_id, task_id) references public.tasks(owner_id, id) on delete cascade,
  foreign key (owner_id, project_id, task_id) references public.tasks(owner_id, project_id, id)
);

create table public.approvals (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  agent_run_id uuid not null,
  action_type text not null check (btrim(action_type) <> ''),
  payload jsonb not null default '{}' check (jsonb_typeof(payload) = 'object'),
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  check ((status = 'pending') = (resolved_at is null)),
  check (resolved_at >= created_at),
  foreign key (owner_id, agent_run_id) references public.agent_runs(owner_id, id) on delete cascade
);

create table public.activity_logs (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  project_id uuid,
  event_type text not null check (btrim(event_type) <> ''),
  metadata jsonb not null default '{}' check (jsonb_typeof(metadata) = 'object'),
  created_at timestamptz not null default now(),
  foreign key (owner_id, project_id) references public.projects(owner_id, id) on delete cascade
);

create table public.budget_settings (
  owner_id uuid primary key references auth.users(id) on delete cascade,
  monthly_limit_cents integer not null check (monthly_limit_cents between 0 and 100000000),
  per_run_limit_cents integer not null check (per_run_limit_cents between 0 and monthly_limit_cents),
  max_agent_iterations integer not null check (max_agent_iterations between 1 and 1000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index projects_recent on public.projects(owner_id, created_at desc);
create index tasks_recent on public.tasks(owner_id, created_at desc);
create index runs_project on public.agent_runs(owner_id, project_id, task_id);
create index runs_task on public.agent_runs(owner_id, task_id);
create index runs_recent on public.agent_runs(owner_id, started_at desc);
create index approvals_run on public.approvals(owner_id, agent_run_id);
create index approvals_status on public.approvals(owner_id, status, created_at desc);
create index activity_recent on public.activity_logs(owner_id, created_at desc);
create index activity_project on public.activity_logs(owner_id, project_id);

do $$
declare
  table_name text;
  owns_row text := 'owner_id = (select auth.uid()) and not coalesce(((select auth.jwt())->>''is_anonymous'')::boolean, false)';
begin
  foreach table_name in array array['projects','tasks','agent_runs','approvals','activity_logs','budget_settings'] loop
    execute format('alter table public.%I enable row level security', table_name);
    execute format('revoke all on public.%I from public, anon, authenticated', table_name);
    execute format('grant select on public.%I to authenticated', table_name);
    execute format('create policy own_read on public.%I for select to authenticated using (%s)', table_name, owns_row);
  end loop;

  foreach table_name in array array['projects','tasks','budget_settings'] loop
    execute format('create policy own_insert on public.%I for insert to authenticated with check (%s)', table_name, owns_row);
    execute format('create policy own_update on public.%I for update to authenticated using (%s) with check (%s)', table_name, owns_row, owns_row);
  end loop;
end $$;

grant insert (owner_id, name, description, repository_url, status, priority),
      update (name, description, repository_url, status, priority) on public.projects to authenticated;
grant insert (owner_id, project_id, title, description, priority), update (status) on public.tasks to authenticated;
grant insert (owner_id, monthly_limit_cents, per_run_limit_cents, max_agent_iterations),
      update (owner_id, monthly_limit_cents, per_run_limit_cents, max_agent_iterations)
  on public.budget_settings to authenticated;

create schema if not exists founder_private;
revoke all on schema founder_private from public, anon, authenticated;

create function founder_private.touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;

-- Only table triggers can write activity. Ownership comes from the row checked by RLS.
create function founder_private.record_activity() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  case tg_table_name
    when 'projects' then
      insert into public.activity_logs(owner_id, project_id, event_type, metadata)
      values (new.owner_id, new.id, case when tg_op = 'INSERT' then 'project_created' else 'project_updated' end,
              jsonb_build_object('label', new.name));
    when 'tasks' then
      if tg_op = 'INSERT' or old.status is distinct from new.status then
        insert into public.activity_logs(owner_id, project_id, event_type, metadata)
        values (new.owner_id, new.project_id, case when tg_op = 'INSERT' then 'task_created' else 'task_status_updated' end,
                jsonb_build_object('label', new.title, 'status', new.status));
      end if;
    when 'budget_settings' then
      insert into public.activity_logs(owner_id, event_type, metadata)
      values (new.owner_id, 'budget_saved', '{}');
  end case;
  return null;
end $$;

revoke all on function founder_private.touch_updated_at() from public, anon, authenticated;
revoke all on function founder_private.record_activity() from public, anon, authenticated;

do $$
declare
  table_name text;
begin
  foreach table_name in array array['projects','tasks','budget_settings'] loop
    execute format('create trigger touch_updated_at before update on public.%I for each row execute function founder_private.touch_updated_at()', table_name);
    execute format('create trigger record_activity after insert or update on public.%I for each row execute function founder_private.record_activity()', table_name);
  end loop;
end $$;
