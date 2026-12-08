begin;
insert into auth.users (id) values
  ('00000000-0000-4000-8000-000000000070'), ('00000000-0000-4000-8000-000000000071');
insert into auth.sessions (id,user_id) values
  ('00000000-0000-4000-8000-000000000072','00000000-0000-4000-8000-000000000070'),
  ('00000000-0000-4000-8000-000000000073','00000000-0000-4000-8000-000000000071');
insert into public.workspace_founder(user_id) values ('00000000-0000-4000-8000-000000000070');
insert into public.projects(id,owner_id,name) values
  ('00000000-0000-4000-8000-000000000074','00000000-0000-4000-8000-000000000070','Repository fixture');
insert into public.project_journal(id,owner_id,project_id,kind,payload) values
  ('00000000-0000-4000-8000-000000000075','00000000-0000-4000-8000-000000000070',
    '00000000-0000-4000-8000-000000000074','review','{"origin":"founder"}');
insert into public.project_journal(id,owner_id,project_id,kind,source_id,payload) values
  ('00000000-0000-4000-8000-000000000076','00000000-0000-4000-8000-000000000070',
    '00000000-0000-4000-8000-000000000074','ticket','00000000-0000-4000-8000-000000000075','{}');
set local role service_role;
do $$
declare p uuid := '00000000-0000-4000-8000-000000000074';
declare founder uuid := '00000000-0000-4000-8000-000000000070';
declare ticket uuid := '00000000-0000-4000-8000-000000000076';
declare run uuid := '00000000-0000-4000-8000-000000000077';
declare source jsonb := '[{"repositoryEvidence":{"repository":"example/project","branch":"main","sha":"test","path":"README.md"}}]';
begin
  insert into public.project_repositories(project_id,owner_id,repository,branch) values (p,founder,'example/project','main');
  insert into public.integration_health(owner_id,provider,verified_at,checked_at,status,message)
    values (founder,'github',now(),now(),'verified','Fixture');
  begin
    insert into public.codex_executions(owner_id,project_id,ticket_id,workspace)
      values ('00000000-0000-4000-8000-000000000071',p,ticket,'fixture');
    raise exception 'Cross-owner queue association accepted';
  exception when foreign_key_violation then null;
  end;
  assert not public.save_repository_snapshot(founder,p,'example/project','stale','{}',source);
  assert public.save_repository_snapshot(founder,p,'example/project','main','{"retrievedAt":"2026-12-06"}',source);
  assert public.save_repository_snapshot(founder,p,'example/project','main','{"retrievedAt":"2026-12-06"}',source);
  insert into public.codex_executions(id,owner_id,project_id,ticket_id,workspace) values (run,founder,p,ticket,'fixture');
  begin
    insert into public.codex_executions(owner_id,project_id,ticket_id,workspace) values (founder,p,ticket,'fixture');
    raise exception 'Duplicate dispatch accepted';
  exception when unique_violation then null;
  end;
  assert not public.finish_codex_execution(run,founder,null,'{}',null,'{}');
  assert public.claimed_codex_ticket(run,founder) is null, 'Queued ticket payload is private';
  update public.codex_executions set status='running' where id=run and status='queued';
  assert public.claimed_codex_ticket(run,founder) = '{}'::jsonb, 'Claimed worker needs the approved ticket';
  assert public.claimed_codex_ticket(run,'00000000-0000-4000-8000-000000000071') is null, 'Wrong owner read the ticket';
  assert public.finish_codex_execution(run,founder,'fixture-session','{}',null,'{"provenance":"codex-agent-reported"}');
  assert not public.finish_codex_execution(run,founder,null,'{}',null,'{}');
end $$;

reset role;
insert into public.project_journal(id,owner_id,project_id,kind,source_id,payload)
values ('00000000-0000-4000-8000-000000000078','00000000-0000-4000-8000-000000000070',
  '00000000-0000-4000-8000-000000000074','ticket','00000000-0000-4000-8000-000000000075','{}');
set local role service_role;
do $$
declare founder uuid := '00000000-0000-4000-8000-000000000070';
declare project uuid := '00000000-0000-4000-8000-000000000074';
declare ticket uuid := '00000000-0000-4000-8000-000000000078';
declare run uuid := '00000000-0000-4000-8000-000000000079';
begin
  begin
    insert into public.codex_executions(owner_id,project_id,ticket_id,workspace,mode)
      values (founder,project,ticket,'fixture','implementation');
    raise exception 'Implementation queued without commands';
  exception when check_violation then null;
  end;
  insert into public.codex_executions(id,owner_id,project_id,ticket_id,workspace,mode,approved_commands,status)
    values (run,founder,project,ticket,'fixture','implementation',array['node --test a.cjs'],'running');
  assert public.finish_codex_execution(run,founder,'fixture-implementation','{"implementation":{"exitCode":1}}',
    'A test failed','{"provenance":"codex-worker-observed"}');
  assert (select status from public.codex_executions where id=run) = 'failed';
  assert (select result->'implementation'->>'exitCode' from public.codex_executions where id=run) = '1';
end $$;

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000070","session_id":"00000000-0000-4000-8000-000000000072"}';
do $$
begin
  assert (select count(*) from public.project_repositories) = 1;
  assert (select count(*) from public.integration_health) = 1;
  assert (select count(*) from public.codex_executions where status='succeeded') = 1;
  assert (select count(*) from public.project_journal where kind='evidence') = 1;
  assert (select count(*) from public.project_journal where kind='completion') = 2;
  assert (select count(*) from public.project_journal where kind='completion' and payload->>'provenance'='codex-worker-observed') = 1;
  assert not has_table_privilege('public.codex_executions','INSERT');
  assert not has_function_privilege('public.claimed_codex_ticket(uuid,uuid)','EXECUTE');
  assert not has_function_privilege('public.finish_codex_execution(uuid,uuid,text,jsonb,text,jsonb)','EXECUTE');
  begin
    insert into public.project_journal(owner_id,project_id,kind,payload)
      values (auth.uid(),'00000000-0000-4000-8000-000000000074','evidence','{"repositoryEvidence":{}}');
    raise exception 'Forged repository evidence accepted';
  exception when insufficient_privilege then null;
  end;
end $$;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000071","session_id":"00000000-0000-4000-8000-000000000073"}';
do $$ begin
  assert (select count(*) from public.project_repositories) = 0;
  assert (select count(*) from public.codex_executions) = 0;
  assert (select count(*) from public.integration_health) = 0;
end $$;
rollback;
