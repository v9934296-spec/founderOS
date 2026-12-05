alter table public.agent_runs
  add column reserved_cost numeric(14,6) check (reserved_cost > 0),
  add column latency_ms integer check (latency_ms >= 0),
  add column attempts integer check (attempts between 1 and 3),
  add column report jsonb;

create function founder_private.reserve_chief_run(p_owner uuid, p_run uuid, p_model text, p_cost numeric, p_attempts integer)
returns text language plpgsql security definer set search_path = '' as $$
declare
  limits public.budget_settings%rowtype;
  used numeric;
begin
  if not exists (select 1 from public.workspace_founder where user_id = p_owner) then
    return 'denied';
  end if;
  select * into limits from public.budget_settings where owner_id = p_owner for update;
  if exists (select 1 from public.agent_runs where id = p_run) then return 'duplicate'; end if;
  if limits.owner_id is null or p_cost is null or p_cost <= 0
    or p_cost > limits.per_run_limit_cents / 100.0
    or p_attempts is null or p_attempts not between 1 and least(3, limits.max_agent_iterations) then
    return 'budget';
  end if;
  select coalesce(sum(coalesce(estimated_cost, reserved_cost, 0)), 0) into used
    from public.agent_runs where owner_id = p_owner
      and (status = 'running' or started_at >= date_trunc('month', now(), 'UTC'));
  if used + p_cost > limits.monthly_limit_cents / 100.0 then return 'budget'; end if;
  insert into public.agent_runs(id, owner_id, agent_type, status, model, reserved_cost)
    values (p_run, p_owner, 'chief_of_staff', 'running', p_model, p_cost)
    on conflict (id) do nothing;
  if not found then return 'duplicate'; end if;
  return 'reserved';
end;
$$;

create function founder_private.finish_chief_run(p_owner uuid, p_run uuid, p_result jsonb, p_error text,
  p_input integer, p_output integer, p_cost numeric, p_latency integer, p_attempts integer)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public.budget_settings where owner_id = p_owner for update;
  update public.agent_runs
    set status = case when p_result is null then 'failed' else 'succeeded' end,
        report = p_result, error_message = p_error, input_tokens = p_input, output_tokens = p_output,
        estimated_cost = p_cost, latency_ms = p_latency, attempts = p_attempts, completed_at = now()
    where id = p_run and owner_id = p_owner and agent_type = 'chief_of_staff' and status = 'running';
  if not found then return false; end if;
  if p_result is not null then
    insert into public.approvals(owner_id, agent_run_id, action_type, payload)
      select p_owner, p_run, 'chief_of_staff_proposal', jsonb_build_object('description', value)
      from jsonb_array_elements(p_result->'proposed_actions');
  end if;
  return true;
end;
$$;

create function founder_private.review_chief_proposal(p_id uuid, p_decision text)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if not founder_private.has_workspace_access() or p_decision is null or p_decision not in ('approved', 'rejected') then
    return false;
  end if;
  update public.approvals set status = p_decision, resolved_at = now()
    where id = p_id and owner_id = auth.uid() and status = 'pending'
      and action_type = 'chief_of_staff_proposal';
  return found;
end;
$$;

grant usage on schema founder_private to service_role;
revoke all on function founder_private.reserve_chief_run(uuid, uuid, text, numeric, integer) from public, anon, authenticated;
revoke all on function founder_private.finish_chief_run(uuid, uuid, jsonb, text, integer, integer, numeric, integer, integer) from public, anon, authenticated;
revoke all on function founder_private.review_chief_proposal(uuid, text) from public, anon;
grant execute on function founder_private.reserve_chief_run(uuid, uuid, text, numeric, integer) to service_role;
grant execute on function founder_private.finish_chief_run(uuid, uuid, jsonb, text, integer, integer, numeric, integer, integer) to service_role;
grant execute on function founder_private.review_chief_proposal(uuid, text) to authenticated;

create function public.reserve_chief_run(p_owner uuid, p_run uuid, p_model text, p_cost numeric, p_attempts integer)
returns text language sql security invoker set search_path = '' as $invoker$
  select founder_private.reserve_chief_run(p_owner, p_run, p_model, p_cost, p_attempts)
$invoker$;

create function public.finish_chief_run(p_owner uuid, p_run uuid, p_result jsonb, p_error text,
  p_input integer, p_output integer, p_cost numeric, p_latency integer, p_attempts integer)
returns boolean language sql security invoker set search_path = '' as $invoker$
  select founder_private.finish_chief_run(p_owner, p_run, p_result, p_error, p_input, p_output, p_cost, p_latency, p_attempts)
$invoker$;

create function public.review_chief_proposal(p_id uuid, p_decision text)
returns boolean language sql security invoker set search_path = '' as $invoker$
  select founder_private.review_chief_proposal(p_id, p_decision)
$invoker$;

revoke all on function public.reserve_chief_run(uuid, uuid, text, numeric, integer) from public, anon, authenticated;
revoke all on function public.finish_chief_run(uuid, uuid, jsonb, text, integer, integer, numeric, integer, integer) from public, anon, authenticated;
revoke all on function public.review_chief_proposal(uuid, text) from public, anon;
grant execute on function public.reserve_chief_run(uuid, uuid, text, numeric, integer) to service_role;
grant execute on function public.finish_chief_run(uuid, uuid, jsonb, text, integer, integer, numeric, integer, integer) to service_role;
grant execute on function public.review_chief_proposal(uuid, text) to authenticated;
