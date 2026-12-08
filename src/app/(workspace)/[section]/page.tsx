import Link from 'next/link';
import { Integrations } from '@/features/integrations';
import { ProjectWorkspace } from '@/features/project-workspace';
import { ActionForm } from '@/components/forms';
import { ChiefRequest, ChiefResult } from '@/features/chief-of-staff';
import { reviewChief } from '@/server/chief-actions';
import { chiefSettings } from '@/server/chief-of-staff';
import { notFound } from 'next/navigation';
import { z } from 'zod';
import { Empty, Panel, Status, Table } from '@/components/primitives';
import { BudgetSettings, History, Projects, Tasks } from '@/features/workspace';
import { projectStatuses } from '@/features/validation';
import { rows, workspaceQueries } from '@/server/queries';

const sections = z.enum(['overview', 'projects', 'agents', 'tasks', 'approvals', 'activity', 'integrations', 'settings']);
const currency = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });

export default async function SectionPage({ params, searchParams }: {
  params: Promise<{ section: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const parsed = sections.safeParse((await params).section);
  if (!parsed.success) notFound();
  const { status, project, repoPage } = await searchParams;
  const section = parsed.data;
  const query = await workspaceQueries();
  let content;

  switch (section) {
    case 'overview': {
      const [portfolio, priority, activity, budget, pending] = await Promise.all([
        query.projects().limit(10), query.tasks().eq('priority', 'high').neq('status', 'done').limit(8),
        query.activity().limit(8), query.budget(), query.pendingCount(),
      ]);
      const projects = rows(portfolio) ?? [];
      const tasks = rows(priority) ?? [];
      const settings = rows(budget);
      rows(pending);
      const ids = [...new Set(tasks.flatMap(({ project_id }) => project_id ? [project_id] : []))];
      const taskProjects = ids.length ? rows(await query.projects().in('id', ids)) ?? [] : [];
      content = <>
        <div className="overview-status">
          <Panel title="Agent availability"><Empty><Link href="/agents">Chief of Staff</Link></Empty></Panel>
          <Panel title="API usage and budget" action={<Link href="/settings">Settings</Link>}>
            <Empty>Run costs appear in Agents. {settings ? `Monthly limit ${currency.format(settings.monthly_limit_cents / 100)}.` : 'No budget set.'}</Empty>
          </Panel>
          <Panel title="Outstanding approvals" action={<Link href="/approvals">View approvals</Link>}><Empty>{pending.count ?? 0} pending</Empty></Panel>
        </div>
        <Projects projects={projects} />
        <Tasks tasks={tasks} projects={taskProjects} />
        <History activity={rows(activity) ?? []} />
      </>;
      break;
    }
    case 'projects': {
      const selected = z.uuid().safeParse(project);
      if (selected.success) {
        content = <ProjectWorkspace id={selected.data} />;
        break;
      }
      const filter = z.enum(projectStatuses).safeParse(status);
      const request = query.projects();
      if (filter.success) request.eq('status', filter.data);
      content = <Projects projects={rows(await request) ?? []} filter={filter.success ? filter.data : 'all'} full />;
      break;
    }
    case 'tasks': {
      const filter = z.uuid().safeParse(project);
      const request = query.tasks();
      if (filter.success) request.eq('project_id', filter.data);
      const [tasks, projects] = await Promise.all([request, query.projects()]);
      content = <Tasks tasks={rows(tasks) ?? []} projects={rows(projects) ?? []} filter={filter.success ? filter.data : ''} full />;
      break;
    }
    case 'agents': {
      const runs = rows(await query.agents()) ?? [];
      content = <><ChiefRequest /><Panel title="Agent runs">
        {runs.length === 0 ? <Empty>No runs recorded.</Empty> : <Table label="Agent runs" columns={['Agent', 'Status', 'Usage', 'Report']}>
          {runs.map(run => <tr key={run.id}><td>{run.agent_type === 'chief_of_staff' ? 'Chief of Staff' : run.agent_type}<br />{run.started_at}</td>
            <td><Status value={run.status} /></td>
            <td>{run.model ?? '—'}{run.estimated_cost !== null && <><br />USD {run.estimated_cost.toFixed(6)} estimated</>}
              {run.latency_ms !== null && <><br />{run.input_tokens ?? '—'} in / {run.output_tokens ?? '—'} out · {run.latency_ms} ms · {run.attempts} attempts</>}</td>
            <td>{run.report ? <ChiefResult report={run.report} /> : run.error_message ?? '—'}</td></tr>)}
        </Table>}
      </Panel></>;
      break;
    }
    case 'approvals': {
      const approvals = rows(await query.approvals()) ?? [];
      content = <Panel title="Approval queue">{approvals.length === 0 ? <Empty>No approvals recorded.</Empty> :
        <Table label="Approvals" columns={['Action', 'Status', 'Created']}>
          {approvals.map(item => <tr key={item.id}><td>{item.payload.description ?? item.action_type}</td><td><Status value={item.status} />
            {item.action_type === 'chief_of_staff_proposal' && item.status === 'pending' &&
              <ActionForm action={reviewChief.bind(null, item.id)} label="Record decision">
                <label>Decision<select name="decision" required defaultValue=""><option value="" disabled>Choose a decision</option>
                  <option value="approved">Approve for manual execution</option><option value="rejected">Reject</option>
                </select></label>
              </ActionForm>}</td><td>{item.created_at}</td></tr>)}
        </Table>}
      </Panel>;
      break;
    }
    case 'activity':
      content = <History activity={rows(await query.activity()) ?? []} />;
      break;
    case 'integrations':
      content = <Integrations repoPage={repoPage} />;
      break;
    case 'settings':
      content = <><BudgetSettings budget={rows(await query.budget())} />
        <Panel title="Integrations"><dl className="integration-list">
          <div><dt>Supabase</dt><dd>Connected</dd></div>
          <div><dt>Provider status</dt><dd><Link href="/integrations">Verify integrations</Link></dd></div>
          <div><dt>OpenAI</dt><dd>{chiefSettings(process.env) && process.env.SUPABASE_SECRET_KEY ? 'Enabled' : 'Disabled'}</dd></div>
        </dl></Panel></>;
      break;
  }

  return <div className="page"><h1>{section[0].toUpperCase() + section.slice(1)}</h1>{content}</div>;
}
