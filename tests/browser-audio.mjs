import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { resolve, extname } from 'node:path';
const root=resolve('.');
const server=createServer(async(req,res)=>{try{
  const path=new URL(req.url,'http://localhost').pathname;
  if(path==='/test'){res.setHeader('Content-Type','text/html');res.end('<!doctype html><button id="start">Ativar</button><div id="out"></div>');return;}
  const file=resolve(root,'.'+path);
  if(!file.startsWith(root+'/')){res.writeHead(403);res.end();return;}
  res.setHeader('Content-Type',extname(file)==='.js'?'text/javascript':'text/plain');
  res.end(await readFile(file));
}catch{res.writeHead(404);res.end();}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const url='http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch({headless:true,args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream']});
try{
  const context=await browser.newContext({permissions:['microphone']});
  const page=await context.newPage();
  await page.goto(url+'/test');
  await page.evaluate(async()=>{
    const {MicReceiver,playPacket,unlockSound}=await import('/src/transport/audio.js');
    const {makeReceiver,makeTransmitter}=await import('/src/ui/channels.js');
    window.result=null;
    document.querySelector('#start').onclick=async()=>{
      try{
        const real=navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
        let requested=0,stream=null;
        navigator.mediaDevices.getUserMedia=(opts)=>{requested++;return real(opts).then(s=>{stream=s;return s;});};
        const mic=new MicReceiver({});
        const start=mic.start('normal');
        if(requested!==1)throw Error('Microphone was not requested on click');
        await start;
        if(!mic.running||stream.getAudioTracks()[0].readyState!=='live')throw Error('Microphone not live');
        const player=await playPacket(Uint8Array.of(1,2),'rapido');
        if(!await player.done)throw Error('Playback did not finish');
        mic.stop();
        if(stream.getAudioTracks()[0].readyState!=='ended')throw Error('Microphone not released');
        const events=[];
        const tx=makeTransmitter(Uint8Array.of(1,2),{preferredProfile:'rapido',beforeSound:async()=>false,onState:s=>events.push(s)});
        document.querySelector('#out').append(tx.el);
        if(!await tx.startSound()||!events.includes('mic-blocked')||!events.includes('sent'))throw Error('Microphone denial silenced transmitter');
        tx.destroy();
        navigator.mediaDevices.getUserMedia=()=>Promise.reject(new DOMException('denied','NotAllowedError'));
        const denied=new MicReceiver({});
        let failure='';try{await denied.start('normal');}catch(e){failure=e.message;}
        if(!failure.includes('não autorizado')||denied.running)throw Error('Permission denial was not surfaced');
        const rx=makeReceiver({onPacket:()=>{},onState:(s,e)=>{if(s==='blocked')window.permissionFailure=e;}});
        document.querySelector('#out').append(rx.el);
        if(await rx.startListening('normal')||!window.permissionFailure?.includes('não autorizado'))throw Error('Receiver failed to report denial');
        rx.destroy();navigator.mediaDevices.getUserMedia=real;
        window.result={ok:true,events};
      }catch(e){window.result={ok:false,error:e.stack||e.message};}
    };
  });
  await page.click('#start');
  await page.waitForFunction(()=>window.result!==null,{},{timeout:30000});
  const result=await page.evaluate(()=>window.result);
  assert.ok(result.ok,result.error);
  await page.evaluate(async()=>{
    const {sendTab,receiveTab}=await import('/src/ui/tabs.js');
    const cleanup=new Set();
    const ctx={wallet:{ready:true,state:{sent:[]},receiveAddresses:async()=>[new Uint8Array(20).fill(1)],history:()=>[]},chain:{locator:()=>[],onChange:()=>()=>{}}};
    const original=navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    window.requests=0;
    navigator.mediaDevices.getUserMedia=(opts)=>{window.requests++;return original(opts);};
    window.openTab=kind=>{
      for(const fn of cleanup)fn();cleanup.clear();
      document.querySelector('#out').replaceChildren((kind==='send'?sendTab:receiveTab)(ctx,()=>{},cleanup));
    };
    document.querySelector('#start').onclick=()=>window.openTab('send');
  });
  await page.click('#start');
  await page.waitForFunction(()=>window.requests===1&&document.querySelector('#out').textContent.includes('Microfone ativo'),{},{timeout:15000});
  await page.evaluate(()=>{document.querySelector('#start').onclick=()=>window.openTab('receive');});
  await page.click('#start');
  await page.waitForFunction(()=>window.requests===2&&document.querySelector('#out').textContent.includes('Som transmitindo'),{},{timeout:15000});
  console.log('✓ Send/Receive real UI tap: microphone requested immediately; Receive automatically begins playback.');
  console.log('✓ Browser: microphone request on tap, live stream, speaker completion, microphone cleanup, denied permission feedback, speaker independent of microphone');
}finally{await browser.close();await new Promise(r=>server.close(r));}
