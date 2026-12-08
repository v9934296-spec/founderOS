import 'server-only';

import { createHash } from 'node:crypto';
import { z } from 'zod';
import { evidenceExcerpt, evidencePath } from '@/features/repository-evidence';

export const repositoryName = z.string().max(200).regex(/^[\w.-]+\/[\w.-]+$/)
  .refine(value => value.split('/').every(part => part !== '.' && part !== '..'));
export const branchName = z.string().min(1).max(200).regex(/^[\w./-]+$/)
  .refine(value => !value.startsWith('-') && !value.includes('..') && value.split('/').every(part => part && part !== '.'));
const sha = z.string().regex(/^[0-9a-f]{40}$/);
const repository = z.object({ full_name: repositoryName, private: z.boolean(), default_branch: branchName,
  description: z.string().nullable(), language: z.string().nullable() });
const tree = z.object({ truncated: z.boolean(), tree: z.array(z.object({
  path: z.string(), mode: z.string(), type: z.string(), sha, size: z.number().optional(),
})) });
const listing = z.array(repository);
const version = '2026-03-10';
const pathParts = (path: string) => path.split('/').map(encodeURIComponent).join('/');
const manifest = /(?:^|\/)(?:package\.json|pyproject\.toml|requirements\.txt|go\.mod|Cargo\.toml|Gemfile|pom\.xml|\.github\/workflows\/[^/]+\.ya?ml)$/i;
const documentation = /(?:^|\/)(?:readme|architecture|design|contributing)(?:\.[\w-]+)?$/i;
const source = /\.(?:ts|tsx|js|jsx|mjs|cjs|py|go|rs|java|cs|sql|rb|swift|kt)$/i;

export class GitHubError extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}

export function githubMessage(status: number) {
  switch (status) {
    case 401: return 'GitHub rejected the token. Replace the server-side fine-grained token.';
    case 403: return 'GitHub denied this request. Check repository permissions, organization approval, and rate limits.';
    case 404: return 'GitHub could not find this repository or branch, or the token lacks access.';
    case 429: return 'GitHub rate limit reached. Try again later.';
    default: return 'GitHub could not complete verification. Check network access and try again.';
  }
}

