import {shouldLock,transferDeadline,HIDDEN_LIMIT} from './ui/session-lock.js';
// LUMEN v0.2 — ponto de entrada (Cadeia de Luz, rede de teste).
import { h, svgIcon, toast } from './ui/dom.js';
import { logoSVG, Cosmos, celebrate } from './ui/visual.js';
import { universeView } from './ui/universe.js';
import {installProductArt,confirmationsTab,transactionRecordTab} from './ui/product-shell.js';
import { walletTab, sendTab, receiveTab, chainTab, vaultTab, getMiner, lockScreen, pinSetup } from './ui/tabs.js';
import { Chain, memoryChainStore } from './core/chain.js';
import { indexedDbChainStore } from './core/store.js';
import { KeyWallet, localKeyStore } from './core/keys.js';
import { NET, fmtLMN } from './core/params.js';
import { NostrSync } from './transport/nostr.js';
import {networkOptIn} from './transport/net-preference.js';

// Only transfers and technical inspection leave the universe.
const HOME_ALIASES=new Set(['luz','universo','minerar','cofre','conectar']);
const fromHash=location.hash.slice(1);
let current=['enviar','receber','cadeia','confirmacoes'].includes(fromHash)?fromHash:'universo';
let homeIntent=HOME_ALIASES.has(fromHash)?fromHash:'universo';
const TABS=[
  {id:'luz',view:walletTab},
  {id:'universo',view:(ctx,refresh,cleanup)=>universeView(ctx,getMiner(ctx),show,cleanup,local=>hasTransfers()?h('p',{class:'whisper'},'Encerre a transferência antes de alterar as chaves da carteira.'):vaultTab(ctx,refresh,local))},
  {id:'enviar',view:sendTab},{id:'receber',view:receiveTab},{id:'transacao',view:transactionRecordTab},
  {id:'cadeia',view:(ctx,refresh,cleanup)=>{
    const scan=chainTab(ctx,refresh,cleanup);
    const history=h('details',{class:'scan-history',open:current==='confirmacoes'},h('summary',{},'Confirmações de transferências'),confirmationsTab(ctx,refresh,cleanup));
    scan.insertBefore(history,scan.children[2]||null);return scan;
  }}
];
const cleanup = new Set();
let activeTransfer=null;const parkedTransfers=new Map();const hasTransfers=()=>!!activeTransfer||parkedTransfers.size>0;
const transferHost=h('div',{class:'transfer-background',hidden:true,inert:true,'aria-hidden':'true'});
function disposeTransfer(t){if(!t)return;for(const fn of t.cleanup){try{fn();}catch{}}t.view?.remove();}
function endTransfer(){const old=activeTransfer;activeTransfer=null;disposeTransfer(old);}
function endAllTransfers(){endTransfer();for(const t of parkedTransfers.values())disposeTransfer(t);parkedTransfers.clear();transferHost.replaceChildren();}
function parkTransfer(){
 const t=activeTransfer;if(!t)return true;
 if(t.view.dataset.phase==='channel'){endTransfer();return true;}
 if(t.view.lumenPause?.()===false){toast('Aguarde a conclusão desta etapa segura.','info');return false;}
 t.view.dataset.paused='true';parkedTransfers.set(t.id,t);activeTransfer=null;transferHost.append(t.view);return true;
}
function transferNotice(){
 if(!parkedTransfers.size)return null;
 return h('aside',{class:'transfer-notice','aria-label':'Operações pausadas'},...Array.from(parkedTransfers.values(),t=>
  h('div',{class:'transfer-notice-row'},h('span',{role:'status'},(t.id==='enviar'?'Envio':'Recebimento')+' pausado · '+(t.view.querySelector('.conversation-title')?.textContent||'Pendente')),h('button',{class:'link',onclick:()=>show(t.id)},'Retomar'),h('button',{class:'link',onclick:()=>{if(window.confirm('Encerrar esta comunicação? Uma transação assinada permanece no histórico.')){parkedTransfers.delete(t.id);disposeTransfer(t);render();}}},'Encerrar'))));
}
const sky = h('canvas', { class: 'cosmos', 'aria-hidden': 'true' });
const cosmos = new Cosmos(sky);
const navHost = h('div',{class:'product-nav-host',hidden:true});
installProductArt();
const main = h('main', { class: 'view' }, h('div', { class: 'loading' }, h('i'), 'acendendo a cadeia…'));
const heightEl = h('span', { class: 'net' });
const menuBtn=h('span',{class:'hidden','aria-hidden':'true'});
const brandBtn = h('button', { class: 'brand', 'aria-label':'Voltar ao universo', onclick: () => show('universo'), html: `${logoSVG(28)}<b>LUMEN</b>` });
let ctx = null;

document.body.prepend(sky);
document.getElementById('app').append(
  h('header', { class: 'top' },
    brandBtn,
    h('div', { class: 'top-r' }, heightEl, menuBtn)),
  main,navHost,transferHost);


