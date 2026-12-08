import { z } from 'zod';
import { evidencePath } from './repository-evidence.ts';

export const workspaceLabel = z.string().regex(/^[\w-]{1,64}$/);
export const executionMode = z.enum(['read-only', 'implementation']);

export function implementationPath(path: string) {
  return evidencePath(path)
    && /^(?:[\w-][\w.-]*\/)*[\w-][\w.-]*\.(?:[cm]?js|jsx|ts|tsx|json|css|md|html|py|go|rs|sql)$/i.test(path)
    && path.split('/').every(part => !/^(?:node_modules|(?:con|prn|aux|nul|com[0-9]|lpt[0-9])(?:\.|$))/i.test(part) && !part.endsWith('.'));
}

export function verificationArgs(command: string) {
  const match = /^node --(test|check) ([\w./-]+)$/.exec(command);
  if (!match || !implementationPath(match[2]) || !/\.[cm]?js$/i.test(match[2])) return null;
  return ['--' + match[1], './' + match[2]];
}

export function approvedImplementationCommands(commands: readonly string[]) {
  return commands.length > 0 && commands.length <= 8 && new Set(commands).size === commands.length
    && commands.every(command => verificationArgs(command) !== null);
}

export const implementationProposal = z.strictObject({
  summary: z.string().trim().min(1).max(2400),
  nextAction: z.string().trim().min(1).max(1200),
  changes: z.array(z.strictObject({
    path: z.string().min(1).max(239),
    content: z.string().max(12_000),
  })).min(1).max(8),
});

const implementationEvidence = z.strictObject({
  files: z.array(z.string().refine(implementationPath)).min(1).max(8),
  diff: z.string().min(1).max(100_000),
  commands: z.array(z.strictObject({
    command: z.string().refine(command => verificationArgs(command) !== null),
    exitCode: z.number().int().nullable(),
    output: z.string().max(6000),
  })).min(1).max(8),
});
export const executionResult = z.strictObject({
  summary: z.string().trim().min(1).max(2400),
  checks: z.array(z.enum(['reported-pass', 'reported-fail', 'unverified'])).min(1).max(8),
  verification: z.array(z.strictObject({ command: z.string().trim().min(1).max(1200),
    result: z.enum(['reported-pass', 'reported-fail', 'not-run']), details: z.string().max(1200) })).max(8),
  nextAction: z.string().trim().min(1).max(1200),
});

export function checkedExecution(value: unknown, criteriaCount: number, authorizedCommands: readonly string[]) {
  const parsed = executionResult.safeParse(value);
  if (!parsed.success || parsed.data.checks.length !== criteriaCount ||
      parsed.data.verification.some(item => !authorizedCommands.includes(item.command)) ||
      new Set(parsed.data.verification.map(item => item.command)).size !== parsed.data.verification.length) return null;
  return parsed.data;
}

export function storedExecution(value: unknown, criteriaCount: number, commands: readonly string[]) {
  const metadata = z.object({ observedCommit: z.string().regex(/^[0-9a-f]{40,64}$/) }).safeParse(value);
  if (!metadata.success) return null;
  const { observedCommit, implementation, ...result } = value as Record<string, unknown>;
  const checked = checkedExecution(result, criteriaCount, commands);
  const observed = implementationEvidence.optional().safeParse(implementation);
  if (!checked || !observed.success || observed.data &&
    (observed.data.commands.length !== commands.length ||
      observed.data.commands.some((item, index) => item.command !== commands[index]))) return null;
  return { ...checked, observedCommit: String(observedCommit), implementation: observed.data };
}

export function workspaceSettings(raw?: string) {
  try {
    const data = z.record(workspaceLabel, z.string().min(1).max(1024)).safeParse(JSON.parse(raw || '{}'));
    return data.success && Object.keys(data.data).length <= 16 ? data.data : {};
  } catch { return {}; }
}
