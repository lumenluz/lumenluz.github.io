import {handlePacket} from '../transport/delivery.js';
import {materialIcon} from './material-icon.js';
import {productActions} from './product-shell.js';
// LUMEN v0.2 — as cinco telas sobre a Cadeia de Luz. Pouca palavra, dado preciso.
import { h, svgIcon, toast, copyText, downloadBlob, pickFile, fmtTime, fmtDuration } from './dom.js';
import { makeTransmitter, makeReceiver } from './channels.js';
import {unlockSound,playPacket} from '../transport/audio.js';
import { drawNoteSeal, Constellation, MinerOrb, logoSVG, celebrate } from './visual.js';
import { addressToText, shortHex } from '../core/address.js';
import { decodePacket, encodeReceiveCode, encodePayment, encodeLocator, encodeBlocks, encodeAck, encodePair, PKT } from '../core/packets.js';
import { decodeTx } from '../core/tx.js';
import { toHex, fromBase64, textDecoder } from '../core/bytes.js';
import { COIN, fmtLMN, parseLMN, blockReward } from '../core/params.js';
import { targetZeroBits, compactToTarget } from '../core/block.js';
import { Miner } from '../core/miner.js';
import { drawQR, animateQR, CameraReceiver } from '../transport/optical.js';

/**
 * Olho: câmera pequena que fica lendo enquanto a tela mostra o QR. Tela com tela, os dois
 * aparelhos conversam pela luz nos dois sentidos, sem ninguém tocar em nada.
 */
function eyeCam(onPacket, idle) {
  const video = h('video', { class: 'eye-video', muted: true, playsinline: true });
  const note = h('span', {}, 'ligando a câmera…');
  const swap = h('button', { class: 'link eye-swap' }, 'trocar câmera');
  // prévia de verdade, com o quadrado-guia: dá para ver o QR do outro entrando e acertar a distância
  const el = h('div', { class: 'eye' },
    h('button', { class: 'eye-lens', title: 'câmera' }, video, h('i', { class: 'eye-guide' })),
    h('div', { class: 'eye-txt' }, note, h('small', {}, 'aproxime o QR do outro aparelho até preencher o quadrado'), swap));
  let cam = null;
  const prefs = () => { try { return JSON.parse(localStorage.getItem('lumen.prefs') || '{}'); } catch { return {}; } };
  const start = async (devId = prefs().camId) => {
    cam?.stop();
    cam = new CameraReceiver({ video, onPacket, onProgress: (k, t) => { note.textContent = `recebendo ${k}/${t}`; } });
    try {
      try { await cam.start(devId); } catch { await cam.start(); }
      note.textContent = idle;
      el.classList.add('live');
    } catch { cam = null; note.textContent = 'toque para ligar a câmera'; el.classList.remove('live'); }
  };
  el.querySelector('.eye-lens').onclick = () => { if (!cam) start(); };
  swap.onclick = async () => {
    const list = await CameraReceiver.cameras();
    if (list.length < 2) return;
    const i = list.findIndex((d) => d.deviceId === cam?.deviceId);
    const id = list[(i + 1) % list.length].deviceId;
    const p = prefs(); p.camId = id; try { localStorage.setItem('lumen.prefs', JSON.stringify(p)); } catch { /* ok */ }
    start(id);
  };
  requestAnimationFrame(() => start());
  return { el, stop: () => { cam?.stop(); cam = null; }, say: (t) => { note.textContent = t; } };
}

export const burst = (color) => window.dispatchEvent(new CustomEvent('lumen:burst', { detail: color }));
export const go = (tab) => window.dispatchEvent(new CustomEvent('lumen:go', { detail: tab }));
const FEE = 10_000; // 0,0001 LMN por transação (rede de teste)
const n = (v) => v.toLocaleString('pt-BR');

function hashView(hex, zeros) {
  const z = Math.max(0, Math.min(hex.length, zeros ?? hex.match(/^0*/)[0].length));
  return h('span', { class: 'hash' }, h('b', {}, hex.slice(0, z)), hex.slice(z));
}

function seal(id, size) {
  const c = h('canvas', { class: 'seal' });
  requestAnimationFrame(() => drawNoteSeal(c, id.padEnd(64, '0').slice(0, 64), size));
  return c;
}

function steps(active, labels) {
  return h('div', { class: 'steps', 'aria-label':'Etapas da transferência' }, ...labels.map((l, i) => h('span', { class: i === active ? 'on' : i < active ? 'done' : '', title:l, 'aria-label':l,'aria-current':i===active?'step':null }, materialIcon(i<active?'check':['wallet','shield','send'][i],25))));
}

function needWallet() {
  return h('div', { class: 'screen center-msg' }, h('button', { class: 'cta', onclick: () => go('luz') }, 'acender uma carteira'));
}

/** Trata qualquer pacote que chegue por som/luz/texto/arquivo. */
// ================================================================= SENHA

/**
 * Teclado de senha: 6 pontos e teclas grandes (também aceita o teclado físico).
 * onSubmit(pin) → true (ok) ou texto de erro.
 */
export function pinPad({ title, sub = '', onSubmit, keyTarget = window }) {
  let pin = '';
  let busy = false;
  const dots = h('div', { class: 'pin-dots' }, ...Array.from({ length: 6 }, () => h('i')));
  const msg = h('p', { class: 'pin-msg' }, sub);
  const paint = () => [...dots.children].forEach((d, i) => d.classList.toggle('on', i < pin.length));
  const press = async (k) => {
    if (busy) return;
    if (k === '⌫') pin = pin.slice(0, -1);
    else if (pin.length < 6) pin += k;
    paint();
    if (pin.length === 6) {
      busy = true; el.classList.add('busy');
      const r = await onSubmit(pin);
      busy = false; el.classList.remove('busy');
      if (r !== true) { msg.textContent = r || 'senha errada'; el.classList.remove('shake'); void el.offsetWidth; el.classList.add('shake'); pin = ''; paint(); }
    }
  };
  const keys = h('div', { class: 'pin-keys' }, ...['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', '⌫'].map((k) =>
    k ? h('button', { class: 'pin-key', onclick: () => press(k) }, k) : h('span')));
  const onKey = (e) => { if (/^\d$/.test(e.key)) press(e.key); else if (e.key === 'Backspace') press('⌫'); };
  keyTarget.addEventListener('keydown', onKey);
  const el = h('div', { class: 'pin' }, h('p', { class: 'pin-title' }, title), dots, msg, keys);
  return { el, destroy: () => keyTarget.removeEventListener('keydown', onKey) };
}

