begin;
insert into auth.users values
  ('00000000-0000-4000-8000-000000000001'),
  ('00000000-0000-4000-8000-000000000002');
insert into public.workspace_founder (user_id) values ('00000000-0000-4000-8000-000000000001');
insert into auth.sessions (id, user_id) values
  ('00000000-0000-4000-8000-000000000011', '00000000-0000-4000-8000-000000000001');
insert into public.projects (owner_id, name) values ('00000000-0000-4000-8000-000000000002', 'Other project');
select set_config('founderos.foreign_project', (select id::text from public.projects where name = 'Other project'), true);
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000001","session_id":"00000000-0000-4000-8000-000000000011","is_anonymous":false}';

insert into public.projects (owner_id, name) values (auth.uid(), 'Project');
insert into public.tasks (owner_id, project_id, title) select auth.uid(), id, 'Task' from public.projects;
update public.tasks set status = 'done';
insert into public.budget_settings (owner_id, monthly_limit_cents, per_run_limit_cents, max_agent_iterations)
  values (auth.uid(), 1000, 500, 2)
  on conflict (owner_id) do update set owner_id = excluded.owner_id, monthly_limit_cents = excluded.monthly_limit_cents,
    per_run_limit_cents = excluded.per_run_limit_cents, max_agent_iterations = excluded.max_agent_iterations;
insert into public.budget_settings (owner_id, monthly_limit_cents, per_run_limit_cents, max_agent_iterations)
  values (auth.uid(), 2000, 700, 4)
  on conflict (owner_id) do update set owner_id = excluded.owner_id, monthly_limit_cents = excluded.monthly_limit_cents,
    per_run_limit_cents = excluded.per_run_limit_cents, max_agent_iterations = excluded.max_agent_iterations;
do $$ begin
  assert (select count(*) from public.activity_logs) = 5, 'Missing trigger events';
  assert (select monthly_limit_cents from public.budget_settings) = 2000, 'Budget upsert failed';
  begin
    insert into public.tasks (owner_id, project_id, title) values (auth.uid(), current_setting('founderos.foreign_project')::uuid, 'Unauthorized');
    raise exception 'Cross-owner project link succeeded';
  exception when foreign_key_violation then null;
  end;
  begin
    insert into public.activity_logs (owner_id, event_type) values (auth.uid(), 'forged');
    raise exception 'Activity forgery succeeded';
  exception when insufficient_privilege then null;
  end;
end $$;

set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000002","is_anonymous":false}';
do $$
begin
  assert (select count(*) from public.projects) = 0, 'Projects leaked';
  assert (select count(*) from public.tasks) = 0, 'Tasks leaked';
  assert (select count(*) from public.activity_logs) = 0, 'Activity leaked';
  assert (select count(*) from public.budget_settings) = 0, 'Budgets leaked';
  update public.projects set name = 'Unauthorized';
  assert not found, 'Cross-owner update succeeded';
  begin
    insert into public.projects (owner_id, name) values ('00000000-0000-4000-8000-000000000001', 'Unauthorized');
    raise exception 'Cross-owner insert succeeded';
  exception when insufficient_privilege then null;
  end;
end $$;

set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000001","session_id":"00000000-0000-4000-8000-000000000011","is_anonymous":true}';
do $$ begin
  assert (select count(*) from public.projects) = 0, 'Anonymous authenticated user saw owner data';
end $$;

set local role anon;
do $$ begin
  begin
    perform id from public.projects;
    raise exception 'Anonymous read succeeded';
  exception when insufficient_privilege then null;
  end;
end $$;
rollback;
