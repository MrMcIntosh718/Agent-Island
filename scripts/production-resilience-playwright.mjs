import { chromium } from 'playwright';
import { createApp } from '../server/app.ts';
import { mkdtemp, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
const directory = await mkdtemp(path.join(tmpdir(), 'island-resilience-')),
  port = 4330,
  base = `http://127.0.0.1:${port}`,
  original = globalThis.fetch,
  headed = process.argv.includes('--headed') || process.argv.includes('--minimized'),
  realBackground = process.argv.includes('--real-background');
let runtime,
  browser,
  providerCalls = 0;
globalThis.fetch = async (url, init) => {
  if (!String(url).startsWith('http://localhost:1235/')) return original(url, init);
  if (String(url).endsWith('/api/v0/models'))
    return Response.json({ data: [{ id: 'resilience-fixture', state: 'loaded' }] });
  if (String(url).endsWith('/v1/models'))
    return Response.json({ data: [{ id: 'resilience-fixture' }] });
  providerCalls++;
  throw new Error('Unexpected inference call');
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
const checks = [],
  errors = [],
  expectedErrors = [];
const check = (name) => {
  checks.push(name);
  console.log(name);
};
try {
  await start();
  const project = (
    await (await request('projects', { name: 'World resilience fixture', root: directory })).json()
  ).id;
  browser = await chromium.launch({
    channel: 'chrome',
    headless: !headed,
    args: ['--enable-unsafe-swiftshader'],
    ...(realBackground
      ? {
          ignoreDefaultArgs: [
            '--disable-background-timer-throttling',
            '--disable-backgrounding-occluded-windows',
            '--disable-renderer-backgrounding',
          ],
        }
      : {}),
  });
  const context = await browser.newContext({ viewport: { width: 1440, height: 950 } }),
    page = await context.newPage();
  let intentionallyOffline = false;
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') {
      if (
        intentionallyOffline &&
        /ERR_CONNECTION_REFUSED|ERR_EMPTY_RESPONSE|net::ERR_FAILED|401/.test(m.text())
      )
        expectedErrors.push(m.text());
      else errors.push(m.text());
    }
  });
  await context.addInitScript((id) => {
    if (location.origin === 'http://127.0.0.1:4330') localStorage.setItem('selectedProject', id);
  }, project);
  await page.goto(base);
  await page.getByRole('button', { name: 'World', exact: true }).click();
  const local = page.getByLabel('Agent roster').getByRole('button', { name: /Local assistant/ });
  await local.getByText('IDLE', { exact: true }).waitFor();
  await page.waitForFunction(() => window.__agentIslandState?.draws > 0);
  const second = await context.newPage();
  await second.goto('about:blank');
  if (realBackground) {
    const primaryCDP = await context.newCDPSession(page);
    await primaryCDP.send('Emulation.setFocusEmulationEnabled', { enabled: false });
    const otherCDP = await context.newCDPSession(second);
    await otherCDP.send('Emulation.setFocusEmulationEnabled', { enabled: false });
  }
  await second.bringToFront();
  const minimized = process.argv.includes('--minimized');
  const cdp = minimized ? await context.newCDPSession(page) : null;
  const windowId = cdp ? (await cdp.send('Browser.getWindowForTarget')).windowId : null;
  if (cdp)
    await cdp.send('Browser.setWindowBounds', { windowId, bounds: { windowState: 'minimized' } });
  let backgroundVerified = false;
  try {
    const deadline = Date.now() + 6000;
    while (!(await page.evaluate(() => document.hidden)) && Date.now() < deadline)
      await new Promise((resolve) => setTimeout(resolve, 200));
    assert.equal(
      await page.evaluate(() => document.hidden),
      true,
      'Document did not enter hidden state',
    );
    const first = await page.evaluate(() => window.__agentIslandState.frames);
    await new Promise((r) => setTimeout(r, 1600));
    const after = await page.evaluate(() => window.__agentIslandState.frames);
    assert.ok(after - first <= 1, `Hidden rendered ${after - first} frames`);
    backgroundVerified = true;
    check('Actual background tab stops world rendering');
  } catch (e) {
    console.log('Background attempt:', String(e));
  }
  if (cdp)
    await cdp.send('Browser.setWindowBounds', { windowId, bounds: { windowState: 'normal' } });
  await second.close();
  await page.bringToFront();
  await page.waitForFunction(() => !document.hidden);
  const frames = await page.evaluate(() => window.__agentIslandState.frames);
  await page.waitForFunction((n) => window.__agentIslandState.frames > n + 5, frames);
  check('World rendering continues after foreground return');
  await local.click();
  const chat = page.getByRole('region', { name: 'Agent chat' });
  await chat.getByLabel('Loaded model').selectOption('resilience-fixture');
  await chat.getByLabel('Message agent').fill('Keep unsent across interruption');
  intentionallyOffline = true;
  await runtime.app.close();
  runtime = null;
  await local.getByText('OFFLINE', { exact: true }).waitFor({ timeout: 20000 });
  assert.ok(await chat.getByRole('button', { name: 'Send to agent' }).isDisabled());
  assert.equal(
    await chat.getByLabel('Message agent').inputValue(),
    'Keep unsent across interruption',
  );
  assert.equal(providerCalls, 0);
  check('Actual backend interruption marks roster offline, preserves draft, and disables send');
  await page.screenshot({ path: 'docs/production-backend-offline.png' });
  await start();
  await local.getByText('IDLE', { exact: true }).waitFor({ timeout: 20000 });
  await page.waitForFunction(
    () => !document.querySelector('[aria-label="Agent roster"] [role="alert"]'),
  );
  intentionallyOffline = false;
  assert.equal(
    await chat.getByLabel('Message agent').inputValue(),
    'Keep unsent across interruption',
  );
  assert.equal(providerCalls, 0);
  check('Same browser tab reconnects to restarted server and refreshes session without inference');
  const failing = await context.newPage(),
    failureErrors = [];
  failing.on('pageerror', (e) => errors.push(e.message));
  failing.on('console', (m) => {
    if (m.type() === 'error') failureErrors.push(m.text());
  });
  await failing.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, ...args) {
      return type === 'webgl' || type === 'webgl2' ? null : original.call(this, type, ...args);
    };
  });
  await failing.goto(base);
  await failing.getByRole('button', { name: 'World', exact: true }).click();
  await failing.getByRole('alert').filter({ hasText: 'WebGL 2 is unavailable' }).waitFor();
  await failing.getByRole('button', { name: 'Conversation', exact: false }).first().click();
  await failing.getByRole('button', { name: 'Browse files (Windows)' }).waitFor();
  check('Deliberate WebGL failure leaves core Command Center available');
  assert.ok(
    failureErrors.every((e) => /WebGLRenderer|WebGL context/.test(e)),
    JSON.stringify(failureErrors),
  );
  assert.deepEqual(errors, []);
  assert.equal(providerCalls, 0);
  await writeFile(
    'docs/production-resilience-playwright.json',
    JSON.stringify(
      {
        observedAt: new Date().toISOString(),
        headed,
        minimized,
        realBackground,
        backgroundVerified,
        checks,
        unexpectedErrors: errors,
        expectedOfflineConsole: expectedErrors,
        expectedGraphicsConsole: failureErrors,
      },
      null,
      2,
    ),
  );
  if (!backgroundVerified)
    throw Error(
      'Browser could not produce a background visibility state; retry with headed browser',
    );
} finally {
  await browser?.close();
  if (runtime) await runtime.app.close();
  globalThis.fetch = original;
  const resolved = path.resolve(directory);
  if (
    path.dirname(resolved) === path.resolve(tmpdir()) &&
    path.basename(resolved).startsWith('island-resilience-')
  )
    await rm(resolved, { recursive: true, force: true });
}
