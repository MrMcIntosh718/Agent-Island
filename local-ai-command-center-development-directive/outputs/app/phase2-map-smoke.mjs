import { chromium } from 'playwright';
import { spawn, execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { setTimeout as wait } from 'node:timers/promises';
const mapPath = 'src/world/island-map.json';
const pristine = readFileSync(mapPath, 'utf8');
const browser = await chromium.launch({ executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', headless: false, args: ['--disable-software-rasterizer'] });
async function sample(port, x) {
  const base = 'http://127.0.0.1:' + port;
  const child = spawn(process.execPath, ['--import','tsx','server/index.ts','--production'], {
    env: {...process.env, COMMAND_CENTER_PORT: String(port), COMMAND_CENTER_DATA_DIR: mkdtempSync(join(tmpdir(), 'island-map-db-'))},
    stdio: 'inherit', windowsHide: true,
  });
  let token;
  try {
    for(let i=0;i<80&&!token;i++){
      if(child.exitCode!==null)throw Error('Server exited');
      try{token=(await (await fetch(base+'/api/session')).json()).token}catch{}
      if(!token)await wait(200);
    }
    assert.ok(token);
    const page = await browser.newPage({viewport:{width:1440,height:900}});
    try {
      const errors=[];
      page.on('pageerror',error=>errors.push(error.message));
      await page.clock.setFixedTime(new Date(2026, 11, 24, 12));
      await page.goto(base);
      await page.getByRole('button',{name:'World',exact:true}).click();
      await page.waitForFunction(expected=>window.__agentIslandState?.cottages.find(c=>c.id==='west')?.x===expected && window.__agentIslandState.frames>5,x);
      const state=await page.evaluate(()=>({west:window.__agentIslandState.cottages[0],draws:window.__agentIslandState.draws,frames:window.__agentIslandState.frames}));
      await page.waitForFunction(frames=>window.__agentIslandState.frames>=frames+25,state.frames);
      const renderer = await page.evaluate(() => window.__agentIslandState.rendererName);
      assert.match(renderer, /Radeon RX 9060 XT/i);
      const frameStart = await page.evaluate(() => window.__agentIslandState.frames);
      const started = performance.now();
      await wait(3500);
      const frameEnd = await page.evaluate(() => window.__agentIslandState.frames);
      console.log(JSON.stringify({renderer, fps:(frameEnd-frameStart)*1000/(performance.now()-started)}));
      const lights = () => page.evaluate(() => {
        const { daylight, moonlight, windowLight, sunVisible, moonVisible, paths, plots, workstations } = window.__agentIslandState;
        return { daylight, moonlight, windowLight, sunVisible, moonVisible, paths: paths.length, plots: plots.length, workstations: workstations.length };
      });
      const noon = await lights();
      assert.deepEqual(noon, {daylight:3,moonlight:0,windowLight:0,sunVisible:true,moonVisible:false,paths:2,plots:2,workstations:3});
      await page.getByLabel("Island scene, click to focus and move").screenshot({path:"phase2-day-"+port+".png"});
      await page.clock.setFixedTime(new Date(2026, 11, 24, 0));
      await page.waitForFunction(() => window.__agentIslandState?.windowLight > 0.8);
      const midnight = await lights();
      assert.deepEqual(midnight, {...noon,daylight:0,moonlight:0.55,windowLight:0.85,sunVisible:false,moonVisible:true});
      await page.getByLabel("Island scene, click to focus and move").screenshot({path:"phase2-night-"+port+".png"});
      console.log(JSON.stringify({noon,midnight}));
      assert.deepEqual(errors,[]);
      console.log(JSON.stringify(state));
      return state;
    } finally { await page.close(); }
  } finally {
    if(token)await fetch(base+'/api/shutdown',{method:'POST',headers:{Authorization:'Bearer '+token}});
    else child.kill();
  }
}
try {
  const before=await sample(4393,-11);
  const map=JSON.parse(pristine);
  map.cottages.find(c=>c.id==='west').x=-15;
  writeFileSync(mapPath,JSON.stringify(map,null,2)+'\n');
  execFileSync(process.execPath,['node_modules/vite/bin/vite.js','build'],{stdio:'inherit'});
  const after=await sample(4394,-15);
  assert.notEqual(before.west.screenX,after.west.screenX);
  console.log('JSON-only edit moved west cottage from x=-11 to x=-15 and changed its projected position.');
} finally {
  writeFileSync(mapPath,pristine);
  await browser.close();
}
