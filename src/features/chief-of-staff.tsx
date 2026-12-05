import { randomUUID } from 'node:crypto';
import Link from 'next/link';
import { ActionForm } from '@/components/forms';
import { Empty, Panel } from '@/components/primitives';
import { runChief } from '@/server/chief-actions';
import { chiefSettings, modes, type ChiefReport } from '@/server/chief-of-staff';

export function ChiefRequest() {
  if (!chiefSettings(process.env) || !process.env.SUPABASE_SECRET_KEY) {
    return <Panel title="Chief of Staff"><Empty>Agent requests are disabled.</Empty></Panel>;
  }
  return <Panel title="Chief of Staff" action={<Link href={`/agents?new=${randomUUID()}`} prefetch={false}>New request</Link>}>
    <div className="panel-body">
      <ActionForm action={runChief.bind(null, randomUUID())} label="Run Chief of Staff">
        <label>Task type<select name="mode">{modes.map(mode =>
          <option key={mode} value={mode}>{mode.replaceAll('-', ' ')}</option>)}</select></label>
        <label>Request and context<textarea name="prompt" required maxLength={6000} /></label>
      </ActionForm>
    </div>
  </Panel>;
}

export function ChiefResult({ report }: { report: ChiefReport }) {
  return <details><summary>{report.summary}</summary>
    <p>{report.rationale}</p>
    {report.recommendations.length > 0 && <><strong>Recommendations</strong>
      <ul>{report.recommendations.map((item, index) => <li key={index}>{item}</li>)}</ul></>}
    {report.proposed_actions.length > 0 && <Link href="/approvals">Review proposed actions</Link>}
  </details>;
}
