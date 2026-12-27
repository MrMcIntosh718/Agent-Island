import { chromium } from 'playwright';
import { createApp } from '../server/app.ts';
import { mkdtemp, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir, cpus, totalmem, freemem } from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
const native = process.argv.includes('--native'),
  port = native ? 4327 : 4325,
  base = `http://127.0.0.1:${port}`;
const directory = await mkdtemp(path.join(tmpdir(), 'island-task-'));
const original = globalThis.fetch,
  model = native ? 'google/gemma-4-12b-qat' : 'fixture-task-model';
let providerCalls = 0;
function responseValue(content) {
  const trimmed = content.trim();
  const candidate = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/)?.[1] ?? trimmed;
  if (candidate.startsWith('{')) {
    const parsed = JSON.parse(candidate);
    assert.equal(parsed.version, 1);
    assert.equal(parsed.blocks.length, 1);
    assert.equal(parsed.blocks[0].type, 'markdown');
    return parsed.blocks[0].text.trim();
  }
  return trimmed;
}
if (!native)
  globalThis.fetch = async (url, init) => {
    if (!String(url).startsWith('http://localhost:1235/')) return original(url, init);
    if (String(url).endsWith('/api/v0/models'))
      return Response.json({
        data: [{ id: model, state: 'loaded', loaded_context_length: 16384 }],
      });
    if (String(url).endsWith('/v1/models')) return Response.json({ data: [{ id: model }] });
    assert.ok(String(url).endsWith('/v1/chat/completions'));
    providerCalls++;
    const body = JSON.parse(init.body);
    assert.equal(body.model, model);
    const encoder = new TextEncoder();
    return new Response(
      new ReadableStream({
        start(c) {
          setTimeout(
            () => c.enqueue(encoder.encode('data: {"choices":[{"delta":{"content":"42"}}]}\n\n')),
            4000,
          );
          setTimeout(() => {
            c.enqueue(encoder.encode('data: [DONE]\n\n'));
            c.close();
          }, 10000);
        },
      }),
    );
  };
