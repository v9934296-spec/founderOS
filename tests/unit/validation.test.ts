import { expect, it, vi } from 'vitest';
import { budgetInput, projectInput, taskInput, taskUpdate } from '../../src/features/validation';
import { founderId } from '../../src/lib/authorization';
import { supabaseConfig } from '../../src/lib/config';

const project = { name: ' PuzzleFlow ', description: '', repository_url: '', status: 'planned', priority: 'normal' };
it('normalizes names and rejects blanks', () => {
  expect(projectInput.parse(project).name).toBe('PuzzleFlow');
  expect(projectInput.safeParse({ ...project, name: ' ' }).success).toBe(false);
});
it.each(['not-a-url', 'file:///private', 'https://user:secret@example.test/repo', 'https://example.test/?token=secret'])('rejects unsafe repository input %s', (repository_url) => {
  expect(projectInput.safeParse({ ...project, repository_url }).success).toBe(false);
});
it('validates task input and statuses', () => {
  const task = { title: 'Review release', description: '', priority: 'high', project_id: '' };
  expect(taskInput.safeParse(task).success).toBe(true);
  expect(taskInput.safeParse({ ...task, project_id: 'other' }).success).toBe(false);
  expect(taskInput.safeParse({ ...task, title: '  ' }).success).toBe(false);
  const id = '18bc8cec-99a5-44e6-8b37-f28de1bc7672';
  expect(taskUpdate.safeParse({ id, status: 'in_progress' }).success).toBe(true);
  expect(taskUpdate.safeParse({ id, status: 'approved' }).success).toBe(false);
});
const budget = { monthly_limit_cents: '1000', per_run_limit_cents: '500', max_agent_iterations: '1' };
it('converts cents to integers', () => expect(budgetInput.parse(budget).monthly_limit_cents).toBe(1000));
it.each(['', '1.1', '-1', '2e2', '1001'])('rejects invalid per-run limit %s', (per_run_limit_cents) => {
  expect(budgetInput.safeParse({ ...budget, per_run_limit_cents }).success).toBe(false);
});
it('rejects zero iterations', () => expect(budgetInput.safeParse({ ...budget, max_agent_iterations: '0' }).success).toBe(false));
it('denies missing and anonymous users', () => {
  expect(founderId(null)).toBeNull();
  expect(founderId({ id: 'anonymous', is_anonymous: true })).toBeNull();
  expect(founderId({ id: 'founder', is_anonymous: false })).toBe('founder');
});

it('fails closed for malformed Supabase configuration', () => {
  try {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY', 'sb_publishable_test');
    for (const url of ['', 'invalid', 'http://example.test', 'https://example.test/path']) {
      vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', url);
      expect(supabaseConfig()).toBeNull();
    }
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'http://127.0.0.1:54321');
    expect(supabaseConfig()?.url).toBe('http://127.0.0.1:54321');
  } finally {
    vi.unstubAllEnvs();
  }
});
