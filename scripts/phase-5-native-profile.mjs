import { chromium } from 'playwright';
import { createApp } from '../server/app.ts';
import { mkdtemp, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
const directory = await mkdtemp(path.join(tmpdir(), 'island-native-profile-')),
  port = 4331,
  base = `http://127.0.0.1:${port}`,
  model = 'google/gemma-4-12b-qat';
const { app, token, store } = createApp({ directory, port });
app.get('/*', async (req, reply) => {
  const f = req.url === '/' ? 'index.html' : req.url.slice(1),
    ext = path.extname(f);
  return reply
    .type(
      { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' }[ext] ??
        'application/octet-stream',
    )
    .send(await readFile(path.join('dist', f)));
});
const request = (url, body) =>
  fetch(base + '/api/' + url, {
    method: body ? 'POST' : 'GET',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
let browser;
const checks = [],
  errors = [];
const check = (name) => {
  checks.push(name);
  console.log(name);
};
try {
  await app.listen({ host: '127.0.0.1', port });
  const project = (
    await (await request('projects', { name: 'Native profile acceptance', root: directory })).json()
  ).id;
  const loaded = (await (await fetch('http://localhost:1235/api/v0/models')).json()).data.find(
    (m) => m.id === model && m.state === 'loaded',
  );
  assert.equal(loaded?.loaded_context_length, 16384);
  browser = await chromium.launch({
    channel: 'chrome',
    headless: true,
    args: ['--enable-unsafe-swiftshader'],
  });
  const page = await browser.newPage({ viewport: { width: 1600, height: 1050 } });
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  await page.addInitScript((id) => localStorage.setItem('selectedProject', id), project);
  await page.goto(base);
  await page.getByRole('button', { name: 'World', exact: true }).click();
  await page.getByText('Register model-backed assistant', { exact: true }).waitFor();
  await page.getByText('Register model-backed assistant', { exact: true }).click();
  await page.getByLabel('New agent name').fill('Research acceptance');
  await page.getByLabel('New agent model').selectOption(model);
  await page.getByRole('button', { name: 'Register assistant' }).click();
  const entry = page
    .getByLabel('Agent roster')
    .getByRole('button', { name: /Research acceptance/ });
  await entry.getByText('South cottage · Research').waitFor();
  const agent = (await (await request('world/agents?project=' + project)).json()).agents.find(
    (a) => a.name === 'Research acceptance',
  );
  assert.ok(agent.id);
  await page.waitForFunction(
    (id) => window.__agentIslandState.agents.some((a) => a.id === id && a.visible),
    agent.id,
  );
  check('Native loaded Gemma-backed assistant registered and rendered in vacant home/office');
  await entry.click();
  const chat = page.getByRole('region', { name: 'Agent chat' });
  await chat.getByLabel('Loaded model').selectOption(model);
  const objective = 'Calculate 3 times 7. Return only 21.';
  await chat.getByLabel('Task objective').fill(objective);
  await chat.getByRole('button', { name: 'Assign task' }).click();
  const task = page.getByRole('article', { name: 'Task ' + objective });
  await task.getByText('75%', { exact: true }).waitFor({ timeout: 180000 });
  const raw = (await task.getByLabel('Task result').innerText()).trim();
  const candidate = raw.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/)?.[1] ?? raw;
  let answer = candidate;
  if (candidate.startsWith('{')) {
    const parsed = JSON.parse(candidate);
    assert.equal(parsed.version, 1);
    assert.equal(parsed.blocks.length, 1);
    assert.equal(parsed.blocks[0].type, 'markdown');
    answer = parsed.blocks[0].text.trim();
  }
  assert.equal(answer, '21');
  check('Actual registered assistant returned the exact native model answer');
  await task.getByRole('button', { name: 'Accept verified result' }).click();
  await task.getByText('100%', { exact: true }).waitFor();
  const record = (await (await request('world/tasks?project=' + project)).json()).tasks.find(
    (t) => t.agentId === agent.id,
  );
  assert.equal(record.progress, 100);
  assert.ok(record.checkpointId);
  assert.ok(
    store.get('SELECT agent_id FROM world_run_agents WHERE run_id=?', record.runId)?.agent_id ===
      agent.id,
  );
  check('Native result attributed to profile, reviewed, and checkpointed');
  await page.screenshot({ path: 'docs/phase-5-native-profile.png' });
  assert.deepEqual(errors, []);
  await writeFile(
    'docs/phase-5-native-profile.json',
    JSON.stringify(
      {
        observedAt: new Date().toISOString(),
        checks,
        errors,
        agent,
        record,
        render: await page.evaluate(() => window.__agentIslandState.rendererName),
      },
      null,
      2,
    ),
  );
} finally {
  await browser?.close();
  await app.close();
  const resolved = path.resolve(directory);
  if (
    path.dirname(resolved) === path.resolve(tmpdir()) &&
    path.basename(resolved).startsWith('island-native-profile-')
  )
    await rm(resolved, { recursive: true, force: true });
}
