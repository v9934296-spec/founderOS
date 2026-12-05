import Link from 'next/link';
import { ActionForm, Dialog } from '@/components/forms';
import { Empty, Field, Panel, Select, Status, Table } from '@/components/primitives';
import { createTask, saveBudget, saveProject, updateTask } from '@/server/actions';
import type { Activity, Budget, Project, Task } from '@/types/database';
import { onboardingNames, priorities, projectStatuses, taskStatuses } from './validation';

export function ProjectEditor({ project }: { project?: Project }) {
  return <Dialog label={project ? 'Edit' : 'New project'} title={project ? `Edit ${project.name}` : 'New project'}>
    <ActionForm action={saveProject.bind(null, project?.id ?? null)} label={project ? 'Save changes' : 'Create project'}>
      <Field label="Name" name="name" required maxLength={100} defaultValue={project?.name} list={project ? undefined : 'onboarding-projects'} />
      {!project && <datalist id="onboarding-projects">{onboardingNames.map((name) => <option key={name} value={name} />)}</datalist>}
      <label>Description<textarea name="description" maxLength={2000} defaultValue={project?.description} /></label>
      <Field label="Repository URL (optional)" name="repository_url" type="url" maxLength={2048} defaultValue={project?.repository_url ?? ''} />
      <Select label="Status" name="status" values={projectStatuses} defaultValue={project?.status ?? 'planned'} />
      <Select label="Priority" name="priority" values={priorities} defaultValue={project?.priority ?? 'normal'} />
    </ActionForm>
  </Dialog>;
}

export function Projects({ projects, full = false, filter = '' }: { projects: Project[]; full?: boolean; filter?: string }) {
  return <Panel title="Project portfolio" action={full ? <ProjectEditor /> : <Link href="/projects">View projects</Link>}>
    {full && <form method="get" className="filter">
      <Select label="Project status" name="status" defaultValue={filter} values={['all', ...projectStatuses]} />
      <button className="secondary">Filter projects</button>
    </form>}
    {projects.length ? <Table label="Projects" columns={['Project', 'Status', 'Priority', 'Repository', ...(full ? ['Actions'] : [])]}>
      {projects.map((project) => <tr key={project.id}>
        <td><strong>{full ? <Link href={`/projects?project=${project.id}`}>{project.name}</Link> : project.name}</strong>{full && project.description && <p className="muted">{project.description}</p>}</td>
        <td><Status value={project.status} /></td><td><Status value={project.priority} /></td>
        <td>{project.repository_url ? 'URL recorded · integration not connected' : 'Not connected'}</td>
        {full && <td><ProjectEditor project={project} /></td>}
      </tr>)}
    </Table> : <Empty>{full && filter !== 'all' ? 'No projects match this status.' : 'No projects yet. Add a project to start your portfolio.'}</Empty>}
  </Panel>;
}

export function Tasks({ tasks, projects, full = false, filter = '' }: {
  tasks: Task[]; projects: Project[]; full?: boolean; filter?: string;
}) {
  const names = new Map(projects.map(({ id, name }) => [id, name]));
  return <Panel title={full ? 'Task list' : 'Priority tasks'} action={full ? <Dialog label="New task" title="New task">
    <ActionForm action={createTask} label="Create task">
      <Field label="Title" name="title" required maxLength={160} />
      <label>Description<textarea name="description" maxLength={2000} /></label>
      <label>Project<select name="project_id"><option value="">No project</option>
        {projects.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
      </select></label>
      <Select label="Priority" name="priority" values={priorities} defaultValue="normal" />
    </ActionForm>
  </Dialog> : <Link href="/tasks">View tasks</Link>}>
    {full && <form method="get" className="filter">
      <label>Project<select name="project" defaultValue={filter}><option value="">All projects</option>
        {projects.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
      </select></label>
      <button className="secondary">Filter tasks</button>
    </form>}
    {tasks.length ? <Table label="Tasks" columns={['Task', 'Project', 'Priority', 'Status']}>
      {tasks.map((task) => <tr key={task.id}>
        <td><strong>{task.title}</strong>{full && task.description && <p className="muted">{task.description}</p>}</td>
        <td>{task.project_id ? names.get(task.project_id) ?? 'Project unavailable' : 'Unassigned'}</td>
        <td><Status value={task.priority} /></td>
        <td>{full ? <ActionForm action={updateTask.bind(null, task.id)} label="Update status" className="inline">
          <Select key={task.status} label={`Status for ${task.title}`} name="status" values={taskStatuses} defaultValue={task.status} />
        </ActionForm> : <Status value={task.status} />}</td>
      </tr>)}
    </Table> : <Empty>{filter ? 'No tasks match this project.' : full ? 'No tasks yet. Create a task to start tracking work.' : 'No open high-priority tasks.'}</Empty>}
  </Panel>;
}

export function History({ activity }: { activity: Activity[] }) {
  return <Panel title="Recent activity">
    {activity.length ? <Table label="Activity history" columns={['Event', 'Record', 'Time (UTC)']}>
      {activity.map((event) => <tr key={event.id}>
        <td>{event.event_type.replaceAll('_', ' ')}</td>
        <td>{[event.metadata.label, event.metadata.status?.replaceAll('_', ' ')].filter(Boolean).join(' · ') || '—'}</td>
        <td><time dateTime={event.created_at}>{event.created_at.slice(0, 16).replace('T', ' ')}</time></td>
      </tr>)}
    </Table> : <Empty>Project, task, and budget changes will appear here.</Empty>}
  </Panel>;
}

export function BudgetSettings({ budget }: { budget: Budget | null }) {
  return <Panel title="Budget settings"><div className="panel-body">
    <p className="muted">Chief of Staff runs reserve estimated costs against these limits before contacting OpenAI.</p>
    <ActionForm action={saveBudget} label="Save budget">
      <Field label="Monthly limit (USD cents)" name="monthly_limit_cents" type="number" defaultValue={budget?.monthly_limit_cents} min={0} max={100000000} required />
      <Field label="Per-run limit (USD cents)" name="per_run_limit_cents" type="number" defaultValue={budget?.per_run_limit_cents} min={0} max={100000000} required />
      <Field label="Maximum agent iterations" name="max_agent_iterations" type="number" defaultValue={budget?.max_agent_iterations} min={1} max={1000} required />
    </ActionForm>
  </div></Panel>;
}
