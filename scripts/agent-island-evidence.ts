import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Store } from '../server/store.ts';
import { acquireLock } from '../server/lock.ts';
import { recordEvidence } from '../server/evidence.ts';
import type { Evidence } from '../shared/evidence.ts';

// Run only while the production app is stopped and a database backup exists.
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const doc = path.join(root, 'docs'),
  data = path.join(root, '.data');
const read = (name: string) =>
  JSON.parse(readFileSync(path.join(doc, name), 'utf8').replace(/^\uFEFF/, ''));
const p1 = read('phase-1-final-playwright.json'),
  p23 = read('phase-2-3-playwright.json'),
  p4 = read('phase-4-fixture-playwright.json'),
  native = read('phase-4-native-playwright.json'),
  p5 = read('phase-5-playwright.json'),
  profile = read('phase-5-native-profile.json'),
  input = read('production-input-playwright.json'),
  resilience = read('production-resilience-playwright.json'),
  vitest = read('agent-island-final-vitest.json'),
  http = read('http-smoke-results.json'),
  goose = read('goose-readonly-acceptance.json');
for (const report of [p1, p23, p4, native, p5, profile, input])
  if (report.errors?.length || !report.checks?.length)
    throw Error('Browser acceptance reports are incomplete');
if (
  vitest.numFailedTests ||
  vitest.numPendingTests ||
  vitest.numPassedTests !== vitest.numTotalTests ||
  !http.checks.every((item: any) => item.passed) ||
  resilience.unexpectedErrors?.length
)
  throw Error('Final regression evidence is incomplete');
const release = acquireLock(path.join(data, 'application.lock'));
const store = new Store(data);
const records: Evidence[] = [];
function add(
  checkId: string,
  status: Evidence['status'],
  file: string,
  actual: string,
  execution: Evidence['execution'] = 'test-fixture',
  workstream: Evidence['workstream'] = 'application',
) {
  records.push(
    recordEvidence(store, {
      checkId,
      status,
      workstream,
      source: 'Agent Island acceptance, 2026-12-23',
      logPath: path.join(doc, file),
      temporal: 'current',
      execution,
      expected: checkId,
      actual,
    }),
  );
}
try {
  add(
    'application.build',
    'VERIFIED',
    'agent-island-final-build.json',
    'TypeScript and Vite build exit 0.',
    'live',
  );
  add(
    'application.automated-tests',
    'VERIFIED',
    'agent-island-final-vitest.json',
    `${vitest.numPassedTests}/${vitest.numTotalTests} passed, no failures or skips.`,
  );
  add(
    'application.windows-junction-acceptance',
    'VERIFIED',
    'agent-island-final-vitest.json',
    'Complete Windows test suite passed including junction tests.',
  );
  add(
    'application.http-process-smoke',
    'VERIFIED',
    'http-smoke-results.json',
    `${http.checks.length}/${http.checks.length} HTTP checks passed.`,
  );
  add(
    'application.browser-e2e',
    'VERIFIED',
    'phase-5-playwright.json',
    'Agent Island Phases 1–5 and browser attachment workflows passed. Physical Explorer mouse gesture remains separately untested.',
  );
  add(
    'application.agent-island.phase-1',
    'VERIFIED',
    'phase-1-final-playwright.json',
    `Browser movement, camera and collision checks; ${p1.stableFps.toFixed(2)} FPS on ${p1.renderer}.`,
    'live',
  );
  add(
    'application.agent-island.phase-2-3',
    'VERIFIED',
    'phase-2-3-playwright.json',
    `${p23.checks.length} browser tests; actual native chat also passed in phase-4-native-playwright.json.`,
  );
  add(
    'application.agent-island.phase-4',
    'VERIFIED',
    'phase-4-native-playwright.json',
    `Native model task returned ${native.task.result}; review ${native.task.progress}%; ${native.resourceMeasurement.fps.toFixed(2)} concurrent FPS.`,
    'live',
  );
  add(
    'application.agent-island.phase-5',
    'VERIFIED',
    'phase-5-playwright.json',
    `${p5.checks.length} browser tests; SQLite persistence, approvals, cutaway, profile registration, district/resources, quality and ambient controls. Native profile verified separately.`,
  );
  add(
    'application.agent-island.native-profile',
    'VERIFIED',
    'phase-5-native-profile.json',
    `Native registered local assistant returned ${profile.record.result} and review reached ${profile.record.progress}%.`,
    'live',
  );
  add(
    'application.native-input-browser',
    'VERIFIED',
    'production-input-playwright.json',
    `${input.checks.length} browser tests; file/folder pickers and Chrome native-path drag; physical Explorer drag not verified.`,
  );
  add(
    'application.agent-island.resilience',
    'VERIFIED',
    'production-resilience-playwright.json',
    resilience.checks.join('; '),
  );
  add(
    'application.agent-island.background',
    resilience.backgroundVerified ? 'VERIFIED' : 'BLOCKED',
    'production-resilience-playwright.json',
    resilience.backgroundVerified
      ? 'Actual hidden browser stopped rendering and resumed in foreground.'
      : 'Browser harness did not expose hidden visibility state after headless, headed, and minimized trials. The hidden-state render guard is implemented.',
  );
  add(
    'runtime.gemma.startup',
    'VERIFIED',
    'phase-4-native-playwright.json',
    'Approved warm load succeeded at 16384 context and native direct chat/task passed. Historical aborted startup preserved.',
    'live',
    'agent-runtime',
  );
  add(
    'runtime.analyzer.warm-prerequisite',
    'VERIFIED',
    'phase-4-native-playwright.json',
    'Explicitly loaded google/gemma-4-12b-qat with 16384 context; native direct chat verified, no analyzer delegation.',
    'live',
    'agent-runtime',
  );
  add(
    'runtime.gpu.counter-availability',
    'VERIFIED',
    'phase-4-native-playwright.json',
    'WDDM counters and native concurrent render measurement recorded.',
    'live',
    'agent-runtime',
  );
  add(
    'runtime.goose.recipe-validation',
    'FAILED',
    'goose-readonly-acceptance.json',
    'Four recipes validated; coder recipe invalid (3-byte file missing title).',
    'live',
    'agent-runtime',
  );
  add(
    'runtime.configuration-and-artifact-integrity',
    'FAILED',
    'goose-readonly-acceptance.json',
    'Coder recipe differs from operator baseline; orchestrator, validation script and canonical 14-byte test artifact match.',
    'live',
    'agent-runtime',
  );
  add(
    'runtime.goose.permission-confinement',
    'BLOCKED',
    'goose-readonly-acceptance.json',
    goose.confinement,
    'artifact-review',
    'agent-runtime',
  );
  writeFileSync(
    path.join(doc, 'agent-island-published-evidence.json'),
    JSON.stringify({ recordedAt: new Date().toISOString(), records }, null, 2),
  );
} finally {
  store.close();
  release();
}
