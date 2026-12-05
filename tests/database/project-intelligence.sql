begin;
insert into auth.users values
  ('00000000-0000-4000-8000-000000000001'), ('00000000-0000-4000-8000-000000000002');
insert into public.workspace_founder (user_id) values ('00000000-0000-4000-8000-000000000001');
insert into auth.sessions (id, user_id) values
  ('00000000-0000-4000-8000-000000000011', '00000000-0000-4000-8000-000000000001');
insert into public.projects (id, owner_id, name) values
  ('00000000-0000-4000-8000-000000000021', '00000000-0000-4000-8000-000000000001', 'Project one'),
  ('00000000-0000-4000-8000-000000000022', '00000000-0000-4000-8000-000000000001', 'Project two'),
  ('00000000-0000-4000-8000-000000000023', '00000000-0000-4000-8000-000000000002', 'Foreign project');
insert into public.budget_settings values ('00000000-0000-4000-8000-000000000001', 200, 10, 1);

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000001","session_id":"00000000-0000-4000-8000-000000000011","is_anonymous":false}';
do $$
declare
  project_id constant uuid := '00000000-0000-4000-8000-000000000021';
  other_project constant uuid := '00000000-0000-4000-8000-000000000022';
  foreign_project constant uuid := '00000000-0000-4000-8000-000000000023';
  review_id uuid;
  ticket_id uuid;
begin
  insert into public.project_journal(owner_id, project_id, kind, payload)
    values (auth.uid(), project_id, 'review', '{"origin":"founder"}') returning id into review_id;
  insert into public.project_journal(owner_id, project_id, kind, payload, source_id)
    values (auth.uid(), project_id, 'ticket', '{}', review_id) returning id into ticket_id;
  insert into public.project_journal(owner_id, project_id, kind, payload, source_id)
    values (auth.uid(), project_id, 'completion', '{}', ticket_id);
  begin
    insert into public.project_journal(owner_id, project_id, kind, payload, source_id)
      values (auth.uid(), other_project, 'ticket', '{}', review_id);
    raise exception 'Cross-project source accepted';
  exception when check_violation then null;
  end;
  begin
    insert into public.project_journal(owner_id, project_id, kind, payload, source_id)
      values (auth.uid(), project_id, 'completion', '{}', review_id);
    raise exception 'Invalid source kind accepted';
  exception when check_violation then null;
  end;
  begin
    insert into public.project_journal(owner_id, project_id, kind, payload)
      values (auth.uid(), foreign_project, 'evidence', '{}');
    raise exception 'Foreign project write accepted';
  exception when foreign_key_violation then null;
  end;
  begin
    insert into public.project_journal(owner_id, project_id, kind, payload)
      values (auth.uid(), project_id, 'review', '{"origin":"agent"}');
    raise exception 'Forged agent review accepted';
  exception when insufficient_privilege then null;
  end;
  assert not has_table_privilege('public.project_journal', 'UPDATE');
end $$;

set local role service_role;
do $$
declare
  founder constant uuid := '00000000-0000-4000-8000-000000000001';
  run_id constant uuid := '00000000-0000-4000-8000-000000000031';
begin
  assert public.reserve_chief_run(founder, run_id, 'gpt-6.2-sol', 0.02, 1) = 'reserved';
  assert public.finish_chief_run(founder, run_id,
    '{"project_review":{"summary":"Mock reviewed evidence"},"review_project_id":"00000000-0000-4000-8000-000000000021","proposed_actions":[]}',
    null, 100, 100, 0.002, 1, 1);
end $$;
set local role authenticated;
do $$ begin
  assert (select count(*) from public.project_journal where kind = 'review' and payload->>'origin' = 'agent') = 1;
end $$;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000002","is_anonymous":false}';
do $$ begin
  assert (select count(*) from public.project_journal) = 0;
end $$;
rollback;
