import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {createServer} from 'node:http';
import {readFile,mkdir} from 'node:fs/promises';
import {resolve,extname} from 'node:path';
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
 await ctx.addInitScript(()=>{localStorage.setItem('lumen.net.v','2');localStorage.setItem('lumen.net.on','0');});
 await ctx.route('**/*',r=>r.request().url().startsWith(url)?r.continue():r.abort());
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
 assert.equal(await p.locator('.universe-live .product-command-menu').evaluate(e=>e.open),false);
 assert.match(await p.locator('.universe-eyebrow').innerText(),/SALDO DISPONÍVEL/);
 const assertIconHome=async()=>{
   const order=await p.locator('.universe-dock > button').evaluateAll(es=>es.map(e=>({label:e.getAttribute('aria-label'),text:e.innerText,rect:e.getBoundingClientRect().toJSON()})));
   assert.deepEqual(order.map(e=>e.label),['Transferir','Mineração','Receber']);
   assert.ok(order.every(e=>!e.text.trim()&&e.rect.width>=44&&e.rect.height>=44),'large icon-only primary actions');
   assert.ok(order[0].rect.x<order[1].rect.x&&order[1].rect.x<order[2].rect.x,'mining centered between payments');
   const wallet=await p.locator('.universe-top .universe-back').boundingBox();
   assert.ok(wallet.x>await p.evaluate(()=>innerWidth/2)&&wallet.y<100&&wallet.width>=44,'wallet at top right');
   assert.equal(await p.locator('.universe-stat-panel:visible,.universe-controls:visible').count(),0,'diagnostics collapsed');
 };
 const explore=async()=>{const el=p.locator('.universe-exploration');if(!await el.evaluate(e=>e.open))await el.locator('summary').click();};
 const hideExplore=async()=>{const el=p.locator('.universe-exploration');if(await el.evaluate(e=>e.open))await el.locator('summary').click();};
 await assertIconHome();
 await p.locator('.universe-dock').getByRole('button',{name:'Transferir',exact:true}).click();
 await p.locator('.product-send .rx').waitFor();
 await p.locator('.product-dock').getByRole('button',{name:'Universo',exact:true}).click();
 await p.locator('.universe-dock').getByRole('button',{name:'Receber',exact:true}).click();
 await p.locator('.product-receive .tx').waitFor();
 await p.locator('.product-dock').getByRole('button',{name:'Universo',exact:true}).click();
 await p.locator('.universe-live').waitFor();

 await explore();
 await p.getByRole('button',{name:'Blocos',exact:true}).click();
 await p.locator('.universe-list button').first().click();
 assert.match(await p.locator('.universe-detail').innerText(),/Bloco #0/);
 assert.match(await p.locator('.universe-detail').innerText(),/Validado na cadeia local/);
 await p.getByRole('button',{name:'Fechar detalhes'}).click();
 await p.getByRole('button',{name:'Blocos',exact:true}).click();
 await hideExplore();
 for(const [width,height] of [[320,568],[390,844],[844,390],[1440,900]]){
  await p.setViewportSize({width,height});await p.waitForTimeout(180);
  const box=await p.locator('.universe-canvas').boundingBox();
  assert.ok(Math.abs(box.x)<1&&Math.abs(box.y)<1&&Math.abs(box.width-width)<1&&Math.abs(box.height-height)<1,'canvas must fill viewport');
  assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'horizontal overflow');
  await assertIconHome();
  await assertScene(width+'x'+height);
  await p.locator('.universe-live .product-command-menu summary').click();
  await p.locator('.universe-live .product-command').getByText('Conectar',{exact:true}).waitFor({state:'visible'});
  await p.screenshot({path:out+'/universe-commands-'+width+'x'+height+'.png'});
  await p.keyboard.press('Escape');
  assert.equal(await p.locator('.universe-live .product-command-menu').evaluate(e=>e.open),false);
 }
 await p.setViewportSize({width:390,height:844});
 await explore();
 for(let i=0;i<15;i++)await p.getByRole('button',{name:'Aproximar'}).click();
 await p.waitForFunction(()=>document.querySelector('.universe-scale').textContent.includes('Profundidade'),{},{timeout:5000});
 await p.getByRole('button',{name:'Centralizar'}).click();
 await p.waitForFunction(()=>document.querySelector('.universe-scale').textContent==='Escala cósmica');
 // Offline while the existing wallet and actual local genesis block remain accessible.
 await ctx.setOffline(true);
 await p.getByRole('button',{name:'Carteira',exact:true}).click();
 await p.getByRole('button',{name:/Explorar universo/}).click();
 await assertScene('offline-reentry-no-resize');
 await explore();
 await p.getByRole('button',{name:'Blocos',exact:true}).click();
 assert.match(await p.locator('.universe-list').innerText(),/#0/);
 // The original suite only exercised genesis. Mine actual blocks with the public controls.
 await p.getByRole('button',{name:'Blocos',exact:true}).click();
 await p.getByRole('button',{name:'Carteira',exact:true}).click();
 await p.locator('.sky-btn').click();
 await p.getByRole('button',{name:/Explorar universo/}).click();
 await p.waitForFunction(()=>{const el=document.querySelector('.universe-footer');return !!el&&Array.from(el.querySelectorAll('strong')).some(e=>/^#([3-9]|[1-9][0-9]+)$/.test(e.textContent.replace(/\./g,'')));},{},{timeout:65000});
 await explore();
 await p.getByRole('button',{name:'Blocos',exact:true}).click();
 assert.ok(await p.locator('.universe-list button').count()>=4,'real mined blocks missing');
 await p.getByRole('button',{name:'Blocos',exact:true}).click();
 await hideExplore();
 await p.setViewportSize({width:1440,height:900});
 await assertScene('live-mining-desktop');
 await p.setViewportSize({width:390,height:844});
 await assertScene('live-mining-mobile');
 await p.locator('.universe-footer summary').click();
 const headerRects=await p.evaluate(()=>{const b=document.querySelector('.universe-backup'),s=document.querySelector('.universe-scale');return {backupVisible:!b.hidden,backupBottom:b.getBoundingClientRect().bottom,scaleTop:s.getBoundingClientRect().top};});
 assert.ok(headerRects.backupVisible&&headerRects.scaleTop>=headerRects.backupBottom,'backup notice must not overlap cosmic scale: '+JSON.stringify(headerRects));

 await p.locator('.universe-footer summary').click();
 await p.locator('.universe-dock').getByRole('button',{name:'Mineração',exact:true}).click();
 await p.locator('.orb-stage').click(); // stop manual mining
 // Preserve wallet and mining controls; exercise the connected navigation in the actual compiled app.
 await p.locator('.product-dock').getByRole('button',{name:'Carteira',exact:true}).click();
 await p.locator('.product-actions').waitFor();
 const openCommand=async label=>{
   const menu=p.locator('.product-command-menu');
   assert.equal(await menu.evaluate(e=>e.open),false,'commands must be collapsed by default');
   await menu.locator('summary').click();
   await menu.locator('.product-command').getByText(label,{exact:true}).click();
 };
 assert.equal(await p.locator('.product-actions button').count(),2,'only payment actions at rest');
 await p.locator('.product-command-menu summary').click();
 await p.keyboard.press('Escape');
 assert.equal(await p.locator('.product-command-menu').evaluate(e=>e.open),false);

 for(const [width,height] of [[320,568],[390,844],[844,390],[1440,900]]){
   await p.setViewportSize({width,height});
   for(const [tile,selector] of [['Conectar','.product-connect'],['Transferir','.product-send'],['Receber','.product-receive'],['Mineração','.screen.mine'],['Confirmações','.product-confirmations'],['Cadeia','.screen.chain']]){
     if(tile==='Transferir'||tile==='Receber')await p.locator('.product-actions').getByRole('button',{name:tile,exact:true}).click();else await openCommand(tile);
     await p.locator(selector).waitFor({state:'visible'});
     if(tile==='Receber')await p.locator('.product-receive .tx').waitFor();
     if(tile==='Confirmações')assert.match(await p.locator(selector).innerText(),/Ainda não há transferências/);
     await p.screenshot({path:out+'/product-'+tile+'-'+width+'x'+height+'.png',fullPage:true});
     const overflow=await p.evaluate(()=>({width:innerWidth,scroll:document.documentElement.scrollWidth,items:[...document.querySelectorAll('main *')].filter(e=>e.getBoundingClientRect().right>innerWidth+1).slice(0,12).map(e=>({tag:e.tagName,cls:e.className,right:e.getBoundingClientRect().right}))}));
     assert.ok(overflow.scroll<=overflow.width+1,tile+' '+width+' horizontal overflow '+JSON.stringify(overflow));
     await p.locator('.product-dock').getByRole('button',{name:'Carteira',exact:true}).click();
   }
   await p.screenshot({path:out+'/product-wallet-'+width+'x'+height+'.png',fullPage:true});
 }
 await openCommand('Conectar');
 await p.getByRole('button',{name:/Quero enviar/}).click();
 await p.locator('.product-send .rx').waitFor();
 await p.locator('.product-dock').getByRole('button',{name:'Carteira',exact:true}).click();
 await openCommand('Conectar');
 await p.getByRole('button',{name:/Quero receber/}).click();
 await p.locator('.product-receive .tx').waitFor();
 await p.locator('.product-dock').getByRole('button',{name:'Carteira',exact:true}).click();
 await openCommand('Cofre');
 await p.locator('.vault-page').waitFor();
 assert.ok(await p.locator('.phrase').evaluate(e=>e.classList.contains('blur')),'seed must remain hidden');
 await p.locator('.product-dock').getByRole('button',{name:'Carteira',exact:true}).click();
 await openCommand('Trancar');
 await p.locator('.genesis.locked').waitFor();
 await p.setViewportSize({width:390,height:844});
 assert.ok(await p.locator('body').evaluate(e=>e.classList.contains('auth-shell')));
 await p.screenshot({path:out+'/material-locked-mobile.png',fullPage:true});
 assert.equal(await p.locator('.product-dock:visible,.universe-live').count(),0,'locked wallet must not expose commands');
 assert.deepEqual(errors,[]);
 await ctx.close();
 // Real browser APIs with fake physical input. No claims of air-channel/hardware testing.
 // Verify the virtual device independently of LUMEN. No mocked getUserMedia success.
 const probe=await browser.newContext({permissions:['microphone']});
 const pp=await probe.newPage();await pp.goto(url);
 const device=await pp.evaluate(async()=>{try{const s=await navigator.mediaDevices.getUserMedia({audio:true});const tracks=s.getAudioTracks();const live=tracks.some(t=>t.readyState==='live');s.getTracks().forEach(t=>t.stop());return {live,count:tracks.length};}catch(e){return {live:false,name:e.name,message:e.message};}});
 console.log('BROWSER MICROPHONE PREFLIGHT '+JSON.stringify(device));await probe.close();
 assert.ok(device.live,'Virtual microphone unavailable independently of LUMEN: '+JSON.stringify(device));
 const audio=await browser.newContext({viewport:{width:390,height:844},permissions:['microphone']});
 await audio.addInitScript(()=>{
   localStorage.setItem('lumen.net.v','2');localStorage.setItem('lumen.net.on','0');
   window.qaMedia={requests:0,tracks:[],played:0,errors:[]};
   const real=navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
   navigator.mediaDevices.getUserMedia=opts=>{window.qaMedia.requests++;return real(opts).then(s=>{window.qaMedia.tracks.push(...s.getAudioTracks());return s;},e=>{window.qaMedia.errors.push({name:e.name,message:e.message,constraint:e.constraint});throw e;});};
   const play=AudioBufferSourceNode.prototype.start;
   AudioBufferSourceNode.prototype.start=function(...args){window.qaMedia.played++;return play.apply(this,args);};
 });
 await audio.route('**/*',r=>r.request().url().startsWith(url)?r.continue():r.abort());
 const ap=await audio.newPage();const ae=[];ap.on('pageerror',e=>ae.push(e.message));
 await ap.goto(url);await ap.getByRole('button',{name:'acender',exact:true}).click();
 for(let i=0;i<2;i++){await ap.getByText(i?'repita a senha':'crie uma senha de 6 números',{exact:true}).waitFor();for(const digit of '123456')await ap.getByRole('button',{name:digit,exact:true}).click();}
 await ap.locator('.universe-dock').getByRole('button',{name:'Transferir',exact:true}).click();
 const mediaCheck=async(name,condition)=>{
   try{await ap.waitForFunction(condition,{},{timeout:15000});}
   catch(e){console.error('AUDIO DIAGNOSTIC '+name+' '+JSON.stringify(await ap.evaluate(()=>({requests:window.qaMedia.requests,mediaErrors:window.qaMedia.errors,played:window.qaMedia.played,tracks:window.qaMedia.tracks.map(t=>({state:t.readyState,muted:t.muted,enabled:t.enabled})),hardware:document.querySelector('.rx-body')?.dataset.micState,status:document.querySelector('.rx .status')?.textContent,secure:isSecureContext,activation:navigator.userActivation?.hasBeenActive,transmit:document.querySelector('.tx .meta')?.textContent}))),ae);await ap.screenshot({path:out+'/FAILED-'+name+'.png',fullPage:true});throw e;}
 };
 await mediaCheck('send-listening',()=>window.qaMedia.requests===1&&window.qaMedia.tracks.some(t=>t.readyState==='live')&&document.querySelector('.rx-body')?.dataset.micState==='active');
 await ap.screenshot({path:out+'/sound-send-listening.png',fullPage:true});
 await ap.locator('.product-dock').getByRole('button',{name:'Universo',exact:true}).click();
 await ap.waitForFunction(()=>window.qaMedia.tracks.every(t=>t.readyState==='ended'));
 await ap.locator('.universe-dock').getByRole('button',{name:'Receber',exact:true}).click();
 await mediaCheck('receive-playing',()=>window.qaMedia.requests===2&&window.qaMedia.played>0&&window.qaMedia.tracks.some(t=>t.readyState==='live')&&document.querySelector('.rx-body')?.dataset.micState==='active');
 await ap.screenshot({path:out+'/sound-receive-active.png',fullPage:true});
 await ap.locator('.product-dock').getByRole('button',{name:'Universo',exact:true}).click();
 await ap.waitForFunction(()=>window.qaMedia.tracks.every(t=>t.readyState==='ended'));
 assert.deepEqual(ae,[]);
 await audio.close();
 console.log('✓ Browser audio: initial tap requests microphone; receive plays code; leaving releases tracks.');
 console.log('✓ Compiled app: fresh wallet, PIN, real local genesis, full viewport at four sizes, deep zoom, return to wallet, offline navigation');
}finally{clearTimeout(deadline);await browser.close();await new Promise(r=>server.close(r));}