/** Pede a senha numa folha por cima da tela (para assinar, mostrar a frase, sair). */
export function askPin(wallet, title, cleanup) {
  return new Promise((resolve) => {
    let finished=false;
    const cancel=()=>close(false,true);
    const close=(ok,immediate=false)=>{if(finished)return;finished=true;cleanup?.delete(cancel);pad.destroy();sheet.classList.remove('open');if(immediate)sheet.remove();else setTimeout(()=>sheet.remove(),250);resolve(ok);};
    const pad = pinPad({ title, onSubmit: async (p) => { if (await wallet.checkPin(p)) { close(true); return true; } return 'senha errada'; } });
    const sheet = h('div', { class: 'sheet', onclick: (e) => { if (e.target === sheet) close(false); } }, h('div', { class: 'sheet-in pin-sheet' }, pad.el,
      h('button', { class: 'link', onclick: () => close(false) }, 'cancelar')));
    document.body.append(sheet);
    cleanup?.add(cancel);
    requestAnimationFrame(() => {if(!finished)sheet.classList.add('open');});
  });
}

/** Tela de trancado: só a marca e a senha. */
export function lockScreen(ctx, onOpen) {
  const { wallet } = ctx;
  const KEY = 'lumen.pin.fails';
  const fails = () => { try { return JSON.parse(localStorage.getItem(KEY) || '{"n":0,"t":0}'); } catch { return { n: 0, t: 0 }; } };
  const pad = pinPad({
    title: 'digite sua senha',
    onSubmit: async (p) => {
      const f = fails();
      const wait = f.n >= 5 ? Math.min(3600, 30 * 2 ** (f.n - 5)) * 1000 - (Date.now() - f.t) : 0;
      if (wait > 0) return `muitas tentativas · espere ${Math.ceil(wait / 1000)} s`;
      try { await wallet.unlock(p); localStorage.removeItem(KEY); pad.destroy(); onOpen(); return true; }
      catch { localStorage.setItem(KEY, JSON.stringify({ n: f.n + 1, t: Date.now() })); return f.n + 1 >= 5 ? 'senha errada · próximas tentativas com espera' : 'senha errada'; }
    },
  });
  return h('div', { class: 'screen genesis locked' }, h('div', { class: 'brand-big', html: logoSVG(54) }), pad.el,
    h('button', { class: 'link', onclick: () => { if (confirm('Esqueceu a senha? Você pode apagar a carteira deste aparelho e restaurar com as 9 palavras. Sem as palavras, as moedas se perdem. Continuar?')) { wallet.wipe(); localStorage.removeItem(KEY); onOpen(); } } }, 'esqueci a senha'));
}

/** Criar a senha (obrigatória): logo depois de acender, ou na primeira abertura de carteira antiga. */
export function pinSetup(ctx, onDone) {
  const { wallet } = ctx;
  const root = h('div', { class: 'screen genesis' });
  let first = null, pad = null;
  const ask = () => {
    pad?.destroy();
    pad = pinPad({
      title: first ? 'repita a senha' : 'crie uma senha de 6 números',
      sub: first ? '' : 'ela tranca esta carteira neste aparelho · ninguém assina nada sem ela',
      onSubmit: async (p) => {
        if (!first) { first = p; ask(); return true; }
        if (p !== first) { first = null; setTimeout(ask, 700); return 'não bateu · vamos de novo'; }
        await wallet.setPin(p); pad.destroy(); onDone(); return true;
      },
    });
    root.replaceChildren(h('div', { class: 'brand-big', html: logoSVG(54) }), pad.el);
  };
  ask();
  return root;
}

// ================================================================= LUZ (início)
// Uma tela, dois botões, um gesto: o céu é o minerador (toque para minerar), Receber e Enviar
// abrem fluxos de uma etapa por vez. O resto (cadeia, cofre, passar o app) mora no menu ⋯.

