begin;
insert into auth.users values ('00000000-0000-4000-8000-000000000001');
insert into public.workspace_founder (user_id) values ('00000000-0000-4000-8000-000000000001');
insert into auth.sessions (id, user_id) values
  ('00000000-0000-4000-8000-000000000011', '00000000-0000-4000-8000-000000000001');
insert into public.budget_settings values ('00000000-0000-4000-8000-000000000001', 10, 9, 2);
set local role service_role;
do $$
declare
  owner_id constant uuid := '00000000-0000-4000-8000-000000000001';
  first_run constant uuid := '00000000-0000-4000-8000-000000000021';
  second_run constant uuid := '00000000-0000-4000-8000-000000000022';
  luna_run constant uuid := '00000000-0000-4000-8000-000000000023';
  sol_run constant uuid := '00000000-0000-4000-8000-000000000024';
  remainder_run constant uuid := '00000000-0000-4000-8000-000000000025';
begin
  assert public.reserve_chief_run(owner_id, first_run, 'test', 0.10, 1) = 'budget', 'per-run cap';
  assert public.reserve_chief_run(owner_id, first_run, 'test', 0.01, 3) = 'budget', 'iteration cap';
  assert public.reserve_chief_run(owner_id, first_run, 'test', 0.08, 2) = 'reserved', 'reserve';
  assert public.reserve_chief_run(owner_id, first_run, 'test', 0.08, 2) = 'duplicate', 'deduplication';
  assert public.reserve_chief_run(owner_id, second_run, 'test', 0.03, 1) = 'budget', 'monthly reservation';
  assert public.finish_chief_run(owner_id, first_run, '{"proposed_actions":["Send a memo"]}', null, 100, 50, 0.01, 350, 2), 'finalize';
  assert not public.finish_chief_run(owner_id, first_run, '{}', null, 100, 50, 0.01, 350, 2), 'idempotent finalize';
  assert public.reserve_chief_run(owner_id, second_run, 'test', 0.09, 1) = 'reserved', 'release unused reserve';
  assert public.finish_chief_run(owner_id, second_run, null, 'test fixture', null, null, 0.08, 1, 1);
  assert public.reserve_chief_run(owner_id, luna_run, 'gpt-6-luna', 0.000450, 1) = 'reserved';
  assert public.finish_chief_run(owner_id, luna_run, null, 'test fixture', 2000, 500, 0.000450, 1, 1);
  assert public.reserve_chief_run(owner_id, sol_run, 'gpt-6.2-sol', 0.009000, 1) = 'reserved';
  assert public.finish_chief_run(owner_id, sol_run, null, 'test fixture', 2000, 500, 0.009000, 1, 1);
  assert public.reserve_chief_run(owner_id, remainder_run, 'gpt-6-luna', 0.000551, 1) = 'budget', 'one microdollar over monthly cap';
  assert public.reserve_chief_run(owner_id, remainder_run, 'gpt-6-luna', 0.000550, 1) = 'reserved', 'exact remaining monthly budget';
end $$;
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000001","session_id":"00000000-0000-4000-8000-000000000011","is_anonymous":false}';
do $$
declare proposal uuid;
begin
  assert not has_function_privilege('public.reserve_chief_run(uuid,uuid,text,numeric,integer)', 'EXECUTE');
  assert not has_function_privilege('public.finish_chief_run(uuid,uuid,jsonb,text,integer,integer,numeric,integer,integer)', 'EXECUTE');
  assert (select count(*) from public.approvals) = 1;
  select id into proposal from public.approvals where status = 'pending' and payload->>'description' = 'Send a memo';
  assert proposal is not null;
  assert not public.review_chief_proposal(proposal, 'executed');
  assert public.review_chief_proposal(proposal, 'approved');
  assert not public.review_chief_proposal(proposal, 'rejected');
  assert (select status from public.approvals where id = proposal) = 'approved';
end $$;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000001","is_anonymous":false}';
do $$ begin
  assert (select count(*) from public.agent_runs) = 0;
  assert not public.review_chief_proposal(gen_random_uuid(), 'approved');
end $$;
rollback;