export function githubClient(token = process.env.FOS_GITHUB_TOKEN, transport: typeof fetch = fetch) {
  async function get(path: string, cap = 2_000_000): Promise<unknown> {
    if (token && !/^github_pat_[A-Za-z0-9_]{20,}$/.test(token)) {
      throw new GitHubError(401, 'Use a fine-grained GitHub personal access token for the selected repositories.');
    }
    if (!/^\/(?:user(?:\/repos)?(?:\?|$)|repos\/)/.test(path)) throw new GitHubError(400, 'Invalid GitHub API path.');
    const url = new URL('https://api.github.com' + path);
    if (url.origin !== 'https://api.github.com') throw new GitHubError(400, 'Invalid GitHub API origin.');
    const response = await transport(url, {
      headers: { Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': version,
        ...(token ? { Authorization: 'Bearer ' + token } : {}) },
      redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(12_000),
    });
    if (!response.ok) {
      await response.body?.cancel();
      throw new GitHubError(response.status, githubMessage(response.status));
    }
    const reader = response.body?.getReader();
    if (!reader) throw new GitHubError(502, githubMessage(502));
    const chunks: Uint8Array[] = [];
    let total = 0;
    try {
      for (;;) {
        const part = await reader.read();
        if (part.done) break;
        total += part.value.length;
        if (total > cap) {
          await reader.cancel();
          throw new GitHubError(413, 'GitHub returned more data than the synchronization limit.');
        }
        chunks.push(part.value);
      }
    } finally { reader.releaseLock(); }
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  }

  async function metadata(name: string) {
    return repository.parse(await get('/repos/' + pathParts(repositoryName.parse(name))));
  }
  async function authorized(page = 1) {
    if (!token) throw new GitHubError(401, 'Set FOS_GITHUB_TOKEN on the FounderOS server to browse authorized repositories.');
    const query = new URLSearchParams({ per_page: '30', page: String(page), sort: 'updated' });
    return listing.parse(await get('/user/repos?' + query));
  }
  async function verify() {
    const account = z.object({ login: z.string() }).parse(await get('/user'));
    const repos = await authorized();
    return { account: account.login, count: repos.length };
  }
  async function synchronize(name: string, branch: string, previous?: string, secrets: readonly (string | undefined)[] = []) {
    const retrievedAt = new Date().toISOString();
    const repo = await metadata(name);
    const root = '/repos/' + pathParts(repo.full_name);
    const head = z.object({ sha, commit: z.object({ tree: z.object({ sha }) }) })
      .parse(await get(root + '/commits/' + encodeURIComponent(branchName.parse(branch))));
    const optional = async <T>(request: Promise<unknown>, schema: z.ZodType<T>) => {
      try { return { data: schema.parse(await request), error: null }; }
      catch (error) { return { data: null, error: error instanceof GitHubError ? error.message : 'GitHub response unavailable.' }; }
    };
    const previousSha = sha.safeParse(previous);
    const [structure, pulls, ci, comparison] = await Promise.all([
      get(root + '/git/trees/' + head.commit.tree.sha + '?recursive=1').then(data => tree.parse(data)),
      optional(get(root + '/pulls?state=open&per_page=8&base=' + encodeURIComponent(branch)),
        z.array(z.object({ number: z.number(), title: z.string().max(500), draft: z.boolean() }))),
      optional(get(root + '/actions/runs?per_page=8&head_sha=' + head.sha),
        z.object({ workflow_runs: z.array(z.object({ id: z.number(), name: z.string(), status: z.string(), conclusion: z.string().nullable() })) })),
      previousSha.success && previousSha.data !== head.sha
        ? optional(get(root + '/compare/' + previousSha.data + '...' + head.sha + '?per_page=1', 400_000),
          z.object({ ahead_by: z.number(), behind_by: z.number(), status: z.string() }))
        : null,
    ]);
    const files = structure.tree.filter(item => item.type === 'blob' && /^100(?:644|755)$/.test(item.mode) && evidencePath(item.path));
    const ranked = files.filter(item => (item.size ?? Infinity) <= 24_000 && (manifest.test(item.path) || documentation.test(item.path) || source.test(item.path)));
    const selected = ranked.sort((a, b) => Number(documentation.test(b.path)) - Number(documentation.test(a.path))
      || Number(manifest.test(b.path)) - Number(manifest.test(a.path)) || a.path.split('/').length - b.path.split('/').length
      || a.path.localeCompare(b.path)).slice(0, 10);
    const fetched = await Promise.allSettled(selected.map(async item => {
      const blob = z.object({ encoding: z.literal('base64'), content: z.string(), sha })
        .parse(await get(root + '/git/blobs/' + item.sha, 42_000));
      if (blob.sha !== item.sha) return null;
      const excerpt = evidenceExcerpt(Buffer.from(blob.content, 'base64'), [token, ...secrets]);
      if (!excerpt) return null;
      return { reference: (repo.full_name + '@' + head.sha.slice(0, 12) + ':' + item.path + ':1-' + excerpt.lines).slice(0, 300),
        excerpt: excerpt.content, verification: 'supplied' as const,
        repositoryEvidence: { repository: repo.full_name, branch, sha: head.sha, path: item.path,
          startLine: 1, endLine: excerpt.lines, retrievedAt, provenance: 'provider-retrieved' as 'provider-retrieved' | 'provider-ci' } };
    }));
    const evidence = fetched.flatMap(item => item.status === 'fulfilled' && item.value ? [item.value] : []);
    const ciExcerpt = ci.data?.workflow_runs.map(run => run.id + ' ' + run.name + ': ' + (run.conclusion ?? run.status)).join('\n');
    let ciEvidencePath: string | null = null;
    if (ciExcerpt) {
      const clean = evidenceExcerpt(Buffer.from(ciExcerpt), [token, ...secrets]);
      if (clean) {
        ciEvidencePath = '[github-actions-' + createHash('sha256').update(clean.content).digest('hex').slice(0, 12) + ']';
        evidence.push({ reference: repo.full_name + '@' + head.sha.slice(0, 12) + ':GitHub Actions',
        excerpt: clean.content, verification: 'supplied',
        repositoryEvidence: { repository: repo.full_name, branch, sha: head.sha, path: ciEvidencePath,
          startLine: 1, endLine: clean.lines, retrievedAt, provenance: 'provider-ci' } });
      }
    }
    const snapshot = {
      sha: head.sha, retrievedAt, previousSha: previousSha.data ?? null, repository: repo,
      ciEvidencePath, paths: files.slice(0, 200).map(item => item.path), truncated: structure.truncated || files.length > 200,
      evidenceCount: evidence.filter(item => item.repositoryEvidence.provenance === 'provider-retrieved').length, selectedCount: selected.length, pulls, ci, comparison,
    };
    return { evidence, snapshot };
  }
  return { metadata, authorized, verify, synchronize };
}
