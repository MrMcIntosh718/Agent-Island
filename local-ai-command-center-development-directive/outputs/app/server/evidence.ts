import { randomUUID } from 'node:crypto';
import { type Store } from './store.ts';
import { evidenceSchema, type Evidence, analyzerRequirements } from '../shared/evidence.ts';
export function recordEvidence(
  store: Store,
  input: Omit<Evidence, 'id' | 'observedAt'> & { observedAt?: string },
) {
  const e = evidenceSchema.parse({
    ...input,
    logPath: input.logPath === 'SQLite evidence table' ? store.file : input.logPath,
    id: randomUUID(),
    observedAt: input.observedAt ?? new Date().toISOString(),
  });
  store.run(
    'INSERT INTO evidence VALUES(?,?,?,?,?,?,?,?,?,?,?)',
    e.id,
    e.checkId,
    e.workstream,
    e.status,
    e.source,
    e.observedAt,
    e.logPath,
    e.expected,
    e.actual,
    e.temporal,
    e.execution,
  );
  return e;
}
export function readEvidence(store: Store) {
  return store
    .all('SELECT * FROM evidence ORDER BY observed_at DESC,rowid DESC LIMIT 500')
    .map((e) =>
      evidenceSchema.parse({
        id: e.id,
        checkId: e.check_id,
        workstream: e.workstream,
        status: e.status,
        source: e.source,
        observedAt: e.observed_at,
        logPath: e.log_path,
        expected: e.expected,
        actual: e.actual,
        temporal: e.temporal,
        execution: e.execution,
      }),
    );
}
export function seedEvidence(store: Store) {
  if (store.get('SELECT id FROM evidence LIMIT 1')) return;
  const add = (checkId: string, status: Evidence['status'], expected: string, actual: string) =>
    recordEvidence(store, {
      checkId,
      status,
      expected,
      actual,
      workstream: 'agent-runtime',
      source:
        'Operator supplemental validation directive; independently observed timestamps are not supplied',
      logPath: null,
      temporal: 'historical',
      execution: 'operator-reported',
    });
  add(
    'runtime.jit.consistency',
    'FAILED',
    'Consistent configured 16384 context',
    'Historical 262144-token four-slot loading reported. Current JIT behavior unverified.',
  );
  add(
    'runtime.gemma.startup',
    'FAILED',
    'Engine starts successfully',
    'Historical startup aborted at 2026-12-21 08:11:00. This does not establish analyzer fidelity failure.',
  );
  add(
    'runtime.native-approval',
    'PENDING',
    'Dedicated application integration acceptance test passes',
    'Native approval observed previously; application-level enforcement remains partial.',
  );
  for (let i = 1; i <= 3; i++)
    add(
      `runtime.analyzer.${i}`,
      'PENDING',
      `${analyzerRequirements.literal}; all eight evidence criteria satisfied`,
      'No accepted native delegation / tool-call evidence. 0/3 accepted.',
    );
  for (const [id, actual] of [
    ['A', 'Audit incomplete until live boundaries verified'],
    ['B', 'Rich renderer implemented; fixture component checks required'],
    ['C', 'All 20 handlers registered; live behavior remains separately gated'],
    ['D', 'Goose execution locked; LM Studio requires a loaded model'],
    ['E', 'SQLite recovery and handoffs implemented; see automated test artifacts'],
    ['F', 'Security acceptance work in progress'],
    ['G', 'Resource monitoring partial; desktop packaging optional and not installed'],
  ])
    recordEvidence(store, {
      checkId: `application.milestone.${id}`,
      workstream: 'application',
      status: id === 'D' ? 'BLOCKED' : 'UNKNOWN',
      source: 'Recovered implementation checkpoint; source existence is not acceptance evidence',
      logPath: null,
      expected: 'Milestone acceptance criteria pass',
      actual,
      temporal: 'current',
      execution: 'artifact-review',
    });
}
