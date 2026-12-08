import { z } from 'zod';

export const roles = ['CTO', 'Senior Staff Engineer', 'Product Lead', 'QA Lead', 'CFO', 'Market Analyst'] as const;
export const reviewAreas = ['architecture', 'security', 'code quality', 'performance', 'reliability', 'test coverage', 'product readiness', 'competitor comparison'] as const;
export const surfaces = ['scorecard', 'rating breakdown', 'before and after', 'roadmap', 'priority matrix', 'competitors', 'costs', 'verdict', 'verification', 'progress', 'repository sync', 'evidence coverage', 'commit comparison', 'execution progress', 'acceptance tracking', 'integration health'] as const;
export const severities = ['P0', 'P1', 'P2', 'P3'] as const;
const text = z.string().trim().min(1).max(1200);
const refs = z.array(z.uuid()).max(6);
const score = z.number().min(0).max(10);
const confidence = z.enum(['low', 'medium', 'high']);

export const contextSchema = z.strictObject({
  objectives: text, architecture: text, implementation: text, blockers: text,
});
export const RUBRIC_VERSION = 'fos-007-v1';
type Area = typeof reviewAreas[number];
const engineeringRubric = { architecture: 20, security: 20, 'code quality': 15, performance: 10, reliability: 15, 'test coverage': 15, 'product readiness': 5 } as const;
const rubrics: Record<typeof roles[number], Partial<Record<Area, number>>> = {
  CTO: engineeringRubric,
  'Senior Staff Engineer': engineeringRubric,
  'Product Lead': { 'product readiness': 50, reliability: 20, 'competitor comparison': 30 },
  'QA Lead': { 'test coverage': 45, reliability: 25, security: 20, 'product readiness': 10 },
  CFO: { 'product readiness': 45, performance: 30, reliability: 25 },
  'Market Analyst': { 'competitor comparison': 65, 'product readiness': 35 },
};

export function reviewRubric(role: typeof roles[number]) {
  return rubrics[role];
}

export function compatibleRatings(current: EngineeringReview, previous: EngineeringReview) {
  return current.role === previous.role && current.ratings.length === previous.ratings.length &&
    current.ratings.every(row => previous.ratings.some(old => old.area === row.area && old.weight === row.weight));
}

export const evidenceSchema = z.strictObject({
  reference: z.string().trim().min(1).max(300),
  excerpt: z.string().trim().min(1).max(10000),
  verification: z.enum(['supplied', 'founder-verified']),
  repositoryEvidence: z.strictObject({ repository: z.string().max(200), branch: z.string().max(200),
    sha: z.string().regex(/^[0-9a-f]{40}$/), path: z.string().max(240), startLine: z.number().int().positive(),
    endLine: z.number().int().positive(), retrievedAt: z.iso.datetime(), provenance: z.enum(['provider-retrieved', 'provider-ci']),
  }).optional(),
});
export const reviewSchema = z.strictObject({
  role: z.enum(roles),
  summary: text,
  ratings: z.array(z.strictObject({
    area: z.enum(reviewAreas), weight: z.number().int().min(1).max(100),
    state: z.enum(['unknown', 'unverified', 'verified']), rating: score.nullable(),
    confidence, evidence: refs, rationale: text,
  })).min(1).max(8),
  findings: z.array(z.strictObject({
    title: text, priority: z.enum(severities), confidence, evidence: refs,
    remediation: text, verification: text,
  })).max(12),
  competitors: z.array(z.strictObject({ name: text, comparison: text, evidence: refs })).max(8),
  verdict: z.enum(['GO', 'NO-GO', 'UNVERIFIED']),
  nextAction: text,
  components: z.array(z.enum(surfaces)).max(surfaces.length),
});
export type EngineeringReview = z.infer<typeof reviewSchema>;
export type Evidence = { id: string; payload: z.infer<typeof evidenceSchema> };

