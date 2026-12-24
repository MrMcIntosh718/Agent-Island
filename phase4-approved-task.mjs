import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import assert from 'node:assert/strict';
import { setTimeout as wait } from 'node:timers/promises';
const port=4396, base='http://127.0.0.1:'+port;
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
 const {id}=await request('projects',{name:'Phase 4 isolated approval',root:directory});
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
 await page.getByText('World settings',{exact:true}).click();
 const mode = page.getByLabel('Control mode');
 for (const value of ['manual', 'autonomous', 'approve']) {
   if(await mode.inputValue()===value)continue;
   const saved = page.waitForResponse(r=>r.url().endsWith('/api/world/preferences')&&r.request().method()==='POST');
   await mode.selectOption(value);
   assert.ok((await saved).ok());
 }
 assert.equal((await request('world/preferences?project='+id)).mode,'approve');
 const objective='What is 18 plus 24? Reply with just the number.';
 await chat.getByLabel('Task objective').fill(objective);
 await chat.getByRole('button',{name:'Assign task'}).click();
 const task=page.getByRole('article',{name:'Task '+objective}).first();
 await task.getByRole('button',{name:'Approve task'}).waitFor();
 await page.waitForFunction(()=>window.__agentIslandState?.agentLight==='ffcd60');
 const readTask=async()=>(await request('world/tasks?project='+id)).tasks[0];
 const waiting=await readTask();
 assert.equal(waiting.status,'WAITING_FOR_APPROVAL');
 assert.equal(waiting.runId,null);
 await page.getByRole('button',{name:'Summon to HQ (Alt+J)'}).click();
 await page.waitForFunction(()=>window.__agentIslandState?.summoning&&window.__agentIslandState.windowLight>1);
 await page.waitForFunction(()=>window.__agentIslandState?.assistant.z<2.5);
 await page.waitForFunction(()=>!window.__agentIslandState?.summoning,{}, {timeout:18000});
 await page.keyboard.press('Alt+j');
 await page.waitForFunction(()=>window.__agentIslandState?.summoning);
 assert.equal((await readTask()).runId,null);
 assert.equal((await request('projects/'+id)).runs.length,0);
 await task.getByRole('button',{name:'Approve task'}).click();
 await task.getByText('75%',{exact:true}).waitFor({timeout:180000});
 assert.match(await task.getByLabel('Task result').innerText(),/42/);
 const submitted=await readTask();
 assert.ok(submitted.runId);
 const replay = await fetch(base+'/api/world/task/'+waiting.id+'/decision',{
   method:'POST', headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
   body:JSON.stringify({projectId:id,decision:'approve'}),
 });
 assert.equal(replay.status,400);
 await task.getByRole('button',{name:'Accept verified result'}).click();
 await task.getByText('100%',{exact:true}).waitFor();
 const final=await readTask();
 assert.equal(final.status,'COMPLETED');
 assert.equal(final.progress,100);
 const events=(await request('events?project='+id+'&after=0')).events;
 const deltas=events.filter(e=>e.run_id===submitted.runId&&e.type==='model.delta');
 assert.ok(deltas.length>0);
 assert.deepEqual(errors,[]);
 console.log(JSON.stringify({mode:'approve',summon:'button and hotkey, no runs before approval',replay:400,progress:final.progress,model,deltas:deltas.length,result:final.result}));
 await page.screenshot({path:'phase4-isolated-approved-task.png'});
}finally{
 await browser?.close();
 if(token)await request('shutdown',{});
 else child.kill();
}