export function walletTab(ctx, refresh, cleanup) {
  const { chain, wallet } = ctx;
  if (!wallet.ready) return onboarding(ctx, refresh);
  const m = getMiner(ctx);
  const cores = navigator.hardwareConcurrency || 2;
  const threads = Math.max(1, Math.min(cores - 1, 6));

  const balB = h('b', {});
  const balSub = h('em', { class: 'sub-bal' });
  const reminder = h('div', {});
  const sky = h('button', { class: 'sky-btn', 'aria-label': 'minerar' });
  const hint = h('p', { class: 'sky-hint' });
  const log = h('div', { class: 'mined-log' });
  const hist = h('section', { class: 'history' });
  let viz = null, skyMode = '', coinSig = '', showAll = false, lastRate = 0;

  const coinsNow = () => {
    const bal = wallet.balance(chain);
    return [
      ...bal.coins.spendable,
      ...bal.coins.immature,
      ...bal.coins.incoming.map((c) => ({ ...c, dim: true })),
    ].map((c) => ({ ...c, id: c.key.replace(':', '').slice(0, 64), lmn: c.value / COIN, value: c.value / COIN }));
  };
  const mining = () => m.running && !m.auto;

  const buildSky = (force) => {
    const all = coinsNow();
    const mode = mining() || !all.length ? 'orb' : 'stars';
    const coins = mode === 'stars' ? all : [];
    const sig = mode + ':' + coins.length;
    if (!force && sig === `${skyMode}:${coinSig}`) return;
    skyMode = mode; coinSig = String(coins.length);
    viz?.destroy();
    const c = h('canvas', { class: mode === 'orb' ? 'orb-canvas' : 'constellation' });
    if (mode === 'orb') { viz = new MinerOrb(c); viz.running = mining(); }
    else viz = new Constellation(c, coins, null);
    sky.replaceChildren(c);
    sky.classList.toggle('on', mining());
  };

  const paintHint = () => {
    if (mining()) {
      const target = compactToTarget(chain.nextBits(chain.tip));
      const eta = lastRate ? fmtDuration(2 ** targetZeroBits(target) / lastRate) : '…';
      hint.replaceChildren(h('b', {}, `${n(Math.round(lastRate))} hash/s`), ` · próximo bloco ≈ ${eta} · toque para parar`);
    } else {
      hint.textContent = coinsNow().length ? 'toque no céu para minerar' : 'toque no céu para acender sua primeira luz';
    }
  };

  const update = () => {
    const bal = wallet.balance(chain);
    balB.textContent = fmtLMN(bal.spendable + bal.immature + bal.incoming, 4);
    const sub = [];
    if (bal.immature) {
      const next = Math.min(...bal.coins.immature.map((c) => c.height + chain.net.coinbaseMaturity - (chain.height + 1)));
      sub.push(`${fmtLMN(bal.immature)} amadurecendo · libera em ${Math.max(1, next)} ${next <= 1 ? 'bloco' : 'blocos'}`);
    }
    if (bal.incoming) sub.push(`${fmtLMN(bal.incoming)} a confirmar`);
    balSub.textContent = sub.join(' · ');
    // frase-semente: pedida na hora em que passa a importar (quando há moedas), não no primeiro segundo
    const total = bal.spendable + bal.immature + bal.incoming;
    reminder.replaceChildren(total > 0 && !wallet.state.backedUp
      ? h('button', { class: 'confirm-hint', onclick: () => go('cofre') }, 'guarde suas 9 palavras: são a chave das suas moedas') : '');
    paintHistory();
    buildSky(false);
    paintHint();
  };

  const paintHistory = () => {
    const items = wallet.history(chain, 40);
    if (!items.length) { hist.replaceChildren(); return; }
    const icon = { minerado: 'mine', recebido: 'receive', enviado: 'send' };
    const sign = { minerado: '+', recebido: '+', enviado: '−' };
    const shown = showAll ? items : items.slice(0, 3);
    hist.replaceChildren(
      h('div', { class: 'h-list' }, ...shown.map((it) => h('div', { class: `h-row h-${it.kind} ${it.height == null ? 'pending' : ''}`, title: `txid ${it.txid}` },
        h('span', { class: 'h-ico' }, svgIcon(icon[it.kind], 18)),
        h('div', { class: 'h-main' },
          h('b', {}, it.kind),
          h('small', {}, it.height == null ? 'a confirmar' : `bloco #${n(it.height)}`)),
        h('div', { class: 'h-val' },
          h('b', {}, `${sign[it.kind]}${fmtLMN(it.value, 4)}`),
          h('small', {}, new Date(it.time * 1000).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })))))),
      items.length > 3 ? h('button', { class: 'link', onclick: () => { showAll = !showAll; paintHistory(); } }, showAll ? 'menos' : `ver tudo (${items.length})`) : '');
  };

  m.h = {
    onTemplate: paintHint,
    onRate: (r) => { if (r) lastRate = r; if (mining()) paintHint(); },
    onFound: (r, tpl) => {
      if (r.status !== 'aceito') return;
      if (mining() && viz?.found) viz.found(r.hex);
      log.prepend(h('div', { class: 'mined-row', title: r.hex }, h('i'), h('b', {}, `#${n(tpl.height)}`), h('code', {}, hashView(r.hex.slice(0, 14))), h('span', {}, `+${fmtLMN(tpl.reward + tpl.fees, 4)}`)));
      while (log.childNodes.length > 3) log.lastChild.remove();
    },
    onStop: () => { buildSky(true); paintHint(); },
  };

  sky.onclick = async () => {
    if (mining()) { m.stop(); m.optOut = true; buildSky(true); paintHint(); return; }
    m.auto = false; m.optOut = false;
    if (m.running) m.stop();
    if (ctx.net?.running && ctx.net.connected > 0 && !ctx.net.synced) {
      hint.textContent = 'baixando a cadeia…';
      for (let i = 0; i < 40 && !ctx.net.synced; i++) await new Promise((r) => setTimeout(r, 500));
      await new Promise((r) => setTimeout(r, 1500));
    }
    await m.start({ threads });
    buildSky(true); paintHint();
  };

  const off = chain.onChange(() => update());
  cleanup.add(off);
  cleanup.add(() => viz?.destroy());
  requestAnimationFrame(() => { buildSky(true); update(); });

  return h('div', { class: 'screen home' },
    h('div', { class: 'balance' }, h('small', {}, 'Minha carteira'), balB, h('span', {}, 'LMN'), balSub, reminder),
    h('div', { class: 'sky' }, sky),
    hint,
    log,
    productActions(),
    h('button',{class:'universe-entry',onclick:()=>go('universo')},svgIcon('chain',20),h('span',{},'Explorar universo'),h('small',{},'Blocos ao vivo ›')),
    hist,
    h('div', { class: 'net-badge' }, h('i'), `rede de teste · moedas sem valor`));
}

// ================================================================= COFRE (frase e backup)

export function vaultTab(ctx, refresh, cleanup=new Set()) {
  const {wallet}=ctx;if(!wallet.ready)return needWallet();
  let closed=false,shown=false;const phrase=h('div',{class:'phrase blur',hidden:true});
  const hide=()=>{shown=false;phrase.replaceChildren();phrase.hidden=true;phrase.classList.add('blur');reveal.hidden=false;done.hidden=true;};
  const reveal=h('button',{class:'material-command wallet-key-action','aria-label':'Mostrar frase secreta',title:'Mostrar frase secreta',onclick:async()=>{
    if(closed||!(await askPin(wallet,'senha para mostrar as palavras',cleanup))||closed||wallet.locked)return;
    phrase.replaceChildren(...(wallet.phrase||'').split(' ').filter(Boolean).map((w,i)=>h('span',{},h('i',{},i+1),w)));
    shown=true;phrase.hidden=false;phrase.classList.remove('blur');reveal.hidden=true;done.hidden=false;
  }},materialIcon('shield',26),h('span',{},'Frase secreta'));
  const done=h('button',{class:'cta',hidden:true,onclick:()=>{if(!shown)return;wallet.state.backedUp=true;wallet.save();hide();toast('Frase guardada','ok');}},'Anotei no papel');
  const more=h('details',{class:'wallet-advanced'},h('summary',{'aria-label':'Opções de segurança',title:'Opções de segurança'},materialIcon('menu',22)),
    h('div',{class:'row center wrap'},
      h('button',{class:'icon-btn',title:'Copiar frase',onclick:async()=>{if(!closed&&await askPin(wallet,'senha para copiar as palavras',cleanup)&&!closed&&!wallet.locked)copyText(wallet.phrase||'');}},svgIcon('copy',18)),
      h('button',{class:'icon-btn',title:'Exportar chaves (backup)',onclick:async()=>{if(!closed&&await askPin(wallet,'senha para exportar chaves',cleanup)&&!closed&&!wallet.locked)downloadBlob(new Blob([wallet.exportBackup()],{type:'application/json'}),'lumen-chaves-'+Date.now()+'.json');}},svgIcon('download',18)),
      h('button',{class:'icon-btn',title:'Importar chaves',onclick:async()=>{const f=await pickFile('.json,application/json');if(!f||closed)return;try{if(!(await askPin(wallet,'senha para importar chaves',cleanup))||closed)return;wallet.importBackup(await f.text());toast('Chaves restauradas','ok');refresh();}catch(e){toast(e.message,'err');}}},svgIcon('upload',18))),
    h('button',{class:'leave',onclick:async()=>{if(closed||!(await askPin(wallet,'senha para sair da carteira',cleanup))||closed)return;if(!confirm('Sair apaga as chaves DESTE aparelho. Sem as 9 palavras, você pode perder acesso às moedas. Continuar?'))return;wallet.wipe();go('luz');}},'Remover carteira deste aparelho'));
  cleanup.add(()=>{closed=true;hide();});
  return h('div',{class:'vault-page wallet-security'},reveal,h('p',{class:'whisper wallet-secret-warning'},'Guarde suas 9 palavras em papel. Nunca compartilhe.'),phrase,done,more);
}

