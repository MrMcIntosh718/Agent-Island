import { readFileSync, writeFileSync, readdirSync, statSync, mkdirSync } from 'node:fs';
import { randomUUID, createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Store } from '../server/store.ts';
import { acquireLock } from '../server/lock.ts';
import { recordEvidence, readEvidence, seedEvidence } from '../server/evidence.ts';
import { exportHandoff, markdownHandoff } from '../server/commands.ts';
import { emptyManifest } from '../shared/contracts.ts';
import { probeGoose } from '../server/goose.ts';
import { gpuTelemetry } from '../server/telemetry.ts';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const data = path.join(root, '.data');
mkdirSync(data, { recursive: true });
const release = acquireLock(path.join(data, 'application.lock'));
const store = new Store(data);
const reportFile = path.join(root, 'docs', 'integration-diagnostic.json');
const json = (p: string) => JSON.parse(readFileSync(p, 'utf8').replace(/^\uFEFF/, ''));
try {
  seedEvidence(store);
  const build = json(path.join(root, 'docs', 'build-results.json'));
  recordEvidence(store, {
    checkId: 'application.build',
    workstream: 'application',
    status: build.exitCode === 0 ? 'VERIFIED' : 'FAILED',
    source: build.source,
    observedAt: build.observedAt,
    logPath: path.join(root, 'docs', 'build-output.log'),
    expected: 'TypeScript check and Vite build exit 0',
    actual: `Exit code ${build.exitCode}`,
    temporal: 'current',
    execution: 'live',
  });
  const tests = json(path.join(root, 'docs', 'test-results.json'));
  recordEvidence(store, {
    checkId: 'application.automated-tests',
    workstream: 'application',
    status: tests.numFailedTests === 0 ? 'VERIFIED' : 'FAILED',
    source: 'Vitest isolated unit/API/security/renderer/queue fixtures; skipped cases do not pass',
    logPath: path.join(root, 'docs', 'test-results.json'),
    expected: 'No failing tests; report skipped security acceptance separately',
    actual: `${tests.numPassedTests} passed, ${tests.numPendingTests} skipped, ${tests.numFailedTests} failed; no live agent inference`,
    temporal: 'current',
    execution: 'test-fixture',
  });
  const smoke = json(path.join(root, 'docs', 'http-smoke-results.json'));
  recordEvidence(store, {
    checkId: 'application.http-process-smoke',
    workstream: 'application',
    status: smoke.checks.every((c: any) => c.passed) ? 'VERIFIED' : 'FAILED',
    source:
      'Actual isolated child server, HTTP, SQLite, static delivery, authentication and shutdown; no browser',
    observedAt: smoke.observedAt,
    logPath: path.join(root, 'docs', 'http-smoke-results.json'),
    expected: 'All HTTP process checks pass',
    actual: JSON.stringify(smoke.checks),
    temporal: 'current',
    execution: 'test-fixture',
  });
  recordEvidence(store, {
    checkId: 'application.windows-junction-acceptance',
    workstream: 'application',
    status: 'BLOCKED',
    source: 'Vitest acceptance case: sandbox denied junction creation with EPERM',
    logPath: path.join(root, 'docs', 'test-results.json'),
    expected: 'Construct temporary Windows junction and reject escape',
    actual: 'Skipped due to OS sandbox restriction; not accepted as a pass',
    temporal: 'current',
    execution: 'test-fixture',
  });
  recordEvidence(store, {
    checkId: 'application.browser-e2e',
    workstream: 'application',
    status: 'BLOCKED',
    source: 'Browser automation tool returned: Tab 1 is not part of browser session',
    logPath: null,
    expected: 'Visually verify UI and complete browser interaction acceptance',
    actual: 'No successful browser end-to-end or visual validation in this session',
    temporal: 'current',
    execution: 'live',
  });
  const audit = json(path.join(root, 'docs', 'dependency-audit.json'));
  recordEvidence(store, {
    checkId: 'application.dependency-audit',
    workstream: 'application',
    status: audit.metadata.vulnerabilities.total === 0 ? 'VERIFIED' : 'FAILED',
    source: 'npm registry dependency audit; not a proof of absence of defects',
    logPath: path.join(root, 'docs', 'dependency-audit.json'),
    expected: 'No currently reported dependency vulnerabilities',
    actual: JSON.stringify(audit.metadata.vulnerabilities),
    temporal: 'current',
    execution: 'live',
  });
  const diagnostics = readdirSync(path.dirname(root))
    .filter((n) => /^api-diagnostic-[a-f0-9]+\.json$/.test(n))
    .map((n) => path.join(path.dirname(root), n))
    .sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs);
  if (diagnostics.length) {
    const diagnostic = json(diagnostics[0]);
    recordEvidence(store, {
      checkId: 'runtime.api.connectivity',
      workstream: 'agent-runtime',
      status: diagnostic.successes === 10 && diagnostic.integrityUnchanged ? 'VERIFIED' : 'BLOCKED',
      source: 'Read-only ten-request API diagnostic; no inference or model loading',
      observedAt: diagnostic.observedAt,
      logPath: diagnostics[0],
      expected: '10/10 HTTP 200; canonical artifact unchanged',
      actual: `${diagnostic.successes}/10; loaded models=${diagnostic.loadedModels.length}; hash unchanged=${diagnostic.integrityUnchanged}; inference requests=${diagnostic.inferenceRequests}`,
      temporal: 'current',
      execution: 'live',
    });
    recordEvidence(store, {
      checkId: 'runtime.analyzer.warm-prerequisite',
      workstream: 'agent-runtime',
      status:
        diagnostic.loadedModels.length === 1 &&
        diagnostic.loadedModels[0].id === 'google/gemma-4-12b-qat' &&
        diagnostic.loadedModels[0].loaded_context_length === 16384
          ? 'VERIFIED'
          : 'BLOCKED',
      source: 'Native model status from the ten-request diagnostic; point-in-time observation',
      observedAt: diagnostic.observedAt,
      logPath: diagnostics[0],
      expected: 'google/gemma-4-12b-qat already loaded with context 16384',
      actual: JSON.stringify(diagnostic.loadedModels),
      temporal: 'current',
      execution: 'live',
    });
  }
  const files = [
    [
      'D:\\goose-recipes\\orchestrator.yaml',
      '0E2A3E357569B2A75AFCAB911DA881B188D3FF12C02905566D2924843106014F',
    ],
    [
      'D:\\goose-recipes\\validate-recipes.ps1',
      '5A8E5EF58C7E46D361E27F8CD6268DEFDB537916A607FD546FADCFE3BB0303DB',
    ],
    [
      'D:\\goose-recipes\\subrecipes\\coder.yaml',
      '342F4E1F7E44EDE9945D36ED5F0FA1EC423988C07EB01239299DAD5227F1704E',
    ],
    [
      'C:\\Users\\Professor X\\goose-test-sandbox\\phase4-a39a0ceb9a0e488598995f7262b04950.txt',
      'FAB486273B1AB1614D398161EBB78F820ED292E30BE0C37AD9CA3F12884B9BB8',
    ],
  ].map(([file, expected]) => {
    const bytes = readFileSync(file);
    const hash = createHash('sha256').update(bytes).digest('hex').toUpperCase();
    return { file, expected, actual: hash, length: bytes.length, matches: hash === expected };
  });
  const goose = await probeGoose();
  const gpu = await gpuTelemetry();
  store.run('INSERT OR REPLACE INTO settings VALUES(?,?)', 'gooseProbe', JSON.stringify(goose));
  const runtimeLog =
    'C:\\Users\\Professor X\\.lmstudio\\apps\\bionic\\server-logs\\2026-12\\2026-12-21.1.log';
  const excerpts = readFileSync(runtimeLog, 'utf8')
    .split(/\r?\n/)
    .flatMap((line, i) =>
      /08:10:59.*Client disconnected|08:11:00.*Engine protocol startup was aborted|08:16:11.*Received request|08:25:34.*(?:n_slots|model loaded)/.test(
        line,
      )
        ? [{ line: i + 1, text: line }]
        : [],
    );
  writeFileSync(
    reportFile,
    JSON.stringify(
      {
        observedAt: new Date().toISOString(),
        goose,
        gpu,
        files,
        runtimeLog,
        excerpts,
        inferenceRequests: 0,
        agentRuns: 0,
        configurationChanges: 0,
      },
      null,
      2,
    ),
  );
  recordEvidence(store, {
    checkId: 'runtime.goose.capabilities',
    workstream: 'agent-runtime',
    status: goose.capabilities ? 'VERIFIED' : 'BLOCKED',
    source: 'Installed Goose executable --version / --help / run --help / acp --help only',
    logPath: reportFile,
    expected: 'Inspect installed CLI and ACP capabilities without starting an agent',
    actual: JSON.stringify(goose),
    temporal: 'current',
    execution: 'live',
  });
  recordEvidence(store, {
    checkId: 'runtime.configuration-and-artifact-integrity',
    workstream: 'agent-runtime',
    status: files.every((f) => f.matches) && files.at(-1)?.length === 14 ? 'VERIFIED' : 'FAILED',
    source: 'Read-only SHA-256 and byte-length comparison against operator baselines',
    logPath: reportFile,
    expected: 'Three recipe hashes and canonical 14-byte test artifact unchanged',
    actual: JSON.stringify(files),
    temporal: 'current',
    execution: 'live',
  });
  recordEvidence(store, {
    checkId: 'runtime.gemma.historical-timeline',
    workstream: 'agent-runtime',
    status:
      excerpts.some((e) => e.text.includes('startup was aborted')) &&
      excerpts.some((e) => e.text.includes('model loaded'))
        ? 'VERIFIED'
        : 'UNKNOWN',
    source:
      'Read-only original runtime log excerpt; observation time is review time, log timestamps are historical local time',
    logPath: runtimeLog,
    expected: 'Distinguish startup abort, API recovery, and later successful historical startup',
    actual: JSON.stringify(excerpts),
    temporal: 'historical',
    execution: 'artifact-review',
  });
  recordEvidence(store, {
    checkId: 'runtime.gpu.counter-availability',
    workstream: 'agent-runtime',
    status: gpu.available ? 'VERIFIED' : 'BLOCKED',
    source: 'Fixed read-only Windows WDDM/CIM query; no driver or tuning changes',
    logPath: reportFile,
    expected: 'Actual adapter memory counters or explicit unavailable state',
    actual: JSON.stringify(gpu),
    temporal: 'current',
    execution: 'live',
  });
  let project = store.get('SELECT id FROM projects WHERE root=?', root)?.id;
  if (!project) {
    project = randomUUID();
    store.run(
      'INSERT INTO projects VALUES(?,?,?,?)',
      project,
      'Local AI Command Center',
      root,
      new Date().toISOString(),
    );
  }
  const manifest = emptyManifest();
  manifest.objectives = [
    'Complete the independent Local AI Command Center without modifying existing Goose/LM Studio/AfterGlow configurations',
  ];
  manifest.exactPaths = [root, ...files.map((f) => f.file), runtimeLog];
  manifest.completedTasks = [
    'Recovered existing source without regeneration',
    'Implemented rich components, all command handlers, metadata handoffs and reviewed recovery',
    'Added separate application/runtime evidence dashboard',
    'Verified isolated automated tests and real HTTP-process smoke',
    'Verified API connectivity with ten read-only HTTP 200 responses',
  ];
  manifest.pendingTasks = [
    'Browser visual and interaction acceptance',
    'Windows junction/reparse acceptance in an environment that permits test junctions',
    'Goose permission-transport and filesystem-confinement acceptance',
    'Three native analyzer fidelity runs only when every prerequisite and required approval holds',
    'Optional desktop deployment proposal',
  ];
  manifest.decisions = [
    'No model loading, settings changes, recipe changes, or native agent launches',
    'Production release remains not approved',
    'Goose execution, coder and fast-check remain locked',
    'Use built-in Node SQLite instead of adding a native SQLite package',
  ];
  manifest.approvalGates = [
    'Separate explicit approval required for Goose Phase 5',
    'No agent execution until backend permission and confinement boundaries pass',
    'No Windows startup changes, D: relocation, shortcut installation, or Tauri toolchain without deployment approval',
  ];
  manifest.modelAssignments = {
    requiredAnalyzer: 'google/gemma-4-12b-qat',
    requiredAnalyzerContext: '16384',
    policy: 'Documentary only; preserve existing Goose assignments',
  };
  manifest.verifiedEvidence = readEvidence(store);
  manifest.logs = [
    reportFile,
    path.join(root, 'docs', 'test-results.json'),
    path.join(root, 'docs', 'http-smoke-results.json'),
    ...diagnostics,
    runtimeLog,
  ];
  manifest.blockers = [
    'No loaded models at last live observation',
    'Analyzer fidelity 0/3; no actual native test executed',
    'Warm diagnostic script overrides GOOSE_MODE=auto and must not be run unchanged',
    'Browser automation session failure',
    'Temporary junction creation denied by sandbox',
  ];
  manifest.nextActions = [
    'Open local preview and perform browser acceptance',
    'Resolve junction acceptance using an authorized environment',
    'Review a concrete safe Goose adapter integration plan before enabling agent execution',
    'Keep app development and native Goose validation evidence separate',
  ];
  store.run(
    'INSERT OR REPLACE INTO settings VALUES(?,?)',
    `manifest:${project}`,
    JSON.stringify(manifest),
  );
  store.run(
    'INSERT OR REPLACE INTO settings VALUES(?,?)',
    `summary:${project}`,
    'Development preview with isolated application tests and HTTP smoke evidence. Real APIs respond; no models loaded, no analyzer runs accepted, no Goose agent execution enabled. Production remains unapproved.',
  );
  const checkpoint = store.checkpoint(project);
  store.event(project, null, 'development.checkpoint', {
    checkpoint,
    source: 'Actual implementation session; no simulated agent results',
  });
  const handoff = exportHandoff(store, project);
  writeFileSync(
    path.join(root, 'docs', 'development-handoff.json'),
    JSON.stringify(handoff, null, 2),
  );
  writeFileSync(path.join(root, 'docs', 'development-handoff.md'), markdownHandoff(handoff));
  writeFileSync(
    path.join(root, 'docs', 'checkpoint.json'),
    JSON.stringify(
      {
        projectId: project,
        checkpointId: checkpoint,
        database: store.file,
        createdAt: new Date().toISOString(),
        automaticResume: false,
      },
      null,
      2,
    ),
  );
  console.log(
    JSON.stringify({ projectId: project, checkpointId: checkpoint, report: reportFile }, null, 2),
  );
} finally {
  store.close();
  release();
}