const { app, token, store } = createApp({ directory, port });
app.get('/*', async (req, reply) => {
  const file = req.url === '/' ? 'index.html' : req.url.slice(1),
    ext = path.extname(file);
  return reply
    .type(
      { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' }[ext] ??
        'application/octet-stream',
    )
    .send(await readFile(path.join('dist', file)));
});
const request = (url, body) =>
  original(base + '/api/' + url, {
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
    await (
      await request('projects', {
        name: native ? 'Native Agent Island acceptance' : 'Agent Island task fixture',
        root: directory,
      })
    ).json()
  ).id;
  assert.equal((await original(base + '/api/world/tasks?project=' + project)).status, 401);
  check('Unauthenticated task read rejected');
  assert.equal(
    (
      await request('world/task', {
        projectId: project,
        agentId: 'unknown-avatar',
        model,
        text: 'no execution',
      })
    ).status,
    400,
  );
  check('Unknown avatar rejected');
  browser = await chromium.launch({
    channel: 'chrome',
    headless: true,
    args: ['--enable-unsafe-swiftshader'],
  });
  const page = await browser.newPage({ viewport: { width: 1600, height: 1050 } });
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') {
      errors.push(m.text());
      console.log('Browser console error', m.text(), m.location().url);
    }
  });
  page.on('response', (r) => {
    if (r.status() >= 400) console.log('Browser HTTP failure', r.status(), r.url());
  });
  await page.addInitScript((id) => localStorage.setItem('selectedProject', id), project);
  await page.goto(base);
  await page.getByRole('button', { name: 'World', exact: true }).click();
  await page.getByLabel('Island scene, click to focus and move').locator('canvas').waitFor();
  await page.waitForFunction(() => window.__agentIslandState?.draws > 0);
  const local = page.getByLabel('Agent roster').getByRole('button', { name: /Local assistant/ });
  await local.getByText('IDLE', { exact: true }).waitFor({ timeout: 20000 });
  await local.click();
  const chat = page.getByRole('region', { name: 'Agent chat' });
  await chat.getByLabel('Loaded model').selectOption(model);
  if (native) {
    await chat.getByLabel('Message agent').fill('Respond with exactly ISLAND_CHAT_OK.');
    await chat.getByRole('button', { name: 'Send to agent' }).click();
    await page.waitForFunction(
      () =>
        [...document.querySelectorAll('.island-chat-history article')].some(
          (a) =>
            a.querySelector('b')?.textContent === 'Local assistant' &&
            a.textContent?.includes('ISLAND_CHAT_OK'),
        ),
      {},
      { timeout: 180000 },
    );
    const response = await chat
      .getByLabel('Shared conversation history')
      .locator('article')
      .filter({ hasText: 'Local assistant' })
      .last()
      .locator('.island-chat-message-content')
      .innerText();
    assert.equal(responseValue(response), 'ISLAND_CHAT_OK');
    check('Native Gemma conversation reply observed');
  }
  const objective = 'Calculate 17 + 25. Return only the number.';
  const renderStart = await page.evaluate(() => window.__agentIslandState);
  const sampleStart = performance.now(),
    cpuStart = cpus(),
    memoryStart = freemem();
  const before = renderStart.assistant;
  await chat.getByLabel('Task objective').fill(objective);
  await chat.getByRole('button', { name: 'Assign task' }).click();
  const task = page.getByRole('article', { name: 'Task ' + objective });
  await task.waitFor({ timeout: 15000 });
  if (!native) {
    await task.getByText('25%', { exact: true }).waitFor({ timeout: 10000 });
    check('25% comes from queue preflight');
  }
  await page.waitForFunction(
    (before) =>
      Math.hypot(
        window.__agentIslandState.assistant.x - before.x,
        window.__agentIslandState.assistant.z - before.z,
      ) > 0.4,
    before,
    { timeout: 30000 },
  );
  check('Assistant walks toward Black House during assigned task');
  if (!native) {
    await task.getByText('50%', { exact: true }).waitFor({ timeout: 15000 });
    check('50% comes from streamed output');
  }
  await page.waitForFunction(
    () => window.__agentIslandState.assistantActivity === 'at-office',
    {},
    { timeout: 30000 },
  );
  await task.getByText('75%', { exact: true }).waitFor({ timeout: 180000 });
  assert.equal(responseValue(await task.getByLabel('Task result').innerText()), '42');
  check('Result and 75% recorded from actual completed stream');
  const renderFinish = await page.evaluate(() => window.__agentIslandState),
    sampleMs = performance.now() - sampleStart,
    cpuEnd = cpus();
  let totalTicks = 0,
    idleTicks = 0;
  for (let i = 0; i < cpuStart.length; i++) {
    const a = cpuStart[i].times,
      b = cpuEnd[i].times;
    for (const key of Object.keys(a)) totalTicks += b[key] - a[key];
    idleTicks += b.idle - a.idle;
  }
  const measured = {
    sampleMs,
    renderer: renderFinish.rendererName,
    frames: renderFinish.frames - renderStart.frames,
    fps: ((renderFinish.frames - renderStart.frames) * 1000) / sampleMs,
    hostCpuPercent: totalTicks ? (100 * (totalTicks - idleTicks)) / totalTicks : null,
    hostRam: {
      totalBytes: totalmem(),
      usedStartBytes: totalmem() - memoryStart,
      usedEndBytes: totalmem() - freemem(),
    },
    telemetry: await (await request('telemetry')).json(),
    gpuResources: renderFinish.gpuResources,
  };
  assert.ok(measured.frames > 0);
  check('Concurrent world rendering and verified task execution sampled');
  await task.scrollIntoViewIfNeeded();
  await page.screenshot({ path: `docs/phase-4-${native ? 'native' : 'fixture'}-review.png` });
  await task.getByRole('button', { name: 'Accept verified result' }).click();
  await task.getByText('100%', { exact: true }).waitFor();
  check('100% requires operator review');
  await page.getByRole('button', { name: 'Conversation', exact: false }).first().click();
  await page
    .getByRole('article', { name: 'Task ' + objective })
    .getByText('100%', { exact: true })
    .waitFor();
  await page
    .getByRole('article', { name: 'Task ' + objective })
    .getByLabel('Task result')
    .waitFor();
  check('Verified task result shared with Command Center');
  const tasks = (await (await request('world/tasks?project=' + project)).json()).tasks;
  assert.equal(tasks[0].progress, 100);
  assert.equal(responseValue(tasks[0].result), '42');
  assert.ok(tasks[0].reviewedAt);
  assert.ok(tasks[0].checkpointId);
  assert.ok(
    store.get(
      'SELECT id FROM checkpoints WHERE id=? AND project_id=?',
      tasks[0].checkpointId,
      project,
    ),
  );
  assert.ok(
    store.get(
      "SELECT id FROM messages WHERE project_id=? AND role='assistant' AND content=?",
      project,
      tasks[0].result,
    ),
  );
  check('SQLite run, result, review and conversation agree');
  assert.equal(
    (await request(`world/task/${tasks[0].id}/review`, { projectId: project })).status,
    400,
  );
  check('Duplicate review denied');
  if (!native) assert.equal(providerCalls, 1);
  assert.deepEqual(errors, []);
  check('No browser console or page errors');
  await writeFile(
    `docs/phase-4-${native ? 'native' : 'fixture'}-playwright.json`,
    JSON.stringify(
      {
        observedAt: new Date().toISOString(),
        provider: native ? 'Native LM Studio Gemma' : 'Controlled HTTP/SSE fixture',
        checks,
        errors,
        task: tasks[0],
        renderState: before,
        resourceMeasurement: measured,
      },
      null,
      2,
    ),
  );
} finally {
  await browser?.close();
  await app.close();
  globalThis.fetch = original;
  const resolved = path.resolve(directory);
  if (
    path.dirname(resolved) === path.resolve(tmpdir()) &&
    path.basename(resolved).startsWith('island-task-')
  )
    await rm(resolved, { recursive: true, force: true });
}
