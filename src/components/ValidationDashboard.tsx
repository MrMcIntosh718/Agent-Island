import { analyzerRequirements, type Evidence } from '../../shared/evidence';
import { Button } from './ui/button';
export function ValidationDashboard({
  evidence,
  onProbe,
  busy,
}: {
  evidence: Evidence[];
  onProbe: () => void;
  busy: boolean;
}) {
  return (
    <div className="validation">
      <div className="validation-header">
        <div>
          <h2>Validation evidence</h2>
          <p>Application development and agent runtime have independent release gates.</p>
        </div>
        <Button onClick={onProbe} disabled={busy}>
          Probe idle runtime
        </Button>
      </div>
      <div className="analyzer-panel">
        <div>
          <span className="eyebrow">ANALYZER FIDELITY</span>
          <h2>0 / 3 accepted runs</h2>
          <p>Baseline fidelity · independent repeatability · independent consistency</p>
        </div>
        <span className="tag">EXECUTION LOCKED</span>
        <dl>
          <dt>Model</dt>
          <dd>{analyzerRequirements.model}</dd>
          <dt>Loaded context</dt>
          <dd>{analyzerRequirements.context.toLocaleString()}</dd>
          <dt>Artifact</dt>
          <dd>{analyzerRequirements.file}</dd>
          <dt>Literal / length</dt>
          <dd>
            <code>{analyzerRequirements.literal}</code> / {analyzerRequirements.bytes} bytes
          </dd>
          <dt>SHA-256</dt>
          <dd className="hash">{analyzerRequirements.sha256}</dd>
        </dl>
        <details>
          <summary>All mandatory evidence criteria</summary>
          <ul>
            {analyzerRequirements.criteria.map((c) => (
              <li key={c}>{c}</li>
            ))}
          </ul>
        </details>
        <p>
          No analyzer launch or Phase 5 execution is exposed here. Model loading and settings
          changes are unavailable.
        </p>
      </div>
      {(['application', 'agent-runtime'] as const).map((workstream) => (
        <section key={workstream}>
          <h2>
            {workstream === 'application'
              ? 'Command Center development'
              : 'Goose / LM Studio runtime'}
          </h2>
          {evidence.filter((e) => e.workstream === workstream).length ? (
            evidence
              .filter((e) => e.workstream === workstream)
              .map((e) => (
                <details className="evidence-record" key={e.id}>
                  <summary>
                    <span className={`evidence-status ${e.status.toLowerCase()}`}>{e.status}</span>
                    <b>{e.checkId}</b>
                    <span className="evidence-class">
                      {e.temporal} · {e.execution}
                    </span>
                  </summary>
                  <dl>
                    <dt>Expected</dt>
                    <dd>{e.expected}</dd>
                    <dt>Actual</dt>
                    <dd>{e.actual}</dd>
                    <dt>Source</dt>
                    <dd>{e.source}</dd>
                    <dt>Observed at</dt>
                    <dd>{new Date(e.observedAt).toLocaleString()}</dd>
                    <dt>Log</dt>
                    <dd>{e.logPath ?? 'No associated log supplied'}</dd>
                  </dl>
                </details>
              ))
          ) : (
            <p>No evidence recorded.</p>
          )}
        </section>
      ))}
    </div>
  );
}
