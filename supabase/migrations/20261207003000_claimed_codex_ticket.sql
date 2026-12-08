create function public.claimed_codex_ticket(p_id uuid, p_owner uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select j.payload
  from public.codex_executions e
  join public.project_journal j on (j.owner_id, j.project_id, j.id) = (e.owner_id, e.project_id, e.ticket_id)
  join public.workspace_founder f on f.user_id = e.owner_id
  where e.id = p_id and e.owner_id = p_owner and e.status = 'running' and j.kind = 'ticket'
$$;

revoke all on function public.claimed_codex_ticket(uuid, uuid) from public, anon, authenticated;
grant execute on function public.claimed_codex_ticket(uuid, uuid) to service_role;
