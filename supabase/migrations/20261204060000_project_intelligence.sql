create table public.project_journal (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null,
  project_id uuid not null,
  kind text not null check (kind in ('context','evidence','decision','review','ticket','completion')),
  source_id uuid,
  payload jsonb not null check (jsonb_typeof(payload) = 'object' and pg_column_size(payload) <= 65536),
  created_at timestamptz not null default now(),
  unique (owner_id, project_id, id),
  foreign key (owner_id, project_id) references public.projects(owner_id, id) on delete cascade,
  foreign key (owner_id, project_id, source_id) references public.project_journal(owner_id, project_id, id),
  check ((kind in ('ticket', 'completion')) = (source_id is not null))
);
create index project_journal_recent on public.project_journal(owner_id, project_id, kind, created_at desc, id);
alter table public.project_journal enable row level security;
revoke all on public.project_journal from public, anon, authenticated;
grant select on public.project_journal to authenticated;
grant insert (owner_id, project_id, kind, source_id, payload) on public.project_journal to authenticated;
create policy founder_read on public.project_journal for select to authenticated
  using (owner_id = (select auth.uid()) and (select founder_private.has_workspace_access()));
create policy founder_append on public.project_journal for insert to authenticated
  with check (owner_id = (select auth.uid()) and (select founder_private.has_workspace_access())
    and (kind <> 'review' or payload->>'origin' = 'founder'));

-- Persist a successful review in the same transaction as its usage ledger.
create function founder_private.record_project_review() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'succeeded' and old.status = 'running' and new.agent_type = 'chief_of_staff'
      and new.report ? 'project_review' then
    new.project_id := (new.report->>'review_project_id')::uuid;
    insert into public.project_journal(owner_id, project_id, kind, payload)
    values (new.owner_id, new.project_id, 'review',
      jsonb_build_object('origin', 'agent', 'review', new.report->'project_review', 'cost', new.estimated_cost, 'input', new.input_tokens, 'output', new.output_tokens));
  end if;
  return new;
end;
$$;
revoke all on function founder_private.record_project_review() from public, anon, authenticated;
create trigger record_project_review before update of status on public.agent_runs
  for each row execute function founder_private.record_project_review();

-- Keep source types consistent for direct writes through the Data API.
create function founder_private.check_project_journal_source() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.source_id is not null and not exists (
    select 1 from public.project_journal
    where id = new.source_id and owner_id = new.owner_id and project_id = new.project_id
      and kind = case new.kind when 'ticket' then 'review' when 'completion' then 'ticket' end
  ) then
    raise exception 'Invalid project journal source' using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke all on function founder_private.check_project_journal_source() from public, anon, authenticated;
create trigger check_project_journal_source before insert on public.project_journal
  for each row execute function founder_private.check_project_journal_source();
