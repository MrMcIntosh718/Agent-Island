import { chromium } from 'playwright';
import { createApp } from '../server/app.ts';
import { mkdtemp, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
const port = 4328,
  base = `http://127.0.0.1:${port}`,
  directory = await mkdtemp(path.join(tmpdir(), 'island-polish-'));
const original = globalThis.fetch,
  model = 'fixture-polish-model';
let calls = 0,
  active = 0,
  maxActive = 0;
globalThis.fetch = async (url, init) => {
  if (!String(url).startsWith('http://localhost:1235/')) return original(url, init);
  if (String(url).endsWith('/api/v0/models'))
    return Response.json({ data: [{ id: model, state: 'loaded', loaded_context_length: 16384 }] });
  if (String(url).endsWith('/v1/models')) return Response.json({ data: [{ id: model }] });
  assert.ok(String(url).endsWith('/v1/chat/completions'));
  calls++;
  active++;
  maxActive = Math.max(active, maxActive);
  const prompt = JSON.parse(init.body).messages.at(-1).content,
    text = 'Result: ' + prompt;
  const encoder = new TextEncoder();
  return new Response(
    new ReadableStream({
      start(c) {
        c.enqueue(
          encoder.encode(
            `data: ${JSON.stringify({ choices: [{ delta: { content: text } }] })}\n\n`,
          ),
        );
        setTimeout(() => {
          active--;
          c.enqueue(encoder.encode('data: [DONE]\n\n'));
          c.close();
        }, 3500);
      },
    }),
  );
};
let runtime, browser, project;
const checks = [],
  errors = [];
const check = (name) => {
  checks.push(name);
  console.log(name);
};
async function start() {
  runtime = createApp({ directory, port });
  runtime.app.get('/*', async (req, reply) => {
    const file = req.url === '/' ? 'index.html' : req.url.slice(1),
      ext = path.extname(file);
    return reply
      .type(
        { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' }[ext] ??
          'application/octet-stream',
      )
      .send(await readFile(path.join('dist', file)));
  });
  await runtime.app.listen({ host: '127.0.0.1', port });
}
const request = (url, body) =>
  original(base + '/api/' + url, {
    method: body ? 'POST' : 'GET',
    headers: { Authorization: `Bearer ${runtime.token}`, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
const prefs = async () => await (await request('world/preferences?project=' + project)).json();
try {
  await start();
  project = (
    await (await request('projects', { name: 'Island Phase 5 acceptance', root: directory })).json()
  ).id;
  const sibling = (
    await (await request('projects', { name: 'Other project', root: directory })).json()
  ).id;
  browser = await chromium.launch({
    channel: 'chrome',
    headless: true,
    args: ['--enable-unsafe-swiftshader'],
  });
  const page = await browser.newPage({
    viewport: { width: 1600, height: 1050 },
    deviceScaleFactor: 1,
  });
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  await page.addInitScript((id) => {
    if (location.origin === 'http://127.0.0.1:4328') localStorage.setItem('selectedProject', id);
  }, project);
  await page.goto(base);
  await page.getByRole('button', { name: 'World', exact: true }).click();
  const canvas = page.getByLabel('Island scene, click an agent to chat').locator('canvas');
  await canvas.waitFor();
  await page.waitForFunction(() => window.__agentIslandState?.draws > 0);
  const local = page.getByLabel('Agent roster').getByRole('button', { name: /Local assistant/ });
  await local.getByText('IDLE', { exact: true }).waitFor();
  await page.waitForFunction(
    () => window.__agentIslandState.agents.filter((a) => a.visible).length === 2,
  );
  check('Two actual integration identities rendered; Goose remains locked');
  const state = () => page.evaluate(() => window.__agentIslandState);
  const clickWorld = async (point, kind = 'click') => {
    const box = await canvas.boundingBox();
    await canvas[kind]({
      position: { x: box.width * point.screenX, y: box.height * point.screenY },
    });
  };
  await clickWorld((await state()).agents.find((a) => a.id === 'goose'));
  const chat = page.getByRole('region', { name: 'Agent chat' });
  await chat.getByText(/Execution locked/).waitFor();
  check('Locked sprite opens real availability panel');
  await chat.getByRole('button', { name: 'Close agent chat' }).click();
  const idleStart = (await state()).assistant;
  await page.waitForFunction(
    (p) =>
      Math.hypot(
        window.__agentIslandState.assistant.x - p.x,
        window.__agentIslandState.assistant.z - p.z,
      ) > 0.25,
    idleStart,
    { timeout: 18000 },
  );
  assert.equal(calls, 0);
  check('Idle routine moves without inference');
  await clickWorld((await state()).building, 'dblclick');
  await page.waitForFunction(
    () => window.__agentIslandState.interior && !window.__agentIslandState.cameraTransition,
  );
  check('Double-click Black House reveals cutaway');
  await page.screenshot({ path: 'docs/phase-5-interior.png' });
  const desk = (await state()).workstations.find((a) => a.id === 'local-assistant');
  await clickWorld(desk);
  await chat.getByLabel('Loaded model').waitFor();
  check('Occupied workstation opens the shared chat');
  await chat.getByRole('button', { name: 'Close agent chat' }).click();
  await page.getByRole('button', { name: 'Reset camera' }).click();
  await page.waitForFunction(
    () => !window.__agentIslandState.interior && window.__agentIslandState.camera.zoom === 1,
  );
  const box = await canvas.boundingBox();
  await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.5);
  await page.mouse.wheel(0, -1200);
  await page.waitForFunction(
    () => window.__agentIslandState.interior && !window.__agentIslandState.cameraTransition,
  );
  check('Wheel zoom triggers cutaway');
  await page.getByRole('button', { name: 'Exit Black House' }).click();
  await page.getByText('World settings', { exact: true }).click();
  const settings = page.getByLabel('Island settings');
  assert.equal(await settings.getByLabel('Control mode').inputValue(), 'manual');
  await settings.getByLabel('Graphics quality').selectOption('economy');
  await page.waitForFunction(
    () =>
      window.__agentIslandState.quality === 'economy' &&
      !window.__agentIslandState.shadows &&
      window.__agentIslandState.maxFps === 30,
  );
  await page.waitForTimeout(1000);
  const economyStart = await state(),
    economyTime = performance.now();
  await page.waitForTimeout(2200);
  const economy = await state(),
    economyFps =
      ((economy.frames - economyStart.frames) * 1000) / (performance.now() - economyTime);
  assert.ok(economyFps >= 24 && economyFps <= 33, `Economy measured ${economyFps} FPS`);
  await page.screenshot({ path: 'docs/phase-5-economy.png' });
  await settings.getByLabel('Graphics quality').selectOption('quality');
  await page.waitForFunction(
    () =>
      window.__agentIslandState.quality === 'quality' &&
      window.__agentIslandState.shadows &&
      window.__agentIslandState.pixelRatio > 1,
  );
  await page.waitForTimeout(1000);
  const qualityStart = await state(),
    qualityTime = performance.now();
  await page.waitForTimeout(2200);
  const quality = await state(),
    qualityFps =
      ((quality.frames - qualityStart.frames) * 1000) / (performance.now() - qualityTime);
  assert.ok(qualityFps >= 57 && qualityFps <= 65, `Quality measured ${qualityFps} FPS`);
  assert.ok(quality.rendererName.includes('Radeon'), `Observed GPU ${quality.rendererName}`);
  assert.ok(quality.draws <= 60, `Quality pass exceeded 60 draw calls: ${quality.draws}`);
  assert.ok(quality.pixelRatio > economy.pixelRatio);
  check('Graphics presets change pixel ratio, shadows and measured FPS on Radeon GPU');
  await settings.getByLabel('Harbor district').uncheck();
  await page.waitForFunction(
    (before) =>
      !window.__agentIslandState.harbor &&
      window.__agentIslandState.draws < before.draws &&
      window.__agentIslandState.gpuResources.geometries < before.gpuResources.geometries,
    quality,
  );
  assert.ok((await state()).draws < quality.draws);
  await settings.getByLabel('Harbor district').check();
  await page.waitForFunction(() => window.__agentIslandState.harbor);
  check('Harbor district unloads and reloads without breaking world');
  await settings.getByLabel('Reduced motion').check();
  await page.waitForFunction(() => window.__agentIslandState.assistantActivity === 'idle');
  check('Reduced motion suppresses cosmetic roaming');
  await settings.getByLabel('Day and night cycle').check();
  await page.waitForFunction(
    () => window.__agentIslandState.dayCycle && window.__agentIslandState.daylight < 2.95,
  );
  await settings.getByLabel('Day and night cycle').uncheck();
  await page.waitForFunction(
    () => !window.__agentIslandState.dayCycle && window.__agentIslandState.daylight === 3,
  );
  await settings.getByRole('button', { name: 'Play ocean ambience' }).click();
  await settings.getByRole('button', { name: 'Mute ocean ambience' }).waitFor();
  await settings.getByRole('button', { name: 'Mute ocean ambience' }).click();
  assert.equal(calls, 0);
  check('Day/night and user-controlled synthetic ocean ambience work without inference');
  await settings.getByLabel('Control mode').selectOption('approve');
  while ((await prefs()).mode !== 'approve') await page.waitForTimeout(100);
  await local.click();
  await chat.getByLabel('Loaded model').selectOption(model);
  const assign = async (text) => {
    await chat.getByLabel('Task objective').fill(text);
    await chat.getByRole('button', { name: 'Assign task' }).click();
    const task = page.getByRole('article', { name: `Task ${text}` });
    await task.waitFor();
    return task;
  };
  const denied = await assign('Denied test');
  await denied.getByText('0%', { exact: true }).waitFor();
  assert.equal(calls, 0);
  await denied.getByRole('button', { name: 'Deny task' }).click();
  await denied.getByText('BLOCKED', { exact: true }).waitFor();
  assert.equal(calls, 0);
  check('Approve mode waits and denial executes nothing');
  const approved = await assign('Approved test');
  await approved.getByText('WAITING FOR APPROVAL', { exact: true }).waitFor();
  const taskId = (await (await request('world/tasks?project=' + project)).json()).tasks[0].id;
  assert.equal(
    (await request(`world/task/${taskId}/decision`, { projectId: sibling, decision: 'approve' }))
      .status,
    400,
  );
  await approved.getByRole('button', { name: 'Approve task' }).click();
  await approved.getByText('75%', { exact: true }).waitFor({ timeout: 20000 });
  assert.equal(calls, 1);
  await approved.getByRole('button', { name: 'Accept verified result' }).click();
  await approved.getByText('100%', { exact: true }).waitFor();
  assert.equal(
    (await request(`world/task/${taskId}/decision`, { projectId: project, decision: 'approve' }))
      .status,
    400,
  );
  check('Approval scoped, single-use, and result reviewed');
  await settings.getByLabel('Control mode').selectOption('autonomous');
  while ((await prefs()).mode !== 'autonomous') await page.waitForTimeout(100);
  const first = await assign('Autonomous one');
  const second = await assign('Autonomous two');
  await first.getByText('75%', { exact: true }).waitFor({ timeout: 20000 });
  await second.getByText('75%', { exact: true }).waitFor({ timeout: 20000 });
  assert.equal(maxActive, 1);
  assert.equal(calls, 3);
  check('Autonomous mode queues explicitly assigned tasks serially only');
  await settings.getByLabel('Control mode').selectOption('manual');
  while ((await prefs()).mode !== 'manual') await page.waitForTimeout(100);
  const manual = await assign('Manual one');
  assert.equal(
    (
      await request('world/task', {
        projectId: project,
        agentId: 'local-assistant',
        model,
        text: 'Manual blocked extra',
      })
    ).status,
    400,
  );
  await manual.getByText('75%', { exact: true }).waitFor({ timeout: 20000 });
  check('Manual mode permits one execution at a time');
  await settings.getByLabel('Control mode').selectOption('approve');
  await settings.getByLabel('Graphics quality').selectOption('economy');
  await settings.getByLabel('Harbor district').uncheck();
  await page.getByRole('button', { name: 'Enter Black House' }).click();
  await page.waitForFunction(
    () => window.__agentIslandState.interior && !window.__agentIslandState.cameraTransition,
  );
  await page.waitForTimeout(750);
  const saved = await prefs();
  assert.equal(saved.mode, 'approve');
  assert.equal(saved.quality, 'economy');
  assert.equal(saved.harbor, false);
  assert.ok(saved.camera.zoom > 1.8);
  await page.screenshot({ path: 'docs/phase-5-persisted.png' });
  await page.goto('about:blank');
  await runtime.app.close();
  runtime = null;
  await start();
  await page.goto(base);
  await page.getByRole('button', { name: 'World', exact: true }).click();
  await page.waitForFunction(
    () =>
      window.__agentIslandState?.interior &&
      window.__agentIslandState.quality === 'economy' &&
      !window.__agentIslandState.harbor,
  );
  await page.getByText('World settings', { exact: true }).click();
  assert.equal(await page.getByLabel('Control mode').inputValue(), 'approve');
  await page
    .getByRole('article', { name: 'Task Approved test' })
    .getByText('100%', { exact: true })
    .waitFor();
  assert.equal((await prefs()).reducedMotion, true);
  assert.equal(calls, 4);
  check(
    'SQLite restart restores modes, quality, camera, district and reviewed task history without inference',
  );
  await page.getByText('Register model-backed assistant', { exact: true }).click();
  await page.getByLabel('New agent name').fill('Research fixture');
  await page.getByLabel('New agent model').selectOption(model);
  await page.getByRole('button', { name: 'Register assistant' }).click();
  const registered = page
    .getByLabel('Agent roster')
    .getByRole('button', { name: /Research fixture/ });
  await registered.getByText('South cottage · Research').waitFor();
  const info = (await (await request('world/agents?project=' + project)).json()).agents.find(
    (agent) => agent.name === 'Research fixture',
  );
  assert.ok(info.id);
  await page.waitForFunction(
    (id) => window.__agentIslandState.agents.some((a) => a.id === id && a.visible),
    info.id,
  );
  const providerCallsBeforeBuild = calls;
  await page.waitForFunction(
    (id) => window.__agentIslandState.construction.some((site) => site.agentId === id && site.phase !== 'complete'),
    info.id,
    { timeout: 5000 },
  );
  const claimedSite = (await state()).construction.find((site) => site.agentId === info.id);
  assert.ok(claimedSite?.plotId, 'New profile should claim an empty JSON map plot');
  await page.waitForFunction(
    (id) => window.__agentIslandState.construction.some((site) => site.agentId === id && site.phase === 'complete'),
    info.id,
    { timeout: 6000 },
  );
  assert.equal(calls, providerCallsBeforeBuild, 'Scripted construction must not call a model');
  const constructionState = await state();
  assert.ok(constructionState.draws <= 60, `World draw budget exceeded: ${constructionState.draws}`);
  const heapSession = await page.context().newCDPSession(page);
  const heap = await heapSession.send('Runtime.getHeapUsage');
  assert.ok(heap.usedSize <= 1024 * 1024 * 1024, `World heap exceeded 1 GB: ${heap.usedSize}`);
  await heapSession.detach();
  check('New roster entry claims ' + claimedSite.plotId + ' and completes scripted construction with zero provider calls, ' + constructionState.draws + ' draws, and ' + Math.round(heap.usedSize / 1048576) + ' MB JS heap');
  check(
    'Registered model-backed profile occupies its vacant home and office',
  );
  assert.equal(
    (await request('world/agents/register', { projectId: project, name: 'Extra fixture', model }))
      .status,
    400,
  );
  assert.equal(
    (
      await request('world/chat', {
        projectId: sibling,
        agentId: info.id,
        model,
        text: 'cross project',
      })
    ).status,
    400,
  );
  assert.equal(
    (
      await request('world/task', {
        projectId: project,
        agentId: info.id,
        model: 'wrong-model',
        text: 'bad',
      })
    ).status,
    400,
  );
  check('Office capacity and profile/project/model boundaries enforced');
  await registered.click();
  await chat.getByLabel('Loaded model').selectOption(model);
  const profileTask = await assign('Research profile task');
  await profileTask.getByRole('button', { name: 'Approve task' }).click();
  await profileTask.getByText('75%', { exact: true }).waitFor({ timeout: 20000 });
  await profileTask.getByRole('button', { name: 'Accept verified result' }).click();
  await profileTask.getByText('100%', { exact: true }).waitFor();
  assert.equal(
    (await (await request('world/tasks?project=' + project)).json()).tasks[0].agentId,
    info.id,
  );
  assert.ok(
    (await (await request('projects/' + project)).json()).messages.some(
      (m) => m.agentId === info.id && m.role === 'assistant',
    ),
  );
  check('Registered profile executes a real queued fixture task with attributed history');
  await page.screenshot({ path: 'docs/phase-5-registered-agent.png' });
  await page.goto('about:blank');
  await runtime.app.close();
  runtime = null;
  await start();
  await page.goto(base);
  await page.getByRole('button', { name: 'World', exact: true }).click();
  await page
    .getByRole('button', { name: /Research fixture/ })
    .getByText('South cottage · Research')
    .waitFor();
  await page
    .getByRole('article', { name: 'Task Research profile task' })
    .getByText('100%', { exact: true })
    .waitFor();
  assert.equal(calls, 5);
  check('Registered identity and assignment survive SQLite restart');
  assert.deepEqual(errors, []);
  check('No browser console or page errors');
  await writeFile(
    'docs/phase-5-playwright.json',
    JSON.stringify(
      {
        observedAt: new Date().toISOString(),
        checks,
        errors,
        provider: 'Controlled LM Studio fixture; real Fastify and SQLite restart',
        quality: {
          economy: {
            fps: economyFps,
            pixelRatio: economy.pixelRatio,
            shadows: economy.shadows,
            maxFps: economy.maxFps,
            renderer: economy.rendererName,
          },
          quality: {
            fps: qualityFps,
            pixelRatio: quality.pixelRatio,
            shadows: quality.shadows,
            maxFps: quality.maxFps,
          },
        },
        saved,
      },
      null,
      2,
    ),
  );
} finally {
  await browser?.close();
  if (runtime) await runtime.app.close();
  globalThis.fetch = original;
  const resolved = path.resolve(directory);
  if (
    path.dirname(resolved) === path.resolve(tmpdir()) &&
    path.basename(resolved).startsWith('island-polish-')
  )
    await rm(resolved, { recursive: true, force: true });
}
