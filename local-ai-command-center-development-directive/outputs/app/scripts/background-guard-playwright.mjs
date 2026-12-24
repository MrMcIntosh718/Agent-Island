import {chromium} from 'playwright';
import {createApp} from '../server/app.ts';
import {mkdtemp,readFile,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
const directory=await mkdtemp(path.join(tmpdir(),'island-visibility-')),port=4332,base=`http://127.0.0.1:${port}`;
const {app}=createApp({directory,port});app.get('/*',async(req,reply)=>{const f=req.url==='/'?'index.html':req.url.slice(1),ext=path.extname(f);return reply.type({'.html':'text/html','.js':'text/javascript','.css':'text/css'}[ext]??'application/octet-stream').send(await readFile(path.join('dist',f)));});
let browser;const errors=[];
try{
 await app.listen({host:'127.0.0.1',port});browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-unsafe-swiftshader']});const page=await browser.newPage({viewport:{width:1440,height:900}});page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text())});await page.goto(base);await page.getByRole('button',{name:'World',exact:true}).click();await page.waitForFunction(()=>window.__agentIslandState?.frames>10);
 const before=await page.evaluate(()=>{Object.defineProperty(document,'hidden',{configurable:true,get:()=>true});return window.__agentIslandState.frames;});await page.waitForTimeout(1500);const hidden=await page.evaluate(()=>window.__agentIslandState.frames);assert.equal(hidden,before);await page.evaluate(()=>Reflect.deleteProperty(document,'hidden'));await page.waitForFunction(n=>window.__agentIslandState.frames>n+10,hidden);assert.deepEqual(errors,[]);
 await writeFile('docs/background-guard-fixture.json',JSON.stringify({observedAt:new Date().toISOString(),status:'VERIFIED_CONTROLLED_FIXTURE',method:'Test-only visibility getter override, actual app frame counter; real background tab acceptance remains unverified',before,hidden,after:await page.evaluate(()=>window.__agentIslandState.frames),errors},null,2));console.log('Simulated hidden state: zero frames; foreground resumed; no console/page errors');
}finally{await browser?.close();await app.close();const resolved=path.resolve(directory);if(path.dirname(resolved)===path.resolve(tmpdir())&&path.basename(resolved).startsWith('island-visibility-'))await rm(resolved,{recursive:true,force:true});}
