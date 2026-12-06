import { h, svgIcon } from './dom.js';
import {productCommands} from './product-shell.js';
import { NEBULA, ACCRETION } from './universe-art.js';
import { sceneBlocks, sceneSignature, randomFor, wrap } from './universe-model.js';

const TAU=Math.PI*2;
const number=v=>Number(v).toLocaleString('pt-BR');
function surface(w,h){const c=document.createElement('canvas');c.width=w;c.height=h;return c;}
function texture(seed,active){
  const c=surface(192,192),g=c.getContext('2d'),r=randomFor(seed);
  const face=(points,a,b)=>{
    g.save();g.beginPath();points.forEach(([x,y],i)=>i?g.lineTo(x,y):g.moveTo(x,y));g.closePath();g.clip();
    const grad=g.createLinearGradient(25,18,170,174);grad.addColorStop(0,a);grad.addColorStop(1,b);g.fillStyle=grad;g.fillRect(0,0,192,192);
    // Fine brushed grain and irregular mineral inclusions, no outline mesh.
    for(let i=0;i<760;i++){const x=r()*192,y=r()*192;g.fillStyle=r()>.53?'rgba(220,219,207,.09)':'rgba(5,8,12,.13)';g.fillRect(x,y,1+r()*7,.45+r()*.9);}
    for(let i=0;i<30;i++){g.fillStyle='rgba(12,15,19,.10)';g.fillRect(r()*192,r()*192,2+r()*10,1);}
    g.restore();
  };
  const shadow=g.createRadialGradient(99,151,8,99,151,54);shadow.addColorStop(0,'#0008');shadow.addColorStop(1,'#0000');g.fillStyle=shadow;g.fillRect(20,105,160,85);
  face([[96,20],[166,58],[96,95],[26,58]],active?'#a69b82':'#a2a6a6',active?'#625d51':'#54595c');
  face([[26,58],[96,95],[96,169],[26,132]],active?'#6f6756':'#63696b','#25292d');
  face([[96,95],[166,58],[166,132],[96,169]],active?'#857a62':'#797f81','#34393d');
  // A restrained bevel is a material highlight, not a drawn outline.
  g.fillStyle='#d1d0c52e';g.beginPath();g.moveTo(96,20);g.lineTo(166,58);g.lineTo(96,92);g.lineTo(162,58);g.closePath();g.fill();
  if(active){g.fillStyle='#c9bb92';g.fillRect(111,116,4,13);}
  return c;
}
function rng(seed){return()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}}
const layers=new Map();function artLayer(i){if(layers.has(i))return layers.get(i);const r=rng((Math.imul(i|0,2654435761)^0x85ebca6b)>>>0);const v={angle:r()*TAU,offsetX:(r()-.5)*.28,offsetY:(r()-.5)*.2,stars:Array.from({length:310},()=>({x:r(),y:r(),z:r(),r:.22+r()*.95,a:.09+r()*.55})),sat:Array.from({length:3},()=>({x:r(),y:r(),a:r()*TAU,s:.12+r()*.22}))};layers.set(i,v);while(layers.size>6)layers.delete(layers.keys().next().value);return v}
export function universeView(ctx, miner, onNavigate, cleanup){
  const {chain,wallet}=ctx;
  // The previous tab owns its callbacks. Avoid drawing detached home/mining canvases.
  miner.h={};
  const root=h('section',{class:'universe-live','aria-label':'Universo da cadeia LUMEN'});
  const canvas=h('canvas',{class:'universe-canvas',tabindex:'0','aria-label':'Universo interativo: arraste e use mais ou menos para aproximar'});
  const g=canvas.getContext('2d');
  const back=h('button',{class:'universe-back',onclick:()=>onNavigate('luz')},'‹ Carteira');
  const brand=document.createElementNS('http://www.w3.org/2000/svg','svg');brand.setAttribute('viewBox','0 0 40 40');brand.setAttribute('aria-hidden','true');brand.innerHTML='<path d="M20 2 23 11 20 8 17 11Z M38 20 29 23 32 20 29 17Z M20 38 17 29 20 32 23 29Z M2 20 11 17 8 20 11 23Z" fill="#c6b79a"/><circle cx="20" cy="20" r="13" fill="none" stroke="#c6b79a" stroke-opacity=".65" stroke-width=".7"/><path d="M20 11 22 18 29 20 22 22 20 29 18 22 11 20 18 18Z" fill="#d4c7ac"/>';
  const title=h('div',{class:'universe-wordmark'},brand,h('span',{},'LUMEN'));
  const network=h('div',{class:'universe-network'},'Rede de teste · LMN sem valor');
  const balance=h('strong',{class:'universe-balance-value'},'—');
  const pending=h('small',{class:'universe-pending'}),backup=h('button',{class:'universe-backup',hidden:true,onclick:()=>onNavigate('cofre')},'Guardar minhas palavras');
  const top=h('header',{class:'universe-top'},h('div',{class:'universe-brand-area'},title,h('small',{class:'universe-eyebrow'},'SALDO DISPONÍVEL'),h('div',{class:'universe-balance'},balance,h('small',{},'LMN')),pending,backup),network);
  const height=h('strong',{},'—'),rate=h('strong',{},'—'),status=h('small',{},'');
  const details=h('div',{class:'universe-detail',role:'status','aria-live':'polite'});
  const markers=h('div',{class:'universe-markers'});
  const scaleLabel=h('span',{class:'universe-scale'},'Escala cósmica');
  const list=h('div',{class:'universe-list',hidden:true});
  const listButton=h('button',{class:'universe-control',onclick:()=>{list.hidden=!list.hidden;listButton.setAttribute('aria-expanded',String(!list.hidden));}},'Blocos');listButton.setAttribute('aria-expanded','false');
  let disposed=false,raf=0,dirty=true,last=0,w=1,hh=1,dpr=1,quality=1,slow=0,fast=0,zoom=0,target=0,px=0,py=0,gx=0,gy=0;
  let blocks=[],signature='',positions=[],selected=null,markerNodes=[],lastStats='';
  const reduced=()=>window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const controls=h('div',{class:'universe-controls'},
    h('button',{class:'universe-control','aria-label':'Aproximar',onclick:()=>change(.65)},'+'),
    h('button',{class:'universe-control','aria-label':'Afastar',onclick:()=>change(-.65)},'−'),
    h('button',{class:'universe-control','aria-label':'Centralizar',onclick:()=>{target=zoom=px=py=gx=gy=0;invalidate();}},'⌾'),listButton);
  const foot=h('div',{class:'universe-footer'},h('div',{},h('small',{},'MINERAÇÃO LOCAL'),rate,status),h('div',{},h('small',{},'ALTURA LOCAL'),height),h('button',{class:'universe-miner',onclick:()=>onNavigate('minerar')},'Mineração ›'));
  const dock=h('nav',{class:'universe-dock','aria-label':'Navegação do LUMEN'},
    h('button',{onclick:()=>onNavigate('enviar')},svgIcon('send',22),'Transferir'),
    h('button',{onclick:()=>onNavigate('receber')},svgIcon('receive',22),'Receber'),
    back,productCommands());

  root.append(canvas,top,markers,scaleLabel,controls,details,list,foot,dock);
  if(!g){details.textContent='Visualização indisponível. Use Carteira ou Operações.';return root;}
  const tiles=new Map(),tex=new Image(),ring=new Image();
  tex.onload=ring.onload=()=>invalidate();tex.onerror=ring.onerror=()=>{details.textContent='Textura cósmica indisponível. A carteira e os blocos continuam acessíveis.';invalidate();};
  tex.src=NEBULA;ring.src=ACCRETION;
  const cached=(map,key,create,max)=>{if(map.has(key))return map.get(key);const v=create(key);map.set(key,v);if(map.size>max)map.delete(map.keys().next().value);return v;};
  const show=b=>{
    selected=b.id;
    const material=surface(192,192);material.className='universe-material';material.setAttribute('aria-hidden','true');
    material.getContext('2d').drawImage(cached(tiles,b.id,k=>texture(k,b.candidate),24),0,0);
    details.replaceChildren(material,h('div',{class:'universe-detail-copy'},h('b',{},'Bloco #'+number(b.height)),h('span',{},b.candidate?'Candidato local · ainda não minerado':'Validado na cadeia local'),h('small',{},b.txs+' transações'),b.hash?h('code',{title:b.hash},b.hash):null,b.hash?h('button',{class:'universe-link',onclick:()=>onNavigate('cadeia')},'Auditar cadeia ›'):null),h('button',{class:'universe-detail-close','aria-label':'Fechar detalhes',onclick:()=>{selected=null;details.replaceChildren();}},'×'));
  };
  function refresh(){
    if(disposed||document.hidden)return;
    const next=sceneBlocks(chain,miner),sig=sceneSignature(next);
    const bal=wallet.balance(chain);const val=bal.spendable;const text=(val/100000000).toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:4});if(balance.textContent!==text)balance.textContent=text;
    const held=bal.immature+bal.incoming;pending.textContent=held?number(held/100000000)+' LMN pendentes ou em maturação':'';backup.hidden=!(val+held>0&&!wallet.state.backedUp);
    if(sig!==signature){blocks=next;signature=sig;
      if(selected){const b=blocks.find(x=>x.id===selected);if(b)show(b);else{selected=null;details.replaceChildren();}}
      markers.replaceChildren();markerNodes=blocks.slice(0,3).map(b=>{const el=h('button',{class:'universe-marker'+(b.candidate?' candidate':''),onclick:()=>show(b)},'#'+number(b.height),h('small',{},b.candidate?'Minerando':'Validado'));markers.append(el);return el;});
      list.replaceChildren(...blocks.map(b=>h('button',{onclick:()=>show(b)},'#'+number(b.height),h('span',{},b.candidate?'Candidato local':'Validado'))));
      invalidate();
    }
    const active=!!(miner.running&&miner.workers?.length);const currentRate=active?Math.round(miner.hashrate||0):0;
    const s=chain.height+'|'+currentRate+'|'+active+'|'+!!miner.running;
    if(s!==lastStats){lastStats=s;height.textContent='#'+number(chain.height);rate.textContent=number(currentRate)+' H/s';status.textContent=active?'Em atividade neste aparelho':miner.running?'Preparando bloco local':'Mineração parada';}
  }
  function resize(){
    if(disposed)return;
    // Never allocate a one-pixel canvas from a detached or transitional element.
    const rect=canvas.getBoundingClientRect();
    if(rect.width<16||rect.height<16)return;
    w=rect.width;hh=rect.height;
    dpr=Math.min(window.devicePixelRatio||1,1.6*quality,Math.sqrt(1250000/(w*hh)));
    const bw=Math.max(1,Math.round(w*dpr)),bh=Math.max(1,Math.round(hh*dpr));
    if(canvas.width!==bw||canvas.height!==bh){canvas.width=bw;canvas.height=bh;}
    g.setTransform(bw/w,0,0,bh/hh,0,0);invalidate();
  }
  function change(v){if(!Number.isFinite(v))return;target=Math.max(-1e9,Math.min(1e9,target+v));invalidate();}
  function invalidate(){dirty=true;if(!raf&&!disposed&&!document.hidden)raf=requestAnimationFrame(tick);}
  function layer(index,scale,opacity,cx,cy){
    if(opacity<.005)return;const l=artLayer(index),size=Math.max(w,hh)*1.65*scale;
    const x=cx+wrap(px*(.19+scale*.035)+w/2,w)-w/2+l.offsetX*w,y=cy+wrap(py*(.19+scale*.035)+hh/2,hh)-hh/2+l.offsetY*hh;
    g.save();g.globalAlpha=opacity;
    if(tex.complete&&tex.naturalWidth){
      g.save();g.translate(x,y);g.rotate(l.angle);g.drawImage(tex,-size/2,-size/2,size,size);g.restore();
      for(const sat of l.sat){const sx=wrap(sat.x*w+px*.12,w),sy=wrap(sat.y*hh+py*.12,hh),d=sat.s*Math.min(w,hh)*Math.sqrt(scale);g.save();g.translate(sx,sy);g.rotate(sat.a);g.globalAlpha=opacity*.42;g.drawImage(tex,-d/2,-d/2,d,d);g.restore();}
    }
    for(let k=0;k<Math.round(l.stars.length*quality);k++){const st=l.stars[k],f=.25+st.z*.65,x=wrap(st.x*w+px*f,w),y=wrap(st.y*hh+py*f,hh),r=st.r*(.65+Math.min(1.2,scale)*.35);g.globalAlpha=opacity*st.a;g.fillStyle=st.z>.94?'#ddd4bc':'#c3c8ce';g.fillRect(x,y,r,r);}
    g.restore();
  }
  function drawHole(cx,cy,size,angle){
    if(size<2)return;g.save();g.translate(cx,cy);g.rotate(angle);const hole=size*.115;
    const glow=g.createRadialGradient(0,0,hole*.75,0,0,hole*2.3);glow.addColorStop(0,'#020304');glow.addColorStop(.45,'#050608');glow.addColorStop(1,'#05060800');g.fillStyle=glow;g.fillRect(-hole*2.4,-hole*2.4,hole*4.8,hole*4.8);
    if(ring.complete&&ring.naturalWidth){g.globalAlpha=.87;g.drawImage(ring,-size/2,-size/2,size,size);}
    g.globalAlpha=1;g.beginPath();g.arc(0,-hole*.05,hole*.9,Math.PI,TAU);g.lineTo(hole*.9,0);g.bezierCurveTo(hole*.6,hole*.65,-hole*.6,hole*.65,-hole*.9,0);g.closePath();g.fillStyle='#030405';g.fill();g.restore();
  }
  function draw(){
    if(w<16||hh<16)return;
    const start=performance.now(),step=Math.log(4),q=zoom/step,index=Math.floor(q),f=q-index,blend=f*f*(3-2*f);
    const side=hh<=470&&w>hh?240:0,topSpace=side?64:Math.min(155,hh*.24),bottomSpace=side?0:Math.min(182,hh*.29);
    const cx=(w-side)*.5,cy=(topSpace+hh-bottomSpace)*.5,extent=Math.max(100,Math.min(w-side,hh-topSpace-bottomSpace));
    g.fillStyle='#080a0d';g.fillRect(0,0,w,hh);
    layer(index,Math.exp(f*step),1-blend,cx,cy);layer(index+1,Math.exp((f-1)*step),blend,cx,cy);
    drawHole(cx+wrap(px*.22+w/2,w)-w/2,cy+wrap(py*.22+hh/2,hh)-hh/2,extent*(.85+.24*Math.sin(f*Math.PI)),-.32+Math.sin(index*.7)*.22);
    const local=.82+.55*Math.sin(f*Math.PI),ax=wrap(px*.34+w/2,w)-w/2,ay=wrap(py*.34+hh/2,hh)-hh/2;
    let n=0;positions=blocks.slice(0,10).map(b=>{const i=n,z=b.candidate?0:i*.21,x=b.candidate?.43:Math.cos(i*1.27+.6)*(.45+i*.055),y=b.candidate?-.31:Math.sin(i*1.27+.6)*(.25+i*.018);if(!b.candidate)n++;const rad=extent*.79*local/(1+z*.65);return {block:b,x:cx+x*rad+ax,y:cy+y*rad+ay,size:Math.max(9,Math.min(32,24*local/(1+z*.55)))};});
    for(const p of [...positions].reverse()){
      if(p.x<-100||p.x>w+100||p.y<-100||p.y>hh+100)continue;
      const image=cached(tiles,p.block.id,k=>texture(k,p.block.candidate),24),s=p.size*2.65;
      g.drawImage(image,p.x-s/2,p.y-s/2,s,s);
    }
    for(let i=0;i<markerNodes.length;i++){
      const p=positions[i],el=markerNodes[i],x=p.x,y=p.y+p.size*.83;
      el.hidden=x<66||x>w-66||y<100||y>hh-110||(x>w-100&&y<250);
      el.style.left=x+'px';el.style.top=y+'px';
    }
    const text=index===0?'Escala cósmica':'Profundidade '+number(index);if(scaleLabel.textContent!==text)scaleLabel.textContent=text;
    const cost=performance.now()-start;if(cost>25){slow++;fast=0;}else if(cost<9){fast++;slow=0;}else{slow=fast=0;}
    if(slow>=5&&quality>.55){slow=0;quality=Math.max(.55,quality-.15);resize();}else if(fast>=120&&quality<1){fast=0;quality=Math.min(1,quality+.1);resize();}
  }
  function tick(t){raf=0;if(disposed||document.hidden)return;
    const moving=Math.abs(target-zoom)>.001||Math.abs(gx-px)>.04||Math.abs(gy-py)>.04;
    if(moving){const f=reduced()?1:1-Math.exp(-Math.min(80,Math.max(16,t-last))/65);zoom+=(target-zoom)*f;px+=(gx-px)*f;py+=(gy-py)*f;dirty=true;}
    if(dirty&&t-last>=32){last=t;dirty=false;draw();}
    if(dirty||moving)raf=requestAnimationFrame(tick);
  }
  const pts=new Map();let moved=0,dist=0;
  const distance=()=>{const [a,b]=pts.values();return Math.hypot(a.x-b.x,a.y-b.y);};
  canvas.addEventListener('pointerdown',e=>{if(pts.size>=2)return;if(!pts.size)moved=0;pts.set(e.pointerId,{x:e.clientX,y:e.clientY});canvas.setPointerCapture?.(e.pointerId);if(pts.size===2){dist=distance();moved=99;}});
  canvas.addEventListener('pointermove',e=>{const p=pts.get(e.pointerId);if(!p)return;const dx=e.clientX-p.x,dy=e.clientY-p.y;pts.set(e.pointerId,{x:e.clientX,y:e.clientY});if(pts.size===2){const d=distance();if(d>0&&dist>0)change(Math.log(d/dist));dist=d;}else{moved+=Math.hypot(dx,dy);gx+=dx;gy+=dy;invalidate();}});
  for(const type of ['pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(type,e=>{if(type==='pointerup'&&pts.size===1&&pts.has(e.pointerId)&&moved<7){const r=canvas.getBoundingClientRect();const p=positions.find(p=>Math.hypot(p.x-e.clientX+r.left,p.y-e.clientY+r.top)<p.size);if(p)show(p.block);}pts.delete(e.pointerId);dist=pts.size===2?distance():0;});
  canvas.addEventListener('wheel',e=>{e.preventDefault();change(Math.max(-1.2,Math.min(1.2,-e.deltaY*.002)));},{passive:false});
  canvas.addEventListener('keydown',e=>{if(['+','=','-'].includes(e.key)){e.preventDefault();change(e.key==='-'?-.65:.65);}else if(e.key.startsWith('Arrow')){e.preventDefault();gx+=e.key==='ArrowLeft'?45:e.key==='ArrowRight'?-45:0;gy+=e.key==='ArrowUp'?45:e.key==='ArrowDown'?-45:0;invalidate();}});
  const visibility=()=>{if(document.hidden){cancelAnimationFrame(raf);raf=0;}else{refresh();invalidate();}};
  const timer=setInterval(()=>{refresh();const r=canvas.getBoundingClientRect();if(Math.abs(r.width-w)>1||Math.abs(r.height-hh)>1)resize();},1000),off=chain.onChange(refresh);
  const observer=typeof ResizeObserver==='function'?new ResizeObserver(resize):null;observer?.observe(canvas);
  document.addEventListener('visibilitychange',visibility);window.addEventListener('resize',resize);
  cleanup.add(()=>{disposed=true;observer?.disconnect();clearInterval(timer);off();cancelAnimationFrame(raf);window.removeEventListener('resize',resize);document.removeEventListener('visibilitychange',visibility);tex.onload=ring.onload=tex.onerror=ring.onerror=null;tiles.clear();});
  refresh();requestAnimationFrame(()=>{if(!disposed)resize();});
  return root;
}
