import 'server-only';
import { requireOwner } from './auth';

export function rows<T>({ data, error }: { data: T; error: unknown }): T {
  if (error) throw new Error('Workspace database query failed.');
  return data;
}

export async function workspaceQueries() {
  const { db, owner } = await requireOwner();
  return {
    projects: () => db.from('projects').select('*').eq('owner_id', owner).order('created_at', { ascending: false }),
    tasks: () => db.from('tasks').select('*').eq('owner_id', owner).order('created_at', { ascending: false }),
    activity: () => db.from('activity_logs').select('*').eq('owner_id', owner)
      .order('created_at', { ascending: false }).order('id').limit(100),
    budget: () => db.from('budget_settings').select('*').eq('owner_id', owner).maybeSingle(),
    agents: () => db.from('agent_runs').select('id, agent_type, status, started_at, model, input_tokens, output_tokens, estimated_cost, latency_ms, attempts, report, error_message').eq('owner_id', owner).order('started_at', { ascending: false }).limit(100),
    approvals: () => db.from('approvals').select('id, action_type, status, created_at, payload').eq('owner_id', owner).order('created_at', { ascending: false }).limit(100),
    pendingCount: () => db.from('approvals').select('id', { count: 'exact', head: true }).eq('owner_id', owner).eq('status', 'pending'),
  };
}
