import assert from 'node:assert/strict';
import { chromium, devices } from 'playwright';
import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import { resolve, extname } from 'node:path';
const root=resolve('.');
const out=resolve('qa-evidence');
await mkdir(out,{recursive:true});
const server=createServer(async(req,res)=>{try{
  let path=new URL(req.url,'http://localhost').pathname;
  if(path==='/qa'){res.setHeader('Content-Type','text/html');res.end('<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/src/styles.css"><button id="start">Enviar</button><button id="receive">Receber</button><main id="out"></main>');return;}
  if(path==='/'||path==='/dist/')path='/dist/index.html';
  const file=resolve(root,'.'+path);
  if(!file.startsWith(root+'/')){res.writeHead(403);res.end();return;}
  res.setHeader('Content-Type',({'.js':'text/javascript','.css':'text/css','.html':'text/html','.webmanifest':'application/manifest+json','.svg':'image/svg+xml'})[extname(file)]||'application/octet-stream');
  if(path.endsWith('/sw.js'))res.setHeader('Service-Worker-Allowed','/dist/');
  res.end(await readFile(file));
}catch{res.writeHead(404);res.end();}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const url='http://127.0.0.1:'+server.address().port;
const deadline=setTimeout(()=>{console.error('QA visual/offline exceeded 120 seconds');process.exit(1);},120000);
const browser=await chromium.launch({headless:true,args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream']});
const profiles=[
 ['compact',{viewport:{width:320,height:568},isMobile:true,hasTouch:true}],
 ['android-pixel',{...devices['Pixel 7']}],
 ['iphone-viewport',{...devices['iPhone 13']}],
 ['tablet',{viewport:{width:768,height:1024},isMobile:true,hasTouch:true}],
 ['landscape',{viewport:{width:844,height:390},isMobile:true,hasTouch:true}]
];
try{
 for(const [name,profile] of profiles){
  const {defaultBrowserType,...options}=profile;
  const context=await browser.newContext({...options,permissions:['microphone']});
  const page=await context.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
  console.log('Starting visual profile '+name);
  await page.goto(url+'/qa',{timeout:15000});
  await page.evaluate(async()=>{
    const {sendTab,receiveTab}=await import('/src/ui/tabs.js');
    const cleanup=new Set();
    const ctx={wallet:{ready:true,state:{sent:[]},receiveAddresses:async()=>[new Uint8Array(20).fill(1)],history:()=>[]},chain:{locator:()=>[],onChange:()=>()=>{}}};
    navigator.mediaDevices.getUserMedia=()=>Promise.reject(new DOMException('denied','NotAllowedError'));
    const open=kind=>{for(const fn of cleanup)fn();cleanup.clear();document.querySelector('#out').replaceChildren((kind==='send'?sendTab:receiveTab)(ctx,()=>{},cleanup));};
    document.querySelector('#start').onclick=()=>open('send');
    document.querySelector('#receive').onclick=()=>open('receive');
  });
  await page.click('#start');
  await page.getByRole('button',{name:'Ativar microfone'}).waitFor({state:'visible',timeout:15000});
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),name+' send overflow');
  await page.screenshot({path:out+'/'+name+'-send-denied.png',fullPage:true});
  await page.click('#receive');
  await page.getByRole('button',{name:'Ativar som e microfone'}).waitFor({state:'visible',timeout:15000});
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),name+' receive overflow');
  await page.screenshot({path:out+'/'+name+'-receive-denied.png',fullPage:true});
  assert.deepEqual(errors,[],name+' uncaught JS errors');
  await context.close();console.log('✓ visual '+name+' (Chromium viewport, not physical device)');
 }
 const context=await browser.newContext();
 const page=await context.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
 console.log('Starting compiled offline PWA');
 await page.goto(url+'/dist/index.html',{timeout:15000});
 await page.waitForFunction(async()=>{const r=await navigator.serviceWorker.getRegistration();return !!r?.active;},{},{timeout:15000});
 await page.waitForFunction(()=>!!navigator.serviceWorker.controller,{},{timeout:15000});
 await context.setOffline(true);
 await page.reload({waitUntil:'domcontentloaded'});
 await page.locator('#app header').waitFor({state:'visible',timeout:15000});
 assert.ok(await page.evaluate(()=>navigator.onLine===false));
 await page.screenshot({path:out+'/pwa-offline-reload.png',fullPage:true});
 assert.deepEqual(errors,[],'PWA uncaught JS errors');
 console.log('✓ compiled PWA: service worker activated and page reloaded offline');
 await context.close();
}finally{clearTimeout(deadline);await browser.close();await new Promise(r=>server.close(r));}
