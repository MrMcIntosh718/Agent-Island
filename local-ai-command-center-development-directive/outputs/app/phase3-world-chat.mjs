import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import assert from 'node:assert/strict';
import { setTimeout as wait } from 'node:timers/promises';
const port=4395, base='http://127.0.0.1:'+port;
const directory=mkdtempSync(join(tmpdir(),'island-phase3-'));
const child=spawn(process.execPath,['--import','tsx','server/index.ts','--production'],{
  env:{...process.env,COMMAND_CENTER_PORT:String(port),COMMAND_CENTER_DATA_DIR:directory},stdio:'inherit',windowsHide:true
});
let token,browser;
async function request(path,body){
 const response=await fetch(base+'/api/'+path,{method:body?'POST':'GET',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(body)});
 assert.ok(response.ok,await response.clone().text());
 return response.json();
}
try{
 for(let i=0;i<80&&!token;i++){
   if(child.exitCode!==null)throw Error('App exited');
   try{token=(await (await fetch(base+'/api/session')).json()).token}catch{}
   if(!token)await wait(200);
 }
 assert.ok(token);
 const model='nanbeige4.3-3b';
 assert.ok((await request('models')).models.includes(model));
 const {id}=await request('projects',{name:'Phase 3 isolated native chat',root:directory});
 browser=await chromium.launch({executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',headless:false,args:['--disable-software-rasterizer']});
 const page=await browser.newPage({viewport:{width:1600,height:1050}});
 const errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.addInitScript(project=>localStorage.setItem('selectedProject',project),id);
 await page.goto(base);
 await page.getByRole('button',{name:'World',exact:true}).click();
 const canv=page.getByLabel('Island scene, click an agent to chat').locator('canvas');
 await page.waitForFunction(()=>window.__agentIslandState?.avatarCount===3);
 const camera=page.locator('.island-camera-actions select');
 await camera.selectOption('local-assistant');
 await page.waitForFunction(()=>window.__agentIslandState?.followTarget==='local-assistant'&&window.__agentIslandState.camera.zoom>2.5);
 await camera.selectOption('');
 await page.waitForFunction(()=>window.__agentIslandState?.followTarget===''&&window.__agentIslandState.camera.zoom<1.1);
 const point=await page.evaluate(()=>window.__agentIslandState.assistant);
 const bounds=await canv.boundingBox();
 await page.mouse.click(bounds.x+point.screenX*bounds.width,bounds.y+point.screenY*bounds.height);
 const chat=page.getByRole('region',{name:'Agent chat'});
 await chat.getByLabel('Loaded model').selectOption(model);
 console.log('Three avatars, follow and free camera, and mesh click passed.');
 await chat.getByLabel('Message agent').fill('What is 19 plus 24? Reply with just the number.');
 const submission=page.waitForResponse(r=>r.url().endsWith('/api/world/chat')&&r.request().method()==='POST');
 await chat.getByRole('button',{name:'Send to agent'}).click();
 const response=await submission;
 assert.ok(response.ok(),await response.text());
 const {runId}=await response.json();
 await chat.locator('.island-chat-history article').filter({hasText:'Local assistant'}).filter({hasText:'43'}).first().waitFor({timeout:120000});
 let run;
 for(let i=0;i<240;i++){
   run=(await request('projects/'+id)).runs.find(r=>r.id===runId);
   if(run&&!['queued','running'].includes(run.status))break;
   await wait(500);
 }
 assert.equal(run?.status,'complete');
 const events=(await request('events?project='+id+'&after=0')).events.filter(e=>e.run_id===runId);
 const deltas=events.filter(e=>e.type==='model.delta');
 assert.ok(deltas.length>0);
 assert.ok(events.some(e=>e.type==='run.completed'));
 assert.deepEqual(errors,[]);
 console.log(JSON.stringify({model,run:run.status,deltas:deltas.length,reply:deltas.map(e=>e.payload.text).join('')}));
 await page.screenshot({path:'phase3-native-world-chat.png'});
}finally{
 await browser?.close();
 if(token)await request('shutdown',{});
 else child.kill();
}


