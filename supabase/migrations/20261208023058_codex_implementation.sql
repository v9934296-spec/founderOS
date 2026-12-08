alter table public.codex_executions
  add column mode text not null default 'read-only',
  add column approved_commands text[] not null default '{}',
  add constraint codex_execution_mode_check check (
    (mode = 'read-only' and cardinality(approved_commands) = 0)
    or (mode = 'implementation' and cardinality(approved_commands) between 1 and 8
      and array_position(approved_commands, null) is null)
  );

create or replace function public.finish_codex_execution(p_id uuid, p_owner uuid, p_session text, p_result jsonb, p_error text, p_completion jsonb)
returns boolean language plpgsql security definer set search_path = '' as $$
declare job public.codex_executions%rowtype;
begin
  update public.codex_executions
    set status = case when p_result is null or p_error is not null then 'failed' else 'succeeded' end,
        finished_at = now(), session_id = p_session, result = p_result, error = p_error
    where id = p_id and owner_id = p_owner and status = 'running' returning * into job;
  if not found then return false; end if;
  if p_result is not null and p_completion is not null then
    insert into public.project_journal(owner_id,project_id,kind,source_id,payload)
      values (job.owner_id,job.project_id,'completion',job.ticket_id,p_completion);
  end if;
  return true;
end $$;
