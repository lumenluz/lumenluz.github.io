import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {chromium} from 'playwright';
import {createServer} from 'node:http';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {resolve,extname} from 'node:path';
const dist=resolve('dist'),out=resolve('qa-acoustic');await mkdir(out,{recursive:true});
const server=createServer(async(req,res)=>{try{const p=new URL(req.url,'http://localhost').pathname,file=resolve(dist,'.'+(p==='/'?'/index.html':p));if(!file.startsWith(dist+'/'))throw Error('path');res.setHeader('Content-Type',({'.html':'text/html','.js':'text/javascript','.webmanifest':'application/manifest+json','.svg':'image/svg+xml'})[extname(file)]||'application/octet-stream');res.end(await readFile(file));}catch{res.writeHead(404);res.end();}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const url='http://127.0.0.1:'+server.address().port;const codec=process.env.LUMEN_DISCOVERY_CODEC,directFull=codec==='direct-ofdm',direct=codec==='direct'||directFull,full=codec==='ofdm-full'||directFull,ofdm=codec==='ofdm'||full;
const browser=await chromium.launch({headless:true,args:['--autoplay-policy=no-user-gesture-required','--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream']});
const deadline=setTimeout(()=>{console.error('acoustic browser deadline');process.exit(1);},840000);
const traces=[],errors=[];let a,b;
try{
 const setup=async name=>{
   const ctx=await browser.newContext({viewport:{width:390,height:844},permissions:['microphone']});
   await ctx.route('**/*',r=>r.request().url().startsWith(url)?r.continue():r.abort());
   await ctx.addInitScript(()=>{
      localStorage.setItem('lumen.net.v','2');localStorage.setItem('lumen.net.on','0');
      let wire,output;window.qaCaptureTracks=[];
      const Native=window.AudioContext||window.webkitAudioContext,original=AudioBufferSourceNode.prototype.start;
      const init=async()=>{if(!wire){wire=new Native();output=wire.createMediaStreamDestination();}await wire.resume();return output;};
      // This is a deliberately virtual microphone, not a native device test. PCM goes through
      // a real MediaStream, createMediaStreamSource, AudioWorklet/ScriptProcessor and demodulator.
      navigator.mediaDevices.getUserMedia=async opts=>{if(!opts.audio)throw Error('camera not wired');const o=await init();const tracks=o.stream.getAudioTracks().map(t=>t.clone());window.qaCaptureTracks.push(...tracks);return new MediaStream(tracks);};
      window.qaReceiveWave=async({rate,pcm})=>{const o=await init();const bin=atob(pcm),samples=new Float32Array(bin.length/2);for(let i=0;i<samples.length;i++){let v=bin.charCodeAt(i*2)|(bin.charCodeAt(i*2+1)<<8);if(v&32768)v-=65536;samples[i]=v/32768*.65;}
        const buffer=wire.createBuffer(1,samples.length,rate);buffer.copyToChannel(samples,0);const node=wire.createBufferSource();node.buffer=buffer;node.connect(o);original.call(node);node.onended=()=>node.disconnect();};
      AudioBufferSourceNode.prototype.start=function(...args){
        const buf=this.buffer;if(this.context!==wire&&buf&&buf.duration>1&&buf.numberOfChannels){
          const ch=buf.getChannelData(0),u=new Uint8Array(ch.length*2),v=new DataView(u.buffer);for(let i=0;i<ch.length;i++)v.setInt16(i*2,Math.round(Math.max(-1,Math.min(1,ch[i]))*32767),true);
          let str='';for(let i=0;i<u.length;i+=16384)str+=String.fromCharCode(...u.subarray(i,i+16384));
          void window.qaForwardWave({rate:buf.sampleRate,seconds:buf.duration,pcm:btoa(str),phase:document.querySelector('.conversation-flow')?.dataset.phase,linkPhase:document.querySelector('.conversation-flow')?.dataset.linkPhase}).catch(e=>console.error('WIRE',e));
        }return original.apply(this,args);
      };
   });
   const p=await ctx.newPage();p.on('pageerror',e=>errors.push(name+': '+e.message));p.on('console',m=>{if(m.type()==='error')console.log(name,m.text().slice(0,240));});
   return{ctx,p,name,frames:0};
 };
 a=await setup('A');b=await setup('B');
 const lost=new Set();
 for(const [from,to] of [[a,b],[b,a]])await from.p.exposeFunction('qaForwardWave',async frame=>{
   const n=++from.frames,key=frame.phase==='send'?'payment':frame.linkPhase;
   const target=direct?from.name==='A'&&key==='payment':from.name==='B'&&['announce','ready'].includes(key)||from.name==='A'&&['accept','payment'].includes(key);
   const drop=target&&!lost.has(key);if(drop)lost.add(key);
   traces.push({from:from.name,n,seconds:frame.seconds,phase:frame.phase,linkPhase:frame.linkPhase,drop,key,waveHash:createHash('sha256').update(frame.pcm).digest('hex')});console.log('WIRE',JSON.stringify(traces.at(-1)));
   if(!drop)await to.p.evaluate(f=>window.qaReceiveWave(f),frame);
 });
 for(const d of [a,b]){
   await d.p.goto(url+(directFull?'/?codec=ofdm-full&flow=direct':direct?'/?codec=fsk&flow=direct':full?'/?codec=ofdm-full':ofdm?'/?codec=ofdm':'/?codec=fsk'));await d.p.getByRole('button',{name:'acender',exact:true}).click();
   for(let i=0;i<2;i++){await d.p.getByText(i?'repita a senha':'crie uma senha de 6 números',{exact:true}).waitFor();for(const digit of '123456')await d.p.getByRole('button',{name:digit,exact:true}).click();}
   await d.p.locator('.universe-live').waitFor();
 }
 // Independent real wallet states. No balance injected, no direct decoder call.
 {const r=await a.p.locator('.main-mine').boundingBox();await a.p.mouse.click(r.x+r.width/2,r.y+r.height/2);}
 await a.p.waitForFunction(()=>{const e=document.querySelector('.universe-footer');return e&&Array.from(e.querySelectorAll('strong')).some(x=>/^#(1[1-9]|[2-9][0-9]|[1-9][0-9]{2,})$/.test(x.textContent.replace(/\./g,'')));},{},{timeout:150000});
 {const r=await a.p.locator('.main-mine').boundingBox();await a.p.mouse.click(r.x+r.width/2,r.y+r.height/2);}
 await a.p.waitForFunction(()=>document.querySelector('.main-mine')?.getAttribute('aria-pressed')==='false');
 await a.p.locator('.universe-dock').getByRole('button',{name:'Transferir',exact:true}).click();
 await a.p.locator('.channel-choice').getByRole('button',{name:'Som',exact:true}).click();
 await a.p.waitForFunction(()=>document.querySelector('.rx-body')?.dataset.micState==='active');
 await b.p.locator('.universe-dock').getByRole('button',{name:'Receber',exact:true}).click();
 await b.p.locator('.channel-choice').getByRole('button',{name:'Som',exact:true}).click();
 await b.p.waitForFunction(()=>document.querySelector('.rx-body')?.dataset.micState==='active');
 if(direct)await b.p.getByRole('button',{name:'Emitir endereço',exact:true}).click();
 await b.p.waitForFunction(()=>document.querySelector('.product-receive')?.dataset.phase==='announce',{},{timeout:15000});
 assert.equal(await b.p.locator('.conversation-content>.link-pulse:visible').count(),1);
 assert.equal(await b.p.locator('.conversation-content>.rx:visible').count(),0,'announce must not show the microphone at the same time');
 await b.p.waitForFunction(()=>document.querySelector('.link-pulse:not([hidden]) .emission-wave')?.dataset.emitting==='true',{},{timeout:8000});
 await a.p.locator('input.amount').waitFor({timeout:150000});
 await b.p.waitForFunction(direct=>{const e=document.querySelector('.product-receive');return direct?e?.dataset.phase==='payment'&&e.dataset.linkPhase==='direct':e?.dataset.peerDetected==='true'&&e.dataset.phase==='payment'&&e.dataset.linkPhase==='connected';},direct,{timeout:25000});
 if(ofdm)for(const d of (directFull?[a]:[a,b]))assert.equal(await d.p.locator('.conversation-flow').getAttribute('data-ofdm-received'),'true','both peers must actually decode OFDM');
 assert.equal(await a.p.locator('.product-send').getAttribute('data-phase'),'amount');
 if(full)assert.equal(await a.p.locator('.product-send').getAttribute('data-payment-codec'),'ofdm-full','single lost probe must not silently downgrade full OFDM');
 assert.equal(await b.p.locator('.product-receive').getAttribute('data-phase'),'payment');
 assert.equal(await b.p.locator('.conversation-content>.tx:visible').count(),0);
 assert.equal(await b.p.locator('.conversation-content>.rx:visible').count(),1);
 await a.p.screenshot({path:out+'/browser-destination-detected.png'});await b.p.screenshot({path:out+'/browser-peer-detected.png'});
 // The amount and PIN use the exact production UI, not a core testing shortcut.
 await a.p.locator('input.amount').fill('5');
 await a.p.getByRole('button',{name:'Voltar ao universo',exact:true}).click();
 await a.p.locator('.transfer-notice').getByRole('button',{name:'Retomar'}).click();
 assert.equal(await a.p.locator('input.amount').inputValue(),'5','connected form survives navigation');
 await b.p.getByRole('button',{name:'Voltar ao universo',exact:true}).click();
 assert.ok(await b.p.evaluate(()=>window.qaCaptureTracks.every(t=>t.readyState==='ended')),'paused receive must release microphone');
 await b.p.locator('.transfer-notice').getByRole('button',{name:'Retomar'}).click();
 await b.p.waitForFunction(()=>document.querySelector('.rx-body')?.dataset.micState==='active');
 assert.equal(await b.p.locator('.product-receive').getAttribute('data-phase'),'payment');await a.p.getByRole('button',{name:'assinar',exact:true}).click();
 await a.p.locator('.pin-sheet').waitFor();for(const digit of '123456')await a.p.locator('.pin-sheet').getByRole('button',{name:digit,exact:true}).click();
 await a.p.waitForFunction(()=>['send','choice'].includes(document.querySelector('.product-send')?.dataset.phase),{},{timeout:20000});
 if(await a.p.locator('.product-send').getAttribute('data-phase')==='choice'){const frames=traces.length;await new Promise(r=>setTimeout(r,1500));assert.equal(traces.length,frames,'large proof must not start sound without explicit consent');await a.p.getByRole('button',{name:'Enviar por som (mais lento)',exact:true}).click();}
 await a.p.waitForFunction(()=>document.querySelector('.product-send')?.dataset.phase==='send',{},{timeout:20000});
 assert.equal(await a.p.locator('.conversation-content>.tx:visible').count(),1);
 assert.equal(await a.p.locator('.conversation-content>.rx:visible').count(),0);
 await a.p.waitForFunction(()=>document.querySelector('.tx .emission-wave')?.dataset.emitting==='true',{},{timeout:8000});
 await a.p.getByRole('button',{name:'Voltar ao universo',exact:true}).click();
 await a.p.locator('.transfer-notice').waitFor();
 assert.ok(await a.p.evaluate(()=>window.qaCaptureTracks.every(t=>t.readyState==='ended')),'paused send must release microphone');
 await a.p.locator('.transfer-notice').getByRole('button',{name:'Retomar'}).click();
 await a.p.waitForFunction(()=>document.querySelector('.product-send')?.dataset.phase==='listen',{},{timeout:480000});
 assert.equal(await a.p.locator('.conversation-content>.tx:visible').count(),0);
 assert.equal(await a.p.locator('.conversation-content>.rx:visible').count(),1);
 await b.p.locator('.transaction-record[data-kind="recebido"]').waitFor({timeout:180000});
 await a.p.locator('.transaction-record[data-kind="enviado"]').waitFor({timeout:35000});
 assert.match(await b.p.locator('.record-value').innerText(),/\+5/);
 for(const d of [a,b])await d.p.locator('.record-balance').getByText('Saldo disponível',{exact:true}).waitFor();
 assert.equal(await a.p.locator('.transaction-record').getAttribute('data-txid'),await b.p.locator('.transaction-record').getAttribute('data-txid'));
 assert.match(await a.p.locator('.transaction-record-state').innerText(),/não autenticado/);
 const framesAtEnd=traces.length;await new Promise(r=>setTimeout(r,8000));
 for(const d of [a,b])await d.p.locator('.universe-wallet:visible').waitFor();
 assert.equal(traces.length,framesAtEnd,'no sound after terminal records');
 for(const d of [a,b]){assert.equal(await d.p.locator('.conversation-flow,.rx,.tx').count(),0,'no communication UI remains');assert.ok(await d.p.evaluate(()=>window.qaCaptureTracks.length>0&&window.qaCaptureTracks.every(t=>t.readyState==='ended')),'all captured microphone tracks must end');}
 assert.equal(traces.filter(x=>x.phase==='ack').length,1,'exactly one receipt');
 if(direct){assert.equal(traces.filter(x=>x.phase==='announce').length,1,'one destination announcement');assert.equal(traces.filter(x=>x.phase==='pairing').length,0,'no handshake');if(directFull){assert.equal(traces.find(x=>x.phase==='announce').seconds,traces.find(x=>x.phase==='ack').seconds,'same short waveform for address and receipt');}}else assert.ok(lost.has('announce')&&lost.has('accept')&&lost.has('ready'),'lost initial probe, acceptance and readiness must recover');
 assert.ok(lost.has('payment'),'payment fragment lost');
 if(full){const payment=traces.filter(x=>x.phase==='send'),ack=traces.filter(x=>x.phase==='ack');assert.ok(payment.length>0&&payment.every(x=>x.seconds<4),'payment must actually use short OFDM frames');assert.ok(ack.length===1&&ack[0].seconds<4,'receipt must use OFDM');}
 const lostPayment=traces.find(x=>x.drop&&x.key==='payment');
 const replayed=traces.some(x=>!x.drop&&x.from===lostPayment?.from&&x.key==='payment'&&x.waveHash===lostPayment.waveHash);
 const repaired=traces.some(x=>x.from==='B'&&x.phase==='repair'&&!x.drop);
 assert.ok(replayed||repaired,'the dropped payment waveform must be replayed or requested through selective repair');
 assert.ok(traces.filter(x=>x.from==='B'&&!x.drop).length>=2,'discovery and ACK required');
 await a.p.screenshot({path:out+'/browser-sent-receipt.png',fullPage:true});
 await b.p.screenshot({path:out+'/browser-payment-received.png',fullPage:true});
 assert.deepEqual(errors,[]);
 console.log('BROWSER LINK SUCCESS: virtual PCM, '+(direct?'one destination announcement, lost fragment':'lost probe, acceptance, readiness and fragment')+', signature/PIN, accepted value, single unauthenticated receipt, terminal records and no subsequent sound');
 await writeFile(out+'/browser-link.json',JSON.stringify({passed:true,traces},null,2));
}catch(e){
 console.error('BROWSER LINK FAILED',e.message,JSON.stringify(traces),errors);
 for(const d of [a,b].filter(Boolean)){try{await d.p.screenshot({path:out+'/FAILED-'+d.name+'.png',fullPage:true});console.error(d.name,await d.p.locator('body').innerText());}catch{}}
 await writeFile(out+'/browser-link.json',JSON.stringify({passed:false,error:e.message,traces,errors},null,2));throw e;
}finally{clearTimeout(deadline);await browser.close();await new Promise(r=>server.close(r));}
