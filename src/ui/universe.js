import { h, svgIcon } from './dom.js';
import { sceneBlocks, sceneSignature, randomFor, wrap, zoomParts, projectBlock } from './universe-model.js';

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
function galaxy(seed){
  const c=surface(512,512),g=c.getContext('2d'),r=randomFor(seed),cx=256,cy=256;
  // Cache an entire dust field. No gradients or particle allocation per animation frame.
  for(let i=0;i<270;i++){
    const d=Math.pow(r(),.67)*218,a=r()*TAU,theta=a*.17+d*.027+(i%2)*Math.PI;
    const x=cx+Math.cos(theta)*d,y=cy+Math.sin(theta)*d*.48;
    const radius=9+r()*33,gr=g.createRadialGradient(x,y,0,x,y,radius);
    gr.addColorStop(0,'rgba(153,157,159,'+(.014+r()*.055)+')');gr.addColorStop(1,'rgba(100,103,107,0)');g.fillStyle=gr;g.fillRect(x-radius,y-radius,radius*2,radius*2);
  }
  for(let i=0;i<2200;i++){
    const d=Math.pow(r(),.75)*226,theta=d*.028+(i%2)*Math.PI+(r()-.5)*(.3+d*.003);
    const x=cx+Math.cos(theta)*d,y=cy+Math.sin(theta)*d*.49;
    g.fillStyle='rgba(209,211,206,'+(.035+r()*.24)+')';g.fillRect(x,y,.4+r()*1.1,.4+r()*.7);
  }
  return c;
}
function singularity(){
  const c=surface(384,384),g=c.getContext('2d'),r=randomFor('singularity'),x=192,y=192;
  g.save();g.translate(x,y);g.rotate(-.27);g.scale(1,.46);
  for(let i=0;i<4500;i++){const a=r()*TAU,d=65+Math.pow(r(),1.8)*109;const light=Math.max(0,1-(d-65)/110);g.fillStyle='rgba(190,180,160,'+(.018+light*r()*.32)+')';g.fillRect(Math.cos(a)*d,Math.sin(a)*d,.5+r()*1.9,.6+r()*1.1);}
  g.restore();
  const ring=g.createRadialGradient(x,y,38,x,y,76);ring.addColorStop(0,'#030405');ring.addColorStop(.45,'#030405');ring.addColorStop(.55,'#adab9866');ring.addColorStop(.7,'#797b7533');ring.addColorStop(1,'#0000');g.fillStyle=ring;g.fillRect(105,105,174,174);
  g.beginPath();g.arc(x,y,55,0,TAU);g.fillStyle='#030405';g.fill();
  return c;
}
export function universeView(ctx, miner, onNavigate, cleanup){
  const {chain}=ctx;
  // The previous tab owns its callbacks. Avoid drawing detached home/mining canvases.
  miner.h={};
  const root=h('section',{class:'universe-live','aria-label':'Universo da cadeia LUMEN'});
  const canvas=h('canvas',{class:'universe-canvas',tabindex:'0','aria-label':'Universo interativo: arraste e use mais ou menos para aproximar'});
  const g=canvas.getContext('2d');
  const back=h('button',{class:'universe-back',onclick:()=>onNavigate('luz')},'‹ Carteira');
  const title=h('div',{class:'universe-wordmark'},'L U M E N',h('small',{},'UNIVERSO DA CADEIA'));
  const network=h('div',{class:'universe-network'},'Rede de teste · LMN sem valor');
  const top=h('header',{class:'universe-top'},back,title,network);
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
  const foot=h('div',{class:'universe-footer'},h('div',{},h('small',{},'ALTURA LOCAL'),height),h('div',{},h('small',{},'MINERAÇÃO LOCAL'),rate,status),
    h('button',{class:'universe-miner',onclick:()=>onNavigate('minerar')},'Mineração ›'));
  root.append(canvas,top,markers,scaleLabel,controls,details,list,foot);
  if(!g){details.textContent='Visualização indisponível neste aparelho. Use a carteira ou a lista da cadeia.';root.append(h('button',{class:'universe-control',onclick:()=>onNavigate('cadeia')},'Abrir cadeia'));return root;}
  const dust=new Map(),tiles=new Map(),hole=singularity();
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
  function layer(index,scale,alpha,cx,cy){
    if(alpha<.01)return;g.save();g.globalAlpha=alpha;
    const rng=randomFor(index),size=Math.max(w,hh)*1.18*scale;
    const img=cached(dust,index,galaxy,4);
    g.save();g.translate(cx+wrap(px*.14+w/2,w)-w/2,cy+wrap(py*.14+hh/2,hh)-hh/2);g.rotate((rng()-.5)*1.7);g.drawImage(img,-size/2,-size/2,size,size);g.restore();
    for(let i=0;i<Math.min(1000,Math.round(w*hh/1700*quality));i++){
      const x=rng(),y=rng(),z=rng(),a=rng();g.fillStyle='rgba(213,216,216,'+(.12+a*.55)+')';const rad=.55+z*.8;g.fillRect(wrap(x*w+px*(.1+z*.6),w),wrap(y*hh+py*(.1+z*.6),hh),rad,rad);
    }g.restore();
  }
  function draw(){
    if(w<16||hh<16)return;
    const start=performance.now(),z=zoomParts(zoom),cx=w*.5,cy=hh*.48,extent=Math.min(w,hh);
    g.fillStyle='#080a0d';g.fillRect(0,0,w,hh);
    layer(z.index,z.scale,1-z.blend,cx,cy);layer(z.index+1,z.scale/3,z.blend,cx,cy);
    const hs=extent*(.73+.20*Math.sin(z.f*Math.PI));
    g.drawImage(hole,cx+wrap(px*.19+w/2,w)-w/2-hs/2,cy+wrap(py*.19+hh/2,hh)-hh/2-hs/2,hs,hs);
    positions=blocks.map((b,i)=>projectBlock(b,i,cx,cy,extent,zoom,wrap(px+w/2,w)-w/2,wrap(py+hh/2,hh)-hh/2));
    for(const p of [...positions].reverse()){
      if(p.x<-100||p.x>w+100||p.y<-100||p.y>hh+100)continue;
      const image=cached(tiles,p.block.id,k=>texture(k,p.block.candidate),24),s=p.size*2.2;
      g.drawImage(image,p.x-s/2,p.y-s/2,s,s);
    }
    for(let i=0;i<markerNodes.length;i++){
      const p=positions[i],el=markerNodes[i],x=p.x,y=p.y+p.size*.83;
      el.hidden=x<66||x>w-66||y<100||y>hh-110||(x>w-100&&y<250);
      el.style.left=x+'px';el.style.top=y+'px';
    }
    const text=z.index===0?'Escala cósmica':'Profundidade '+number(z.index);if(scaleLabel.textContent!==text)scaleLabel.textContent=text;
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
  cleanup.add(()=>{disposed=true;observer?.disconnect();clearInterval(timer);off();cancelAnimationFrame(raf);window.removeEventListener('resize',resize);document.removeEventListener('visibilitychange',visibility);dust.clear();tiles.clear();});
  refresh();requestAnimationFrame(()=>{if(!disposed)resize();});
  return root;
}
