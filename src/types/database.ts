import type { priorities, projectStatuses, taskStatuses } from '@/features/validation';

import type { ChiefReport } from '@/server/chief-of-staff';

export type JournalKind = 'context' | 'evidence' | 'decision' | 'review' | 'ticket' | 'completion';
export type JournalEntry = { id: string; owner_id: string; project_id: string; kind: JournalKind; source_id: string | null; payload: Record<string, unknown>; created_at: string };

export type RepositoryLink = { project_id: string; owner_id: string; repository: string; branch: string; snapshot: unknown; synchronized_at: string | null };
export type IntegrationHealth = { owner_id: string; provider: 'github' | 'openai' | 'codex'; verified_at: string | null; checked_at: string; status: 'verified' | 'error' | 'unconfigured'; message: string };
export type CodexExecution = { id: string; owner_id: string; project_id: string; ticket_id: string; workspace: string; status: 'queued' | 'running' | 'succeeded' | 'failed';
  mode: 'read-only' | 'implementation'; approved_commands: string[];
  approved_at: string; started_at: string | null; finished_at: string | null; session_id: string | null; result: unknown; error: string | null };

type Owned = { id: string; owner_id: string };
type Created = { created_at: string };
type Updated = Created & { updated_at: string };
type Priority = typeof priorities[number];
export type Project = Owned & Updated & {
  name: string; description: string; repository_url: string | null;
  status: typeof projectStatuses[number]; priority: Priority;
};
export type Task = Owned & Updated & {
  title: string; description: string; project_id: string | null; assigned_agent: string | null;
  status: typeof taskStatuses[number]; priority: Priority;
};
export type Budget = Updated & {
  owner_id: string; monthly_limit_cents: number; per_run_limit_cents: number; max_agent_iterations: number;
};
export type Activity = Owned & Created & {
  project_id: string | null; event_type: string; metadata: Record<string, string>;
};
type Approval = Owned & Created & { agent_run_id: string; action_type: string; status: string; payload: { description?: string } };
type Run = Owned & { agent_type: string; status: string; started_at: string; estimated_cost: number | null; model: string | null; input_tokens: number | null; output_tokens: number | null; latency_ms: number | null; attempts: number | null; report: ChiefReport | null; error_message: string | null };
type Table<Row, Required extends keyof Row = never> = {
  Row: Row; Insert: Pick<Row, Required> & Partial<Row>; Update: Partial<Row>; Relationships: [];
};
export type Database = {
  public: {
    Tables: {
      project_repositories: Table<RepositoryLink, 'project_id' | 'owner_id' | 'repository' | 'branch'>;
      integration_health: Table<IntegrationHealth, 'owner_id' | 'provider' | 'status' | 'message' | 'checked_at'>;
      codex_executions: Table<CodexExecution, 'owner_id' | 'project_id' | 'ticket_id' | 'workspace'>;
      projects: Table<Project, 'name' | 'owner_id'>;
      tasks: Table<Task, 'title' | 'owner_id'>;
      budget_settings: Table<Budget, 'owner_id' | 'monthly_limit_cents' | 'per_run_limit_cents' | 'max_agent_iterations'>;
      activity_logs: Table<Activity>;
      approvals: Table<Approval>;
      project_journal: Table<JournalEntry, 'owner_id' | 'project_id' | 'kind' | 'payload'>;
      agent_runs: Table<Run>;
    };
    Views: Record<never, never>;
    Functions: { claimed_codex_ticket: { Args: { p_id: string; p_owner: string }; Returns: unknown };
      save_repository_snapshot: { Args: { p_owner: string; p_project: string; p_repository: string; p_branch: string; p_snapshot: unknown; p_evidence: unknown }; Returns: boolean };
      finish_codex_execution: { Args: { p_id: string; p_owner: string; p_session: string | null; p_result: unknown; p_error: string | null; p_completion: unknown }; Returns: boolean };
      reserve_chief_run: { Args: { p_owner: string; p_run: string; p_model: string; p_cost: number; p_attempts: number }; Returns: string };
      finish_chief_run: { Args: { p_owner: string; p_run: string; p_result: ChiefReport | null; p_error: string | null; p_input: number | null; p_output: number | null; p_cost: number; p_latency: number; p_attempts: number }; Returns: boolean };
      review_chief_proposal: { Args: { p_id: string; p_decision: string }; Returns: boolean };
      has_workspace_access: { Args: Record<never, never>; Returns: boolean } };
  };
};
