import 'server-only';

import type { JournalEntry, JournalKind } from '@/types/database';
import { checkedReview, RUBRIC_VERSION, contextSchema, evidenceSchema, reviewSchema, ticketSchema } from '@/features/project-intelligence';
import { repositorySnapshot } from '@/features/repository';
import { requireOwner } from './auth';

export async function projectMaterial(id: string) {
  const { db, owner } = await requireOwner();
  const [project, tasks, total, done, link, ...journal] = await Promise.all([
    db.from('projects').select('*').eq('owner_id', owner).eq('id', id).maybeSingle(),
    db.from('tasks').select('title, description, status, priority').eq('owner_id', owner)
      .eq('project_id', id).neq('status', 'done').order('created_at', { ascending: false }).limit(10),
    db.from('tasks').select('id', { count: 'exact', head: true }).eq('owner_id', owner).eq('project_id', id),
    db.from('tasks').select('id', { count: 'exact', head: true }).eq('owner_id', owner).eq('project_id', id).eq('status', 'done'),
    db.from('project_repositories').select('*').eq('owner_id', owner).eq('project_id', id).maybeSingle(),
    ...(['context', 'evidence', 'decision', 'review', 'ticket', 'completion'] as const).map(kind =>
      db.from('project_journal').select('*').eq('owner_id', owner).eq('project_id', id)
        .eq('kind', kind).order('created_at', { ascending: false }).order('id').limit(kind === 'context' ? 1 : 20)),
  ]);
  if (!project.data || project.error || tasks.error || total.error || done.error || journal.some(result => result.error)) return null;
  const entries = journal.flatMap(result => result.data ?? []);
  const list = (kind: JournalKind) => entries.filter(entry => entry.kind === kind);
  const evidence = list('evidence').flatMap(entry => {
    const parsed = evidenceSchema.safeParse(entry.payload);
    return parsed.success ? [{ id: entry.id, payload: parsed.data }] : [];
  });
  const candidates = list('review').flatMap(entry => {
    const parsed = reviewSchema.safeParse(entry.payload.review);
    return parsed.success ? [{ entry, review: parsed.data }] : [];
  });
  const known = new Set(evidence.map(item => item.id));
  const referenced = new Set(candidates.flatMap(({ review }) =>
    [...review.ratings, ...review.findings, ...review.competitors].flatMap(item => item.evidence)));
  const older = [...referenced].filter(id => !known.has(id)).slice(0, 100);
  if (older.length) {
    const result = await db.from('project_journal').select('id, payload').eq('owner_id', owner)
      .eq('project_id', id).eq('kind', 'evidence').in('id', older);
    if (result.error) return null;
    for (const row of result.data) {
      const parsed = evidenceSchema.safeParse(row.payload);
      if (parsed.success) evidence.push({ id: row.id, payload: parsed.data });
    }
  }
  const reviews = candidates.filter(({ entry, review }) => checkedReview(review, evidence, undefined, entry.payload.rubricVersion === RUBRIC_VERSION));
  const tickets = list('ticket').flatMap(entry => {
    const parsed = ticketSchema.safeParse(entry.payload);
    return parsed.success ? [{ entry, ticket: parsed.data }] : [];
  });
  const context = contextSchema.safeParse(list('context')[0]?.payload);
  return { project: project.data, progress: { total: total.count ?? 0, done: done.count ?? 0 }, tasks: tasks.data ?? [], evidence, reviews, tickets, list,
    context: context.success ? context.data : null, repository: link.data ?? null,
    snapshot: repositorySnapshot.safeParse(link.data?.snapshot).data ?? null };
}

export function entryText(entry: JournalEntry, field: string) {
  const value = entry.payload[field];
  return typeof value === 'string' ? value : '';
}
