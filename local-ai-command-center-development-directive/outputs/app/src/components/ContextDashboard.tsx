import { useEffect, useState } from 'react';
import { Target, Shield, BookOpen, CheckCircle2, Layers } from 'lucide-react';
import { Button } from './ui/button';
export function ContextDashboard({
  projectId,
  request,
  onEdit,
}: {
  projectId: string;
  request: (url: string) => Promise<any>;
  onEdit: () => void;
}) {
  const [data, setData] = useState<any>(null),
    [error, setError] = useState('');
  useEffect(() => {
    let stale = false;
    void request(`projects/${projectId}/context`)
      .then((value) => {
        if (!stale) setData(value);
      })
      .catch((e) => {
        if (!stale) setError(e.message);
      });
    return () => {
      stale = true;
    };
  }, [projectId, request]);
  if (error)
    return (
      <p role="alert" className="file-error">
        {error}
      </p>
    );
  if (!data) return <p className="muted">Loading project context…</p>;
  const cards = [
    {
      title: 'Current objectives',
      icon: Target,
      items: data.objectives,
      empty: 'No objectives saved yet.',
    },
    {
      title: 'Constraints',
      icon: Shield,
      items: data.constraints,
      empty: 'No additional constraints saved.',
    },
    {
      title: 'Project knowledge',
      icon: BookOpen,
      items: data.knowledge,
      empty: 'Add facts, terminology and background through Project state.',
    },
    {
      title: 'Decisions',
      icon: CheckCircle2,
      items: data.decisions,
      empty: 'No decisions recorded.',
    },
    {
      title: 'Pending tasks',
      icon: Layers,
      items: data.pendingTasks,
      empty: 'No pending tasks recorded.',
    },
    { title: 'Known blockers', icon: Shield, items: data.blockers, empty: 'No blockers recorded.' },
  ];
  return (
    <div className="context-dashboard">
      <div className="validation-header">
        <div>
          <span className="eyebrow">PERSISTENT PROJECT CONTEXT</span>
          <h2>{data.project.name}</h2>
          <p>Current objectives, constraints, and project knowledge.</p>
        </div>
        <Button onClick={onEdit}>Edit project state</Button>
      </div>
      <div className="context-stats">
        <span>{data.counts.checkpoints} checkpoints</span>
        <span>{data.counts.messages} messages</span>
        <span>
          <Shield size={12} />
          Goose / Phase 5 locked
        </span>
      </div>
      {data.summary && (
        <div className="context-summary">
          <b>Project summary</b>
          <p>{data.summary}</p>
        </div>
      )}
      <div className="context-grid">
        {cards.map((card) => (
          <section className="context-card" key={card.title}>
            <h3>
              <card.icon size={16} />
              {card.title}
            </h3>
            {card.items.length ? (
              <ul>
                {card.items.map((item: string, i: number) => (
                  <li key={i}>{item}</li>
                ))}
              </ul>
            ) : (
              <p className="muted">{card.empty}</p>
            )}
          </section>
        ))}
      </div>
      <details className="context-card">
        <summary>Documented model assignments · no configuration changes</summary>
        <pre>{JSON.stringify(data.modelAssignments, null, 2)}</pre>
      </details>
      <p className="muted small">
        Saved project context is included in model requests. These entries describe project
        knowledge; they do not grant execution permissions.
      </p>
    </div>
  );
}