function onboarding(ctx, refresh) {
  const { chain, wallet } = ctx;
  const root = h('div', { class: 'screen genesis' });
  const input = h('input', { class: 'mono', placeholder: 'suas 9 palavras', autocomplete: 'off', spellcheck: 'false' });
  const restore = h('div', { class: 'restore hidden' }, input, h('button', { class: 'icon-btn', onclick: async () => {
    try { toast('procurando suas moedas na cadeia…'); await wallet.restore(input.value, chain); wallet.state.backedUp = true; wallet.save(); toast('carteira restaurada', 'ok'); refresh(); } catch (e) { toast(e.message, 'err'); }
  } }, svgIcon('check', 18)));
  const ignite = h('button', { class: 'ignite' }, h('i'), h('span', {}, 'acender'));
  ignite.onclick = async () => {
    ignite.classList.add('busy');
    await wallet.createNew();
    root.classList.add('lit'); // a luz se expande; em seguida, a senha
    setTimeout(refresh, 900);
  };
  root.append(
    h('div', { class: 'brand-big', html: logoSVG(64) }),
    h('h1', { class: 'wordmark' }, 'LUMEN'),
    h('p', { class: 'tagline' }, 'dinheiro feito de luz'),
    ignite,
    h('p', { class: 'promise' }, 'rede de teste · comunicação por som, luz e internet opcional'),
    h('button', { class: 'link', onclick: () => restore.classList.toggle('hidden') }, 'já tenho uma carteira'),
    restore);
  return root;
}

// ================================================================= ENVIAR

export function sendTab(ctx, refresh, cleanup) {
  const { chain, wallet } = ctx;
  if (!wallet.ready) return needWallet();
  void unlockSound();
  let dest = null, destLoc = null, destOrigin=null, closed=false, epoch=0,pairPlayer=null,pairReady=Promise.resolve();
  cleanup.add(()=>{closed=true;epoch++;pairPlayer?.stop();});
  const root = h('div', { class: 'screen flow product-send' });
  const labels = ['Destino', 'Valor', 'Entrega'];

  const stepDest = () => {
    const token=++epoch;let paired=false;pairPlayer?.stop();pairPlayer=null;pairReady=Promise.resolve();
    const rx = makeReceiver({
      onPacket: async (bytes,origin) => {
        if(closed||token!==epoch||paired)return;
        const p = decodePacket(bytes);
        if (p.type !== PKT.RECEIVE) { toast('isso não é um código de receber', 'err'); return; }
        paired=true;dest = p.addrs[0]; destLoc = p.locator?.length ? p.locator : null;destOrigin=origin;rx.destroy();
        if(origin==='som'){
          const address=dest.slice();
          pairReady=(async()=>{await new Promise(r=>setTimeout(r,750));if(closed||token!==epoch)return;
            try{const player=await playPacket(encodePair(address),'normal',{volume:.8});if(closed||token!==epoch){player.stop();return;}pairPlayer=player;await player.done;if(pairPlayer===player)pairPlayer=null;}catch{/* Manual delivery remains possible; no invented connection. */}
          })();
        }
        void stepValue();
      },
    });
    cleanup.add(rx.destroy);
    root.replaceChildren(steps(0, labels), h('p', { class: 'cue big' }, 'Aproxime os aparelhos'), rx.el, pendingSends());
    void rx.startListening();
  };

  const stepValue = async () => {
    const bal = wallet.balance(chain);
    const avail = bal.spendable + bal.incoming;
    const token=epoch;
    const destText = await addressToText(dest);
    if(closed||token!==epoch)return;
    let authorizing=false,signed=false;
    const input = h('input', { class: 'amount', inputmode: 'decimal', placeholder: '0', autocomplete: 'off' });
    const sign = h('button', { class: 'cta reveal' }, svgIcon('shield', 18), 'assinar');
    const after = h('div', { class: 'meta' });
    const read = () => { try { return parseLMN(input.value || '0'); } catch { return -1; } };
    const upd = () => {
      const v = read();
      const ok = v > 0 && v + FEE <= avail;
      sign.classList.toggle('shown', ok); // o botão só aparece quando há o que assinar
      after.textContent = v > 0 && !ok ? `você tem ${fmtLMN(avail)} LMN` : v > 0 ? `sobra ${fmtLMN(Math.max(0, avail - v - FEE))} LMN` : `você tem ${fmtLMN(avail)} LMN`;
    };
    input.oninput = upd;
    const quick = (v, label) => h('button', { class: 'pill-b', onclick: () => { input.value = fmtLMN(v).replace(/\./g, ''); upd(); } }, label || fmtLMN(v));
    sign.onclick = async () => {
      const v = read();
      if (closed||authorizing||signed||!(v > 0 && v + FEE <= avail)) return;
      authorizing=true;sign.disabled=true;
      try{
        if (!(await askPin(wallet, `assinar ${fmtLMN(v)} LMN`))||closed||token!==epoch)return;
        sign.classList.add('busy'); sign.replaceChildren(h('i', { class: 'spinner' }), 'assinando');
        const { bytes, txidHex } = await wallet.pay(chain, dest, v, FEE);
        signed=true;
        const saved=wallet.state.sent.find(x=>x.txidHex===txidHex);if(saved&&destLoc){saved.locator=destLoc.map(toHex);wallet.save();}
        const result=await chain.addTx(bytes);
        if(!['aceita','duplicada','confirmada'].includes(result.status))throw Error(result.reason||'Pagamento assinado ainda não aceito');
        if(!closed)transmit(bytes, v, txidHex, destOrigin==='som');
      } catch (e) { toast(e.message, 'err'); sign.classList.remove('busy'); sign.replaceChildren(svgIcon('shield', 18), signed?'Pagamento assinado':'assinar'); }finally{authorizing=false;sign.disabled=signed;}
    };
    upd();
    root.replaceChildren(steps(1, labels),
      h('div', { class: 'center-panel' },
        h('div', { class: 'amount-wrap' }, input, h('span', {}, 'LMN')),
        h('div', { class: 'pills' }, ...[5, 10].map((x) => x * COIN).filter((x) => x + FEE <= avail).map((x) => quick(x)), avail > FEE ? quick(avail - FEE, 'tudo') : null),
        after,
        sign,
        h('div', { class: 'dest' }, 'para ', h('code', { title: destText }, shortHex(destText, 6)), h('button', { class: 'link', onclick: () => { if(!authorizing&&!signed){dest = null; stepDest();} } }, 'trocar'))));
    input.focus();
  };

  const transmit = (bytes, value, txidHex, automatic=false) => {
    const pkg = txidHex ? chain.packageFor(txidHex) : [];
    // Sem internet, quem recebe pode não ter os blocos das moedas que você gasta: o pagamento
    // leva junto os blocos que faltam a ele (sabemos quais pelo ponto que veio no código de receber).
    const proof = destLoc ? chain.blocksAfterLocator(destLoc, 24_000) : { blocks: [], complete: true };
    const tx = makeTransmitter(encodePayment(pkg.length ? pkg : [bytes], proof.blocks), { filename: 'lumen-pagamento' });
    cleanup.add(tx.destroy);
    const state = h('div', { class: 'pay-state' });
    let arrived = false;
    const ackRx = makeReceiver({ignoreSound:()=>tx.isPlaying(),onRepair:frame=>tx.repair(frame), onPacket: (ackBytes) => {
      try {
        const p = decodePacket(ackBytes);
        if (p.type === PKT.ACK && toHex(p.txid) === txidHex && !arrived) {
          arrived = true; ackRx.destroy(); paint();
        }
      } catch { /* pacote não é uma confirmação */ }
    } });
    cleanup.add(ackRx.destroy);
    const paint = () => {
      const height = txidHex ? chain.txLoc.get(txidHex) : undefined;
      const st = ctx.netStatus;
      const pub = txidHex && ctx.net?.published?.has?.(txidHex);
      const online = st?.running && st.connected > 0;
      state.replaceChildren(
        h('div', {}, h('i', { class: 'ok' }), 'assinado'),
        !proof.complete ? h('div', {}, h('i', { class: 'off' }), 'quem recebe está muito atrás: sincronize antes (menu ⋯ → cadeia)') : '',
        h('div', {}, h('i', { class: 'wait' }), arrived ? 'sinal de recebimento não autenticado' : 'aguardando confirmação por som…'),
        pub || online ? h('div', {}, h('i', { class: pub ? 'ok' : 'wait' }), pub ? 'na internet' : 'publicando…') : '',
        h('div', {}, h('i', { class: height !== undefined ? 'ok' : 'wait' }), height !== undefined ? `confirmado · bloco #${n(height)}` : 'confirmando…'));
    };
    paint();
    const iv = setInterval(paint, 1500);
    cleanup.add(() => clearInterval(iv));
    root.replaceChildren(steps(2, labels),
      h('p', { class: 'cue big' }, `tela com tela · ${fmtLMN(value)} LMN`),
      tx.el, ackRx.el, state,
      h('button', { class: 'link', onclick: () => { tx.destroy(); ackRx.destroy(); go('luz'); } }, 'pronto'));
    if(automatic){void(async()=>{await pairReady;if(closed)return;await ackRx.startListening();if(!closed)await tx.startSound();})();}
  };

  // pagamentos assinados que ainda não confirmaram: dá para entregar de novo
  const pendingSends = () => {
    const sent = wallet.state.sent.filter((s) => chain.mempool.has(s.txidHex)).slice(0, 3);
    if (!sent.length) return '';
    return h('div', { class: 'ledger-mini' }, h('p', { class: 'whisper' }, 'esperando entrega'), ...sent.map((s) =>
      h('div', { class: 'lm-row' }, h('b', {}, `−${fmtLMN(s.amount)}`), h('span', {}, fmtTime(s.t)),
        h('button', { class: 'link', onclick: () => {destLoc=s.locator?.map(fromHexStr)||null;transmit(fromBase64(s.bytes), s.amount, s.txidHex,true);} }, 'entregar de novo'))));
  };

  stepDest();
  return root;
}

