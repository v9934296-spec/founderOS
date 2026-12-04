import Link from 'next/link';
import { notFound } from 'next/navigation';
import { z } from 'zod';
import { Empty, Panel, Status, Table } from '@/components/primitives';
import { BudgetSettings, History, Projects, Tasks } from '@/features/workspace';
import { projectStatuses } from '@/features/validation';
import { rows, workspaceQueries } from '@/server/queries';

const sections = z.enum(['overview', 'projects', 'agents', 'tasks', 'approvals', 'activity', 'settings']);
const currency = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });

export default async function SectionPage({ params, searchParams }: {
  params: Promise<{ section: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const parsed = sections.safeParse((await params).section);
  if (!parsed.success) notFound();
  const { status, project } = await searchParams;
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
          <Panel title="Agent availability"><Empty>Agent execution is unavailable in Phase 1.</Empty></Panel>
          <Panel title="API usage and budget" action={<Link href="/settings">Settings</Link>}>
            <Empty>OpenAI usage tracking is inactive. {settings ? `Monthly limit ${currency.format(settings.monthly_limit_cents / 100)}.` : 'No budget set.'}</Empty>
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
      content = <Panel title="Agent runs"><Empty>Agent execution is unavailable in Phase 1.{runs.length === 0 && ' No runs recorded.'}</Empty>
        {runs.length > 0 && <Table label="Agent runs" columns={['Agent', 'Status', 'Started']}>
          {runs.map((run) => <tr key={run.id}><td>{run.agent_type}</td><td><Status value={run.status} /></td><td>{run.started_at}</td></tr>)}
        </Table>}
      </Panel>;
      break;
    }
    case 'approvals': {
      const approvals = rows(await query.approvals()) ?? [];
      content = <Panel title="Approval queue">{approvals.length === 0 ? <Empty>No approvals recorded.</Empty> :
        <Table label="Approvals" columns={['Action', 'Status', 'Created']}>
          {approvals.map((item) => <tr key={item.id}><td>{item.action_type}</td><td><Status value={item.status} /></td><td>{item.created_at}</td></tr>)}
        </Table>}
      </Panel>;
      break;
    }
    case 'activity':
      content = <History activity={rows(await query.activity()) ?? []} />;
      break;
    case 'settings':
      content = <><BudgetSettings budget={rows(await query.budget())} />
        <Panel title="Integrations"><dl className="integration-list">
          <div><dt>Supabase</dt><dd>Connected</dd></div>
          <div><dt>GitHub</dt><dd>Not connected</dd></div>
          <div><dt>OpenAI</dt><dd>Inactive in Phase 1</dd></div>
        </dl></Panel></>;
      break;
  }

  return <div className="page"><h1>{section[0].toUpperCase() + section.slice(1)}</h1>{content}</div>;
}
