// LUMEN — ponto de entrada.
import { h, svgIcon } from './ui/dom.js';
import { logoSVG, Cosmos } from './ui/visual.js';
import { walletTab, sendTab, receiveTab, mineTab, auditTab } from './ui/tabs.js';
import { Wallet, localStorageAdapter } from './core/wallet.js';

const wallet = new Wallet(localStorageAdapter());

const TABS = [
  { id: 'luz', label: 'Luz', icon: 'wallet', view: walletTab },
  { id: 'enviar', label: 'Enviar', icon: 'send', view: sendTab },
  { id: 'receber', label: 'Receber', icon: 'receive', view: receiveTab },
  { id: 'minerar', label: 'Minerar', icon: 'mine', view: mineTab },
  { id: 'cadeia', label: 'Cadeia', icon: 'audit', view: auditTab },
];

const fromHash = location.hash.slice(1);
let current = TABS.some((t) => t.id === fromHash) ? fromHash : 'luz';
const cleanup = new Set();

const sky = h('canvas', { class: 'cosmos', 'aria-hidden': 'true' });
const cosmos = new Cosmos(sky);
const main = h('main', { class: 'view' });
const balanceEl = h('span', {});
const netEl = h('span', { class: 'net' });
const dock = h('nav', { class: 'dock' });

function updateHeader() {
  balanceEl.textContent = wallet.ready ? `${wallet.balance().toLocaleString('pt-BR')} LMN` : '';
  const off = !navigator.onLine;
  netEl.className = `net ${off ? 'off' : ''}`;
  netEl.title = off ? 'Sem rede — o LUMEN não precisa dela' : 'Com rede — o LUMEN não usa (CSP connect-src none)';
  netEl.replaceChildren(h('i'), off ? 'offline' : 'sem uso de rede');
}

function render() {
  for (const fn of cleanup) { try { fn(); } catch { /* ok */ } }
  cleanup.clear();
  dock.replaceChildren(...TABS.map((t) => h('button', {
    class: `dock-btn ${t.id === current ? 'on' : ''}`, title: t.label,
    onclick: () => show(t.id),
  }, svgIcon(t.icon, 22), h('span', {}, t.label))));
  dock.classList.toggle('hidden', !wallet.ready);
  const tab = TABS.find((t) => t.id === current);
  main.replaceChildren(h('div', { class: 'enter' }, tab.view(wallet, render, cleanup)));
  updateHeader();
}

function show(id) {
  current = id;
  history.replaceState(null, '', `#${id}`);
  render();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

wallet.onChange(updateHeader);
addEventListener('online', updateHeader);
addEventListener('offline', updateHeader);
addEventListener('lumen:burst', (e) => cosmos.burst(undefined, undefined, e.detail || undefined));
addEventListener('lumen:go', (e) => show(e.detail));

document.body.prepend(sky);
document.getElementById('app').append(
  h('header', { class: 'top' },
    h('button', { class: 'brand', onclick: () => show('luz'), html: `${logoSVG(26)}<b>LUMEN</b>` }),
    h('div', { class: 'top-r' }, netEl, balanceEl)),
  main,
  dock,
);

render();

// PWA: servido por HTTPS (GitHub Pages), guarda o app no aparelho para abrir em modo avião.
if ('serviceWorker' in navigator && location.protocol === 'https:') {
  const link = document.createElement('link');
  link.rel = 'manifest'; link.href = 'manifest.webmanifest';
  document.head.append(link);
  navigator.serviceWorker.register('sw.js').catch(() => { /* o arquivo único segue funcionando */ });
}
