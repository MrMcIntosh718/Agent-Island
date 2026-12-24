import { chromium } from 'playwright';
import { createApp } from '../server/app.ts';
import { mkdtemp, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
const port = 4324,
  base = `http://127.0.0.1:${port}`,
  directory = await mkdtemp(path.join(tmpdir(), 'island-browser-'));
const original = globalThis.fetch;
let online = false,
  requests = 0;
globalThis.fetch = async (url, init) => {
  if (!String(url).startsWith('http://localhost:1235/')) return original(url, init);
  if (!online) throw new Error('Fixture provider offline');
  if (String(url).endsWith('/api/v0/models'))
    return Response.json({
      data: [{ id: 'fixture-loaded-model', state: 'loaded', loaded_context_length: 16384 }],
    });
  if (String(url).endsWith('/v1/models'))
    return Response.json({ data: [{ id: 'fixture-loaded-model' }] });
  if (String(url).endsWith('/v1/chat/completions')) {
    requests++;
    const body = JSON.parse(init.body);
    assert.equal(body.model, 'fixture-loaded-model');
    const encode = new TextEncoder();
    const chunk = (text) =>
      encode.encode(`data: ${JSON.stringify({ choices: [{ delta: { content: text } }] })}\n\n`);
    return new Response(
      new ReadableStream({
        start(c) {
          c.enqueue(chunk('Fixture streaming '));
          setTimeout(() => {
            c.enqueue(chunk('reply.'));
            c.enqueue(encode.encode('data: [DONE]\n\n'));
            c.close();
          }, 8500);
        },
      }),
    );
  }
  throw Error('Unexpected provider URL');
};
const { app, token, store } = createApp({ directory, port });
app.get('/*', async (req, reply) => {
  const file = req.url === '/' ? 'index.html' : req.url.slice(1);
  const ext = path.extname(file);
  return reply
    .type(
      { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' }[ext] ??
        'application/octet-stream',
    )
    .send(await readFile(path.join('dist', file)));
});
let browser;
const checks = [];
const check = (name) => {
  checks.push(name);
  console.log(name);
};
try {
  await app.listen({ host: '127.0.0.1', port });
  const request = (url, body) =>
    original(base + '/api/' + url, {
      method: body ? 'POST' : 'GET',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
    });
  const project = (
    await (await request('projects', { name: 'Island browser fixture', root: directory })).json()
  ).id;
  assert.equal((await original(base + '/api/world/agents')).status, 401);
  check('Roster authentication');
  assert.equal(
    (
      await request('world/chat', {
        projectId: project,
        agentId: 'goose',
        model: 'fixture-loaded-model',
        text: 'test',
      })
    ).status,
    400,
  );
  check('Goose chat denied');
  browser = await chromium.launch({
    channel: 'chrome',
    headless: true,
    args: ['--enable-unsafe-swiftshader'],
  });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } }),
    errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  await page.addInitScript((id) => localStorage.setItem('selectedProject', id), project);
  await page.goto(base);
  await page.getByRole('button', { name: 'World', exact: true }).click();
  const roster = page.getByLabel('Agent roster'),
    local = roster.getByRole('button', { name: /Local assistant/ });
  await local.getByText('OFFLINE').waitFor();
  check('Offline roster observed');
  await local.click();
  const chat = page.getByRole('region', { name: 'Agent chat' });
  assert.equal(await chat.getByRole('button', { name: 'Send to agent' }).isDisabled(), true);
  check('Offline send disabled');
  await roster.getByRole('button', { name: /Goose/ }).click();
  await chat.getByText(/Execution locked|Goose executable unavailable/).waitFor();
  check('Goose roster gate visible');
  online = true;
  await local.getByText('IDLE', { exact: true }).waitFor({ timeout: 15000 });
  check('Five second polling observes recovery');
  await chat.getByRole('button', { name: 'Close agent chat' }).click();
  const canvas = page.getByLabel('Island scene, click to focus and move').locator('canvas');
  const bounds = await canvas.boundingBox();
  const position = await page.evaluate(() => window.__agentIslandState.assistant);
  await canvas.click({
    position: { x: bounds.width * position.screenX, y: bounds.height * position.screenY },
  });
  await chat.waitFor();
  check('Click assistant character opens chat');
  await chat.getByLabel('Loaded model').selectOption('fixture-loaded-model');
  await chat.getByLabel('Message agent').fill('Island test message');
  await chat.getByRole('button', { name: 'Send to agent' }).click();
  await chat.getByText('Fixture streaming', { exact: false }).waitFor({ timeout: 15000 });
  await chat.getByText('Local assistant · Streaming…').waitFor();
  check('World streaming through actual backend queue');
  await local.getByText('WORKING', { exact: true }).waitFor({ timeout: 15000 });
  check('Working status from active run');
  await page.screenshot({ path: 'docs/phase-3-streaming.png' });
  await chat.getByText('Fixture streaming reply.', { exact: true }).waitFor({ timeout: 20000 });
  await local.getByText('COMPLETED', { exact: true }).waitFor({ timeout: 15000 });
  check('Completed status and final response');
  await page.getByRole('button', { name: 'Conversation', exact: false }).first().click();
  await page.getByText('Island test message', { exact: true }).waitFor();
  await page.getByText('Fixture streaming reply.', { exact: true }).waitFor();
  check('Shared Command Center conversation history');
  await request('chat', {
    projectId: project,
    model: 'fixture-loaded-model',
    text: 'Command Center message',
  });
  await page.getByRole('button', { name: 'World', exact: true }).click();
  await local.click();
  await chat.getByText('Command Center message', { exact: true }).waitFor();
  check('Command Center messages appear in Island');
  await chat
    .getByText('Fixture streaming reply.', { exact: true })
    .last()
    .waitFor({ timeout: 20000 });
  await page.screenshot({ path: 'docs/phase-3-chat.png' });
  assert.equal(requests, 2);
  assert.deepEqual(errors, []);
  check('No uncaught browser errors');
  await writeFile(
    'docs/phase-2-3-playwright.json',
    JSON.stringify(
      {
        observedAt: new Date().toISOString(),
        provider:
          'Controlled LM Studio HTTP/SSE fixture; actual app server and SQLite, no native inference',
        checks,
        errors,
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
    path.basename(resolved).startsWith('island-browser-')
  )
    await rm(resolved, { recursive: true, force: true });
}
