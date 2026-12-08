import Link from 'next/link';
import { ActionForm } from '@/components/forms';
import { Empty, Panel } from '@/components/primitives';
import { requireOwner } from '@/server/auth';
import { githubClient, GitHubError } from '@/server/github';
import { linkFromRepositoryList, verifyIntegration } from '@/server/integration-actions';

const providers = [
  { id: 'github', name: 'GitHub', capabilities: 'Repository, branch, source, pull request, and Actions reads. Use an expiring fine-grained token for selected repositories with Metadata, Contents, Pull requests and Actions read-only.' },
  { id: 'openai', name: 'OpenAI', capabilities: 'Read model availability. Inference uses the existing server switch and workspace budget.' },
  { id: 'codex', name: 'Codex', capabilities: 'The local worker handles read-only tickets and explicitly approved implementation in isolated checkouts when enabled.' },
] as const;

export async function Integrations({ repoPage }: { repoPage?: string | string[] }) {
  const { db, owner } = await requireOwner();
  const health = await db.from('integration_health').select('*').eq('owner_id', owner);
  const page = typeof repoPage === 'string' && /^[1-9][0-9]?$/.test(repoPage) ? Number(repoPage) : null;
  let repositories: Awaited<ReturnType<ReturnType<typeof githubClient>['authorized']>> = [];
  let error = '';
  const projects = page ? await db.from('projects').select('id,name').eq('owner_id', owner).order('name').limit(100) : null;
  if (page) {
    try { repositories = await githubClient().authorized(page); }
    catch (failure) { error = failure instanceof GitHubError ? failure.message : 'Repository listing is unavailable.'; }
  }
  return <>
    {health.error && <Empty>Apply the repository integration migration to store provider health.</Empty>}
    {providers.map(({ id, name, capabilities }) => {
      const result = health.data?.find(row => row.provider === id);
      const configured = id === 'github' ? process.env.FOS_GITHUB_TOKEN : id === 'openai' ? process.env.OPENAI_API_KEY : process.env.FOS_CODEX_ENABLE === 'true';
      return <Panel key={id} title={name}><div className="panel-body">
        <p>{!configured ? 'Unconfigured' : result?.status === 'verified' ? 'Last check successful' : result?.status === 'error' ? 'Verification failed' : 'Not yet verified'}
          {result?.verified_at && <> · Last verified <time dateTime={result.verified_at}>{result.verified_at}</time></>}</p>
        <p>{capabilities}</p>
        {result && <p>{result.message} Checked <time dateTime={result.checked_at}>{result.checked_at}</time>.</p>}
        {id !== 'codex' && <ActionForm action={verifyIntegration.bind(null, id)} label={'Verify ' + name} />}
        {id === 'github' && <Link href="/integrations?repoPage=1">Browse authorized repositories</Link>}
      </div></Panel>;
    })}
    {page && <Panel title="Authorized GitHub repositories"><div className="panel-body">
      {error ? <p role="alert">{error}</p> : <ul>{repositories.map(repo => <li key={repo.full_name}>
        <strong>{repo.full_name}</strong> · {repo.private ? 'Private' : 'Public'} · {repo.default_branch}
        {projects?.data?.length ? <details><summary>Link to a project</summary>
          <ActionForm action={linkFromRepositoryList.bind(null, repo.full_name)} label="Link selected repository">
            <label>Project<select name="project" required defaultValue=""><option value="" disabled>Select a project</option>
              {projects.data.map(project => <option key={project.id} value={project.id}>{project.name}</option>)}
            </select></label>
            <label>Branch<input name="branch" required maxLength={200} defaultValue={repo.default_branch} /></label>
          </ActionForm>
        </details> : null}
      </li>)}</ul>}
      {!error && !repositories.length && <p>No repositories returned on this page.</p>}
      {projects?.data?.length === 0 && <p>Create a project to link a repository.</p>}
      {page > 1 && <Link href={'/integrations?repoPage=' + (page - 1)}>Previous page</Link>}
      {repositories.length === 30 && page < 99 && <> · <Link href={'/integrations?repoPage=' + (page + 1)}>Next page</Link></>}
    </div></Panel>}
  </>;
}