function updateHeader() {
  if (!ctx) return;
  const { chain, wallet } = ctx;
  menuBtn.classList.add('hidden');
  heightEl.classList.toggle('hidden', !(wallet.ready && wallet.protected));
  const ns = ctx.netStatus;
  const on = ns?.running;
  heightEl.replaceChildren(h('i'), h('span', { class: 'net-id' }, `${NET.id} · `), `#${chain.height.toLocaleString('pt-BR')}`, h('span', {}, on ? ` · internet ${ns.connected}/${ns.relays.length}` : ' · offline'), getMiner(ctx).auto && getMiner(ctx).running ? h('span', { class: 'confirming' }, ' · confirmando') : '');
  heightEl.className = `net ${on && ns.connected ? 'live' : on ? '' : 'off'}`;
  heightEl.classList.toggle('hidden',!(wallet.ready&&wallet.protected));
  heightEl.title = on ? 'Sincronizando pela internet (relays Nostr). Tudo o que chega é validado neste aparelho.' : 'Internet desligada no LUMEN — sincronize por som, luz, texto ou arquivo';
}

function render(animate = false) {
  for (const fn of cleanup) { try { fn(); } catch { /* ok */ } }
  cleanup.clear();
  document.body.classList.remove('universe-open','product-shell','auth-shell','single-return');
  navHost.hidden=true;navHost.replaceChildren();
  const w = ctx.wallet;
  const authorized=w.ready&&w.protected&&!w.locked;
  if(!authorized)endAllTransfers();
  brandBtn.disabled=!authorized;
  brandBtn.classList.toggle('away',authorized&&current!=='universo');
  if(!authorized)document.body.classList.add('product-shell','auth-shell');
  // Trancada: só a senha. Carteira sem senha (nova ou antiga): criar a senha antes de tudo.
  if (w.exists && w.locked) { menuBtn.classList.add('hidden'); heightEl.classList.add('hidden'); main.replaceChildren(h('div', { class: 'enter' }, lockScreen(ctx, () => { current = 'universo'; render(true); }))); return; }
  if (w.ready && !w.protected) { menuBtn.classList.add('hidden'); main.replaceChildren(h('div', { class: 'enter' }, pinSetup(ctx, () => { current = 'universo'; render(true); }))); return; }
  if(!w.ready)current='luz';else if(current!=='confirmacoes'&&!HOME_ALIASES.has(current)&&!TABS.some(t=>t.id===current))current='universo';
  if(w.ready&&authorized&&HOME_ALIASES.has(current)){homeIntent=current==='universo'?homeIntent:current;current='universo';}
  const tab = TABS.find((t) => t.id === (current==='confirmacoes'?'cadeia':current));
  if(current==='universo')document.body.classList.add('universe-open');
  let view,resume=false;
  if(current==='enviar'||current==='receber'){
    if(activeTransfer?.id===current)view=activeTransfer.view;
    else if(parkedTransfers.has(current)){activeTransfer=parkedTransfers.get(current);parkedTransfers.delete(current);view=activeTransfer.view;resume=true;}
    else{const own=new Set();view=tab.view(ctx,render,own);activeTransfer={id:current,view,cleanup:own};}
  }else view=tab.view(ctx,render,cleanup);
  if(current==='universo'){const notice=transferNotice();if(notice)view.append(notice);}
  main.replaceChildren(h('div',{class:animate&&current!=='universo'?'enter':''},view));
  if(resume){delete view.dataset.paused;view.lumenResume?.();}
  if(current==='universo'){view.lumenOpen?.(homeIntent);homeIntent='universo';}
  else if(w.ready&&w.protected)document.body.classList.add('product-shell','single-return');
  updateHeader();
}

async function lockNow() {
  if (!ctx?.wallet.protected) return;
  deadline=0;endAllTransfers();ctx.transferRecord=null;await ctx.wallet.lock();
  current = 'luz';homeIntent='universo';
  render(true);
}
// Explicit locally started transfer: finite foreground allowance; never renewed by packets.
let hiddenAt=0,lastTouch=Date.now(),deadline=0,locking=false;
function checkLock(){
  if(locking||!ctx?.wallet.ready||!ctx.wallet.protected||ctx.wallet.locked)return;
  if(shouldLock({now:Date.now(),lastTouch,hiddenAt,deadline,route:activeTransfer?.id||current,visible:!document.hidden})){
    locking=true;deadline=0;void lockNow().finally(()=>{locking=false;});
  }
}
document.addEventListener('visibilitychange',()=>{
  if(document.hidden){hiddenAt=Date.now();checkLock();}
  else{checkLock();hiddenAt=0;}
});
for(const ev of ['pointerdown','keydown'])addEventListener(ev,e=>{if(e.isTrusted)lastTouch=Date.now();},{passive:true});
setInterval(checkLock,5000);

