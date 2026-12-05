import { Table } from '@/components/primitives';
import { severities, weightedScore, type EngineeringReview, type Evidence } from './project-intelligence';

type Props = {
  review: EngineeringReview;
  previous?: EngineeringReview;
  evidence: Evidence[];
  progress: { done: number; total: number };
  cost?: number;
  usage?: { input: number; output: number };
};

export function ReviewSurfaces({ review, previous, evidence, progress, cost, usage }: Props) {
  const current = weightedScore(review);
  const findings = [...review.findings].sort((a, b) => severities.indexOf(a.priority) - severities.indexOf(b.priority));
  const citations = (ids: string[]) => ids.map(id => evidence.find(item => item.id === id)?.payload.reference ?? id).join(', ') || 'No evidence supplied';
  const number = (rating: number | null) => rating === null ? 'Unverified' : rating.toFixed(2) + ' / 10';
  return <div className="review-surfaces">
    {[...new Set(['scorecard' as const, 'rating breakdown' as const, ...(previous ? ['before and after' as const] : []), ...review.components])].map(component => {
      switch (component) {
        case 'scorecard':
          return <section key={component}><h3>Engineering scorecard</h3>
            <p><strong>{number(current.rating)}</strong> · verified weight {current.verifiedWeight}/{current.totalWeight}</p>
            <p>{review.summary} · {review.verdict}</p><p><strong>Next action</strong> {review.nextAction}</p>
          </section>;
        case 'rating breakdown':
          return <section key={component}><h3>Weighted ratings</h3>
            <Table label="Weighted ratings" columns={['Area', 'Weight', 'Rating', 'Confidence and evidence']}>
              {review.ratings.map(row => <tr key={row.area}><td>{row.area}</td><td>{row.weight}</td>
                <td>{row.rating === null ? row.state : number(row.rating)}</td>
                <td>{row.confidence} · {citations(row.evidence)}<p>{row.rationale}</p></td></tr>)}
            </Table></section>;
        case 'before and after':
          return <section key={component}><h3>Previous and current ratings</h3>
            {previous ? <Table label="Rating comparison" columns={['Area', 'Previous', 'Current']}>
              {review.ratings.map(item => <tr key={item.area}><td>{item.area}</td>
                <td>{number(previous.ratings.find(row => row.area === item.area)?.rating ?? null)}</td><td>{number(item.rating)}</td></tr>)}
            </Table> : <p>No previous assessment.</p>}</section>;
        case 'roadmap':
          return <section key={component}><h3>Development roadmap</h3><ol>
            {findings.map((item, index) => <li key={index}>{item.priority} · {item.remediation}</li>)}
          </ol></section>;
        case 'priority matrix':
          return <section key={component}><h3>Priority matrix</h3><Table label="Priority matrix" columns={['Priority', 'Findings']}>
            {severities.map(priority => <tr key={priority}><td>{priority}</td>
              <td>{findings.filter(item => item.priority === priority).map(item => item.title).join(', ') || 'None recorded'}</td></tr>)}
          </Table></section>;
        case 'competitors':
          return <section key={component}><h3>Competitor comparison</h3><Table label="Competitor comparison" columns={['Competitor', 'Comparison', 'Evidence']}>
            {review.competitors.map((item, index) => <tr key={index}><td>{item.name}</td><td>{item.comparison}</td><td>{citations(item.evidence)}</td></tr>)}
          </Table></section>;
        case 'costs':
          return <section key={component}><h3>Review cost</h3>{usage && <p>{usage.input} input tokens · {usage.output} output tokens</p>}<p>{cost === undefined ? 'No recorded API cost.' : 'Estimated API cost USD ' + cost.toFixed(6)}</p></section>;
        case 'verdict':
          return <section key={component}><h3>Review verdict</h3><p>{review.verdict}</p></section>;
        case 'verification':
          return <section key={component}><h3>Verification required</h3><ul>
            {findings.map((item, index) => <li key={index}>{item.verification} · {citations(item.evidence)}</li>)}
          </ul></section>;
        case 'progress':
          return <section key={component}><h3>Project task progress</h3>
            <p>{progress.done}/{progress.total} tasks done</p>
            {progress.total > 0 && <progress aria-label="Project task progress" value={progress.done} max={progress.total} />}
          </section>;
      }
    })}
  </div>;
}
