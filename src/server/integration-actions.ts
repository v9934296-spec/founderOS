'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { requireOwner } from './auth';
import { branchName, githubClient, GitHubError, repositoryName } from './github';
import { integrationAdmin, recordHealth } from './integration-admin';
import { approvedImplementationCommands, executionMode, workspaceLabel, workspaceSettings } from '@/features/execution';
import { ticketSchema } from '@/features/project-intelligence';

type State = { error?: string; success?: string };
const unavailable = { error: 'Set the server-side Supabase key and apply the repository integration migration.' };
const providerError = (error: unknown) => error instanceof GitHubError ? error.message : 'The provider request could not be verified.';

export async function verifyIntegration(provider: 'github' | 'openai') {
  const { owner } = await requireOwner();
  const admin = integrationAdmin();
  if (!admin) return unavailable;
  if (provider !== 'github' && provider !== 'openai') return { error: 'Unknown integration.' };
  let status: 'verified' | 'unconfigured' | 'error' = 'unconfigured';
  let message: string;
  try {
    if (provider === 'github') {
      if (!process.env.FOS_GITHUB_TOKEN) message = 'Set FOS_GITHUB_TOKEN to a fine-grained GitHub token.';
      else {
        const result = await githubClient().verify();
        status = 'verified';
        message = result.account + ' authenticated. Repository listing returned ' + result.count + ' entries on the first page. File, PR and CI access is checked per repository.';
      }
    } else {
      const key = process.env.OPENAI_API_KEY;
      if (!key) message = 'Set a server-side OpenAI API key.';
      else {
        const models = [...new Set([process.env.OPENAI_DEFAULT_MODEL || 'gpt-6-luna', process.env.OPENAI_STRATEGIC_MODEL || 'gpt-6.2-sol'])];
        for (const model of models) {
          const response = await fetch('https://api.openai.com/v1/models/' + encodeURIComponent(model), {
            headers: { authorization: 'Bearer ' + key }, redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(8000),
          });
          await response.body?.cancel();
          if (!response.ok) throw new GitHubError(response.status,
            response.status === 401 ? 'OpenAI rejected the key. Replace the server-side credential.'
              : 'OpenAI model access check failed (HTTP ' + response.status + '). Check project permissions and model configuration.');
        }
        status = 'verified';
        message = 'Model metadata accessible. This check uses no inference and does not verify billing.';
      }
    }
  } catch (error) { status = 'error'; message = providerError(error); }
  const written = await recordHealth(admin, owner, provider, status, message);
  revalidatePath('/integrations');
  if (written.error) return { error: 'Could not save the verification result.' };
  return status === 'verified' ? { success: message } : { error: message };
}

export async function linkRepository(project: string, _: State, form: FormData) {
  const { db, owner } = await requireOwner();
  const admin = integrationAdmin();
  if (!admin) return unavailable;
  const input = z.object({ project: z.uuid(), repository: repositoryName, branch: branchName })
    .safeParse({ project, repository: form.get('repository'), branch: form.get('branch') });
  if (!input.success) return { error: 'Enter a GitHub owner/repository and branch.' };
  const row = await db.from('projects').select('id').eq('owner_id', owner).eq('id', project).maybeSingle();
  if (!row.data || row.error) return { error: 'Project unavailable.' };
  try {
    const repo = await githubClient().metadata(input.data.repository);
    const saved = await admin.from('project_repositories').upsert({
      owner_id: owner, project_id: project, repository: repo.full_name, branch: input.data.branch,
      synchronized_at: null, snapshot: null,
    }, { onConflict: 'project_id' });
    if (saved.error) return { error: 'Could not save the repository link.' };
    revalidatePath('/projects');
    return { success: 'Repository linked. Synchronize to verify branch access.' };
  } catch (error) { return { error: providerError(error) }; }
}

export async function linkFromRepositoryList(repository: string, state: State, form: FormData) {
  const selection = z.uuid().safeParse(form.get('project'));
  if (!selection.success) return { error: 'Choose a project.' };
  const data = new FormData();
  data.set('repository', repository);
  data.set('branch', String(form.get('branch') ?? ''));
  return linkRepository(selection.data, state, data);
}

