'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { checkedReview, RUBRIC_VERSION, completionSchema, contextSchema, evidenceSchema, openCriteria, ticketSchema } from '@/features/project-intelligence';
import type { JournalKind } from '@/types/database';
import { requireOwner } from './auth';
import { projectMaterial } from './project-context';

type State = { error?: string; success?: string };
const invalid = { error: 'Check the project and required fields.' };
const failed = { error: 'Could not save this project entry.' };

async function append(project: string, kind: JournalKind, payload: Record<string, unknown>, source?: string): Promise<State> {
  const { db, owner } = await requireOwner();
  if (!z.uuid().safeParse(project).success) return invalid;
  const text = JSON.stringify(payload);
  if ([process.env.OPENAI_API_KEY, process.env.SUPABASE_SECRET_KEY, process.env.FOS_GITHUB_TOKEN].some(key => key && text.includes(key))) {
    return { error: 'Remove credentials before saving project material.' };
  }
  const { error } = await db.from('project_journal').insert({
    owner_id: owner, project_id: project, kind, payload, source_id: source ?? null,
  });
  if (error) return failed;
  revalidatePath('/projects');
  return { success: 'Saved to project history.' };
}

export async function saveContext(project: string, _: State, form: FormData) {
  const input = contextSchema.safeParse(Object.fromEntries(['objectives', 'architecture', 'implementation', 'blockers'].map(key => [key, form.get(key)])));
  return input.success ? append(project, 'context', input.data) : invalid;
}

export async function saveEvidence(project: string, _: State, form: FormData) {
  const input = evidenceSchema.safeParse({ reference: form.get('reference'), excerpt: form.get('excerpt'), verification: form.get('verification') });
  if (!input.success) return invalid;
  return append(project, 'evidence', input.data);
}

export async function saveDecision(project: string, _: State, form: FormData) {
  const input = z.string().trim().min(1).max(3000).safeParse(form.get('decision'));
  return input.success ? append(project, 'decision', { decision: input.data }) : invalid;
}

export async function importReview(project: string, _: State, form: FormData) {
  if (!z.uuid().safeParse(project).success) return invalid;
  const material = await projectMaterial(project);
  const value = form.get('review');
  if (!material || typeof value !== 'string' || value.length > 40000) return invalid;
  let candidate: unknown;
  try { candidate = JSON.parse(value); } catch { return { error: 'Enter a valid JSON assessment.' }; }
  const review = checkedReview(candidate, material.evidence, undefined, true);
  return review ? append(project, 'review', { origin: 'founder', rubricVersion: RUBRIC_VERSION, review }) : {
    error: 'The assessment does not match the schema or references unsupported evidence.',
  };
}

export async function createTicket(project: string, reviewId: string, index: number, _: State, form: FormData) {
  if (!z.uuid().safeParse(project).success) return invalid;
  const material = await projectMaterial(project);
  const source = material?.reviews.find(item => item.entry.id === reviewId)?.review.findings[index];
  if (!material || !source) return invalid;
  const lines = (name: string) => String(form.get(name) ?? '').split('\n').map(line => line.trim()).filter(Boolean);
  const input = ticketSchema.safeParse({
    objective: source.title,
    repository: [material.repository ? 'https://github.com/' + material.repository.repository + ' · branch ' + material.repository.branch : material.project.repository_url ?? 'Repository not recorded', ...source.evidence.flatMap(id => {
      const reference = material.evidence.find(item => item.id === id)?.payload.reference;
      return reference ? [reference] : [];
    })].join('\n').slice(0, 2200),
    scope: form.get('scope'), priority: source.priority, requirements: lines('requirements'),
    restrictions: lines('restrictions'), acceptance: lines('acceptance'),
    commands: lines('commands'), done: form.get('done'),
  });
  return input.success ? append(project, 'ticket', input.data, reviewId) : invalid;
}

export async function recordCompletion(project: string, ticketId: string, _: State, form: FormData) {
  if (!z.uuid().safeParse(project).success) return invalid;
  const material = await projectMaterial(project);
  const ticket = material?.tickets.find(item => item.entry.id === ticketId)?.ticket;
  if (!ticket) return invalid;
  const input = completionSchema.safeParse({
    report: form.get('report'), checks: ticket.acceptance.map((_, index) => form.get('criterion-' + index)),
  });
  if (!input.success) return invalid;
  const outstanding = openCriteria(ticket, input.data.checks);
  return append(project, 'completion', { ...input.data, outstanding, provenance: 'self-reported' }, ticketId);
}

export async function createFollowUp(project: string, completionId: string, index: number) {
  if (!z.uuid().safeParse(project).success) return invalid;
  const material = await projectMaterial(project);
  const completion = material?.list('completion').find(entry => entry.id === completionId);
  const source = material?.tickets.find(item => item.entry.id === completion?.source_id)?.ticket;
  const parsed = completionSchema.safeParse(completion?.payload && {
    report: completion.payload.report, checks: completion.payload.checks,
  });
  if (!source || !parsed.success || !completion) return invalid;
  const criterion = openCriteria(source, parsed.data.checks)[index];
  if (!criterion) return invalid;
  const { db, owner } = await requireOwner();
  const { error } = await db.from('tasks').insert({
    owner_id: owner, project_id: project, title: ('Verify: ' + criterion).slice(0, 160),
    description: 'Completion report ' + completion.id + '\n' + criterion,
    priority: source.priority === 'P0' || source.priority === 'P1' ? 'high' : 'normal',
  });
  if (error) return failed;
  revalidatePath('/projects');
  revalidatePath('/tasks');
  return { success: 'Follow-up task created.' };
}