// ================================================================= RECEBER
// Uma tela só: o QR do seu código e, embaixo, a câmera já esperando o pagamento. Tela com
// tela com quem paga, o pagamento chega sozinho. Depois, o "recebido" volta pela luz.

export function receiveTab(ctx, refresh, cleanup) {
  const { chain, wallet } = ctx;
  if (!wallet.ready) return needWallet();
  const root = h('div', { class: 'screen flow product-receive' });
  const seen = new Set();
  void unlockSound();
  let codeTx = null, rx = null, eye = null, ackTx = null, done = false, closed=false, generation=0, processing=0,announceTimer=null,announceAddress=null,paired=false,quietUntil=0;
  cleanup.add(()=>{closed=true;generation++;});
  const stopAll = () => { clearTimeout(announceTimer);announceTimer=null;announceAddress=null;paired=false;root.dataset.peerDetected='false';codeTx?.destroy(); codeTx = null; rx?.destroy(); rx = null; eye?.stop(); eye = null; ackTx?.destroy(); ackTx = null; };
  cleanup.add(stopAll);

  const accept = async (bytes, origin) => {
    if (done||closed||(origin==='som'&&codeTx?.isPlaying())) return;
    if(origin==='som'){
      const p=decodePacket(bytes);
      if(p.type===PKT.PAIR){if(announceAddress&&toHex(p.addr)===toHex(announceAddress)){paired=true;root.dataset.peerDetected='true';clearTimeout(announceTimer);announceTimer=null;const cue=root.querySelector('.cue');if(cue)cue.textContent='Aguardando pagamento';}return;}
      if(p.type===PKT.PAYMENT||p.type===PKT.TX){paired=true;root.dataset.peerDetected='true';clearTimeout(announceTimer);announceTimer=null;}
    }
    processing++;let r;try{r=await handlePacket(ctx,bytes,origin);}finally{processing--;}
    if(closed||done)return;
    if (r.kind === 'code') { toast('código de recebimento detectado · use Enviar no outro aparelho', 'info'); return; }
    if (r.kind === 'blocks') { toast(`blocos: ${Object.entries(r.counts).map(([k, v]) => `${v} ${k}`).join(' · ')}`, 'ok'); return; }
    if (r.kind !== 'tx') return;
    const key = `${r.txidHex}:${r.status}`;
    if (seen.has(key)) return; // a câmera lê o mesmo pagamento várias vezes
    seen.add(key);
    let mine = 0;
    for (const o of r.outputs || []) if (wallet.isMine(toHex(o.addr))) mine += o.value;
    if (mine && (r.status === 'aceita' || r.status === 'duplicada' || r.status === 'confirmada')) { success(mine, r.txidHex,origin==='som'); return; }
    const why = {
      aceita: 'pagamento válido, mas não é para esta carteira',
      pendente: 'este aparelho está atrás na cadeia · conecte à internet ou sincronize (menu ⋯ → cadeia)',
      conflito: 'recusado: essas moedas já foram gastas (gasto duplo)',
    }[r.status] || `recusado: ${r.reason || r.status}`;
    toast(why, r.status === 'pendente' ? 'info' : 'err', 7000);
  };

  const stepWait = async () => {
    stopAll();const token=++generation;quietUntil=0;
    rx = makeReceiver({ onPacket: accept,autoRepair:true,ignoreSound:()=>!!codeTx?.isPlaying(),onSignal:()=>{quietUntil=Date.now()+45000;} });
    root.replaceChildren(h('p',{class:'cue big'},'Preparando recebimento'),rx.el);
    const listening=rx.startListening();
    const addrs = await wallet.receiveAddresses(chain, 1);
    const text = await addressToText(addrs[0]);
    if(closed||done||token!==generation)return;announceAddress=addrs[0].slice();
    codeTx = makeTransmitter(encodeReceiveCode(addrs, chain.locator(4)), { filename: 'lumen-endereco' });
    root.replaceChildren(
      h('p', { class: 'cue big' }, 'Aproxime os aparelhos'),
      codeTx.el,
      rx.el,
      h('div', { class: 'row center wrap' },
        h('button', { class: 'addr', onclick: () => copyText(text), title: 'Copiar endereço','aria-label':'Copiar endereço '+text }, svgIcon('copy',18),shortHex(text, 8)),
        h('button', { class: 'material-command channel-shortcut', onclick: stepOther,title:'Receber por QR','aria-label':'Receber por QR' }, materialIcon('light',26))));
    const ready=await listening;
    const announce=async()=>{
      if(closed||done||paired||token!==generation||!codeTx||!rx?.isListening())return;
      if(Date.now()<quietUntil){announceTimer=setTimeout(announce,Math.max(500,quietUntil-Date.now()));return;}
      if(codeTx.isPlaying()){announceTimer=setTimeout(announce,1500);return;}
      const ok=await codeTx.startSound();
      if(ok&&!closed&&!done&&!paired&&token===generation)announceTimer=setTimeout(announce,12000);
    };
    if(ready&&!closed&&!done&&token===generation)void announce();
  };

  const stepOther = () => {
    generation++;stopAll();
    eye = eyeCam(accept, 'esperando pagamento por QR');
    root.replaceChildren(h('p', { class: 'cue big' }, 'receba o pagamento por QR'), eye.el, h('button', { class: 'material-command channel-shortcut', onclick: stepWait,title:'Voltar ao som','aria-label':'Voltar ao som' }, materialIcon('sound',26)));
  };

  // sucesso: o valor, a prova, a confirmação ao vivo — e o "recebido" pela luz para quem pagou
  const success = (value, txidHex,automatic=false) => {
    if(closed||done)return;done = true;
    stopAll();
    const st = h('div', { class: 'pay-state center' });
    const paint = () => {
      const height = chain.txLoc.get(txidHex);
      st.replaceChildren(
        h('div', {}, h('i', { class: 'ok' }), 'Assinatura validada neste aparelho'),
        h('div', {}, h('i', { class: height !== undefined ? 'ok' : 'wait' }), height !== undefined ? `confirmado · bloco #${n(height)}` : 'confirmando…'));
    };
    paint();
    const iv = setInterval(paint, 1200);
    cleanup.add(() => clearInterval(iv));
    ackTx = makeTransmitter(encodeAck(fromHexStr(txidHex)), { filename: 'lumen-recebido' });
    root.replaceChildren(h('div', { class: 'received' },
      h('div', { class: 'r-glow' }),
      h('small', {}, 'recebido'),
      h('b', {}, `+${fmtLMN(value, 4)}`),
      h('span', {}, 'LMN'),
      st,
      h('div', { class: 'ack' }, ackTx.el, h('p', { class: 'whisper' }, 'Recibo por som · sinal não autenticado')),
      h('button', { class: 'cta', onclick: () => go('luz') }, 'pronto')));
    if(automatic){const timer=setTimeout(()=>{if(!closed)void ackTx?.startSound();},1600);cleanup.add(()=>clearTimeout(timer));}
  };

  // pagamento que chega pela internet enquanto o código está na tela
  const before = new Set(wallet.history(chain, 50).filter((i) => i.kind === 'recebido').map((i) => i.txid));
  const off = chain.onChange(() => {
    if (done||closed||processing) return;
    const fresh = wallet.history(chain, 50).find((i) => i.kind === 'recebido' && !before.has(i.txid));
    if (fresh) success(fresh.value, fresh.txid);
  });
  cleanup.add(off);

  void stepWait().catch(e=>{if(!closed)toast(e.message,'err');});
  return root;
}

