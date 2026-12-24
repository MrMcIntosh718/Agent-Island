import { chromium } from 'playwright';
import { mkdir, writeFile } from 'node:fs/promises';
import { drawAgentAtlas } from '../src/world/sprites.ts';
const browser = await chromium.launch({ channel: 'chrome', headless: true });
try {
  const page = await browser.newPage();
  const data = await page.evaluate(drawAgentAtlas, true);
  if (typeof data !== 'string' || !data.startsWith('data:image/png;base64,'))
    throw Error('Atlas generation failed');
  await mkdir('public/assets/sprites', { recursive: true });
  await writeFile(
    'public/assets/sprites/agent-atlas.png',
    Buffer.from(data.split(',')[1], 'base64'),
  );
  console.log('Original 96×32 sprite atlas generated');
} finally {
  await browser.close();
}
