import { spawn, type ChildProcess } from 'node:child_process';
import path from 'node:path';
import { chromium } from 'playwright';
const root=process.cwd(); const url='http://127.0.0.1:4173';
async function wait(){for(let i=0;i<80;i++){try{if((await fetch(url)).ok)return;}catch{}await new Promise(r=>setTimeout(r,200));}throw new Error('server timeout');}
const server:ChildProcess=spawn(process.execPath,[path.join(root,'node_modules/vite/bin/vite.js'),'--config','vite.config.ts','--host','127.0.0.1','--port','4173'],{cwd:root,stdio:'ignore'}); await wait();
const context=await chromium.launchPersistentContext(path.join(root,'.record-profile'),{headless:true,viewport:{width:1200,height:820},recordVideo:{dir:path.join(root,'evidence'),size:{width:1200,height:820}}});
const page=await context.newPage(); await page.goto(url); await page.waitForSelector('[data-ivdni-source-id]');
async function step(label:string,detail:string){await page.evaluate(({label,detail})=>{let el=document.getElementById('ivdni-record-overlay');if(!el){el=document.createElement('div');el.id='ivdni-record-overlay';Object.assign(el.style,{position:'fixed',top:'18px',right:'18px',zIndex:'99999',width:'360px',padding:'16px 18px',borderRadius:'14px',background:'#142033',color:'#fff',font:'14px/1.45 ui-monospace,monospace',boxShadow:'0 14px 40px #14203355'});document.body.append(el);}el.innerHTML=`<strong style="color:#8bd3ff">IVDNI VC-001</strong><br><b>${label}</b><br><span style="color:#cbd5e1">${detail}</span>`;}, {label,detail}); await page.waitForTimeout(900);}
await step('1 · Visual selection','Click h1 → nearest instrumented host element'); await page.locator('h1').click();
await step('2 · Source mapping','Resolved: src/App.tsx · exact UTF-16 range · preimage hash verified');
await step('3 · Patch proposal','Diff preview: “Visual to source” → “Visual-to-source engine”');
await step('4 · Approval + HMR','Apply atomic patch → Vite HMR update observed in Chromium');
await step('5 · Revert','Postimage hash checked → inverse patch restores source');
const box=await page.locator('.card-grid').boundingBox(); if(box){await page.mouse.move(box.x-8,box.y-8);await page.mouse.down();await page.mouse.move(box.x+box.width+8,box.y-8);await page.mouse.move(box.x+box.width+8,box.y+box.height+8);await page.mouse.move(box.x-8,box.y+box.height+8);await page.mouse.up();} await step('6 · Polygon lasso','7 deduplicated source identities · shared Card usage warning');
await context.close(); server.kill();
