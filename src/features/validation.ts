import { z } from 'zod';

export const priorities = ['high', 'normal', 'low'] as const;
export const projectStatuses = ['planned', 'active', 'paused', 'archived'] as const;
export const taskStatuses = ['todo', 'in_progress', 'done'] as const;
export const onboardingNames = ['PuzzleFlow', 'AuditFlow', 'OnFlow', 'Ventriva', 'A.I GAS'] as const;

export const projectInput = z.object({
  name: z.string().trim().min(1).max(100),
  description: z.string().trim().max(2000),
  repository_url: z.union([z.literal(''), z.url({ protocol: /^https$/ }).max(2048).refine((value) => {
    const url = URL.parse(value);
    return url !== null && !url.username && !url.password && !url.search && !url.hash;
  }, 'Enter an HTTPS URL without credentials, query parameters, or a fragment.')]),
  status: z.enum(projectStatuses),
  priority: z.enum(priorities),
});

export const taskInput = z.object({
  title: z.string().trim().min(1).max(160),
  description: z.string().trim().max(2000),
  project_id: z.union([z.literal(''), z.uuid()]),
  priority: z.enum(priorities),
});

export const taskUpdate = z.object({ id: z.uuid(), status: z.enum(taskStatuses) });

const integer = (max: number, min = 0) => z.string().regex(/^\d+$/).transform(Number).pipe(z.number().int().min(min).max(max));
export const budgetInput = z.object({
  monthly_limit_cents: integer(100_000_000),
  per_run_limit_cents: integer(100_000_000),
  max_agent_iterations: integer(1000, 1),
}).refine((budget) => budget.per_run_limit_cents <= budget.monthly_limit_cents, {
  path: ['per_run_limit_cents'],
  message: 'The per-run limit must be at most the monthly limit.',
});
