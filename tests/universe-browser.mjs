import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {createServer} from 'node:http';
import {readFile,mkdir} from 'node:fs/promises';
import {resolve,extname} from 'node:path';
import {Chain} from '../src/core/chain.js';
import {radioReply,radioRequest} from '../src/transport/radio.js';
import {decodePacket} from '../src/core/packets.js';
import {packetArchive} from '../src/transport/archive.js';
import {makeEvent,KIND_BLOCK} from '../src/transport/nostr.js';
const dist=resolve('dist'),out=resolve('qa-universe');await mkdir(out,{recursive:true});
const server=createServer(async(req,res)=>{try{
  const path=new URL(req.url,'http://localhost').pathname;
  const file=resolve(dist,'.'+(path==='/'?'/index.html':path));
  if(!file.startsWith(dist+'/'))throw Error('path');
  res.setHeader('Content-Type',({'.html':'text/html','.js':'text/javascript','.webmanifest':'application/manifest+json','.svg':'image/svg+xml'})[extname(file)]||'application/octet-stream');
  res.end(await readFile(file));
}catch{res.writeHead(404);res.end();}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const url='http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch({headless:true,args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream']});
const deadline=setTimeout(()=>{console.error('universe browser timeout');process.exit(1);},360000);
try{
 const ctx=await browser.newContext({viewport:{width:1902,height:857},deviceScaleFactor:1,hasTouch:true,isMobile:false,reducedMotion:'no-preference'});
 await ctx.addInitScript(()=>{
   const NativeWorker=window.Worker;
   window.qaMiningWorkers={active:0,max:0};
   window.Worker=class extends NativeWorker{
     constructor(...args){super(...args);this.counted=true;window.qaMiningWorkers.active++;window.qaMiningWorkers.max=Math.max(window.qaMiningWorkers.max,window.qaMiningWorkers.active);}
     terminate(){if(this.counted){this.counted=false;window.qaMiningWorkers.active--;}super.terminate();}
   };
 });
 const external=[],sockets=[],relays=[],closed=[];
 await ctx.route('**/*',r=>{if(r.request().url().startsWith(url))return r.continue();external.push(r.request().url());return r.abort();});
 await ctx.routeWebSocket(/.*/,ws=>{
   sockets.push(ws.url());relays.push(ws);
   ws.onClose(()=>closed.push(ws.url()));
   ws.onMessage(raw=>{
     const [type,id]=JSON.parse(raw);
     if(type==='REQ')ws.send(JSON.stringify(['EOSE',id]));
   });
 });
 const p=await ctx.newPage();const errors=[];p.on('pageerror',e=>errors.push(e.message));
 await p.goto(url,{timeout:15000});
 try{await p.getByRole('button',{name:'acender',exact:true}).waitFor({timeout:15000});}catch(e){console.error('STARTUP ERRORS',errors);await p.screenshot({path:out+'/FAILED-startup.png'});throw e;}
 assert.ok(await p.locator('body').evaluate(e=>e.classList.contains('auth-shell')));
 assert.ok(await p.locator('.brand').isDisabled());
 await p.setViewportSize({width:390,height:844});
 await p.screenshot({path:out+'/material-opening-mobile.png',fullPage:true});
 await p.getByRole('button',{name:'acender',exact:true}).click();
 for(let round=0;round<2;round++){
   await p.getByText(round?'repita a senha':'crie uma senha de 6 números',{exact:true}).waitFor({timeout:20000});
   assert.ok(await p.locator('.brand').isDisabled());
   assert.equal(await p.locator('.top .net:visible,.product-dock:visible').count(),0);
   await p.screenshot({path:out+'/material-pin-'+round+'-mobile.png',fullPage:true});
   for(const digit of '123456')await p.getByRole('button',{name:digit,exact:true}).click();
 }
 // Unlock/setup now lands directly in the immersive home, not a separate preview.
 await p.locator('.universe-live').waitFor({timeout:20000});
 await p.locator('.universe-live').waitFor({timeout:10000});
 await p.getByText('Rede de teste · LMN sem valor',{exact:true}).waitFor();
 assert.deepEqual(await p.evaluate(()=>[localStorage.getItem('lumen.net.v'),localStorage.getItem('lumen.net.on')]),['3','0']);
 assert.deepEqual(sockets,[],'fresh wallet must not contact external relays');assert.deepEqual(external,[],'fresh wallet must not request external resources');
 const networkSwitch=p.getByRole('switch',{name:'Internet do LUMEN'});
 const syncBadge=p.locator('.universe-verification');
 assert.equal(await networkSwitch.getAttribute('aria-checked'),'false');
 await p.getByText('Sincronização pendente',{exact:true}).waitFor();
 const code=await readFile(new URL('../src/vendor/noble-schnorr.js',import.meta.url),'utf8');
 globalThis.nobleSchnorr=new Function(`${code}; return nobleSchnorr;`)();
 const origin=await new Chain().init();
 const tip=origin.tip;
 const event=await makeEvent(new Uint8Array(32).fill(7),KIND_BLOCK,[['t','lumen-teste-1'],['x',tip.hex]],Buffer.from(tip.bytes).toString('base64'));
 await networkSwitch.click();
 await p.waitForFunction(()=>document.querySelector('.top .net').textContent.includes('3/3'));
 assert.equal(await syncBadge.getAttribute('data-verified'),'false');
 for(const ws of relays)ws.send(JSON.stringify(['EVENT','lumen',event]));
 await p.getByText('Verificado via internet',{exact:true}).waitFor();
 await networkSwitch.click();
 await p.getByText('Sincronização pendente',{exact:true}).waitFor();
 assert.equal(await networkSwitch.getAttribute('aria-checked'),'false');
 assert.equal(await p.evaluate(()=>localStorage.getItem('lumen.net.on')),'0');
 assert.equal(closed.length,3);
 console.log('✓ Universe internet switch closed all simulated relays; only signed matching evidence turned the status green.');
 // Regression: check the FIRST entry at the user's desktop size, before any resize.
 // Inspect the backing buffer and rendered pixels, not just the CSS rectangle.
 async function assertScene(name){
   await p.waitForTimeout(500);
   const stats=await p.locator('.universe-canvas').evaluate(c=>{
     const r=c.getBoundingClientRect(),g=c.getContext('2d'),w=c.width,h=c.height;
     const pixels=g.getImageData(0,0,w,h).data;
     let dx=0,dy=0,count=0,bright=0;
     const at=(x,y)=>{const i=(y*w+x)*4;return (pixels[i]+pixels[i+1]+pixels[i+2])/3;};
     for(let y=1;y<h-1;y++)for(let x=1;x<w-1;x++){
       const v=at(x,y);dx+=Math.abs(v-at(x+1,y));dy+=Math.abs(v-at(x,y+1));if(v>75)bright++;count++;
     }
     return {w,h,cssW:r.width,cssH:r.height,dx:dx/Math.max(1,count),dy:dy/Math.max(1,count),bright,aspectError:Math.abs((w/h)/(r.width/r.height)-1)};
   });
   await p.screenshot({path:out+'/'+name+'.png'});
   console.log('PIXELS '+name+' '+JSON.stringify(stats));
   assert.ok(stats.w>=100&&stats.h>=100&&stats.aspectError<.025,name+' invalid backing buffer '+JSON.stringify(stats));
   assert.ok(stats.dy>.025&&stats.dx>.025&&stats.dy/stats.dx>.08,name+' blank or vertically stretched render '+JSON.stringify(stats));
   assert.ok(stats.bright>20,name+' no discernible stars or blocks');
 }
 await p.setViewportSize({width:1902,height:857});
 await assertScene('first-entry-desktop-no-resize');
 assert.equal(await p.locator('.universe-canvas').getAttribute('data-visual-blocks'),'0','idle scene must contain no blocks');
 assert.equal(await p.locator('.universe-live .product-command-menu').evaluate(e=>e.open),false);
 assert.equal(await p.getByText('Saldo disponível',{exact:true}).count(),0);
 assert.equal(await p.getByText('Guardar minhas palavras',{exact:true}).count(),0);
 assert.equal(await p.locator('[aria-label="Explorar universo"], [aria-label="Aproximar"], [aria-label="Afastar"]').count(),0);
 const assertIconHome=async()=>{
   const order=await p.locator('.universe-dock button').evaluateAll(es=>es.map(e=>({label:e.getAttribute('aria-label'),text:e.innerText,rect:e.getBoundingClientRect().toJSON()})));
   assert.deepEqual(order.map(e=>e.label),['Transferir','Receber']);
   assert.ok(order.every(e=>!e.text.trim()&&e.rect.width>=44&&e.rect.height>=44),'large icon-only primary actions');
   assert.ok(order[0].rect.x<order[1].rect.x&&Math.abs(order[0].rect.y-order[1].rect.y)<2&&order[1].rect.x-order[0].rect.x-order[0].rect.width>=14,'separate matte arrow keys');
   assert.equal(await p.locator('.analog-key .analog-cap').count(),0,'no enclosing key cap');
   const keys=await p.locator('.universe-tools .material-command').evaluateAll(es=>es.map(e=>{
     const rect=e.getBoundingClientRect();
     return {label:e.getAttribute('aria-label'), text:e.innerText, rect:rect.toJSON(),
       hit:e.contains(document.elementFromPoint(rect.x+rect.width/2,rect.y+rect.height/2))};
   }));
   assert.deepEqual(keys.map(key=>key.label),['Carteira','Internet do LUMEN','Operações','Estação de rádio','Mineração']);
   const width=await p.evaluate(()=>innerWidth);
   assert.ok(keys.every(({rect,text,hit})=>rect.x>width/2&&rect.width>=44&&rect.height>=44&&!text.trim()&&hit),'right-hand controls are independent and tappable');
   assert.ok(keys.every(({rect},i)=>rect.x===keys[0].rect.x&&(!i||rect.y>keys[i-1].rect.bottom)),'single right column');
 };
 const menu=p.locator('.universe-tools .product-command-menu');
 const menuTrigger=menu.locator(':scope > summary');
 const openLocalBlocks=async()=>{
   await menuTrigger.click();
   await menu.getByText('Blocos locais',{exact:true}).click();
   await p.locator('.universe-list button').first().waitFor();
 };
 const assertIssuanceFits=async page=>{
   const amounts=page.locator('.issuance .stats b');
   assert.equal(await amounts.count(),3);
   assert.ok(await amounts.evaluateAll(items=>items.every(item=>{
     const range=document.createRange();range.selectNodeContents(item);
     const rects=range.getClientRects(), row=item.parentElement.getBoundingClientRect();
     return rects.length===1&&rects[0].left>=row.left&&rects[0].right<=row.right;
   })),'precise amounts must fit each row');
 };
 await assertIconHome();
 await p.locator('.universe-dock').getByRole('button',{name:'Transferir',exact:true}).click();
 await p.locator('.product-send .channel-choice').waitFor();
 await p.getByRole('button',{name:'Voltar ao universo',exact:true}).click();
 await p.locator('.universe-dock').getByRole('button',{name:'Receber',exact:true}).click();
 await p.locator('.product-receive .channel-choice').waitFor();
 await p.getByRole('button',{name:'Voltar ao universo',exact:true}).click();
 await p.locator('.universe-live').waitFor();

 await openLocalBlocks();
 await p.locator('.universe-list button').first().click();
 assert.match(await p.locator('.universe-detail').innerText(),/Bloco #0/);
 assert.match(await p.locator('.universe-detail').innerText(),/Validado na cadeia local/);
 await p.getByRole('button',{name:'Fechar detalhes'}).click();
 for(const [width,height] of [[320,568],[390,844],[844,390],[1042,852],[1440,900]]){
  await p.setViewportSize({width,height});await p.waitForTimeout(180);
  const box=await p.locator('.universe-canvas').boundingBox();
  assert.ok(Math.abs(box.x)<1&&Math.abs(box.y)<1&&Math.abs(box.width-width)<1&&Math.abs(box.height-height)<1,'canvas must fill viewport');
  assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'horizontal overflow');
  await assertIconHome();
  await assertScene(width+'x'+height);
  await menuTrigger.click();
  await p.locator('.universe-live .product-command').getByText('Scan · cadeia e confirmações',{exact:true}).waitFor({state:'visible'});
  await p.screenshot({path:out+'/universe-commands-'+width+'x'+height+'.png'});
  await p.keyboard.press('Escape');
  assert.equal(await p.locator('.universe-live .product-command-menu').evaluate(e=>e.open),false);
 }
 await p.setViewportSize({width:390,height:844});
 const canvas=p.locator('.universe-canvas');
 await p.mouse.move(180,430);
 for(let i=0;i<3;i++)await p.mouse.wheel(0,-650);
 await p.waitForFunction(()=>Number(document.querySelector('.universe-canvas').dataset.depth)>0);
 await canvas.press('Home');
 await p.waitForFunction(()=>document.querySelector('.universe-canvas').dataset.depth==='0');
 const touch=await ctx.newCDPSession(p);
 const fingers=(left,right)=>[{x:left,y:420,id:1},{x:right,y:420,id:2}];
 await touch.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:fingers(170,198)});
 await touch.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:fingers(115,255)});
 await touch.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:fingers(56,313)});
 await touch.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
 await touch.detach();
 await p.waitForFunction(()=>Number(document.querySelector('.universe-canvas').dataset.depth)>0);
 await canvas.press('Home');
 await p.waitForFunction(()=>document.querySelector('.universe-canvas').dataset.depth==='0');
 assert.equal(await p.getByRole('button',{name:'Mineração'}).getAttribute('aria-pressed'),'false','gesture does not start mining');
 // Wallet and mining are transformations of the same canvas, including in offline mode.
 await ctx.setOffline(true);
 await p.evaluate(()=>{window.qaCanvas=document.querySelector('.universe-canvas');});
 await p.getByRole('button',{name:'Carteira',exact:true}).click();
 await p.locator('.universe-wallet').waitFor();
 assert.ok(await p.evaluate(()=>window.qaCanvas===document.querySelector('.universe-canvas')),'wallet must not remount the universe');
 assert.equal(await p.locator('.phrase').textContent(),'','secret must not exist in the DOM before PIN');
 await p.getByRole('region',{name:'Minha carteira'}).getByRole('button',{name:'Guardar minhas palavras'}).click();
 await p.locator('.pin-sheet').waitFor();
 for(const digit of '123456')await p.locator('.pin-sheet').getByRole('button',{name:digit,exact:true}).click();
 await p.locator('.phrase:not(.blur)').waitFor();
 assert.equal(await p.locator('.phrase>span').count(),9);
 // Never record the secret phrase in screenshot artifacts.
 await p.getByRole('button',{name:'Anotei no papel'}).click();
 assert.equal(await p.locator('.phrase').textContent(),'');
 await p.getByRole('button',{name:'Frase secreta',exact:true}).waitFor();
 await p.screenshot({path:out+'/wallet-integrated.png'});
 await p.getByRole('button',{name:'Fechar carteira'}).click();
 assert.equal(await p.locator('.phrase').count(),0,'secret panel must be destroyed');
 assert.ok(await p.evaluate(()=>window.qaCanvas===document.querySelector('.universe-canvas')));
 await assertScene('offline-reentry-no-resize');
 const mine=p.getByRole('button',{name:'Mineração'});
 await p.mouse.click(180,430);
 assert.equal(await mine.getAttribute('aria-pressed'),'false','the center is only the scene');
 await mine.click();
 await p.waitForFunction(()=>document.querySelector('.main-mine')?.getAttribute('aria-pressed')==='true');
 await p.waitForFunction(()=>document.querySelector('.universe-live')?.classList.contains('mining-active'),{},{timeout:20000});
 await p.waitForFunction(()=>document.querySelector('.universe-mine-state')?.textContent.includes('Minerando'),{},{timeout:20000});
 assert.ok(await p.locator('.universe-canvas').evaluate(canvas=>Number(canvas.dataset.visualBlocks)<=Number(canvas.dataset.chainHeight)),'only accepted blocks have cube geometry');
 await p.screenshot({path:out+'/candidate-forming.png'});
 await p.waitForFunction(()=>Number(document.querySelector('.universe-canvas')?.dataset.chainHeight)>=3,{},{timeout:90000});
 assert.ok(await p.locator('.universe-canvas').evaluate(canvas=>Number(canvas.dataset.visualBlocks)<=Number(canvas.dataset.chainHeight)));
 assert.ok(await p.evaluate(()=>window.qaCanvas===document.querySelector('.universe-canvas')),'mining must not remount the universe');
 await p.evaluate(()=>{
   const original=CanvasRenderingContext2D.prototype.drawImage;
   window.cubeDraws={count:0,right:0};
   CanvasRenderingContext2D.prototype.drawImage=function(image,...bounds){
     if(this.canvas.classList.contains('universe-canvas')&&image instanceof HTMLCanvasElement&&bounds.length===4){
       window.cubeDraws.count++;
       window.cubeDraws.right=Math.max(window.cubeDraws.right,bounds[0]+bounds[2]);
     }
     return original.call(this,image,...bounds);
   };
 });
 await p.waitForFunction(()=>window.cubeDraws.count>5);
 await p.mouse.move(172,410);await p.mouse.down();await p.mouse.move(303,410,{steps:8});await p.mouse.up();
 await openLocalBlocks();
 assert.ok(await p.locator('.universe-list button').count()>=4);
 const panel=menu.locator('.product-command-panel');
 assert.equal(await panel.evaluate(e=>getComputedStyle(e).backgroundColor),'rgb(21, 23, 27)','cubes cannot show through the open menu');
 assert.ok(await p.evaluate(()=>window.cubeDraws.right<document.querySelector('.universe-tools').getBoundingClientRect().left),'animated cubes stay out of the control column after dragging');
 await p.keyboard.press('Escape');
 await canvas.press('Home');
 await p.setViewportSize({width:1440,height:900});await assertScene('live-mining-desktop');
 await p.setViewportSize({width:390,height:844});await assertScene('live-mining-mobile');
 await mine.press('Space');
 await p.waitForFunction(()=>document.querySelector('.main-mine')?.getAttribute('aria-pressed')==='false');
 assert.equal(await p.locator('.universe-live.mining-active').count(),0);
 await p.waitForFunction(()=>document.querySelector('.universe-canvas')?.dataset.visualBlocks==='0');
 assert.deepEqual(await p.evaluate(()=>window.qaMiningWorkers),{active:0,max:1},'mineração usa um trabalhador e libera ao parar');
 await mine.click();
 await p.waitForFunction(()=>window.qaMiningWorkers.active===1);
 for(const [button,screen] of [['Transferir','.product-send'],['Receber','.product-receive'],['Estação de rádio','.radio-station']]){
   await p.getByRole('button',{name:button,exact:true}).click();
   await p.locator(screen).waitFor();
   await p.waitForFunction(()=>window.qaMiningWorkers.active===1,undefined,{timeout:4000});
   await p.getByRole('button',{name:'Voltar ao universo',exact:true}).click();
   assert.equal(await mine.getAttribute('aria-pressed'),'true');
 }
 await p.clock.install();
 await p.evaluate(()=>{
   Object.defineProperty(document,'hidden',{configurable:true,value:true});
   document.dispatchEvent(new Event('visibilitychange'));
 });
 await p.waitForFunction(()=>window.qaMiningWorkers.active===1,undefined,{timeout:4000});
 await p.clock.fastForward(65_000);
 await p.getByText('digite sua senha',{exact:true}).waitFor();
 await p.waitForFunction(()=>window.qaMiningWorkers.active===1,undefined,{timeout:4000});
 await p.evaluate(()=>{delete document.hidden;document.dispatchEvent(new Event('visibilitychange'));});
 for(const digit of '123456')await p.getByRole('button',{name:digit,exact:true}).click();
 assert.equal(await mine.getAttribute('aria-pressed'),'true');
 await mine.click();
 assert.equal(await mine.getAttribute('aria-pressed'),'false');
 assert.equal(await p.evaluate(()=>window.qaMiningWorkers.active),0);
 console.log('✓ O mesmo minerador continua em Enviar, Receber, Rádio e durante o bloqueio da carteira até o comando de parada.');
 await p.screenshot({path:out+'/universe-after-mining-no-blocks.png'});
 assert.equal(await p.locator('.screen.mine,.screen.home,.product-dock:visible').count(),0,'duplicate screens absent');
 const openCommand=async label=>{
  assert.equal(await menu.evaluate(e=>e.open),false);
  await menuTrigger.click();
  await menu.locator('.product-command').getByText(label,{exact:true}).click();
 };
 for(const [width,height] of [[320,568],[390,844],[844,390],[1042,852],[1440,900]]){
  await p.setViewportSize({width,height});
  for(const [tile,selector] of [['Transferir','.product-send'],['Receber','.product-receive'],['Scan · cadeia e confirmações','.screen.chain']]){
   if(tile.startsWith('Scan'))await openCommand(tile);else await p.locator('.universe-dock').getByRole('button',{name:tile,exact:true}).click();
   await p.locator(selector).waitFor();
   if(tile==='Receber'||tile==='Transferir'){await p.locator('.channel-choice').waitFor();assert.equal(await p.locator('.channel-choice button').count(),5);assert.equal(await p.locator('.channel-choice').innerText(),'');}
   if(tile.startsWith('Scan')){
    await assertIssuanceFits(p);
    await p.locator('.scan-history>summary').click();
    assert.match(await p.locator('.product-confirmations').innerText(),/Ainda não há transferências/);
    await p.locator('.scan-history>summary').click();
    await p.locator('.screen.chain .nrow').first().click();
    await p.locator('.chain-view .verdict').waitFor();
   }
   assert.equal(await p.locator('.product-dock:visible').count(),0,'single return navigation');
   await p.screenshot({path:out+'/unified-'+tile.split(' ')[0]+'-'+width+'x'+height+'.png',fullPage:true});
   assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),tile+' overflow '+width);
   await p.getByRole('button',{name:'Voltar ao universo',exact:true}).click();
  }
  await p.getByRole('button',{name:'Carteira',exact:true}).click();
  assert.equal(await p.locator('.phrase').textContent(),'');
  await p.screenshot({path:out+'/unified-wallet-'+width+'x'+height+'.png'});
  await p.getByRole('button',{name:'Fechar carteira'}).click();
 }
 await openCommand('Scan · cadeia e confirmações');
 await p.getByText('Sincronizar blocos',{exact:true}).click();
 const [chainExport] = await Promise.all([
   p.waitForEvent('download'),p.getByTitle('Exportar a cadeia inteira (arquivo)').click(),
 ]);
 const archive = await readFile(await chainExport.path());
 const localIssuance = await p.getByRole('region',{name:'Emissão verificada'}).innerText();
 const localBlocks = await p.getByRole('region',{name:'Emissão verificada'}).getAttribute('data-block-count');
 assert.equal(Number(localBlocks),decodePacket(archive).blocks.length,'the displayed count matches the exported active chain');
 await p.getByRole('button',{name:'Voltar ao universo',exact:true}).click();
 await openCommand('Trancar');
 await p.locator('.genesis.locked').waitFor();
 await p.setViewportSize({width:390,height:844});
 assert.equal(await p.locator('.universe-live,.phrase,.pin-sheet,.product-dock:visible').count(),0);
 await p.screenshot({path:out+'/material-locked-mobile.png',fullPage:true});
 assert.deepEqual(errors,[]);
 await ctx.close();
 const publicScan = await browser.newContext({viewport:{width:320,height:568}});
 const publicPage = await publicScan.newPage();
 await publicPage.goto(`${url}/#scan`);
 await publicPage.getByRole('heading',{name:'LUMEN Scan'}).waitFor();
 await publicPage.getByText(/só tem o bloco inicial/).waitFor();
 assert.equal(await publicPage.getByRole('region',{name:'Emissão verificada'}).getAttribute('data-block-count'),'0');
 const [file] = await Promise.all([
   publicPage.waitForEvent('filechooser'), publicPage.getByRole('button',{name:'Conferir arquivo .lumen'}).click(),
 ]);
 await file.setFiles({name:'cadeia.lumen',mimeType:'application/octet-stream',buffer:archive});
 await publicPage.getByRole('status').filter({hasText:/[1-9]\d* blocos novos processados/}).waitFor();
 assert.equal(await publicPage.getByRole('region',{name:'Emissão verificada'}).innerText(), localIssuance);
 assert.equal(await publicPage.getByRole('region',{name:'Emissão verificada'}).getAttribute('data-block-count'), localBlocks);
 await assertIssuanceFits(publicPage);
 await publicPage.setViewportSize({width:1042,height:852});
 await assertIssuanceFits(publicPage);
 await publicPage.setViewportSize({width:320,height:568});
 assert.equal(await publicPage.evaluate(()=>localStorage.getItem('lumen.keys.teste-1')),null);
 assert.ok(await publicPage.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'public Scan fits a small screen');
 await publicPage.getByRole('button',{name:'Abrir carteira'}).click();
 await publicPage.getByRole('button',{name:'acender',exact:true}).waitFor();
 await publicScan.close();
 console.log('✓ Public Scan verified the exported chain and reproduced its issuance without a wallet.');
 // Real browser APIs with fake physical input. No claims of air-channel/hardware testing.
 // Verify the virtual device independently of LUMEN. No mocked getUserMedia success.
 const probe=await browser.newContext({permissions:['microphone']});
 const pp=await probe.newPage();await pp.goto(url);
 const device=await pp.evaluate(async()=>{try{const s=await navigator.mediaDevices.getUserMedia({audio:true});const tracks=s.getAudioTracks();const live=tracks.some(t=>t.readyState==='live');s.getTracks().forEach(t=>t.stop());return {live,count:tracks.length};}catch(e){return {live:false,name:e.name,message:e.message};}});
 console.log('BROWSER MICROPHONE PREFLIGHT '+JSON.stringify(device));await probe.close();
 assert.ok(device.live,'Virtual microphone unavailable independently of LUMEN: '+JSON.stringify(device));
 const audio=await browser.newContext({viewport:{width:390,height:844},permissions:['microphone','camera']});
 await audio.addInitScript(()=>{
   localStorage.setItem('lumen.net.v','2');localStorage.setItem('lumen.net.on','0');
   window.qaMedia={requests:0,tracks:[],played:0,errors:[]};
   const real=navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
   navigator.mediaDevices.getUserMedia=opts=>{window.qaMedia.requests++;return real(opts).then(s=>{window.qaMedia.tracks.push(...s.getTracks());return s;},e=>{window.qaMedia.errors.push({name:e.name,message:e.message,constraint:e.constraint});throw e;});};
   const play=AudioBufferSourceNode.prototype.start;
   AudioBufferSourceNode.prototype.start=function(...args){window.qaMedia.played++;return play.apply(this,args);};
 });
 await audio.route('**/*',r=>r.request().url().startsWith(url)?r.continue():r.abort());
 const ap=await audio.newPage();const ae=[];ap.on('pageerror',e=>ae.push(e.message));
 // Exercise the retained receive-announces-first path with the independent fake-device preflight.
 // The default request/reply path is covered with two browsers in acoustic-browser.mjs.
 await ap.goto(url+'/?lab=transport&codec=fsk');await ap.getByRole('button',{name:'acender',exact:true}).click();
 for(let i=0;i<2;i++){await ap.getByText(i?'repita a senha':'crie uma senha de 6 números',{exact:true}).waitFor();for(const digit of '123456')await ap.getByRole('button',{name:digit,exact:true}).click();}
 await ap.locator('.universe-dock').getByRole('button',{name:'Transferir',exact:true}).click();
 const mediaCheck=async(name,condition)=>{
   try{await ap.waitForFunction(condition,{},{timeout:15000});}
   catch(e){console.error('AUDIO DIAGNOSTIC '+name+' '+JSON.stringify(await ap.evaluate(()=>({requests:window.qaMedia.requests,mediaErrors:window.qaMedia.errors,played:window.qaMedia.played,tracks:window.qaMedia.tracks.map(t=>({state:t.readyState,muted:t.muted,enabled:t.enabled})),hardware:document.querySelector('.rx-body')?.dataset.micState,status:document.querySelector('.rx .status')?.textContent,secure:isSecureContext,activation:navigator.userActivation?.hasBeenActive,transmit:document.querySelector('.tx .meta')?.textContent}))),ae);await ap.screenshot({path:out+'/FAILED-'+name+'.png',fullPage:true});throw e;}
 };
 await ap.locator('.channel-choice').waitFor();assert.deepEqual(await ap.evaluate(()=>[window.qaMedia.requests,window.qaMedia.played]),[0,0]);
 await ap.locator('.channel-choice').getByRole('button',{name:'Som',exact:true}).click();
 await mediaCheck('send-listening',()=>window.qaMedia.requests===1&&window.qaMedia.tracks.some(t=>t.readyState==='live')&&document.querySelector('.rx-body')?.dataset.micState==='active');
 await ap.screenshot({path:out+'/sound-send-listening.png',fullPage:true});
 await ap.getByRole('button',{name:'Voltar ao universo',exact:true}).click();
 await ap.waitForFunction(()=>window.qaMedia.tracks.every(t=>t.readyState==='ended'));
 await ap.locator('.universe-dock').getByRole('button',{name:'Receber',exact:true}).click();
 await ap.locator('.channel-choice').waitFor();assert.deepEqual(await ap.evaluate(()=>[window.qaMedia.requests,window.qaMedia.played]),[1,0]);
 await ap.locator('.channel-choice').getByRole('button',{name:'Som',exact:true}).click();
 await mediaCheck('receive-playing',()=>window.qaMedia.requests===2&&window.qaMedia.played>0&&window.qaMedia.tracks.some(t=>t.readyState==='live')&&document.querySelector('.rx-body')?.dataset.micState==='active');
 await ap.screenshot({path:out+'/sound-receive-active.png',fullPage:true});
 await ap.getByRole('button',{name:'Voltar ao universo',exact:true}).click();
 await ap.waitForFunction(()=>window.qaMedia.tracks.every(t=>t.readyState==='ended'));
 await ap.locator('.universe-dock').getByRole('button',{name:'Receber',exact:true}).click();
 await ap.locator('.channel-choice').getByRole('button',{name:'QR',exact:true}).click();
 const qr=ap.locator('.product-receive canvas.qr');
 await qr.waitFor();
 const frame=await qr.evaluate(async canvas=>{
   await new Promise(resolve=>requestAnimationFrame(resolve));
   const {width,height}=canvas;
   const image=canvas.getContext('2d').getImageData(0,0,width,height);
   const data=window.jsQR(image.data,width,height)?.data;
   let redraws=0;
   const observer=new MutationObserver(records=>{redraws+=records.length;});
   observer.observe(canvas,{attributes:true,attributeFilter:['width','height']});
   await new Promise(resolve=>setTimeout(resolve,650));observer.disconnect();
   return {data,redraws};
 });
 assert.match(frame.data,/^LQ:/);
 assert.equal(Buffer.from(frame.data.slice(3),'base64')[1],1,'receiving address fits one QR frame');
 assert.equal(frame.redraws,0,'single QR stays stable');
 await ap.getByRole('button',{name:'Ler pagamento por QR',exact:true}).click();
 await mediaCheck('camera-live',()=>window.qaMedia.tracks.some(t=>t.kind==='video'&&t.readyState==='live'));
 await ap.getByRole('button',{name:'Voltar ao universo',exact:true}).click();
 await ap.waitForFunction(()=>window.qaMedia.tracks.every(t=>t.readyState==='ended'));
 const beforeRadio=await ap.evaluate(()=>window.qaMedia.requests);
 await ap.locator('.universe-dock').getByRole('button',{name:'Receber',exact:true}).click();
 await ap.locator('.channel-choice').getByRole('button',{name:'Rádio',exact:true}).click();
 await ap.getByRole('heading',{name:'Estação de rádio'}).waitFor();
 assert.equal(await ap.evaluate(()=>window.qaMedia.requests),beforeRadio,'radio needs an explicit listening gesture');
 await ap.getByText('Sincronização por rádio pendente',{exact:true}).waitFor();
 await ap.getByRole('button',{name:'Escutar rádio',exact:true}).click();
 await mediaCheck('radio-listening',()=>document.querySelector('.radio-antenna')?.dataset.signal==='listening'&&window.qaMedia.tracks.some(t=>t.kind==='audio'&&t.readyState==='live'));
 await ap.getByRole('button',{name:'Parar escuta',exact:true}).click();
 await ap.waitForFunction(()=>window.qaMedia.tracks.every(t=>t.readyState==='ended'));
 const station=await new Chain().init();
 const reply=radioReply(station,decodePacket(radioRequest(station)).hashes).packet;
 const wav=await packetArchive(reply,{repeat:1});
 await ap.getByText('Importar pacote ou gravação',{exact:true}).click();
 const [radioFile]=await Promise.all([ap.waitForEvent('filechooser'),ap.locator('.radio-station').getByText('.wav · .mp3 · gravação',{exact:true}).click()]);
 await radioFile.setFiles({name:'estacao.wav',mimeType:'audio/wav',buffer:Buffer.from(await wav.blob.arrayBuffer())});
 await ap.getByText('Sincronizado com a ponta anunciada · #0',{exact:true}).waitFor();
 await ap.getByRole('button',{name:'Voltar ao universo',exact:true}).click();
 assert.equal(await ap.locator('.universe-radio').getAttribute('data-synchronized'),'false','the antenna requires a fresh audio input');
 assert.equal(await ap.locator('.universe-verification').getAttribute('data-verified'),'false','a WAV import is not live radio evidence');
 assert.deepEqual(ae,[]);
 await audio.close();
 console.log('✓ Browser media: decoded stable QR, legacy audio, and microphone and camera release.');
 console.log('✓ Radio: explicit capture and release, WAV decoding, verified local tip and antenna on the home screen.');
 console.log('✓ Compiled app: wallet recovery with PIN, right-hand controls, wheel and pinch zoom, safe cube animation, offline navigation');
}finally{clearTimeout(deadline);await browser.close();await new Promise(r=>server.close(r));}
