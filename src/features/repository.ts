import { z } from 'zod';

export const repositorySnapshot = z.object({
  sha: z.string().regex(/^[0-9a-f]{40}$/),
  retrievedAt: z.iso.datetime(),
  previousSha: z.string().nullable(),
  repository: z.object({ full_name: z.string(), private: z.boolean(), description: z.string().nullable(), language: z.string().nullable() }),
  ciEvidencePath: z.string().nullable().optional(),
  paths: z.array(z.string()).max(200),
  truncated: z.boolean(),
  evidenceCount: z.number().int().min(0).max(10),
  selectedCount: z.number().int().min(0).max(10),
  pulls: z.object({ data: z.array(z.object({ number: z.number(), title: z.string(), draft: z.boolean() })).nullable(), error: z.string().nullable() }),
  ci: z.object({ data: z.object({ workflow_runs: z.array(z.object({ id: z.number(), name: z.string(), status: z.string(), conclusion: z.string().nullable() })) }).nullable(), error: z.string().nullable() }),
  comparison: z.object({ data: z.object({ ahead_by: z.number(), behind_by: z.number(), status: z.string() }).nullable(), error: z.string().nullable() }).nullable(),
});
export type RepositorySnapshot = z.infer<typeof repositorySnapshot>;
