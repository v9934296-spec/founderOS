'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { requireOwner, serverClient } from '@/server/auth';
import { budgetInput, projectInput, taskInput, taskUpdate } from '@/features/validation';

type FormState = { error?: string; success?: string };
const writeError = { error: 'Could not save your changes. Check the record and try again.' };

function invalid(error: z.ZodError): FormState {
  const issue = error.issues[0];
  return { error: `${String(issue.path[0] ?? 'Form').replaceAll('_', ' ')} — ${issue.message}` };
}

export async function signIn(_: FormState, form: FormData): Promise<FormState> {
  const credentials = z.object({ email: z.email().max(254), password: z.string().min(1).max(1024) })
    .safeParse({ email: String(form.get('email') ?? '').trim(), password: form.get('password') });
  if (!credentials.success) return { error: 'Enter your email and password.' };
  const db = await serverClient();
  const { data, error } = await db.auth.signInWithPassword(credentials.data);
  if (error || !data.user) return { error: 'Sign-in failed. Check your credentials and Supabase Auth setup.' };
  const access = await db.rpc('has_workspace_access');
  if (access.error || access.data !== true) {
    await db.auth.signOut({ scope: 'local' });
    return { error: access.error ? 'Could not verify workspace access.' : 'Workspace access denied.' };
  }
  redirect('/overview');
}

export async function signOut(): Promise<FormState> {
  const { db } = await requireOwner();
  const { error } = await db.auth.signOut({ scope: 'local' });
  if (error) return { error: 'Sign-out failed. Try again.' };
  redirect('/login');
}

export async function saveProject(id: string | null, _: FormState, form: FormData): Promise<FormState> {
  const { db, owner } = await requireOwner();
  const parsed = projectInput.safeParse(Object.fromEntries(form));
  if (!parsed.success) return invalid(parsed.error);
  if (id !== null && !z.uuid().safeParse(id).success) return writeError;

  const values = { ...parsed.data, repository_url: parsed.data.repository_url || null };
  const query = id === null
    ? db.from('projects').insert({ ...values, owner_id: owner })
    : db.from('projects').update(values).eq('owner_id', owner).eq('id', id);
  const { error } = await query.select('id').single();
  if (error) return writeError;
  revalidatePath('/', 'layout');
  return { success: id ? 'Project updated.' : 'Project created.' };
}

export async function createTask(_: FormState, form: FormData): Promise<FormState> {
  const { db, owner } = await requireOwner();
  const parsed = taskInput.safeParse(Object.fromEntries(form));
  if (!parsed.success) return invalid(parsed.error);
  const { error } = await db.from('tasks').insert({
    ...parsed.data, owner_id: owner, project_id: parsed.data.project_id || null,
  });
  if (error) return writeError;
  revalidatePath('/', 'layout');
  return { success: 'Task created.' };
}

export async function updateTask(id: string, _: FormState, form: FormData): Promise<FormState> {
  const { db, owner } = await requireOwner();
  const parsed = taskUpdate.safeParse({ id, status: form.get('status') });
  if (!parsed.success) return invalid(parsed.error);
  const { error } = await db.from('tasks').update({ status: parsed.data.status })
    .eq('owner_id', owner).eq('id', parsed.data.id).select('id').single();
  if (error) return writeError;
  revalidatePath('/', 'layout');
  return { success: 'Status updated.' };
}

export async function saveBudget(_: FormState, form: FormData): Promise<FormState> {
  const { db, owner } = await requireOwner();
  const parsed = budgetInput.safeParse(Object.fromEntries(form));
  if (!parsed.success) return invalid(parsed.error);
  const { error } = await db.from('budget_settings').upsert({ ...parsed.data, owner_id: owner });
  if (error) return writeError;
  revalidatePath('/', 'layout');
  return { success: 'Budget saved.' };
}
