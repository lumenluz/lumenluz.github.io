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
const browser=await chromium.launch({headless:true});
const deadline=setTimeout(()=>{console.error('universe browser timeout');process.exit(1);},150000);
try{
 const ctx=await browser.newContext({viewport:{width:390,height:844},deviceScaleFactor:1,hasTouch:true,isMobile:true,reducedMotion:'reduce'});
 await ctx.addInitScript(()=>{localStorage.setItem('lumen.net.v','2');localStorage.setItem('lumen.net.on','0');});
 await ctx.route('**/*',r=>r.request().url().startsWith(url)?r.continue():r.abort());
 const p=await ctx.newPage();const errors=[];p.on('pageerror',e=>errors.push(e.message));
 await p.goto(url,{timeout:15000});await p.getByRole('button',{name:'acender',exact:true}).click();
 for(let round=0;round<2;round++){
   await p.getByText(round?'repita a senha':'crie uma senha de 6 números',{exact:true}).waitFor({timeout:20000});
   for(const digit of '123456')await p.getByRole('button',{name:digit,exact:true}).click();
 }
 await p.getByRole('button',{name:/Explorar universo/}).click({timeout:20000});
 await p.locator('.universe-live').waitFor({timeout:10000});
 await p.getByText('Rede de teste · LMN sem valor',{exact:true}).waitFor();
 await p.getByRole('button',{name:'Blocos',exact:true}).click();
 await p.locator('.universe-list button').first().click();
 assert.match(await p.locator('.universe-detail').innerText(),/Bloco #0/);
 assert.match(await p.locator('.universe-detail').innerText(),/Validado na cadeia local/);
 await p.getByRole('button',{name:'Fechar detalhes'}).click();
 await p.getByRole('button',{name:'Blocos',exact:true}).click();
 for(const [width,height] of [[320,568],[390,844],[844,390],[1440,900]]){
  await p.setViewportSize({width,height});await p.waitForTimeout(180);
  const box=await p.locator('.universe-canvas').boundingBox();
  assert.ok(Math.abs(box.x)<1&&Math.abs(box.y)<1&&Math.abs(box.width-width)<1&&Math.abs(box.height-height)<1,'canvas must fill viewport');
  assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'horizontal overflow');
  await p.screenshot({path:out+'/'+width+'x'+height+'.png'});
 }
 await p.setViewportSize({width:390,height:844});
 for(let i=0;i<15;i++)await p.getByRole('button',{name:'Aproximar'}).click();
 await p.waitForFunction(()=>document.querySelector('.universe-scale').textContent.includes('Profundidade'),{},{timeout:5000});
 await p.getByRole('button',{name:'Centralizar'}).click();
 await p.waitForFunction(()=>document.querySelector('.universe-scale').textContent==='Escala cósmica');
 // Offline while the existing wallet and actual local genesis block remain accessible.
 await ctx.setOffline(true);
 await p.getByRole('button',{name:'‹ Carteira',exact:true}).click();
 await p.getByRole('button',{name:/Explorar universo/}).click();
 await p.getByRole('button',{name:'Blocos',exact:true}).click();
 assert.match(await p.locator('.universe-list').innerText(),/#0/);
 assert.deepEqual(errors,[]);
 await ctx.close();
 console.log('✓ Compiled app: fresh wallet, PIN, real local genesis, full viewport at four sizes, deep zoom, return to wallet, offline navigation');
}finally{clearTimeout(deadline);await browser.close();await new Promise(r=>server.close(r));}
