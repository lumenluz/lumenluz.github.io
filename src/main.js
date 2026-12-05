// LUMEN v0.2 — ponto de entrada (Cadeia de Luz, rede de teste).
import { h, svgIcon } from './ui/dom.js';
import { logoSVG, Cosmos, celebrate } from './ui/visual.js';
import { walletTab, sendTab, receiveTab, mineTab, chainTab } from './ui/tabs.js';
import { Chain, memoryChainStore } from './core/chain.js';
import { indexedDbChainStore } from './core/store.js';
import { KeyWallet, localKeyStore } from './core/keys.js';
import { NET, fmtLMN } from './core/params.js';
import { NostrSync } from './transport/nostr.js';

const TABS = [
  { id: 'luz', label: 'Luz', icon: 'wallet', view: walletTab },
  { id: 'enviar', label: 'Enviar', icon: 'send', view: sendTab },
  { id: 'receber', label: 'Receber', icon: 'receive', view: receiveTab },
  { id: 'minerar', label: 'Minerar', icon: 'mine', view: mineTab },
  { id: 'cadeia', label: 'Cadeia', icon: 'audit', view: chainTab },
];

const fromHash = location.hash.slice(1);
let current = TABS.some((t) => t.id === fromHash) ? fromHash : 'luz';
const cleanup = new Set();
const sky = h('canvas', { class: 'cosmos', 'aria-hidden': 'true' });
const cosmos = new Cosmos(sky);
const main = h('main', { class: 'view' }, h('div', { class: 'loading' }, h('i'), 'acendendo a cadeia…'));
const balanceEl = h('span', {});
const heightEl = h('span', { class: 'net' });
const dock = h('nav', { class: 'dock hidden' });
let ctx = null;

document.body.prepend(sky);
document.getElementById('app').append(
  h('header', { class: 'top' },
    h('button', { class: 'brand', onclick: () => show('luz'), html: `${logoSVG(26)}<b>LUMEN</b>` }),
    h('div', { class: 'top-r' }, heightEl, balanceEl)),
  main, dock);

function updateHeader() {
  if (!ctx) return;
  const { chain, wallet } = ctx;
  balanceEl.textContent = wallet.ready ? `${fmtLMN(wallet.balance(chain).spendable, 2)} LMN` : '';
  const ns = ctx.netStatus;
  const on = ns?.running;
  heightEl.replaceChildren(h('i'), `${NET.id} · #${chain.height.toLocaleString('pt-BR')}${on ? ` · internet ${ns.connected}/${ns.relays.length}` : ' · offline'}`);
  heightEl.className = `net ${on && ns.connected ? 'live' : on ? '' : 'off'}`;
  heightEl.title = on ? 'Sincronizando pela internet (relays Nostr). Tudo o que chega é validado neste aparelho.' : 'Internet desligada no LUMEN — sincronize por som, luz, texto ou arquivo';
}

function render() {
  for (const fn of cleanup) { try { fn(); } catch { /* ok */ } }
  cleanup.clear();
  dock.replaceChildren(...TABS.map((t) => h('button', { class: `dock-btn ${t.id === current ? 'on' : ''}`, title: t.label, onclick: () => show(t.id) }, svgIcon(t.icon, 22), h('span', {}, t.label))));
  dock.classList.toggle('hidden', !ctx.wallet.ready);
  const tab = TABS.find((t) => t.id === current);
  main.replaceChildren(h('div', { class: 'enter' }, tab.view(ctx, render, cleanup)));
  updateHeader();
}

function show(id) {
  current = id;
  history.replaceState(null, '', `#${id}`);
  render();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

addEventListener('online', updateHeader);
addEventListener('offline', updateHeader);
addEventListener('lumen:burst', (e) => cosmos.burst(undefined, undefined, e.detail || undefined));
addEventListener('lumen:go', (e) => show(e.detail));

(async () => {
  let store;
  try { store = indexedDbChainStore(`lumen-${NET.id}`); await store.loadBlocks(); } catch { store = memoryChainStore(); }
  const chain = await new Chain(store).init();
  const wallet = new KeyWallet(localKeyStore());
  const kv = { get: (k) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* ok */ } } };
  ctx = { chain, wallet, netStatus: null };
  ctx.net = new NostrSync(chain, { store: kv, onStatus: (st) => { ctx.netStatus = st; updateHeader(); dispatchEvent(new CustomEvent('lumen:net', { detail: st })); } });
  if (kv.get('lumen.net.on') === '1') ctx.net.start();
  let timer = 0;
  // Avisa quando um pagamento seu (enviado ou recebido) entra num bloco.
  const watching = new Map();
  const watchConfirmations = () => {
    if (!wallet.ready) return;
    for (const it of wallet.history(chain, 15)) if (it.height == null && it.kind !== 'minerado') watching.set(it.txid, it);
    for (const [txid, it] of watching) {
      const height = chain.txLoc.get(txid);
      if (height === undefined) continue;
      watching.delete(txid);
      celebrate({ kind: 'confirmado', amount: fmtLMN(it.value, 4), title: `${it.kind} · confirmado`, sub: `gravado na cadeia de luz · bloco #${height.toLocaleString('pt-BR')}`, proof: `tx ${txid.slice(0, 16)}…` });
    }
  };
  chain.onChange(() => {
    updateHeader();
    watchConfirmations();
    if (current === 'luz' && wallet.ready) { clearTimeout(timer); timer = setTimeout(render, 400); }
  });
  render();
})();

// PWA: servido por HTTPS (GitHub Pages), guarda o app no aparelho para abrir em modo avião.
if ('serviceWorker' in navigator && location.protocol === 'https:') {
  const link = document.createElement('link');
  link.rel = 'manifest'; link.href = 'manifest.webmanifest';
  document.head.append(link);
  navigator.serviceWorker.register('sw.js').catch(() => { /* o arquivo único segue funcionando */ });
}