function show(id) {
  if(id==='trancar'){deadline=0;void lockNow();return;}
  if(activeTransfer&&id!==activeTransfer.id){
    if(id==='transacao'&&ctx.transferRecord?.receipt!=='history')endTransfer();
    else if(!parkTransfer())return;
  }
  if(id!==current&&!activeTransfer)deadline=transferDeadline(id,Date.now(),!!navigator.userActivation?.isActive&&!document.hidden);
  if(ctx?.wallet.ready&&ctx.wallet.protected&&!ctx.wallet.locked&&HOME_ALIASES.has(id)){
    const existing=main.querySelector('.universe-live');current='universo';history.replaceState(null,'','#universo');
    if(existing?.lumenOpen){existing.lumenOpen(id);return;}
    homeIntent=id;render(true);return;
  }
  current = id;
  history.replaceState(null, '', `#${id}`);
  render(true);
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

addEventListener('online', updateHeader);
addEventListener('offline', updateHeader);
addEventListener('lumen:go', (e) => show(e.detail));

(async () => {
  let store;
  try { store = indexedDbChainStore(`lumen-${NET.id}`); await store.loadBlocks(); } catch { store = memoryChainStore(); }
  const chain = await new Chain(store).init();
  const wallet = new KeyWallet(localKeyStore());
  const kv = { get: (k) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* ok */ } } };
  ctx = { chain, wallet, netStatus: null };
  ctx.net = new NostrSync(chain, { store: kv, onStatus: (st) => { ctx.netStatus = st; updateHeader(); dispatchEvent(new CustomEvent('lumen:net', { detail: st })); } });
  // Legacy v2 enabled relays without explicit consent. Reset once, then honor opt-in only.
  if (networkOptIn(kv)) ctx.net.start();
  let timer = 0;
  // Avisos da carteira: pagamento que chega (pendente ou já dentro de um bloco) e confirmação.
  const seenRecv = new Set();
  const pendingSeen = new Map();
  let primed = false;
  const watchWallet = () => {
    if (!wallet.ready) return;
    const items = wallet.history(chain, 25);
    for (const it of items) {
      if (it.kind === 'minerado') continue;
      if (it.height == null) { pendingSeen.set(it.txid, it); }
      if (it.kind === 'recebido' && !seenRecv.has(it.txid)) {
        seenRecv.add(it.txid);
        if (primed && it.height != null && !pendingSeen.has(it.txid)) {
          celebrate({ kind: 'recebido', amount: fmtLMN(it.value, 4), title: 'recebido', sub: `tx ${it.txid.slice(0, 16)}`, proof: `bloco #${it.height.toLocaleString('pt-BR')}` });
        } else if (primed && it.height == null) {
          celebrate({ kind: 'recebido', amount: fmtLMN(it.value, 4), title: 'chegando', sub: `tx ${it.txid.slice(0, 16)}`, proof: 'aguardando bloco' });
        }
      }
    }
    for (const [txid, it] of pendingSeen) {
      const height = chain.txLoc.get(txid);
      if (height === undefined) continue;
      pendingSeen.delete(txid);
      if (primed) celebrate({ kind: 'confirmado', amount: fmtLMN(it.value, 4), title: `${it.kind} · confirmado`, sub: `tx ${txid.slice(0, 16)}`, proof: `bloco #${height.toLocaleString('pt-BR')}` });
    }
    primed = true;
  };
  watchWallet();

  // CONFIRMAÇÃO AUTOMÁTICA: pagamento esperando bloco e ninguém minerando? Este aparelho
  // minera devagar (1 núcleo) até a fila esvaziar. Sem isso nada confirma quando ninguém
  // está na aba Minerar — com ou sem internet.
  let lastMempool = 0;
  setInterval(() => {
    if (!wallet.exists) return; // trancada também confirma (usa chaves de mineração já preparadas)
    const m = getMiner(ctx);
    const pending = chain.mempool.size;
    if (pending > lastMempool) m.optOut = false; // pagamento novo: volta a ajudar
    lastMempool = pending;
    const syncing = ctx.net?.running && ctx.net.connected > 0 && !ctx.net.synced; // não minerar em cima de cadeia velha
    if (pending > 0 && !m.running && !m.optOut && !syncing) { m.auto = true; m.start({ threads: 1 }); updateHeader(); }
    else if (pending === 0 && m.running && m.auto) { m.stop(); m.auto = false; updateHeader(); }
  }, 4000);
  chain.onChange(() => {
    updateHeader();
    watchWallet();
  });
  render();
})();

// PWA: servido por HTTPS (GitHub Pages), guarda o app no aparelho para abrir em modo avião.
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  const link = document.createElement('link');
  link.rel = 'manifest'; link.href = 'manifest.webmanifest';
  document.head.append(link);
  navigator.serviceWorker.register('sw.js').catch(() => { /* o arquivo único segue funcionando */ });
}
