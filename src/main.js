// LUMEN v0.2 — ponto de entrada (Cadeia de Luz, rede de teste).
import { h, svgIcon } from './ui/dom.js';
import { logoSVG, Cosmos, celebrate } from './ui/visual.js';
import { universeView } from './ui/universe.js';
import {installProductArt,productNav,connectTab,confirmationsTab} from './ui/product-shell.js';
import { walletTab, sendTab, receiveTab, mineTab, chainTab, vaultTab, getMiner, lockScreen, pinSetup } from './ui/tabs.js';
import { Chain, memoryChainStore } from './core/chain.js';
import { indexedDbChainStore } from './core/store.js';
import { KeyWallet, localKeyStore } from './core/keys.js';
import { NET, fmtLMN } from './core/params.js';
import { NostrSync } from './transport/nostr.js';

const TABS = [
  { id: 'luz', label: 'Luz', icon: 'wallet', view: walletTab },
  { id: 'universo', label: 'Universo', icon: 'chain', view: (ctx,refresh,cleanup)=>universeView(ctx,getMiner(ctx),show,cleanup) },
  { id: 'enviar', label: 'Enviar', icon: 'send', view: sendTab },
  { id: 'receber', label: 'Receber', icon: 'receive', view: receiveTab },
  { id: 'minerar', label: 'Minerar', icon: 'mine', view: mineTab },
  { id: 'cadeia', label: 'Cadeia', icon: 'audit', view: chainTab },
  { id: 'cofre', label: 'Cofre', icon: 'vault', view: vaultTab },
  { id: 'conectar', label: 'Conectar', icon: 'sound', view: connectTab },
  { id: 'confirmacoes', label: 'Confirmações', icon: 'shield', view: confirmationsTab },
];
// Menu ⋯ — o que não é do dia a dia aparece só quando pedido.
const MENU = [
  {id:'conectar',label:'conectar carteiras',sub:'escolher envio ou recebimento',icon:'sound'},
  {id:'confirmacoes',label:'confirmações',sub:'histórico e blocos locais',icon:'shield'},
  { id: 'universo', label: 'universo', sub: 'explorar blocos reais da cadeia', icon: 'chain' },
  { id: 'minerar', label: 'mineração', sub: 'velocidade, alvo, blocos achados', icon: 'mine' },
  { id: 'cadeia', label: 'cadeia', sub: 'blocos, sincronizar, internet, passar o app', icon: 'audit' },
  { id: 'cofre', label: 'cofre', sub: 'suas 9 palavras, backup, sair', icon: 'vault' },
  { id: 'trancar', label: 'trancar', sub: 'pede a senha para abrir de novo', icon: 'shield' },
];

const fromHash = location.hash.slice(1);
let current = TABS.some((t) => t.id === fromHash) ? fromHash : 'universo';
const cleanup = new Set();
const sky = h('canvas', { class: 'cosmos', 'aria-hidden': 'true' });
const cosmos = new Cosmos(sky);
const navHost = h('div',{class:'product-nav-host',hidden:true});
installProductArt();
const main = h('main', { class: 'view' }, h('div', { class: 'loading' }, h('i'), 'acendendo a cadeia…'));
const heightEl = h('span', { class: 'net' });
const menuBtn = h('button', { class: 'menu-btn hidden', title: 'mais', onclick: () => openMenu() }, h('i'), h('i'), h('i'));
const brandBtn = h('button', { class: 'brand', 'aria-label':'Voltar ao universo', onclick: () => show('universo'), html: `${logoSVG(28)}<b>LUMEN</b>` });
let ctx = null;

document.body.prepend(sky);
document.getElementById('app').append(
  h('header', { class: 'top' },
    brandBtn,
    h('div', { class: 'top-r' }, heightEl, menuBtn)),
  main,navHost);

function openMenu() {
  const close = () => { sheet.classList.remove('open'); setTimeout(() => sheet.remove(), 250); };
  const sheet = h('div', { class: 'sheet', onclick: (e) => { if (e.target === sheet) close(); } },
    h('div', { class: 'sheet-in' }, ...MENU.map((it) => h('button', { class: 'sheet-item', onclick: () => { close(); if (it.id === 'trancar') lockNow(); else show(it.id); } },
      svgIcon(it.icon, 20), h('div', {}, h('b', {}, it.label), h('small', {}, it.sub))))));
  document.body.append(sheet);
  requestAnimationFrame(() => sheet.classList.add('open'));
}

function updateHeader() {
  if (!ctx) return;
  const { chain, wallet } = ctx;
  menuBtn.classList.toggle('hidden', !(wallet.ready && wallet.protected));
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
  document.body.classList.remove('universe-open','product-shell','auth-shell');
  navHost.hidden=true;navHost.replaceChildren();
  const w = ctx.wallet;
  const authorized=w.ready&&w.protected&&!w.locked;
  brandBtn.disabled=!authorized;
  brandBtn.classList.toggle('away',authorized&&current!=='universo');
  if(!authorized)document.body.classList.add('product-shell','auth-shell');
  // Trancada: só a senha. Carteira sem senha (nova ou antiga): criar a senha antes de tudo.
  if (w.exists && w.locked) { menuBtn.classList.add('hidden'); heightEl.classList.add('hidden'); main.replaceChildren(h('div', { class: 'enter' }, lockScreen(ctx, () => { current = 'universo'; render(true); }))); return; }
  if (w.ready && !w.protected) { menuBtn.classList.add('hidden'); main.replaceChildren(h('div', { class: 'enter' }, pinSetup(ctx, () => { current = 'universo'; render(true); }))); return; }
  if(!w.ready || !TABS.some(t=>t.id===current))current='luz';
  const tab = TABS.find((t) => t.id === current);
  if(current==='universo')document.body.classList.add('universe-open');
  main.replaceChildren(h('div', { class: animate && current !== 'universo' ? 'enter' : '' }, tab.view(ctx, render, cleanup)));
  if(w.ready&&w.protected&&current!=='universo'){document.body.classList.add('product-shell');navHost.replaceChildren(productNav(current));navHost.hidden=false;}
  updateHeader();
}

async function lockNow() {
  if (!ctx?.wallet.protected) return;
  await ctx.wallet.lock();
  current = 'luz';
  render(true);
}
// Trava automática: 1 min fora da tela ou 5 min sem toque.
let hiddenAt = 0, lastTouch = Date.now();
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') hiddenAt = Date.now();
  else if (hiddenAt && Date.now() - hiddenAt > 60_000) lockNow();
});
for (const ev of ['pointerdown', 'keydown']) addEventListener(ev, () => { lastTouch = Date.now(); }, { passive: true });
setInterval(() => { if (ctx?.wallet.ready && Date.now() - lastTouch > 5 * 60_000) lockNow(); }, 15_000);

function show(id) {
  if(id==='trancar'){void lockNow();return;}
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
  // v0.2.8: internet LIGADA por padrão na rede de teste (sem ela o pagamento offline nunca chega
  // a quem minera). Liga uma vez inclusive em quem tinha desligado; depois vale a escolha da pessoa.
  if (kv.get('lumen.net.v') !== '2') { kv.set('lumen.net.on', '1'); kv.set('lumen.net.v', '2'); }
  if (kv.get('lumen.net.on') !== '0') ctx.net.start();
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
