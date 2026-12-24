import { chromium } from 'playwright';
import { createApp } from '../server/app.ts';
import { mkdtemp, readFile, writeFile, mkdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
const directory = await mkdtemp(path.join(tmpdir(), 'island-attachment-')),
  port = 4329,
  base = `http://127.0.0.1:${port}`,
  original = globalThis.fetch;
const fixture = path.join(directory, 'fixture');
await mkdir(path.join(fixture, 'folder', 'nested'), { recursive: true });
await mkdir(path.join(fixture, 'empty'));
const textFile = path.join(fixture, 'sample.txt'),
  folder = path.join(fixture, 'folder');
await writeFile(textFile, 'ISLAND FILE PREVIEW');
await writeFile(path.join(folder, 'nested', 'note.md'), 'ISLAND NESTED PREVIEW');
await writeFile(path.join(fixture, 'bad.bin'), Buffer.from([0, 1, 2]));
await writeFile(path.join(fixture, 'oversized.txt'), 'x'.repeat(40000));
const { app, token, store } = createApp({ directory, port });
let calls = 0,
  providerPrompt = '';
globalThis.fetch = async (url, init) => {
  if (!String(url).startsWith('http://localhost:1235/')) return original(url, init);
  if (String(url).endsWith('/api/v0/models'))
    return Response.json({ data: [{ id: 'attachment-fixture', state: 'loaded' }] });
  if (String(url).endsWith('/v1/models'))
    return Response.json({ data: [{ id: 'attachment-fixture' }] });
  calls++;
  providerPrompt = JSON.parse(init.body).messages.at(-1).content;
  return new Response(
    'data: {"choices":[{"delta":{"content":"Reviewed attachment received"}}]}\n\ndata: [DONE]\n\n',
  );
};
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
    await (await request('projects', { name: 'Native input fixture', root: fixture })).json()
  ).id;
  browser = await chromium.launch({
    channel: 'chrome',
    headless: true,
    args: ['--enable-unsafe-swiftshader'],
  });
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  await page.addInitScript((id) => localStorage.setItem('selectedProject', id), project);
  await page.goto(base);
  await page.getByRole('button', { name: 'Browse files (Windows)' }).waitFor();
  const preview = page.getByRole('dialog', { name: 'Preview attachments before sending' });
  async function choose(button, files) {
    const [chooser] = await Promise.all([
      page.waitForEvent('filechooser'),
      page.getByRole('button', { name: button, exact: true }).click(),
    ]);
    await chooser.setFiles(files);
  }
  await choose('Browse files (Windows)', [
    textFile,
    path.join(fixture, 'bad.bin'),
    path.join(fixture, 'oversized.txt'),
  ]);
  await preview.getByText('ISLAND FILE PREVIEW', { exact: true }).waitFor();
  await preview.getByText(/Omissions and limits/).click();
  await preview.getByText(/bad.bin: unsupported file type/).waitFor();
  await preview.getByText(/oversized.txt: oversized/).waitFor();
  check('File chooser preview and validation for unsupported/oversized files');
  await preview.getByRole('button', { name: 'Use these files' }).click();
  await page.getByText(/reviewed, not sent/).waitFor();
  assert.equal(store.get('SELECT COUNT(*) AS n FROM attachment_batches').n, 0);
  assert.equal(calls, 0);
  check('Confirming preview performs no upload or inference');
  await page.getByRole('button', { name: 'Remove all attachments' }).click();
  await page.getByRole('button', { name: 'Remove all attachments' }).waitFor({ state: 'hidden' });
  check('Reviewed draft removal');
  await choose('Browse folder (Windows)', folder);
  await preview.getByText('ISLAND NESTED PREVIEW', { exact: true }).waitFor();
  await preview.getByRole('button', { name: /^folder\/nested\/note.md/ }).waitFor();
  await preview.getByText(/1 folder selection/).waitFor();
  await page.screenshot({ path: 'docs/production-folder-preview.png' });
  await preview.getByRole('button', { name: 'Cancel' }).click();
  check('Folder picker preserves real relative path');
  const cdp = await page.context().newCDPSession(page),
    composer = page.locator('.composer-wrap');
  async function drag(file) {
    const box = await composer.boundingBox();
    const data = { items: [], files: [file], dragOperationsMask: 1 };
    for (const type of ['dragEnter', 'dragOver', 'drop'])
      await cdp.send('Input.dispatchDragEvent', {
        type,
        x: box.x + box.width / 2,
        y: box.y + box.height / 2,
        data,
      });
  }
  await drag(textFile);
  await preview.getByText('ISLAND FILE PREVIEW', { exact: true }).waitFor();
  await preview.getByRole('button', { name: 'Cancel' }).click();
  check('Chromium native-path file drag reaches shared preview');
  await drag(folder);
  await preview.getByText('ISLAND NESTED PREVIEW', { exact: true }).waitFor();
  await preview.getByRole('button', { name: /^folder\/nested\/note.md/ }).waitFor();
  await preview.getByText(/1 folder selection/).waitFor();
  await page.screenshot({ path: 'docs/production-folder-drop.png' });
  await preview.getByRole('button', { name: 'Use these files' }).click();
  assert.equal(calls, 0);
  assert.equal(store.get('SELECT COUNT(*) AS n FROM attachment_batches').n, 0);
  check('Chromium directory drag preserves relative paths and stays local');
  const select = page
    .locator('select')
    .filter({ has: page.locator('option', { hasText: 'attachment-fixture' }) })
    .first();
  await select.selectOption('attachment-fixture');
  await page.locator('.composer-wrap textarea').fill('Read the attached fixture');
  await page.getByRole('button', { name: 'Send message' }).click();
  await page.getByText('Reviewed attachment received', { exact: true }).waitFor({ timeout: 20000 });
  assert.equal(calls, 1);
  assert.match(providerPrompt, /ISLAND NESTED PREVIEW/);
  assert.equal(store.get('SELECT COUNT(*) AS n FROM attachment_batches').n, 1);
  check('Explicit Send alone stages and sends reviewed content');
  assert.deepEqual(errors, []);
  check('No browser console or page errors');
  await writeFile(
    'docs/production-input-playwright.json',
    JSON.stringify(
      {
        observedAt: new Date().toISOString(),
        checks,
        errors,
        dropMethod:
          'Chrome DevTools Input.dispatchDragEvent with native filesystem paths, not physical Explorer mouse drag',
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
    path.basename(resolved).startsWith('island-attachment-')
  )
    await rm(resolved, { recursive: true, force: true });
}
