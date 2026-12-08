import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {createHash} from 'node:crypto';
import {createServer} from 'node:http';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {resolve,extname} from 'node:path';
import {Chain} from '../src/core/chain.js';
import {KeyWallet,memoryKeyStore} from '../src/core/keys.js';
import {NET} from '../src/core/params.js';
import {encodeBlock,encodeHeader,hashMeetsTarget} from '../src/core/block.js';
const dist=resolve('dist'),out=resolve(process.env.LUMEN_QA_OUTPUT||'qa-acoustic');await mkdir(out,{recursive:true});
const server=createServer(async(req,res)=>{try{const p=new URL(req.url,'http://localhost').pathname,file=resolve(dist,'.'+(p==='/'?'/index.html':p));if(p==='/fixture'){res.setHeader('Content-Type','text/html');res.end('<title>LUMEN QA</title>');return;}if(!file.startsWith(dist+'/'))throw Error('path');res.setHeader('Content-Type',({'.html':'text/html','.js':'text/javascript','.webmanifest':'application/manifest+json','.svg':'image/svg+xml'})[extname(file)]||'application/octet-stream');res.end(await readFile(file));}catch{res.writeHead(404);res.end();}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const url='http://localhost:'+server.address().port;const codec=process.env.LUMEN_DISCOVERY_CODEC,directFull=codec==='direct-ofdm',direct=codec==='direct'||directFull,full=codec==='ofdm-full'||directFull,ofdm=codec==='ofdm'||full;
const quick=codec==='quick',quickLoss=process.env.LUMEN_QUICK_LOSS,quickShared=process.env.LUMEN_QUICK_SHARED==='1',quickLate=process.env.LUMEN_QUICK_LATE==='1';
const dropOffers=quick&&process.env.LUMEN_QUICK_DROP_OFFERS==='1';
const dropReceipt=quick&&process.env.LUMEN_QUICK_DROP_RECEIPT;
const browser=await chromium.launch({headless:true,args:['--autoplay-policy=no-user-gesture-required','--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream']});
const deadline=setTimeout(()=>{console.error('acoustic browser deadline');process.exit(1);},840000);
const traces=[],errors=[];let a,b;
async function fundSender(page) {
  const wallet = new KeyWallet(memoryKeyStore());
  await wallet.createNew();
  await wallet.setPin('123456');
  const chain = await new Chain(undefined, { clock: () => NET.genesisTime + 3600 }).init();
  for (let height = 1; height <= NET.coinbaseMaturity + 1; height++) {
    const template = await chain.template(await wallet.minerAddress());
    const header = { ...template.header, time: NET.genesisTime + height * NET.blockTime };
    const headerBytes = encodeHeader(header);
    const nonce = new DataView(headerBytes.buffer);
    for (let attempt = 0; ; attempt++) {
      nonce.setUint32(headerBytes.length - 4, attempt);
      if (hashMeetsTarget(createHash('sha256').update(headerBytes).digest(), template.target)) break;
    }
    assert.equal((await chain.addBlock(encodeBlock({ ...header, nonce: headerBytes.slice(-8) }, template.txs))).status, 'aceito');
  }
  const rows = chain.best.slice(1).map(hex => {
    const { bytes, height } = chain.entries.get(hex);
    return { hex, height, bytes: Array.from(bytes) };
  });
  await page.goto(url + '/fixture');
  await page.evaluate(({ wallet, rows }) => new Promise((resolve, reject) => {
    localStorage.setItem('lumen.keys.teste-1', JSON.stringify(wallet));
    const open = indexedDB.open('lumen-teste-1', 3);
    open.onupgradeneeded = () => {
      const blocks = open.result.createObjectStore('blocks', { keyPath: 'hex' });
      open.result.createObjectStore('payments', { keyPath: 'hex' });
      for (const row of rows) blocks.put(row);
    };
    open.onsuccess = () => { open.result.close(); resolve(); };
    open.onerror = () => reject(open.error);
  }), { wallet: wallet.state, rows });
}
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
      window.qaReceiveWave=async({rate,pcm,discardFirstCopy})=>{const o=await init();const bin=atob(pcm),samples=new Float32Array(bin.length/2);for(let i=0;i<samples.length;i++){let v=bin.charCodeAt(i*2)|(bin.charCodeAt(i*2+1)<<8);if(v&32768)v-=65536;samples[i]=v/32768*.65;}
        if(discardFirstCopy)samples.fill(0,0,samples.length/2);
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
 const lost=new Set();let discardedOffers=0,discardedReceipts=0;
 for(const [from,to] of [[a,b],[b,a]])await from.p.exposeFunction('qaForwardWave',async frame=>{
   const n=++from.frames,key=frame.phase==='send'?'payment':frame.linkPhase;
   const target=quick?['1','auto'].includes(quickLoss)&&from.name==='A'&&key==='payment':direct?from.name==='A'&&key==='payment':from.name==='B'&&['announce','ready'].includes(key)||from.name==='A'&&['accept','payment'].includes(key);
   const lostOffer=dropOffers&&from.name==='B'&&frame.phase==='announce'&&discardedOffers<2;
   if(lostOffer)discardedOffers++;
   const lostReceipt=from.name==='B'&&frame.phase==='ack'&&(dropReceipt==='all'||(dropReceipt==='1'&&!discardedReceipts));
   if(lostReceipt)discardedReceipts++;
   const drop=lostOffer||lostReceipt||target&&!lost.has(key);if(drop)lost.add(key);
   const discardFirstCopy=quick&&quickLoss==='1'&&from.name==='B'&&frame.phase==='ack';
   traces.push({from:from.name,n,seconds:frame.seconds,phase:frame.phase,linkPhase:frame.linkPhase,drop,key,discardFirstCopy,at:performance.now()});console.log('WIRE',JSON.stringify(traces.at(-1)));
   if(!drop)await to.p.evaluate(f=>window.qaReceiveWave(f),{...frame,discardFirstCopy});
 });
 await fundSender(a.p);
 for(const d of [a,b]){
   await d.p.goto(url+(quick?(quickLate?'/?codec=fsk&flow=direct':'/'):directFull?'/?lab=transport&codec=ofdm-full&flow=direct':direct?'/?lab=transport&codec=fsk&flow=direct':full?'/?lab=transport&codec=ofdm-full':ofdm?'/?lab=transport&codec=ofdm':'/?lab=transport&codec=fsk'));
   if (d === a) {
     await d.p.getByRole('button',{name:'acender',exact:true}).click();
     await d.p.getByText('digite sua senha',{exact:true}).waitFor();
     for(const digit of '123456')await d.p.getByRole('button',{name:digit,exact:true}).click();
   } else {
     await d.p.getByRole('button',{name:'acender',exact:true}).click();
     for(let i=0;i<2;i++){await d.p.getByText(i?'repita a senha':'crie uma senha de 6 números',{exact:true}).waitFor();for(const digit of '123456')await d.p.getByRole('button',{name:digit,exact:true}).click();}
   }
   await d.p.locator('.universe-live').waitFor();
 }
 // The sender opens a locally verified history mined at testnet difficulty.
 await a.p.waitForFunction(height=>Number(document.querySelector('.universe-canvas')?.dataset.chainHeight)===height,NET.coinbaseMaturity+1);
 if (quick) {
   const blocks=await a.p.evaluate(async()=>{
     const db=await new Promise((resolve,reject)=>{const req=indexedDB.open('lumen-teste-1');req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);});
     const rows=await new Promise((resolve,reject)=>{const req=db.transaction('blocks').objectStore('blocks').getAll();req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);});
     db.close();return rows.sort((a,b)=>a.height-b.height).map(row=>Array.from(row.bytes));
   });
   const importBlocks=async()=>{
     const {encodeBlocks}=await import('../src/core/packets.js');
     await b.p.goto(url+'/#cadeia');
     await b.p.reload();
     await b.p.getByRole('button',{name:'acender',exact:true}).click();
     for(const digit of '123456')await b.p.getByRole('button',{name:digit,exact:true}).click();
     await b.p.locator('.product-command-menu > summary').click();
     await b.p.locator('.product-command').getByText('Scan · cadeia e confirmações',{exact:true}).click();
     if (!quickShared) {
       await b.p.locator('.scan-history>summary').click();
       await b.p.getByText('Aguardando validação',{exact:true}).first().waitFor();
     }
     await b.p.getByText('Sincronizar blocos',{exact:true}).click();
     const [chooser]=await Promise.all([b.p.waitForEvent('filechooser'),b.p.getByRole('button',{name:'Importar cadeia de arquivo'}).click()]);
     await chooser.setFiles({name:'cadeia.lumen',mimeType:'application/octet-stream',buffer:Buffer.from(encodeBlocks(blocks.map(row=>Uint8Array.from(row))))});
     await b.p.getByText(/blocos:.*aceito/).first().waitFor();
   };
   for(const d of [a,b]){
     await d.p.waitForFunction(()=>!!navigator.serviceWorker.controller);
     await d.ctx.setOffline(true);
     assert.equal(await d.p.evaluate(()=>navigator.onLine),false);
   }
   if(quickShared){await importBlocks();await b.p.getByRole('button',{name:'Voltar ao universo',exact:true}).click();}
   const metrics=await Promise.all([a,b].map(async d=>{
     const cdp=await d.ctx.newCDPSession(d.p);
     await cdp.send('Performance.enable');
     const snapshot=async()=>Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(m=>[m.name,m.value]));
     const before=await snapshot();
     return async()=>{const after=await snapshot();return {taskSeconds:after.TaskDuration-before.TaskDuration,heapMiB:after.JSHeapUsedSize/1048576};};
   }));
   const listen = async () => {
     await b.p.locator('.universe-dock').getByRole('button',{name:'Receber',exact:true}).click();
     await b.p.locator('.channel-choice').getByRole('button',{name:'Som',exact:true}).click();
     await b.p.getByText('Pronto para receber',{exact:true}).waitFor();
     assert.equal(await b.p.getByRole('button',{name:'Som compatível',exact:true}).count(),0);
   };
   if(!quickLate)await listen();
   await a.p.locator('.universe-dock').getByRole('button',{name:'Transferir',exact:true}).click();
   let started=performance.now();
   await a.p.locator('.channel-choice').getByRole('button',{name:'Som',exact:true}).click();
   if(quickLate||dropOffers){
     await a.p.getByText('Som sem resposta',{exact:true}).waitFor({timeout:20000});
     const probes=traces.filter(frame=>frame.from==='A');
     assert.equal(probes.length,2,'a missed pairing uses only two short probes');
     assert.ok(probes.every(frame=>frame.seconds<2));
     if(quickLate)await listen();
     else assert.ok(discardedOffers>0,'the receiver must stay on the session after losing its response');
     started=performance.now();
     await a.p.getByRole('button',{name:'Tentar novamente',exact:true}).click();
   }
   await a.p.locator('input.amount').fill('5');
   const connected=performance.now();
   const firstProbe = traces.find(frame=>frame.from==='A'&&frame.phase==='pairing'&&frame.at>=started);
   assert.ok(firstProbe && firstProbe.at-started>=1800 && firstProbe.at-started<6000,'the short signal starts about two seconds after the gesture');
   assert.equal(await a.p.locator('.product-send').getAttribute('data-payment-codec'),'ofdm-full');
   await a.p.getByRole('button',{name:'assinar',exact:true}).click();
   for(const digit of '12345')await a.p.locator('.pin-sheet').getByRole('button',{name:digit,exact:true}).click();
   const authorized=performance.now();
   await a.p.locator('.pin-sheet').getByRole('button',{name:'6',exact:true}).click();
   if(quickLoss==='1'){
     await a.p.getByText('Enviando pagamento',{exact:true}).waitFor();
     await a.p.getByRole('button',{name:'Tocar',exact:true}).click();
     assert.equal(await a.p.getByRole('button',{name:'Tentar som compatível',exact:true}).count(),0);
     await a.p.getByRole('button',{name:'Reenviar mesmo pagamento',exact:true}).click();
   }
   const senderRecord=a.p.locator('.transaction-record[data-kind="enviado"]');
   const recipientRecord=b.p.locator('.transaction-record[data-kind="recebido"]');
   if(dropReceipt==='all'){
     await recipientRecord.waitFor({timeout:35000});
     await b.p.getByText('Detalhes da transação',{exact:true}).click();
     assert.match(await recipientRecord.locator('.transaction-record-state').innerText(),/recibo sem retorno/);
     await a.p.getByText('Entrega não confirmada',{exact:true}).waitFor({timeout:65000});
     assert.equal(await senderRecord.count(),0);
     assert.ok(await a.p.getByRole('button',{name:'Reenviar mesmo pagamento',exact:true}).isVisible());
     assert.equal(await a.p.getByRole('button',{name:'Tentar som compatível',exact:true}).count(),0);
     await a.p.getByRole('button',{name:'Ver registro',exact:true}).click();
   }
   // Include the bounded recovery window when a shard itself needs retransmission.
   await Promise.all([senderRecord.waitFor({timeout:dropReceipt==='1'?35000:75000}),recipientRecord.waitFor({timeout:75000})]);
   const elapsed=(connected-started+performance.now()-authorized)/1000;
   const renderer=await Promise.all(metrics.map(snapshot=>snapshot()));
   const txid=await a.p.locator('.transaction-record').getAttribute('data-txid');
   assert.equal(txid,await b.p.locator('.transaction-record').getAttribute('data-txid'));
   assert.equal(await a.p.locator('.transaction-record h2').innerText(),dropReceipt==='all'?'Entrega a confirmar':quickShared?'Validado no destino':'Entregue para validação');
   for(const d of [a,b])assert.equal(await d.p.locator('.record-confirmations').innerText(),'0 confirmações na cadeia local');
   assert.equal(await a.p.locator('.record-proof').evaluate(element=>element.open),false);
   assert.equal(await a.p.locator('.transaction-record-state').isVisible(),false);
   await a.p.getByText('Detalhes da transação',{exact:true}).click();
   assert.match(await a.p.locator('.transaction-record-state').innerText(),dropReceipt==='all'?/entrega ainda não confirmada/:quickShared?/validado no destino/:/validação pendente no destino/);
   assert.equal(await a.p.locator('.record-proof code').innerText(),txid);
   await a.p.getByText('Detalhes da transação',{exact:true}).click();
   assert.match(await b.p.locator('.transaction-record h2').innerText(),quickShared?/Pagamento recebido|Incluído em bloco/:/Aguardando validação/);
   assert.equal(await b.p.locator('.record-value').innerText(),quickShared?'+5 LMN':'5 LMN');
   for(const d of [a,b])assert.ok(await d.p.evaluate(()=>window.qaCaptureTracks.length>0&&window.qaCaptureTracks.every(t=>t.readyState==='ended')));
   const payment=traces.filter(x=>x.phase==='send');
   const minimumFrames=quickLoss==='auto'?4:quickLoss==='1'?2:1;
   assert.ok(payment.length >= minimumFrames && payment.length <= 10, 'bounded payment frames and recovery');
   assert.ok(payment.every(x=>x.seconds<4));
   const receipts=traces.filter(x=>x.phase==='ack');
   assert.ok(receipts.length>=1&&receipts.length<=2,'at most one retry of the signed receipt');
   if(dropReceipt)assert.equal(receipts.length,2);
   assert.equal(traces.filter(x=>x.phase==='receipt-return').length,dropReceipt==='all'?0:1);
   if(dropReceipt==='1'){
     assert.equal(discardedReceipts,1,'the complete first receipt is lost');
     assert.equal(payment.length,1,'recover the receipt without retransmitting the transaction');
   }
   if(dropReceipt==='all')assert.equal(discardedReceipts,2);
   if(quickLoss==='1')assert.ok(traces.some(x=>x.discardFirstCopy&&x.seconds>3),'second acoustic copy recovers the missing receipt');
   const emitted=traces.filter(x=>!x.drop).reduce((sum,x)=>sum+x.seconds,0);
   const firstExchange=traces.find(x=>x.from==='A'&&x.phase==='pairing').seconds+
     traces.find(x=>x.from==='B'&&x.phase==='announce').seconds+payment[0].seconds+traces.find(x=>x.phase==='ack').seconds;
   assert.ok(firstExchange<10,'common waveform budget before retransmission');
   await b.p.screenshot({path:out+'/browser-payment-received.png'});
   if(!quickShared){
     await b.p.getByRole('button',{name:'Voltar ao saldo',exact:true}).click();
     assert.equal(await b.p.locator('.universe-balance-value').textContent(),'0,00');
     await importBlocks();
     const row=b.p.locator('.product-confirmation').filter({hasText:'Pagamento recebido'});
     await row.waitFor();
     assert.equal(await row.locator('code').textContent(),txid);
   }
   assert.deepEqual(errors,[]);
   const firstSignalDelay=(firstProbe.at-started)/1000;
   console.log('QUICK PAYMENT',JSON.stringify({elapsed,emitted,firstExchange,firstSignalDelay,quickLoss,quickShared,quickLate,discardedOffers,discardedReceipts,frames:traces.length,renderer}));
   await writeFile(out+'/browser-quick.json',JSON.stringify({passed:true,elapsed,emitted,firstExchange,firstSignalDelay,quickLoss,quickShared,quickLate,discardedOffers,discardedReceipts,renderer,traces},null,2));
 } else {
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
 await b.p.locator('.transfer-notice').getByRole('button',{name:'Retomar'}).click();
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
 await a.p.locator('.transfer-notice').getByRole('button',{name:'Retomar'}).click();
 await a.p.waitForFunction(()=>document.querySelector('.product-send')?.dataset.phase==='listen',{},{timeout:480000});
 assert.equal(await a.p.locator('.conversation-content>.tx:visible').count(),0);
 assert.equal(await a.p.locator('.conversation-content>.rx:visible').count(),1);
 await b.p.getByRole('button',{name:'Voltar ao universo',exact:true}).click();
 await b.p.locator('.transfer-notice').waitFor();
 await b.p.locator('.transaction-record[data-kind="recebido"]').waitFor({timeout:180000});
 await a.p.locator('.transaction-record[data-kind="enviado"]').waitFor({timeout:35000});
 assert.match(await b.p.locator('.record-value').innerText(),/\+5/);
 assert.equal(await a.p.locator('.transaction-record').getAttribute('data-txid'),await b.p.locator('.transaction-record').getAttribute('data-txid'));
 assert.equal(await a.p.locator('.transaction-record h2').innerText(),'Recebimento sinalizado');
 assert.equal(await a.p.locator('.transaction-record-state').isVisible(),false);
 await a.p.getByText('Detalhes da transação',{exact:true}).click();
 assert.match(await a.p.locator('.transaction-record-state').innerText(),/não autenticado/);
 await a.p.getByText('Detalhes da transação',{exact:true}).click();
 const framesAtEnd=traces.length;await new Promise(r=>setTimeout(r,8000));
 assert.equal(traces.length,framesAtEnd,'no sound after terminal records');
 for(const d of [a,b]){assert.equal(await d.p.locator('.conversation-flow,.rx,.tx').count(),0,'no communication UI remains');assert.ok(await d.p.evaluate(()=>window.qaCaptureTracks.length>0&&window.qaCaptureTracks.every(t=>t.readyState==='ended')),'all captured microphone tracks must end');}
 assert.equal(traces.filter(x=>x.phase==='ack').length,1,'exactly one receipt');
 if(direct){assert.equal(traces.filter(x=>x.phase==='announce').length,1,'one destination announcement');assert.equal(traces.filter(x=>x.phase==='pairing').length,0,'no handshake');if(directFull){assert.equal(traces.find(x=>x.phase==='announce').seconds,traces.find(x=>x.phase==='ack').seconds,'same short waveform for address and receipt');}}else assert.ok(lost.has('announce')&&lost.has('accept')&&lost.has('ready'),'lost initial probe, acceptance and readiness must recover');
 assert.ok(lost.has('payment'),'payment fragment lost');
 if(full){const payment=traces.filter(x=>x.phase==='send'),ack=traces.filter(x=>x.phase==='ack');assert.ok(payment.length>0&&payment.every(x=>x.seconds<4),'payment must actually use short OFDM frames');assert.ok(ack.length===1&&ack[0].seconds<4,'receipt must use OFDM');}
 assert.ok(traces.filter(x=>x.from==='B'&&!x.drop).length>=3,'discovery, repair, ACK');
 await a.p.screenshot({path:out+'/browser-sent-receipt.png',fullPage:true});
 await b.p.screenshot({path:out+'/browser-payment-received.png',fullPage:true});
 assert.deepEqual(errors,[]);
 console.log('BROWSER LINK SUCCESS: virtual PCM, '+(direct?'one destination announcement, lost fragment':'lost probe, acceptance, readiness and fragment')+', signature/PIN, accepted value, single unauthenticated receipt, terminal records and no subsequent sound');
 await writeFile(out+'/browser-link.json',JSON.stringify({passed:true,traces},null,2));
 }
}catch(e){
 console.error('BROWSER LINK FAILED',e.message,JSON.stringify(traces),errors);
 for(const d of [a,b].filter(Boolean)){try{await d.p.screenshot({path:out+'/FAILED-'+d.name+'.png',fullPage:true});console.error(d.name,await d.p.locator('body').innerText());if(quick) console.error(await d.p.evaluate(()=>JSON.parse(localStorage.getItem('lumen.diagnostic.v1'))?.events.slice(-24)));}catch{}}
 await writeFile(out+'/browser-link.json',JSON.stringify({passed:false,error:e.message,traces,errors},null,2));throw e;
}finally{clearTimeout(deadline);await browser.close();await new Promise(r=>server.close(r));}
