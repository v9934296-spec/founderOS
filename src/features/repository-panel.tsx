import Link from 'next/link';
import { ActionForm } from '@/components/forms';
import { Field, Panel } from '@/components/primitives';
import { disconnectRepository, linkRepository, synchronizeRepository } from '@/server/integration-actions';
import type { RepositoryLink } from '@/types/database';
import type { RepositorySnapshot } from './repository';

export function RepositoryPanel({ id, link, snapshot }: { id: string; link: RepositoryLink | null; snapshot: RepositorySnapshot | null }) {
  return <Panel title="Repository intelligence"><div className="panel-body">
    <p>{link ? link.repository + ' · ' + link.branch : 'No GitHub repository linked.'}</p>
    {link && <>
      <p>{link.synchronized_at ? 'Last successful synchronization ' + link.synchronized_at : 'Branch access has not been verified.'}</p>
      <ActionForm action={synchronizeRepository.bind(null, id)} label="Synchronize repository" />
      <ActionForm action={disconnectRepository.bind(null, id)} label="Disconnect repository" />
    </>}
    {snapshot && <>
      <p>Commit <code>{snapshot.sha}</code> · {snapshot.repository.private ? 'Private' : 'Public'} · {snapshot.repository.language ?? 'Language unavailable'}</p>
      {snapshot.repository.description && <p>{snapshot.repository.description}</p>}
      <p>{snapshot.evidenceCount} of {snapshot.selectedCount} selected files saved as evidence. {snapshot.truncated && 'Directory listing was truncated.'}</p>
      {snapshot.comparison?.data && <p>Since <code>{snapshot.previousSha?.slice(0, 12)}</code>, {snapshot.comparison.data.ahead_by} ahead and {snapshot.comparison.data.behind_by} behind.</p>}
      {snapshot.comparison?.error && <p>{snapshot.comparison.error}</p>}
      <details><summary>Directory structure</summary><ul>{snapshot.paths.map(path => <li key={path}><code>{path}</code></li>)}</ul></details>
      <details><summary>Open pull requests</summary>
        {snapshot.pulls.error ? <p>{snapshot.pulls.error}</p> : <ul>{snapshot.pulls.data?.map(pr => <li key={pr.number}>#{pr.number} · {pr.title}{pr.draft && ' · draft'}</li>)}</ul>}
        {snapshot.pulls.data?.length === 0 && <p>No open pull requests returned.</p>}
      </details>
      <details><summary>GitHub Actions for this commit</summary>
        {snapshot.ci.error ? <p>{snapshot.ci.error}</p> : <ul>{snapshot.ci.data?.workflow_runs.map(run => <li key={run.id}>{run.name} · {run.conclusion ?? run.status}</li>)}</ul>}
        {snapshot.ci.data?.workflow_runs.length === 0 && <p>No workflow runs returned.</p>}
      </details>
    </>}
    <details><summary>{link ? 'Change repository or branch' : 'Link a repository'}</summary>
      <p><Link href="/integrations?repoPage=1">Browse authorized repositories</Link></p>
      <ActionForm action={linkRepository.bind(null, id)} label="Save repository link">
        <Field label="GitHub owner/repository" name="repository" defaultValue={link?.repository} placeholder="owner/repository" required maxLength={200} />
        <Field label="Branch" name="branch" defaultValue={link?.branch} required maxLength={200} />
      </ActionForm>
    </details>
  </div></Panel>;
}
