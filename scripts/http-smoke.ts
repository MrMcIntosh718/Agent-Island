import { spawn } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync, existsSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const directory = mkdtempSync(path.join(os.tmpdir(), 'command-center-http-'));
const port = 4321;
const child = spawn(process.execPath, ['--import', 'tsx', 'server/index.ts', '--production'], {
  cwd: root,
  env: { ...process.env, COMMAND_CENTER_DATA_DIR: directory, COMMAND_CENTER_PORT: String(port) },
  windowsHide: true,
  stdio: ['ignore', 'pipe', 'pipe'],
});
let output = '';
child.stdout.on('data', (d) => (output += d));
child.stderr.on('data', (d) => (output += d));
const checks: { check: string; passed: boolean; actual: string }[] = [];
const base = `http://127.0.0.1:${port}`;
let token = '';
const assert = (check: string, passed: boolean, actual: string) => {
  checks.push({ check, passed, actual });
  if (!passed) throw new Error(`${check}: ${actual}`);
};
try {
  const deadline = Date.now() + 15000;
  let ready = false;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) throw new Error(output);
    try {
      const r = await fetch(`${base}/api/session`);
      if (r.ok) {
        token = ((await r.json()) as any).token;
        ready = true;
        break;
      }
    } catch {}
    await new Promise((r) => setTimeout(r, 200));
  }
  assert('Real isolated server starts', ready, output.trim());
  const html = await fetch(base);
  const htmlText = await html.text();
  assert('Production HTML served', html.ok && htmlText.includes('root'), `HTTP ${html.status}`);
  const scriptPath = htmlText.match(/src="([^"]+\.js)"/)?.[1];
  const script = scriptPath ? await fetch(`${base}${scriptPath}`) : null;
  assert(
    'Built JavaScript asset served',
    !!script?.ok && !!script.headers.get('content-type')?.includes('javascript'),
    script ? `HTTP ${script.status}` : 'Asset URL absent',
  );
  const cssPath = htmlText.match(/href="([^"]+\.css)"/)?.[1];
  const css = cssPath ? await fetch(`${base}${cssPath}`) : null;
  assert(
    'Built CSS asset served',
    !!css?.ok && !!css.headers.get('content-type')?.includes('css'),
    css ? `HTTP ${css.status}` : 'Asset URL absent',
  );
  assert(
    'CSP enforced',
    !!html.headers.get('content-security-policy')?.includes("object-src 'none'"),
    html.headers.get('content-security-policy') ?? 'missing',
  );
  const unauthorized = await fetch(`${base}/api/state`);
  assert('Unauthenticated API denied', unauthorized.status === 401, `HTTP ${unauthorized.status}`);
  const request = async (url: string, body?: unknown) =>
    fetch(`${base}/api/${url}`, {
      method: body === undefined ? 'GET' : 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  const created = await request('projects', { name: 'HTTP smoke fixture', root: directory });
  const id = ((await created.json()) as any).id;
  assert('Project persisted through actual HTTP', created.ok && !!id, `HTTP ${created.status}`);
  const checkpoint = await request('chat', { projectId: id, text: '/checkpoint' });
  assert('Checkpoint command succeeds over HTTP', checkpoint.ok, `HTTP ${checkpoint.status}`);
  const state = await request(`projects/${id}`);
  const detail = (await state.json()) as any;
  assert(
    'Checkpoint query returns stored checkpoint',
    detail.checkpoints.length === 1,
    JSON.stringify(detail.checkpoints),
  );
  const handoff = await request(`projects/${id}/handoff?format=markdown`);
  assert(
    'Markdown handoff exported',
    handoff.ok && (await handoff.text()).includes('command-center-handoff-v1'),
    `HTTP ${handoff.status}`,
  );
  const denied = await request('integrations/goose/run', { approved: true });
  assert('Live Goose execution denied over HTTP', denied.status === 403, `HTTP ${denied.status}`);
  const shutdown = await request('shutdown', {});
  assert('Authenticated safe shutdown accepted', shutdown.ok, `HTTP ${shutdown.status}`);
  await Promise.race([
    new Promise<void>((resolve) => child.once('exit', () => resolve())),
    new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error('Shutdown timed out')), 8000),
    ),
  ]);
  assert(
    'Application lock released on shutdown',
    !existsSync(path.join(directory, 'application.lock')),
    'Lock removed',
  );
} catch (e) {
  checks.push({
    check: 'Smoke run exception',
    passed: false,
    actual: e instanceof Error ? e.message : String(e),
  });
} finally {
  if (child.exitCode === null) {
    child.kill();
    await new Promise<void>((resolve) => child.once('exit', () => resolve()));
  }
  const report = {
    observedAt: new Date().toISOString(),
    classification: 'current',
    execution: 'test-fixture',
    scope:
      'Real HTTP server, SQLite, static asset delivery and shutdown; no browser automation and no live model inference',
    checks,
    output,
  };
  writeFileSync(
    path.join(root, 'docs', 'http-smoke-results.json'),
    JSON.stringify(report, null, 2),
  );
  const resolved = path.resolve(directory),
    tempRoot = path.resolve(os.tmpdir());
  if (
    resolved.startsWith(tempRoot + path.sep) &&
    path.basename(resolved).startsWith('command-center-http-')
  )
    rmSync(resolved, { recursive: true, force: true });
}
console.log(JSON.stringify(checks, null, 2));
if (checks.some((c) => !c.passed)) process.exitCode = 1;