export async function synchronizeRepository(project: string) {
  const { db, owner } = await requireOwner();
  const admin = integrationAdmin();
  if (!admin) return unavailable;
  if (!z.uuid().safeParse(project).success) return { error: 'Project unavailable.' };
  const link = await db.from('project_repositories').select('*').eq('owner_id', owner).eq('project_id', project).maybeSingle();
  if (link.error || !link.data) return { error: 'Link a repository first.' };
  const { repository, branch, snapshot } = link.data;
  const previous = z.object({ sha: z.string() }).safeParse(snapshot);
  try {
    const result = await githubClient().synchronize(repository, branch, previous.data?.sha,
      [process.env.OPENAI_API_KEY, process.env.SUPABASE_SECRET_KEY]);
    const saved = await admin.rpc('save_repository_snapshot', { p_owner: owner, p_project: project, p_repository: repository,
      p_branch: branch, p_snapshot: result.snapshot, p_evidence: result.evidence });
    if (saved.error || !saved.data) return { error: 'Could not save the snapshot. Check the current repository link and retry.' };
    revalidatePath('/projects');
    return { success: 'Verified commit ' + result.snapshot.sha.slice(0, 12) + '. Saved ' + result.evidence.length + ' bounded file excerpts.' };
  } catch (error) { return { error: providerError(error) }; }
}

export async function disconnectRepository(project: string) {
  const { owner } = await requireOwner();
  const admin = integrationAdmin();
  if (!admin) return unavailable;
  if (!z.uuid().safeParse(project).success) return { error: 'Project unavailable.' };
  const result = await admin.from('project_repositories').delete().eq('project_id', project).eq('owner_id', owner);
  if (result.error) return { error: 'Could not disconnect this repository.' };
  revalidatePath('/projects');
  return { success: 'Repository disconnected. Previously saved evidence remains in the journal.' };
}

export async function approveCodex(project: string, ticket: string, modeValue: string, _: State, form: FormData) {
  const { db, owner } = await requireOwner();
  const admin = integrationAdmin();
  if (!admin) return unavailable;
  if (!z.uuid().safeParse(project).success || !z.uuid().safeParse(ticket).success) return { error: 'Ticket unavailable.' };
  const workspace = workspaceLabel.safeParse(form.get('workspace'));
  const mode = executionMode.safeParse(modeValue);
  if (!workspace.success || !Object.hasOwn(workspaceSettings(process.env.FOS_CODEX_WORKSPACES), workspace.data) ||
      !mode.success || process.env.FOS_CODEX_ENABLE !== 'true' ||
      form.get(mode.data === 'implementation' ? 'approveImplementation' : 'approve') !== 'on') {
    return { error: 'Select an authorized checkout and explicitly approve this run.' };
  }
  const source = await db.from('project_journal').select('payload').eq('id', ticket).eq('project_id', project)
    .eq('owner_id', owner).eq('kind', 'ticket').maybeSingle();
  const parsed = ticketSchema.safeParse(source.data?.payload);
  if (source.error || !parsed.success) return { error: 'Ticket unavailable.' };
  const implementation = mode.data === 'implementation';
  if (implementation && (process.env.FOS_CODEX_IMPLEMENTATION !== 'true' || !approvedImplementationCommands(parsed.data.commands))) {
    return { error: 'Implementation requires a configured worker and direct Node verification commands.' };
  }
  const saved = await admin.from('codex_executions').insert({
    owner_id: owner, project_id: project, ticket_id: ticket, workspace: workspace.data,
    ...(implementation ? { mode: mode.data, approved_commands: parsed.data.commands } : {}),
  });
  if (saved.error?.code === '23505') return { error: 'This ticket already has an execution.' };
  if (saved.error) return { error: 'Could not enqueue the approved ticket.' };
  revalidatePath('/projects');
  return { success: 'Approved and queued. Run the local Codex worker to dispatch it.' };
}