const fromHexStr = (hex) => Uint8Array.from(hex.match(/../g).map((x) => parseInt(x, 16)));

// ================================================================= MINERAR

let miner = null;
/** Um único minerador por aparelho (a aba Minerar e a confirmação automática usam o mesmo). */
export function getMiner(ctx) { return (miner = miner || new Miner(ctx.chain, ctx.wallet, {})); }
export function mineTab(ctx, refresh, cleanup) {
  const { chain, wallet } = ctx;
  if (!wallet.ready) return needWallet();
  const cores = navigator.hardwareConcurrency || 2;
  const threads = Math.max(1, Math.min(cores - 1, 6));
  const canvas = h('canvas', { class: 'orb-canvas' });
  const orb = new MinerOrb(canvas);
  cleanup.add(() => orb.destroy());
  const rate = h('b', {}, '0');
  const sample = h('div', { class: 'stream' });
  const found = h('div', { class: 'mined-log' });
  const session = h('div', { class: 'session' });
  let sessBlocks = 0, sessValue = 0;
  const renderSession = () => { session.textContent = sessBlocks ? `nesta sessão · ${sessBlocks} ${sessBlocks === 1 ? 'bloco' : 'blocos'} · +${fmtLMN(sessValue, 4)} LMN` : ''; };
  const label = h('span', { class: 'tap' }, 'toque na luz');
  const info = h('div', { class: 'diff-val' });
  let lastRate = 0;
  const renderInfo = () => {
    const next = chain.height + 1;
    const target = compactToTarget(chain.nextBits(chain.tip));
    const bits = targetZeroBits(target);
    const eta = lastRate ? fmtDuration(2 ** bits / lastRate) : '—';
    info.replaceChildren(
      h('div', {}, h('b', {}, `#${n(next)}`), h('i', {}, ' próximo bloco')),
      h('span', {}, `recompensa ${fmtLMN(blockReward(next, chain.net))} LMN`),
      h('small', {}, `alvo ${bits} bits zero · seu tempo ≈ ${eta} · rede ≈ ${chain.net.blockTime} s`));
  };
  getMiner(ctx);
  const sync = () => {
    const on = !!miner.running;
    orb.running = on;
    label.replaceChildren(svgIcon(on?'stop':'play',23));
    stage.setAttribute('aria-label',on?'Pausar mineração':'Iniciar mineração');stage.title=on?'Pausar mineração':'Iniciar mineração';
    stage.classList.toggle('on', on);
  };
  miner.h = {
    onTemplate: renderInfo,
    onRate: (r, s) => {
      if (r) lastRate = r;
      rate.textContent = n(Math.round(r));
      if (s) {
        const z = s.match(/^0*/)[0].length;
        sample.prepend(h('div', {}, h('span', { class: 'tgt' }, s.slice(0, z)), s.slice(z)));
        while (sample.childNodes.length > 5) sample.lastChild.remove();
      }
    },
    onFound: (r, tpl) => {
      if (r.status !== 'aceito') { toast(`bloco recusado: ${r.reason}`, 'err'); return; }
      const value = tpl.reward + tpl.fees;
      orb.found(r.hex);
      sessBlocks++; sessValue += value; renderSession();
      found.prepend(h('div', { class: 'mined-row', title: r.hex },
        h('i'),
        h('b', {}, `#${n(tpl.height)}`),
        h('code', {}, hashView(r.hex.slice(0, 16))),
        h('span', {}, `+${fmtLMN(value, 4)}`),
        h('small', {}, new Date().toLocaleTimeString('pt-BR'))));
      while (found.childNodes.length > 8) found.lastChild.remove();
      renderInfo();
    },
    onStop: sync,
  };
  const stage = h('button', { class: 'orb-stage', onclick: async () => {
    if (miner.running && !miner.auto) { miner.stop(); miner.optOut = true; sync(); return; }
    miner.auto = false; miner.optOut = false; // a pessoa assumiu: mineração completa
    if (miner.running) miner.stop();
    // Internet ligada: primeiro baixa a cadeia, para não minerar em cima de uma cadeia velha (galho perdido).
    if (ctx.net?.running && ctx.net.connected > 0 && !ctx.net.synced) {
      label.textContent = 'baixando a cadeia da internet…';
      for (let i = 0; i < 40 && !ctx.net.synced; i++) await new Promise((r) => setTimeout(r, 500));
      await new Promise((r) => setTimeout(r, 1500)); // deixa os blocos recebidos serem conferidos
    }
    miner.start({ threads });
    sync();
  } }, canvas, label);
  renderInfo(); sync();

  return h('div', { class: 'screen mine' },
    h('h2',{class:'product-heading'},'Mineração'),
    h('div', { class: 'readout' }, rate, h('span', {}, 'H/s')),
    stage,
    session,
    h('details',{class:'mining-inspect'},h('summary',{title:'Detalhes da mineração','aria-label':'Detalhes da mineração'},materialIcon('stats',25)),h('div', { class: 'difficulty' }, info),h('div', { class: 'stream-wrap' }, sample),found));
}

