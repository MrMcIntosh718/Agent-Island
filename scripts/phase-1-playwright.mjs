import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { writeFile, mkdtemp, rm } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import path from 'node:path';
const base = 'http://127.0.0.1:4323';
const directory = await mkdtemp(path.join(tmpdir(), 'island-phase1-'));
const child = spawn(process.execPath, ['--import', 'tsx', 'server/index.ts', '--production'], {
  env: { ...process.env, COMMAND_CENTER_PORT: '4323', COMMAND_CENTER_DATA_DIR: directory },
  windowsHide: true,
  stdio: 'ignore',
});
let browser, token;
try {
  for (let i = 0; i < 100 && !token; i++) {
    try {
      token = (await (await fetch(base + '/api/session')).json()).token;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 200));
    }
  }
  assert.ok(token, 'isolated server started');
  const native = await (
    await fetch(base + '/api/world/agents', { headers: { Authorization: `Bearer ${token}` } })
  ).json();
  await writeFile('docs/phase-2-native-roster.json', JSON.stringify(native, null, 2));
  browser = await chromium.launch({
    channel: 'chrome',
    headless: true,
    args: ['--enable-unsafe-swiftshader'],
  });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  await page.goto(base);
  await page.getByRole('button', { name: 'World', exact: true }).click();
  const scene = page.getByLabel('Island scene, click to focus and move');
  await scene.locator('canvas').waitFor();
  await page.waitForFunction(() =>
    document.querySelector('[aria-label="Render performance"]')?.textContent?.includes('FPS'),
  );
  const stats = await page.getByLabel('Render performance').innerText();
  const initial = await page.evaluate(() => window.__agentIslandState);
  assert.ok(initial.walkable);
  assert.equal(
    await page.evaluate(
      () =>
        Object.isFrozen(window.__agentIslandState) &&
        Object.isFrozen(window.__agentIslandState.player),
    ),
    true,
  );
  await page.waitForTimeout(1000);
  const frameStart = await page.evaluate(() => window.__agentIslandState.frames),
    frameTime = performance.now();
  await page.waitForTimeout(2200);
  const stableFps =
    (((await page.evaluate(() => window.__agentIslandState.frames)) - frameStart) * 1000) /
    (performance.now() - frameTime);
  assert.ok(stableFps >= 57 && stableFps <= 65, `Balanced measured ${stableFps} FPS`);
  const before = await scene.screenshot({ path: 'docs/phase-1-before.png' });
  await scene.focus();
  await page.keyboard.down('w');
  await page.waitForTimeout(1000);
  await page.keyboard.up('w');
  const moved = await scene.screenshot({ path: 'docs/phase-1-movement.png' });
  assert.notDeepEqual(moved, before);
  const afterMove = await page.evaluate(() => window.__agentIslandState.player);
  assert.ok(Math.hypot(afterMove.x - initial.player.x, afterMove.z - initial.player.z) > 0.2);
  const bounds = await scene.boundingBox();
  const landmarks = await page.evaluate(() => window.__agentIslandState.landmarks);
  for (const name of ['water', 'headquarters', 'cliff']) {
    const point = landmarks[name];
    await scene
      .locator('canvas')
      .click({ position: { x: bounds.width * point.screenX, y: bounds.height * point.screenY } });
    await page.waitForTimeout(350);
    const actual = await page.evaluate(() => window.__agentIslandState.player);
    assert.ok(
      Math.hypot(actual.x - afterMove.x, actual.z - afterMove.z) < 0.2,
      `${name} collision failed`,
    );
  }
  const target = landmarks.ground;
  await scene
    .locator('canvas')
    .click({ position: { x: bounds.width * target.screenX, y: bounds.height * target.screenY } });
  await page.waitForFunction(
    (p) =>
      Math.hypot(
        window.__agentIslandState.player.x - p.x,
        window.__agentIslandState.player.z - p.z,
      ) < 0.5,
    target,
    { timeout: 12000 },
  );
  await page.mouse.wheel(0, -300);
  await page.waitForTimeout(500);
  const zoomed = await scene.screenshot({ path: 'docs/phase-1-zoom.png' });
  assert.notDeepEqual(zoomed, moved);
  assert.ok(
    (await page.evaluate(() => window.__agentIslandState.camera.zoom)) > initial.camera.zoom,
  );
  await page.mouse.move(bounds.x + bounds.width * 0.5, bounds.y + bounds.height * 0.5);
  await page.mouse.down();
  await page.mouse.move(bounds.x + bounds.width * 0.65, bounds.y + bounds.height * 0.5, {
    steps: 10,
  });
  await page.mouse.up();
  await page.waitForTimeout(300);
  assert.notDeepEqual(await scene.screenshot(), zoomed);
  await page.getByRole('button', { name: 'Reset camera' }).click();
  await page.waitForTimeout(500);
  assert.equal(await page.evaluate(() => window.__agentIslandState.camera.zoom), 1);
  await scene.focus();
  await page.keyboard.down('s');
  await page.waitForTimeout(6500);
  await page.keyboard.up('s');
  assert.equal(await page.evaluate(() => window.__agentIslandState.walkable), true);
  assert.deepEqual(errors, []);
  await writeFile(
    'docs/phase-1-final-playwright.json',
    JSON.stringify(
      {
        timestamp: new Date().toISOString(),
        stats,
        stableFps,
        renderer: initial.rendererName,
        spriteBatches: initial.spriteBatches,
        checks: [
          'World tab',
          'WebGL canvas',
          'WASD movement',
          'click-to-move input',
          'zoom input',
          'orbit drag',
          'reset camera',
          'read-only test state',
          'shore collision',
          'building and cliff click rejection',
          'click-to-move reaches walkable target',
          'stable 60 FPS balanced graphics',
        ],
        errors,
      },
      null,
      2,
    ),
  );
  console.log(stats, native);
} finally {
  await browser?.close();
  if (token)
    await fetch(base + '/api/shutdown', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: '{}',
    }).catch(() => {});
  if (child.exitCode === null)
    await new Promise((resolve) => {
      child.once('exit', resolve);
      setTimeout(() => {
        if (child.exitCode === null) child.kill();
        resolve();
      }, 4000).unref();
    });
  const resolved = path.resolve(directory);
  if (
    path.dirname(resolved) === path.resolve(tmpdir()) &&
    path.basename(resolved).startsWith('island-phase1-')
  )
    await rm(resolved, { recursive: true, force: true });
}
