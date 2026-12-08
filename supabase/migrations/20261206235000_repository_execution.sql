create table public.project_repositories (
  project_id uuid primary key,
  owner_id uuid not null,
  repository text not null check (char_length(repository) between 3 and 200),
  branch text not null check (char_length(branch) between 1 and 200),
  snapshot jsonb,
  synchronized_at timestamptz,
  foreign key (owner_id, project_id) references public.projects(owner_id, id) on delete cascade
);

create table public.integration_health (
  owner_id uuid references auth.users(id) on delete cascade,
  provider text check (provider in ('github', 'openai', 'codex')),
  verified_at timestamptz,
  checked_at timestamptz not null,
  status text not null check (status in ('verified','error','unconfigured')),
  message text not null,
  primary key (owner_id, provider)
);

create table public.codex_executions (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null,
  project_id uuid not null,
  ticket_id uuid not null unique,
  workspace text not null check (char_length(workspace) between 1 and 64),
  status text not null default 'queued' check (status in ('queued','running','succeeded','failed')),
  approved_at timestamptz not null default now(),
  started_at timestamptz,
  finished_at timestamptz,
  session_id text,
  result jsonb,
  error text,
  foreign key (owner_id, project_id, ticket_id)
    references public.project_journal(owner_id, project_id, id) on delete cascade
);
create index codex_executions_queue on public.codex_executions(workspace, approved_at) where status = 'queued';
create index codex_executions_project on public.codex_executions(owner_id, project_id);

do $$
declare relation text;
begin
  foreach relation in array array['project_repositories','integration_health','codex_executions'] loop
    execute format('alter table public.%I enable row level security', relation);
    execute format('revoke all on public.%I from public, anon, authenticated, service_role', relation);
    execute format('grant select on public.%I to authenticated', relation);
    execute format('grant select, insert, update, delete on public.%I to service_role', relation);
    execute format('create policy founder_read on public.%I for select to authenticated using
      (owner_id = (select auth.uid()) and (select founder_private.has_workspace_access()))', relation);
  end loop;
end $$;

create unique index project_journal_github_revision on public.project_journal
  (owner_id, project_id, (payload->'repositoryEvidence'->>'repository'),
    (payload->'repositoryEvidence'->>'branch'), (payload->'repositoryEvidence'->>'sha'),
    (payload->'repositoryEvidence'->>'path'))
  where kind = 'evidence' and payload ? 'repositoryEvidence';

create function founder_private.guard_provider_evidence() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.kind = 'evidence' and new.payload ? 'repositoryEvidence' and current_user = 'authenticated' then
    raise insufficient_privilege using message = 'Repository evidence requires a verified provider sync';
  end if;
  return new;
end $$;
revoke all on function founder_private.guard_provider_evidence() from public, anon, authenticated;
create trigger guard_provider_evidence before insert on public.project_journal
  for each row execute function founder_private.guard_provider_evidence();

-- Serialize with link updates and commit the snapshot and its evidence together.
create function public.save_repository_snapshot(p_owner uuid, p_project uuid, p_repository text, p_branch text, p_snapshot jsonb, p_evidence jsonb)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  update public.project_repositories set snapshot = p_snapshot, synchronized_at = now()
    where owner_id = p_owner and project_id = p_project and repository = p_repository and branch = p_branch
      and (snapshot is null or snapshot->>'retrievedAt' <= p_snapshot->>'retrievedAt');
  if not found then return false; end if;
  insert into public.project_journal(owner_id,project_id,kind,payload)
    select p_owner,p_project,'evidence',value from jsonb_array_elements(p_evidence)
    on conflict do nothing;
  return true;
end $$;
revoke all on function public.save_repository_snapshot(uuid,uuid,text,text,jsonb,jsonb) from public, anon, authenticated;
grant execute on function public.save_repository_snapshot(uuid,uuid,text,text,jsonb,jsonb) to service_role;

create function public.finish_codex_execution(p_id uuid, p_owner uuid, p_session text, p_result jsonb, p_error text, p_completion jsonb)
returns boolean language plpgsql security definer set search_path = '' as $$
declare job public.codex_executions%rowtype;
begin
  update public.codex_executions
    set status = case when p_result is null then 'failed' else 'succeeded' end,
        finished_at = now(), session_id = p_session, result = p_result, error = p_error
    where id = p_id and owner_id = p_owner and status = 'running' returning * into job;
  if not found then return false; end if;
  if p_result is not null and p_completion is not null then
    insert into public.project_journal(owner_id,project_id,kind,source_id,payload)
      values (job.owner_id,job.project_id,'completion',job.ticket_id,p_completion);
  end if;
  return true;
end $$;
revoke all on function public.finish_codex_execution(uuid,uuid,text,jsonb,text,jsonb) from public, anon, authenticated;
grant execute on function public.finish_codex_execution(uuid,uuid,text,jsonb,text,jsonb) to service_role;

-- Keep the rubric version alongside newly persisted agent assessments.
create or replace function founder_private.record_project_review() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'succeeded' and old.status = 'running' and new.agent_type = 'chief_of_staff'
      and new.report ? 'project_review' then
    new.project_id := (new.report->>'review_project_id')::uuid;
    insert into public.project_journal(owner_id, project_id, kind, payload)
    values (new.owner_id, new.project_id, 'review',
      jsonb_build_object('origin', 'agent', 'review', new.report->'project_review',
        'rubricVersion', new.report->'rubric_version', 'cost', new.estimated_cost,
        'input', new.input_tokens, 'output', new.output_tokens));
  end if;
  return new;
end;
$$;