// ================================================================= CADEIA

export function chainTab(ctx, refresh, cleanup) {
  const { chain } = ctx;
  const detail = h('div', { class: 'chain-view' });
  const syncBox = h('div', { class: 'panel' });
  const list = h('div', { class: 'rows' });

  const renderList = () => {
    const rows = [];
    for (let hh = chain.height; hh >= Math.max(0, chain.height - 24); hh--) {
      const e = chain.entryAt(hh);
      const zeros = targetZeroBits(e.target);
      rows.push(h('button', { class: 'nrow', onclick: () => inspect(e) },
        h('span', { class: `dot ${hh === chain.height ? 'mine' : ''}` }),
        h('code', {}, hashView(e.hex.slice(0, 20))),
        h('b', {}, `#${n(hh)}`),
        h('span', {}, `${e.txs.length} tx`)));
    }
    list.replaceChildren(...rows);
  };

  const inspect = async (e) => {
    const block = (cls, head, rows) => h('div', { class: `block ${cls}` }, h('header', {}, head), h('dl', { class: 'facts' }, ...rows.flatMap(([k, v]) => [h('dt', {}, k), h('dd', {}, v)])));
    const txBlocks = [];
    for (const t of e.txs) {
      const outs = await Promise.all(t.tx.outputs.map(async (o) => `${fmtLMN(o.value)} → ${shortHex(await addressToText(o.addr), 6)}${ctx.wallet.isMine(toHex(o.addr)) ? ' (você)' : ''}`));
      txBlocks.push(block('b-link', h('span', {}, h('i'), t.tx.coinbase ? 'coinbase · recompensa' : `transação · ${t.tx.inputs.length} entrada(s)`), [
        ['txid', `${t.txidHex.slice(0, 24)}…`],
        ...(t.tx.coinbase ? [['texto', textDecoder.decode(t.tx.coinbase.extra) || '—']] : [['assinaturas', `${t.tx.inputs.length} × W-OTS+ (304 B)`]]),
        ['saídas', h('span', {}, ...outs.map((o) => h('div', {}, o)))],
      ]));
    }
    const zeros = targetZeroBits(e.target);
    detail.replaceChildren(
      h('div', { class: 'verdict ok' }, svgIcon('shield', 18), `bloco #${n(e.height)} · validado neste aparelho · ${e.hex === chain.tipHex ? 'ponta da cadeia' : `${n(chain.height - e.height)} bloco(s) acima`}`),
      block('b-genesis', h('span', {}, h('i'), e.height === 0 ? 'bloco 0 · gênese' : `bloco ${n(e.height)}`), [
        ['hash', hashView(e.hex)],
        ['anterior', e.prevHex ? `${e.prevHex.slice(0, 24)}…` : '—'],
        ['alvo', `${zeros} bits zero`],
        ['nonce', toHex(e.header.nonce)],
        ['tempo', new Date(e.header.time * 1000).toLocaleString('pt-BR')],
        ['tamanho', `${n(e.bytes.length)} bytes`],
      ]),
      ...txBlocks);
    detail.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  // ---- internet opcional (relays Nostr)
  const netBox = h('div', { class: 'panel net-panel' });
  const renderNet = () => {
    const st = ctx.netStatus || { running: false, relays: [], received: 0, published: 0, connected: 0 };
    const sw = h('button', { class: `switch ${st.running ? 'on' : ''}`, title: 'Liga ou desliga a sincronização pela internet', onclick: () => {
      if (ctx.net.running) { ctx.net.stop(); localStorage.setItem('lumen.net.on', '0'); }
      else { ctx.net.start(); localStorage.setItem('lumen.net.on', '1'); }
      renderNet();
    } }, h('i'));
    netBox.replaceChildren(
      h('div', { class: 'row between' }, h('p', { class: 'cue' }, 'internet · opcional'), sw),
      st.running
        ? h('div', { class: 'relays' }, ...st.relays.map((r) => h('div', { class: `relay ${r.state}` }, h('i'), h('code', {}, r.url.replace('wss://', '')), h('span', {}, r.state))),
          h('div', { class: 'meta' }, `${st.received} recebidos · ${st.published} publicados · tudo validado aqui`))
        : h('p', { class: 'whisper' }, 'desligada · o LUMEN funciona sem internet'));
  };
  const onNet = () => renderNet();
  addEventListener('lumen:net', onNet);
  cleanup.add(() => removeEventListener('lumen:net', onNet));
  renderNet();

  // ---- sincronização: "meu ponto" ↔ blocos que faltam
  let syncTx = null;
  const renderSync = () => {
    syncTx?.destroy();
    const rx = makeReceiver({
      onPacket: async (bytes, origin) => {
        const r = await handlePacket(ctx, bytes, origin);
        if (r.kind === 'locator') {
          const { blocks, complete, fork } = chain.blocksAfterLocator(r.packet.hashes, 12_000);
          if (!blocks.length) { toast('o outro aparelho já tem tudo que você tem', 'ok'); return; }
          rx.destroy();
          syncTx = makeTransmitter(encodeBlocks(blocks), { filename: 'lumen-blocos' });
          cleanup.add(syncTx.destroy);
          syncBox.replaceChildren(h('p', { class: 'cue' }, `envie ${blocks.length} bloco(s) a partir do #${n(fork + 1)}${complete ? '' : ' · repita para o resto'}`), syncTx.el,
            h('div', { class: 'row center' }, h('button', { class: 'link', onclick: renderSync }, 'voltar')));
          return;
        }
        if (r.kind === 'blocks') { toast(`blocos: ${Object.entries(r.counts).map(([k, v]) => `${v} ${k}`).join(' · ')}`, r.counts.aceito ? 'ok' : 'info', 6000); renderList(); return; }
        if (r.kind === 'tx') { toast(`transação ${r.status}`, r.status === 'aceita' ? 'ok' : 'info'); return; }
        toast('pacote não usado aqui', 'err');
      },
    });
    cleanup.add(rx.destroy);
    syncTx = makeTransmitter(encodeLocator(chain.locator()), { filename: 'lumen-meu-ponto' });
    cleanup.add(syncTx.destroy);
    syncBox.replaceChildren(
      h('p', { class: 'cue' }, 'sincronizar com outro aparelho'),
      h('div', { class: 'duo-in' },
        h('div', {}, h('p', { class: 'whisper' }, '1 · mostre seu ponto'), syncTx.el),
        h('div', {}, h('p', { class: 'whisper' }, '2 · receba ponto ou blocos'), rx.el)),
      h('div', { class: 'row center wrap' },
        h('button', { class: 'icon-btn', title: 'Exportar a cadeia inteira (arquivo)', onclick: () => downloadBlob(new Blob([encodeBlocks(chain.allBlocks())]), `lumen-cadeia-${chain.net.id}-${chain.height}.lumen`) }, svgIcon('download', 18)),
        h('button', { class: 'icon-btn', title: 'Importar cadeia de arquivo', onclick: async () => {
          const f = await pickFile('.lumen,application/octet-stream'); if (!f) return;
          try { const r = await handlePacket(ctx, new Uint8Array(await f.arrayBuffer()), 'arquivo'); toast(`blocos: ${Object.entries(r.counts || {}).map(([k, v]) => `${v} ${k}`).join(' · ')}`, 'ok', 6000); renderList(); } catch (e) { toast(e.message, 'err'); }
        } }, svgIcon('upload', 18))));
  };

  const off = chain.onChange(() => { renderList(); stats.replaceWith(stats = renderStats()); });
  cleanup.add(off);
  const renderStats = () => {
    const zeros = targetZeroBits(compactToTarget(chain.nextBits(chain.tip)));
    return h('div', { class: 'stats' },
      h('div', {}, h('b', {}, n(chain.height)), h('span', {}, 'altura')),
      h('div', {}, h('b', {}, fmtLMN(chain.supplyAt(chain.height), 0)), h('span', {}, 'LMN emitidos')),
      h('div', {}, h('b', {}, zeros), h('span', {}, 'bits de alvo')),
      h('div', {}, h('b', {}, chain.mempool.size), h('span', {}, 'a confirmar')));
  };
  let stats = renderStats();
  renderList();
  renderSync();
  if(ctx.scanBlock){const entry=chain.entries.get(ctx.scanBlock);ctx.scanBlock=null;if(entry)void inspect(entry);}

  // PASSAR O LUMEN para quem não tem: QR do endereço (quem tem internet) ou o próprio app como
  // arquivo único, pela folha de compartilhar do aparelho (Quick Share, Bluetooth, AirDrop) —
  // funciona offline. Aberto direto do arquivo, o LUMEN roda sem site nenhum.
  const SITE = 'https://lumenluz.github.io/';
  const qrSite = h('canvas', { class: 'qr site-qr' });
  requestAnimationFrame(() => { try { drawQR(qrSite, SITE, 220); } catch { /* sem QR */ } });
  const shareApp = async () => {
    try {
      if (location.protocol === 'file:') { toast('Você abriu o LUMEN de um arquivo: mande esse mesmo arquivo pelo compartilhar do aparelho', 'ok', 7000); return; }
      const html = await (await fetch('./index.html')).text(); // vem do cache do aparelho, sem internet
      const file = new File([html], 'LUMEN.html', { type: 'text/html' });
      if (navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file], title: 'LUMEN' });
      else downloadBlob(file, 'LUMEN.html');
    } catch (e) { if (e.name !== 'AbortError') toast(e.message, 'err'); }
  };
  const passBox = h('div', { class: 'panel pass' },
    h('p', { class: 'cue' }, 'passar o LUMEN para outra pessoa'),
    h('div', { class: 'pass-row' }, qrSite,
      h('div', {},
        h('p', { class: 'whisper' }, 'com internet: a pessoa aponta a câmera e abre'),
        h('p', { class: 'whisper' }, 'sem internet: mande o app como arquivo (Quick Share, Bluetooth, AirDrop). No computador e no Android abre direto; no iPhone o arquivo não roda'),
        h('button', { class: 'link', onclick: shareApp }, 'enviar o app como arquivo'))));

  return h('div', { class: 'screen chain' },
    h('h2', { class: 'title' }, 'cadeia de luz'),
    stats,
    netBox,
    syncBox,
    passBox,
    h('div', { class: 'panel' }, h('p', { class: 'cue' }, 'últimos blocos'), list),
    detail);
}

