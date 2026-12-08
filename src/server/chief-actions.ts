'use server';

import { createClient } from '@supabase/supabase-js';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { supabaseConfig } from '@/lib/config';
import type { Database } from '@/types/database';
import { relevantEvidence, roles } from '@/features/project-intelligence';
import { entryText, projectMaterial } from './project-context';
import { requireOwner } from './auth';
import { chiefSettings, plan, requestReport, requestSchema } from './chief-of-staff';

type State = { error?: string; success?: string };
const unavailable = { error: 'The Chief of Staff is unavailable.' };

export async function runChief(id: string, _: State, form: FormData, projectId?: string): Promise<State> {
  const { db, owner } = await requireOwner();
  const request = requestSchema.safeParse({ mode: projectId ? 'complex-analysis' : form.get('mode'), prompt: form.get('prompt') });
  if (!request.success || !z.uuid().safeParse(id).success) return { error: 'Enter a request and choose a task type.' };
  const settings = chiefSettings(process.env);
  const supabase = supabaseConfig();
  const serverKey = process.env.SUPABASE_SECRET_KEY;
  if (!settings || !supabase || !serverKey) return unavailable;
  try {
    let run = plan(request.data, settings);
    if (run?.model === 'gpt-6.2-sol' && process.env.FOS_SOL_AVAILABLE !== 'true') {
      return { error: 'Sol inference is temporarily unavailable. Routine Luna requests and assessment import are available.' };
    }
    if (projectId) {
      const role = z.enum(roles).safeParse(form.get('role'));
      if (!z.uuid().safeParse(projectId).success || !role.success) return unavailable;
      const data = await projectMaterial(projectId);
      if (!data) return unavailable;
      const current = data.evidence.filter(item => {
        const origin = item.payload.repositoryEvidence;
        return origin && origin.repository === data.repository?.repository &&
          origin.branch === data.repository?.branch && origin.sha === data.snapshot?.sha &&
          (origin.provenance !== 'provider-ci' || origin.path === data.snapshot?.ciEvidencePath);
      });
      const repositoryEvidence = relevantEvidence(current, request.data.prompt).slice(0, 4);
      const evidence = [...repositoryEvidence, ...relevantEvidence(
        data.evidence.filter(item => !item.payload.repositoryEvidence || current.includes(item) && !repositoryEvidence.includes(item)),
        request.data.prompt).slice(0, 8 - repositoryEvidence.length)];
      const context = {
        project: { name: data.project.name, description: data.project.description,
          repository: data.repository ? { name: data.repository.repository, branch: data.repository.branch, sha: data.snapshot?.sha } : data.project.repository_url, status: data.project.status, priority: data.project.priority },
        context: data.context,
        tasks: data.tasks,
        decisions: data.list('decision').slice(0, 3).map(entry => entryText(entry, 'decision')),
        recentReview: data.reviews[0]?.review,
        completion: data.list('completion').slice(0, 1).map(entry => {
          const ticket = data.tickets.find(item => item.entry.id === entry.source_id)?.ticket;
          return {
            report: entryText(entry, 'report'),
            objective: ticket?.objective, acceptanceCriteria: ticket?.acceptance,
            checks: entry.payload.checks, provenance: 'self-reported',
          };
        }),
        focus: request.data.prompt, role: role.data, evidence,
      };
      run = plan({ ...request.data, prompt: JSON.stringify(context) }, settings, { projectId, role: role.data, evidence });
    }
    if (!run) return { error: 'The request exceeds the configured context limit. No request was sent.' };
    if ([settings.key, serverKey, process.env.FOS_GITHUB_TOKEN].some(key => key && run.body.includes(key))) return { error: 'Remove credentials from the request.' };
    const budget = await db.from('budget_settings').select('max_agent_iterations').eq('owner_id', owner).maybeSingle();
    if (budget.error) return unavailable;
    if (!budget.data) return { error: 'Set a budget before running the agent.' };
    settings.retries = Math.min(settings.retries, budget.data.max_agent_iterations - 1);
    const ledger = createClient<Database>(supabase.url, serverKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const reservation = await ledger.rpc('reserve_chief_run', {
      p_owner: owner, p_run: id, p_model: run.model, p_cost: run.reserved, p_attempts: settings.retries + 1,
    });
    if (reservation.error) return unavailable;
    if (reservation.data === 'duplicate') return { error: 'This submission already has a run. Start a new request to run again.' };
    if (reservation.data === 'budget') return { error: 'The run exceeds your budget or attempt limit.' };
    if (reservation.data !== 'reserved') return unavailable;

    const outcome = await requestReport(run, settings);
    const text = JSON.stringify(outcome.result) ?? '';
    const result = [settings.key, serverKey, process.env.FOS_GITHUB_TOKEN].some(key => key && text.includes(key)) ? undefined : outcome.result;
    const finish = await ledger.rpc('finish_chief_run', {
      p_owner: owner, p_run: id, p_result: result ?? null, p_error: result ? null : outcome.error,
      p_input: outcome.usage?.input_tokens ?? null, p_output: outcome.usage?.output_tokens ?? null,
      p_cost: outcome.charge, p_latency: outcome.latency, p_attempts: outcome.attempts,
    });
    revalidatePath('/agents');
    if (projectId) revalidatePath('/projects');
    revalidatePath('/approvals');
    if (finish.error || finish.data !== true) return { error: 'The run could not be finalized. Check the run ledger.' };
    return result ? { success: 'Report ready.' } : { error: outcome.error };
  } catch {
    return unavailable;
  }
}

export async function runProjectReview(projectId: string, id: string, state: State, form: FormData) {
  return runChief(id, state, form, projectId);
}

export async function reviewChief(id: string, _: State, form: FormData): Promise<State> {
  const { db } = await requireOwner();
  const decision = z.enum(['approved', 'rejected']).safeParse(form.get('decision'));
  if (!decision.success || !z.uuid().safeParse(id).success) return { error: 'Choose an approval decision.' };
  const { data, error } = await db.rpc('review_chief_proposal', { p_id: id, p_decision: decision.data });
  if (error || data !== true) return { error: 'The proposal could not be reviewed.' };
  revalidatePath('/approvals');
  revalidatePath('/overview');
  return { success: 'Decision recorded.' };
}