export function relevantEvidence(items: Evidence[], focus: string) {
  const words = [...new Set(focus.toLowerCase().match(/[a-z0-9_]{4,}/g) ?? [])];
  return items.map(item => {
    const reference = item.payload.reference.toLowerCase();
    const excerpt = item.payload.excerpt.toLowerCase();
    const relevance = words.reduce((sum, word) => sum + (reference.includes(word) ? 2 : 0) + (excerpt.includes(word) ? 1 : 0), 0);
    return { item, relevance };
  }).sort((a, b) => b.relevance - a.relevance).slice(0, 8).map(({ item }) => item);
}

export function checkedReview(value: unknown, evidence: Evidence[], role?: typeof roles[number], requireRubric = false) {
  const parsed = reviewSchema.safeParse(value);
  if (!parsed.success) return null;
  const review = parsed.data;
  const byId = new Map(evidence.map(item => [item.id, item.payload]));
  if (requireRubric) {
    const rubric = reviewRubric(review.role);
    if (review.findings.some(row => row.priority === 'P0' || row.priority === 'P1') && review.verdict !== 'NO-GO') return null;
    if (review.ratings.length !== Object.keys(rubric).length || review.ratings.some(row => rubric[row.area] !== row.weight)) return null;
  }
  if ((role && review.role !== role) || new Set(review.ratings.map(row => row.area)).size !== review.ratings.length) return null;
  const referenced = (ids: string[]) => ids.every(id => byId.has(id));
  if (review.ratings.some(row => !referenced(row.evidence)
    || (row.state === 'verified' && (row.rating === null || !row.evidence.length || row.evidence.some(id => byId.get(id)?.verification !== 'founder-verified' || byId.get(id)?.repositoryEvidence !== undefined)))
    || (row.state !== 'verified' && row.rating !== null))) return null;
  if (review.findings.some(row => !referenced(row.evidence))
    || review.competitors.some(row => !row.evidence.length || !referenced(row.evidence))) return null;
  if (review.verdict === 'GO' && (review.ratings.some(row => row.state !== 'verified')
    || review.findings.some(row => row.priority === 'P0' || row.priority === 'P1'))) return null;
  if (!requireRubric) return review;
  return { ...review, ratings: [...review.ratings].sort((a, b) => reviewAreas.indexOf(a.area) - reviewAreas.indexOf(b.area)) };
}

export function weightedScore(review: EngineeringReview) {
  const eligible = review.ratings.filter(row => row.state === 'verified' && row.rating !== null);
  const verifiedWeight = eligible.reduce((sum, row) => sum + row.weight, 0);
  const totalWeight = review.ratings.reduce((sum, row) => sum + row.weight, 0);
  const rating = verifiedWeight
    ? eligible.reduce((sum, row) => sum + (row.rating ?? 0) * row.weight, 0) / verifiedWeight
    : null;
  return { rating, verifiedWeight, totalWeight };
}

export const ticketSchema = z.strictObject({
  objective: text, repository: z.string().max(2200), scope: text, priority: z.enum(severities),
  requirements: z.array(text).min(1).max(8), restrictions: z.array(text).min(1).max(8),
  acceptance: z.array(text).min(1).max(8), commands: z.array(text).min(1).max(8), done: text,
});
export type EngineeringTicket = z.infer<typeof ticketSchema>;
export const completionSchema = z.strictObject({
  report: z.string().trim().min(1).max(10000),
  checks: z.array(z.enum(['reported-pass', 'reported-fail', 'unverified'])).min(1).max(8),
});

export function openCriteria(ticket: EngineeringTicket, checks: z.infer<typeof completionSchema>['checks']) {
  return ticket.acceptance.filter((_, index) => checks[index] !== 'reported-pass');
}

export function ticketMarkdown(id: string, ticket: EngineeringTicket) {
  const bullets = (items: string[]) => items.map(item => '- ' + item).join('\n');
  return [
    '# ' + id, '## Objective\n' + ticket.objective, '## Repository context\n' + ticket.repository,
    '## Scope\n' + ticket.scope, '## Priority\n' + ticket.priority,
    '## Implementation requirements\n' + bullets(ticket.requirements),
    '## Restrictions\n' + bullets(ticket.restrictions),
    '## Acceptance criteria\n' + bullets(ticket.acceptance),
    '## Verification commands\n' + bullets(ticket.commands),
    '## Definition of done\n' + ticket.done,
  ].join('\n\n');
}
