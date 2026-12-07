import {blockTexture as texture} from './block-material.js';
import { h, svgIcon } from './dom.js';
import {productCommands} from './product-shell.js';
import {materialIcon} from './material-icon.js';
import { NEBULA } from './universe-art.js';
import {CORE_ART} from './core-art.js';
import { sceneBlocks, sceneSignature, randomFor, wrap, accretionPath } from './universe-model.js';
import { freshTipMatches } from '../transport/sync-evidence.js';

const TAU=Math.PI*2;
const number=v=>Number(v).toLocaleString('pt-BR');
function surface(w,h){const c=document.createElement('canvas');c.width=w;c.height=h;return c;}
function rng(seed){return()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}}
const layers=new Map();function artLayer(i){if(layers.has(i))return layers.get(i);const r=rng((Math.imul(i|0,2654435761)^0x85ebca6b)>>>0);const v={angle:r()*TAU,offsetX:(r()-.5)*.28,offsetY:(r()-.5)*.2,stars:Array.from({length:310},()=>({x:r(),y:r(),z:r(),r:.22+r()*.95,a:.09+r()*.55})),sat:Array.from({length:3},()=>({x:r(),y:r(),a:r()*TAU,s:.12+r()*.22}))};layers.set(i,v);while(layers.size>6)layers.delete(layers.keys().next().value);return v}
export function universeView(ctx, miner, onNavigate, cleanup, buildSecurity){
  const {chain,wallet}=ctx;
  // The previous tab owns its callbacks. Avoid drawing detached home/mining canvases.
  miner.h={};
  const root=h('section',{class:'universe-live','aria-label':'Universo da cadeia LUMEN'});
  const canvas=h('canvas',{class:'universe-canvas',tabindex:'0','aria-label':'Universo interativo: arraste e use mais ou menos para aproximar'});
  const g=canvas.getContext('2d');
  const back=h('button',{class:'universe-back material-command','aria-label':'Carteira','aria-expanded':'false',title:'Carteira',onclick:()=>toggleWallet()},materialIcon('wallet',30));
  const brand=document.createElementNS('http://www.w3.org/2000/svg','svg');brand.setAttribute('viewBox','0 0 40 40');brand.setAttribute('aria-hidden','true');brand.innerHTML='<path d="M20 2 23 11 20 8 17 11Z M38 20 29 23 32 20 29 17Z M20 38 17 29 20 32 23 29Z M2 20 11 17 8 20 11 23Z" fill="#c6b79a"/><circle cx="20" cy="20" r="13" fill="none" stroke="#c6b79a" stroke-opacity=".65" stroke-width=".7"/><path d="M20 11 22 18 29 20 22 22 20 29 18 22 11 20 18 18Z" fill="#d4c7ac"/>';
  const title=h('div',{class:'universe-wordmark'},brand,h('span',{},'LUMEN'));
  const network=h('div',{class:'universe-network'},'Rede de teste · LMN sem valor');
  const internetState = h('small');
  const internet = h('button', { class: 'universe-internet', type: 'button', role: 'switch', 'aria-label': 'Internet do LUMEN',
    onclick: () => ctx.setInternet(!ctx.net.running) }, 'Internet', internetState);
  const verification = h('span', { class: 'universe-verification', role: 'status' });
  const connectivity = h('div', { class: 'universe-connectivity' }, verification, internet);
  const balance=h('strong',{class:'universe-balance-value'},'—');
  const pending=h('small',{class:'universe-pending'}),backup=h('button',{class:'universe-backup',hidden:true,onclick:()=>onNavigate('cofre')},'Guardar minhas palavras');
  const radio = h('button', { class: 'universe-radio material-command', 'aria-label': 'Estação de rádio', onclick: () => onNavigate('radio') }, materialIcon('radio', 27));
  const top=h('header',{class:'universe-top'},h('div',{class:'universe-brand-area'},title,h('small',{class:'universe-eyebrow'},'SALDO DISPONÍVEL'),h('div',{class:'universe-balance'},balance,h('small',{},'LMN')),pending,network,backup),h('div',{class:'universe-top-right'},h('div',{class:'universe-tools'},radio,productCommands(true),back),connectivity));
  const height=h('strong',{},'—'),rate=h('strong',{},'—'),status=h('small',{},'');
  const details=h('div',{class:'universe-detail',role:'status','aria-live':'polite'});
  const markers=h('div',{class:'universe-markers'});
  const scaleLabel=h('span',{class:'universe-scale'},'Escala cósmica');
  const list=h('div',{class:'universe-list',hidden:true});
  const listButton=h('button',{class:'universe-control','aria-label':'Blocos',title:'Blocos',onclick:()=>{list.hidden=!list.hidden;listButton.setAttribute('aria-expanded',String(!list.hidden));}},svgIcon('chain',20));listButton.setAttribute('aria-expanded','false');
  let disposed=false,raf=0,dirty=true,last=0,w=1,hh=1,dpr=1,quality=1,slow=0,fast=0,zoom=0,target=0,px=0,py=0,gx=0,gy=0;
  let blocks=[],signature='',positions=[],selected=null,markerNodes=[],lastStats='';
  const reduced=()=>window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const controls=h('div',{class:'universe-controls'},
    h('button',{class:'universe-control','aria-label':'Aproximar',title:'Aproximar',onclick:()=>change(.65)},'+'),
    h('button',{class:'universe-control','aria-label':'Afastar',title:'Afastar',onclick:()=>change(-.65)},'−'),
    h('button',{class:'universe-control','aria-label':'Centralizar',title:'Centralizar',onclick:()=>{target=zoom=px=py=gx=gy=0;invalidate();}},'⌾'),listButton);
  const exploration=h('details',{class:'universe-exploration',ontoggle:()=>{if(!exploration.open){list.hidden=true;listButton.setAttribute('aria-expanded','false');}}},
    h('summary',{'aria-label':'Explorar universo',title:'Explorar universo',class:'material-command'},materialIcon('explore',25)),controls);
  const foot=h('details',{class:'universe-footer'},
    h('summary',{'aria-label':'Indicadores da rede',title:'Indicadores da rede',class:'material-command'},materialIcon('stats',24)),
    h('div',{class:'universe-stat-panel'},h('div',{},h('small',{},'MINERAÇÃO LOCAL'),rate,status),h('div',{},h('small',{},'ALTURA LOCAL'),height),scaleLabel));
  const primary=(route,name,glyph)=>h('button',{class:'material-command analog-key main-'+glyph,'aria-label':name,title:name,onclick:()=>onNavigate(route)},materialIcon(glyph,48));
  let miningBusy=false, miningError='', miningIntent=0, miningBlend=0, foundAt=0, foundId=null, foundHeight=null;
  const mine=h('button',{class:'material-command main-mine','aria-label':'Mineração','aria-pressed':'false',title:'Iniciar mineração',onclick:e=>{if(e.detail===0||!g)void toggleMining();}},materialIcon('explore',31));
  const mineState=h('div',{class:'universe-mine-state',role:'status','aria-live':'polite'});
  const rewardState=h('div',{class:'universe-reward-state',role:'status','aria-live':'polite'});
  const dock=h('nav',{class:'universe-dock unified-keys','aria-label':'Comandos do LUMEN'},h('div',{class:'analog-pair'},primary('enviar','Transferir','send'),primary('receber','Receber','receive')));
  const walletContent=h('div',{class:'universe-wallet-content'});
  const walletPanel=h('section',{class:'universe-wallet',hidden:true,'aria-label':'Minha carteira'},h('header',{},materialIcon('wallet',30),h('b',{},'Minha carteira'),h('button',{class:'material-command wallet-close','aria-label':'Fechar carteira',onclick:()=>toggleWallet(false)},'×')),walletContent);
  const walletCleanup=new Set();
  function closeWallet(){
    for(const fn of walletCleanup){try{fn();}catch{}}walletCleanup.clear();
    walletContent.replaceChildren();walletPanel.hidden=true;back.setAttribute('aria-expanded','false');root.classList.remove('wallet-open');
  }
  function toggleWallet(force){
    if(force===false||(!walletPanel.hidden&&force!==true)){closeWallet();return;}
    if(!walletPanel.hidden)return;
    walletPanel.hidden=false;root.classList.add('wallet-open');back.setAttribute('aria-expanded','true');
    const total=h('strong',{class:'wallet-balance'}),sub=h('small',{class:'wallet-held'}),activity=h('div',{class:'wallet-activity'});
    let previous='';
    function paintWallet(){
      const b=wallet.balance(chain),rows=wallet.history(chain,12),sig=JSON.stringify([b.spendable,b.incoming,b.immature,rows.map(x=>[x.txid,x.kind,x.height,x.value])]);if(sig===previous)return;previous=sig;
      total.textContent=number(b.spendable/100000000)+' LMN';sub.textContent=[b.immature?number(b.immature/100000000)+' em maturação':'',b.incoming?number(b.incoming/100000000)+' pendentes':''].filter(Boolean).join(' · ');
      activity.replaceChildren(...rows.map(it=>h('button',{class:'wallet-entry',onclick:()=>{if(it.kind==='minerado'){ctx.scanBlock=chain.entryAt(it.height)?.hex;onNavigate('cadeia');}else{ctx.transferRecord={txid:it.txid,value:it.value,kind:it.kind,receipt:'history'};onNavigate('transacao');}}},materialIcon(it.kind==='minerado'?'mine':it.kind==='recebido'?'receive':'send',23),h('span',{},it.height==null?'Pendente':'#'+number(it.height)),h('b',{},(it.kind==='enviado'?'−':'+')+number(it.value/100000000)))));
      if(!rows.length)activity.replaceChildren(h('small',{},'Sem movimentações'));
    }
    walletContent.replaceChildren(h('div',{class:'wallet-summary'},total,sub),buildSecurity(walletCleanup),h('details',{class:'wallet-history'},h('summary',{},'Movimentações'),activity));paintWallet();walletCleanup.add(chain.onChange(paintWallet));
  }
  async function toggleMining(){
    if(disposed||wallet.locked)return;
    if(miningBusy){miningIntent++;miningBusy=false;miner.stop();refresh();return;}
    if(miner.running){miner.optOut=true;miner.stop();refresh();return;}
    miningBusy=true;miningError='';const token=++miningIntent;refresh();
    try{
      if(ctx.net?.running&&ctx.net.connected>0&&!ctx.net.synced){
        for(let i=0;i<40&&!ctx.net.synced;i++){await new Promise(r=>setTimeout(r,500));if(disposed||token!==miningIntent||wallet.locked)return;}
        if(!ctx.net.synced)throw Error('Sincronize a cadeia antes de minerar');
      }
      if(disposed||token!==miningIntent||wallet.locked)return;
      miner.auto=false;miner.optOut=false;await miner.start({threads:Math.max(1,Math.min((navigator.hardwareConcurrency||2)-1,6))});
    }catch(e){miningError=e.message;miner.stop();}
    finally{if(token===miningIntent){miningBusy=false;refresh();invalidate();}}
  }
  root.lumenOpen=id=>{if(id==='luz'||id==='cofre')toggleWallet(true);else closeWallet();};
  root.append(canvas,mine,top,markers,exploration,details,list,foot,mineState,rewardState,dock,walletPanel);
  cleanup.add(()=>{miningIntent++;closeWallet();});
  function refreshConnection() {
    const overRadio = freshTipMatches(chain, ctx.radioEvidence);
    radio.dataset.synchronized = String(overRadio);
    radio.title = overRadio ? 'Estação de rádio · ponta verificada por escuta recente' : 'Estação de rádio · sincronização pendente';
    const overInternet = navigator.onLine && !!ctx.net.verifiedTip;
    const message = overInternet ? 'Verificado via internet' : overRadio ? 'Verificado via rádio' : 'Sincronização pendente';
    if (verification.textContent !== message) verification.textContent = message;
    verification.dataset.verified = String(overRadio || overInternet);
    const enabled = ctx.net.running;
    internet.setAttribute('aria-checked', String(enabled));
    const label = enabled ? 'ligada' : 'desligada';
    if (internetState.textContent !== label) internetState.textContent = label;
    internet.title = enabled ? 'Desligar a internet do LUMEN' : 'Ligar a internet do LUMEN';
  }
  refreshConnection();
  for (const event of ['online', 'offline', 'lumen:net']) {
    addEventListener(event, refreshConnection);
    cleanup.add(() => removeEventListener(event, refreshConnection));
  }
  if(!g){root.classList.add('no-canvas');details.textContent='Visualização indisponível. Use Carteira ou Operações.';return root;}
  const tiles=new Map(),tex=new Image(),ring=new Image();
  tex.onload=ring.onload=()=>invalidate();tex.onerror=ring.onerror=()=>{details.textContent='Textura cósmica indisponível. A carteira e os blocos continuam acessíveis.';invalidate();};
  tex.src=NEBULA;ring.src=CORE_ART;
  const cached=(map,key,create,max)=>{if(map.has(key))return map.get(key);const v=create(key);map.set(key,v);if(map.size>max)map.delete(map.keys().next().value);return v;};
  const show=b=>{
    selected=b.id;
    const material=surface(192,192);material.className='universe-material';material.setAttribute('aria-hidden','true');
    material.getContext('2d').drawImage(cached(tiles,b.id,k=>texture(k,b.candidate),24),0,0);
    details.replaceChildren(material,h('div',{class:'universe-detail-copy'},h('b',{},'Bloco #'+number(b.height)),h('span',{},b.candidate?'Candidato local · ainda não minerado':'Validado na cadeia local'),h('small',{},b.txs+' transações'),b.hash?h('code',{title:b.hash},b.hash):null,b.hash?h('button',{class:'universe-link',onclick:()=>{ctx.scanBlock=b.hash;onNavigate('cadeia');}},'Abrir no Scan ›'):null),h('button',{class:'universe-detail-close','aria-label':'Fechar detalhes',onclick:()=>{selected=null;details.replaceChildren();}},'×'));
  };
  function refresh(){
    if(disposed||document.hidden)return;
    refreshConnection();
    const next=sceneBlocks(chain,miner),sig=sceneSignature(next);
    const bal=wallet.balance(chain);const val=bal.spendable;const text=(val/100000000).toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:4});if(balance.textContent!==text)balance.textContent=text;
    const held=bal.immature+bal.incoming;pending.textContent=[bal.incoming?number(bal.incoming/100000000)+' LMN pendentes':'',bal.immature?number(bal.immature/100000000)+' LMN em maturação':''].filter(Boolean).join(' · ');backup.hidden=!(val+held>0&&!wallet.state.backedUp);
    if(sig!==signature){blocks=next;signature=sig;
      if(selected){const b=blocks.find(x=>x.id===selected);if(b)show(b);else{selected=null;details.replaceChildren();}}
      markers.replaceChildren();markerNodes=blocks.slice(0,3).map(b=>{const el=h('button',{class:'universe-marker'+(b.candidate?' candidate':''),hidden:true,'aria-label':'Bloco #'+number(b.height),title:'Bloco #'+number(b.height),onclick:()=>show(b)},'#'+number(b.height));markers.append(el);return el;});
      list.replaceChildren(...blocks.map(b=>h('button',{onclick:()=>show(b)},'#'+number(b.height),h('span',{},b.candidate?'Candidato local':'Validado'))));
      invalidate();
    }
    const active=!!(miner.running&&miner.workers?.length);const currentRate=active?Math.round(miner.hashrate||0):0;
    const s=chain.height+'|'+currentRate+'|'+active+'|'+!!miner.running+'|'+miningBusy+'|'+miningError;
    const pressed=!!(miner.running||miningBusy);mine.setAttribute('aria-pressed',String(pressed));mine.title=pressed?'Pausar mineração':'Iniciar mineração';root.classList.toggle('mining-active',active);
    const indication=miningError||(active?'Minerando · '+number(currentRate)+' H/s':miningBusy?'Preparando…':miner.running?'Preparando bloco…':'');if(mineState.textContent!==indication)mineState.textContent=indication;
    if(s!==lastStats){lastStats=s;invalidate();height.textContent='#'+number(chain.height);rate.textContent=number(currentRate)+' H/s';status.textContent=active?'Em atividade neste aparelho':miner.running?'Preparando bloco local':'Mineração parada';}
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
    if(size<2||!ring.complete||!ring.naturalWidth)return;
    g.save();g.translate(cx,cy);g.rotate(angle*.45);g.drawImage(ring,-size*.67,-size*.67,size*1.34,size*1.34);g.restore();
  }
  function draw(){
    if(w<16||hh<16)return;
    const start=performance.now(),step=Math.log(4),q=zoom/step,index=Math.floor(q),f=q-index,blend=f*f*(3-2*f);
    const side=hh<=470&&w>hh?240:0,topSpace=side?64:Math.min(155,hh*.24),bottomSpace=side?0:Math.min(182,hh*.29);
    const cx=(w-side)*.5,cy=(topSpace+hh-bottomSpace)*.5,extent=Math.max(100,Math.min(w-side,hh-topSpace-bottomSpace));
    mine.style.left=cx+'px';mine.style.top=cy+'px';
    g.fillStyle='#080a0d';g.fillRect(0,0,w,hh);
    layer(index,Math.exp(f*step),1-blend,cx,cy);layer(index+1,Math.exp((f-1)*step),blend,cx,cy);
    const now=performance.now(),active=!!(miner.running&&miner.workers?.length),phase=active&&!reduced()?now/3200:0;
    const ox=cx+wrap(px*.22+w/2,w)-w/2,oy=cy+wrap(py*.22+hh/2,hh)-hh/2;
    g.save();drawHole(ox,oy,extent*(.85+.24*Math.sin(f*Math.PI)),-.32+Math.sin(index*.7)*.22);g.restore();
    const local=.82+.55*Math.sin(f*Math.PI),ax=wrap(px*.34+w/2,w)-w/2,ay=wrap(py*.34+hh/2,hh)-hh/2;
    let n=0,drawnBlocks=0;positions=(active?blocks.slice(0,10):[]).map(b=>{
      const i=n,z=b.candidate?0:i*.21;if(!b.candidate)n++;
      const orbit=extent*.79*local/(1+z*.65);
      let x=cx+Math.cos(i*1.27+.6+phase*.12)*(.45+i*.055)*orbit+ax,y=cy+Math.sin(i*1.27+.6+phase*.12)*(.25+i*.018)*orbit+ay;
      let size=Math.max(9,Math.min(32,24*local/(1+z*.55)));
      if(b.candidate){x=ox;y=oy;size=0;}
      if(active&&!reduced()&&!b.candidate){const path=accretionPath(now,i,extent,6200+i%3*600);return {block:b,x:ox+path.x,y:oy+path.y,size:size*path.scale,alpha:path.alpha};}
      if(b.id===foundId&&foundAt&&!reduced()){
        const t=Math.min(1,(now-foundAt)/1800),ease=1-(1-t)**3;
        x=ox+(x-ox)*ease;y=oy+(y-oy)*ease;size=extent*.09*(1-ease)+size*ease;
      }
      return {block:b,x,y,size};
    });
    for(const p of [...positions].reverse()){
      if(p.x<-200||p.x>w+200||p.y<-200||p.y>hh+200)continue;
      if(p.block.candidate)continue;
      const image=cached(tiles,p.block.id,k=>texture(k,false),24),size=p.size*2.65;
      g.save();g.globalAlpha=p.alpha??1;g.drawImage(image,p.x-size/2,p.y-size/2,size,size);g.restore();drawnBlocks++;
    }
    // Visual work only: full-sized textured blocks appear even on a genesis-only chain.
    // These are not new mined blocks; real blocks remain inspectable through the list.
    if(active&&!reduced()){
      for(let j=0;j<Math.max(4,8-positions.filter(p=>!p.block.candidate).length);j++){
        const path=accretionPath(now,j,extent,6900+j%3*700,.92);
        const x=ox+path.x,y=oy+path.y,size=Math.max(24,Math.min(70,extent*.17))*path.scale;
        const image=cached(tiles,'visual-work-'+j,k=>texture(k,false),24);
        g.save();g.globalAlpha=path.alpha;g.translate(x,y);g.rotate(path.angle*.20);g.drawImage(image,-size/2,-size/2,size,size);g.restore();drawnBlocks++;
      }
    }
    // The resting universe contains no decorative or historical block geometry.
    canvas.dataset.visualBlocks=String(drawnBlocks);
    if(foundAt&&now-foundAt>=1800){foundAt=0;foundId=null;}
    if(foundHeight!==null&&now-Number(rewardState.dataset.at||0)>3600){rewardState.replaceChildren();foundHeight=null;}
    for(let i=0;i<markerNodes.length;i++){
      const p=positions[i],el=markerNodes[i];if(!p){el.hidden=true;continue;}const x=p.x,y=p.y+p.size*.83;
      el.hidden=active||p.block.candidate||x<66||x>w-66||y<100||y>hh-110||(x>w-100&&y<250);
      el.style.left=x+'px';el.style.top=y+'px';
    }
    const text=index===0?'Escala cósmica':'Profundidade '+number(index);if(scaleLabel.textContent!==text)scaleLabel.textContent=text;
    const cost=performance.now()-start;if(cost>25){slow++;fast=0;}else if(cost<9){fast++;slow=0;}else{slow=fast=0;}
    if(slow>=5&&quality>.55){slow=0;quality=Math.max(.55,quality-.15);resize();}else if(fast>=120&&quality<1){fast=0;quality=Math.min(1,quality+.1);resize();}
  }
  function tick(t){raf=0;if(disposed||document.hidden)return;
    const moving=Math.abs(target-zoom)>.001||Math.abs(gx-px)>.04||Math.abs(gy-py)>.04;
    if(moving){const f=reduced()?1:1-Math.exp(-Math.min(80,Math.max(16,t-last))/65);zoom+=(target-zoom)*f;px+=(gx-px)*f;py+=(gy-py)*f;dirty=true;}
    const mining=!!(miner.running&&miner.workers?.length),goal=mining?1:0;
    miningBlend=reduced()?goal:miningBlend+(goal-miningBlend)*.12;
    if(Math.abs(goal-miningBlend)<.005)miningBlend=goal;
    const animation=(!reduced()&&(mining||Math.abs(goal-miningBlend)>.005||!!foundAt))||foundHeight!==null;
    if((dirty||animation)&&t-last>=32){last=t;dirty=false;draw();}
    if(dirty||moving||animation)raf=requestAnimationFrame(tick);
  }
  const pts=new Map();let moved=0,dist=0,centralTap=false;
  const distance=()=>{const [a,b]=pts.values();return Math.hypot(a.x-b.x,a.y-b.y);};
  const atMine=(e)=>{const r=mine.getBoundingClientRect();return !root.classList.contains('wallet-open')&&Math.hypot(e.clientX-(r.left+r.width/2),e.clientY-(r.top+r.height/2))<=Math.min(r.width,r.height)/2;};
  canvas.addEventListener('pointerdown',e=>{if(pts.size>=2)return;if(!pts.size){moved=0;centralTap=atMine(e);}pts.set(e.pointerId,{x:e.clientX,y:e.clientY});root.classList.add('mining-contact');canvas.setPointerCapture?.(e.pointerId);if(pts.size===2){dist=distance();moved=99;centralTap=false;}});
  canvas.addEventListener('pointermove',e=>{const p=pts.get(e.pointerId);if(!p){root.classList.toggle('mining-hover',e.pointerType==='mouse'&&atMine(e));return;}const dx=e.clientX-p.x,dy=e.clientY-p.y;pts.set(e.pointerId,{x:e.clientX,y:e.clientY});if(pts.size===2){const d=distance();if(d>0&&dist>0)change(Math.log(d/dist));dist=d;}else{moved+=Math.hypot(dx,dy);gx+=dx;gy+=dy;invalidate();}});
  canvas.addEventListener('pointerleave',()=>root.classList.remove('mining-hover'));
  for(const type of ['pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(type,e=>{
    if(type==='pointerup'&&pts.size===1&&pts.has(e.pointerId)&&moved<7){
      if(centralTap&&atMine(e))void toggleMining();
      else{const r=canvas.getBoundingClientRect();const p=positions.find(p=>Math.hypot(p.x-e.clientX+r.left,p.y-e.clientY+r.top)<p.size);if(p&&!p.block.candidate&&!(miner.running&&miner.workers?.length&&!reduced()))show(p.block);}
    }
    pts.delete(e.pointerId);dist=pts.size===2?distance():0;
    if(!pts.size){centralTap=false;root.classList.remove('mining-contact');}
    if(e.pointerType!=='mouse')root.classList.remove('mining-hover');
  });
  canvas.addEventListener('wheel',e=>{e.preventDefault();change(Math.max(-1.2,Math.min(1.2,-e.deltaY*.002)));},{passive:false});
  canvas.addEventListener('keydown',e=>{if(['+','=','-'].includes(e.key)){e.preventDefault();change(e.key==='-'?-.65:.65);}else if(e.key.startsWith('Arrow')){e.preventDefault();gx+=e.key==='ArrowLeft'?45:e.key==='ArrowRight'?-45:0;gy+=e.key==='ArrowUp'?45:e.key==='ArrowDown'?-45:0;invalidate();}});
  const visibility=()=>{if(document.hidden){cancelAnimationFrame(raf);raf=0;}else{refresh();invalidate();}};
  const timer=setInterval(()=>{refresh();const r=canvas.getBoundingClientRect();if(Math.abs(r.width-w)>1||Math.abs(r.height-hh)>1)resize();},1000),off=chain.onChange(refresh);
  const observer=typeof ResizeObserver==='function'?new ResizeObserver(resize):null;observer?.observe(canvas);
  document.addEventListener('visibilitychange',visibility);window.addEventListener('resize',resize);
  cleanup.add(()=>{disposed=true;observer?.disconnect();clearInterval(timer);off();cancelAnimationFrame(raf);window.removeEventListener('resize',resize);document.removeEventListener('visibilitychange',visibility);tex.onload=ring.onload=tex.onerror=ring.onerror=null;tiles.clear();});
  miner.h={onTemplate:()=>{refresh();invalidate();},onRate:()=>{invalidate();},onFound:(r,tpl)=>{if(r.status==='aceito'){foundAt=performance.now();foundId=r.hex;foundHeight=tpl.height;rewardState.dataset.at=String(foundAt);rewardState.replaceChildren(materialIcon('check',18),h('span',{},'Bloco #'+number(tpl.height)+' minerado'));}refresh();invalidate();},onStop:()=>{refresh();invalidate();}};
  cleanup.add(()=>{miner.h={};});
  refresh();requestAnimationFrame(()=>{if(!disposed)resize();});
  return root;
}
