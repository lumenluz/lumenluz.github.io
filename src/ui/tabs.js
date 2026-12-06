// LUMEN v0.2 — as cinco telas sobre a Cadeia de Luz. Pouca palavra, dado preciso.
import { h, svgIcon, toast, copyText, downloadBlob, pickFile, fmtTime, fmtDuration } from './dom.js';
import { makeTransmitter, makeReceiver } from './channels.js';
import { drawNoteSeal, Constellation, MinerOrb, logoSVG, celebrate } from './visual.js';
import { addressToText, shortHex } from '../core/address.js';
import { decodePacket, encodeReceiveCode, encodePayment, encodeLocator, encodeBlocks, encodeAck, PKT } from '../core/packets.js';
import { decodeTx } from '../core/tx.js';
import { createReceiptSession, readReceiptSession, isSessionHello, isSessionReceipt } from '../transport/session.js';
import { unlockSound, playPacket } from '../transport/audio.js';
import { Discovery, pairingHint, matchesPairingHint, isPairingHint } from '../transport/conversation.js';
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
  return h('div', { class: 'steps' }, ...labels.map((l, i) => h('span', { class: i === active ? 'on' : i < active ? 'done' : '' }, h('i'), l)));
}

function needWallet() {
  return h('div', { class: 'screen center-msg' }, h('button', { class: 'cta', onclick: () => go('luz') }, 'acender uma carteira'));
}

/** Trata qualquer pacote que chegue por som/luz/texto/arquivo. */
export async function handlePacket(ctx, bytes, origin) {
  const { chain } = ctx;
  const p = decodePacket(bytes);
  if (p.type === PKT.TX || p.type === PKT.PAYMENT) {
    // dependências não confirmadas primeiro (troco de pagamentos anteriores), o pagamento por último
    // blocos que este aparelho não tinha (moedas mineradas offline por quem pagou) — conferidos um a um
    if (p.blocks?.length) await chain.importBlocks(p.blocks);
    for (const dep of (p.txs || []).slice(0, -1)) await chain.addTx(dep);
    const r = await chain.addTx(p.tx);
    let outputs = [];
    try { outputs = decodeTx(p.tx).tx.outputs; } catch { /* inválida: o status já diz */ }
    return { kind: 'tx', outputs, ...r };
  }
  if (p.type === PKT.BLOCKS) {
    const c = await chain.importBlocks(p.blocks);
    return { kind: 'blocks', counts: c };
  }
  return { kind: p.type === PKT.RECEIVE ? 'code' : p.type === PKT.LOCATOR ? 'locator' : 'other', packet: p, origin };
}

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
export function askPin(wallet, title) {
  return new Promise((resolve) => {
    const close = (ok) => { pad.destroy(); sheet.classList.remove('open'); setTimeout(() => sheet.remove(), 250); resolve(ok); };
    const pad = pinPad({ title, onSubmit: async (p) => { if (await wallet.checkPin(p)) { close(true); return true; } return 'senha errada'; } });
    const sheet = h('div', { class: 'sheet', onclick: (e) => { if (e.target === sheet) close(false); } }, h('div', { class: 'sheet-in pin-sheet' }, pad.el,
      h('button', { class: 'link', onclick: () => close(false) }, 'cancelar')));
    document.body.append(sheet);
    requestAnimationFrame(() => sheet.classList.add('open'));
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
    h('div', { class: 'balance' }, h('small', {}, 'saldo'), balB, h('span', {}, 'LMN'), balSub, reminder),
    h('div', { class: 'sky' }, sky),
    hint,
    log,
    h('div', { class: 'actions' },
      h('button', { class: 'act', onclick: () => go('receber') }, svgIcon('receive', 22), h('span', {}, 'receber')),
      h('button', { class: 'act', onclick: () => go('enviar') }, svgIcon('send', 22), h('span', {}, 'enviar'))),
    hist,
    h('div', { class: 'net-badge' }, h('i'), `rede de teste · moedas sem valor`));
}

// ================================================================= COFRE (frase e backup)

export function vaultTab(ctx, refresh) {
  const { wallet } = ctx;
  if (!wallet.ready) return needWallet();
  const words = (wallet.phrase || '').split(' ').filter(Boolean);
  const phrase = h('div', { class: 'phrase blur' }, ...words.map((w, i) => h('span', {}, h('i', {}, i + 1), w)));
  const reveal = h('button', { class: 'cta', onclick: async () => {
    if (!(await askPin(wallet, 'senha para mostrar as palavras'))) return;
    phrase.classList.remove('blur');
    reveal.replaceWith(done);
  } }, svgIcon('eye', 18), 'mostrar minhas 9 palavras');
  const done = h('button', { class: 'cta', onclick: () => { wallet.state.backedUp = true; wallet.save(); toast('frase guardada', 'ok'); go('luz'); } }, svgIcon('check', 18), 'anotei no papel');
  const more = h('div', { class: 'row center wrap hidden' },
    h('button', { class: 'icon-btn', title: 'Copiar frase', onclick: async () => { if (await askPin(wallet, 'senha para copiar as palavras')) copyText(wallet.phrase || ''); } }, svgIcon('copy', 18)),
    h('button', { class: 'icon-btn', title: 'Exportar chaves (backup)', onclick: () => downloadBlob(new Blob([wallet.exportBackup()], { type: 'application/json' }), `lumen-chaves-${Date.now()}.json`) }, svgIcon('download', 18)),
    h('button', { class: 'icon-btn', title: 'Importar chaves', onclick: async () => {
      const f = await pickFile('.json,application/json'); if (!f) return;
      try { wallet.importBackup(await f.text()); toast('chaves restauradas', 'ok'); refresh(); } catch (e) { toast(e.message, 'err'); }
    } }, svgIcon('upload', 18)),
  );
  return h('div', { class: 'screen vault-page' },
    h('h2', { class: 'title' }, 'cofre'),
    h('p', { class: 'whisper' }, 'estas 9 palavras recuperam todas as suas moedas em qualquer aparelho · escreva no papel · nunca mostre a ninguém'),
    phrase,
    reveal,
    h('button', { class: 'link', onclick: () => more.classList.toggle('hidden') }, 'mais opções'),
    more,
    h('button', { class: 'leave', onclick: async () => {
      if (!(await askPin(wallet, 'senha para sair da carteira'))) return;
      if (!confirm('Sair desta carteira apaga as chaves DESTE aparelho. Para voltar, você vai precisar das 9 palavras. Já guardou as 9 palavras?')) return;
      wallet.wipe(); toast('carteira removida deste aparelho', 'ok'); go('luz');
    } }, 'sair desta carteira'));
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
    h('p', { class: 'promise' }, 'rede de teste · sem internet · criptografia experimental'),
    h('button', { class: 'link', onclick: () => restore.classList.toggle('hidden') }, 'já tenho uma carteira'),
    restore);
  return root;
}

// ================================================================= ENVIAR

// The main conversation has a stable status surface. Transport controls stay accessible.
function conversationPanel(title) {
  const icon=h('div',{class:'conversation-orb'},svgIcon('sound',32));
  const headline=h('strong',{role:'status','aria-live':'polite'},'Preparando…');
  const detail=h('p',{class:'whisper'},'Aproxime os aparelhos');
  const media=h('div',{class:'conversation-media','aria-live':'polite'});
  const mic=h('span',{},svgIcon('mic',16),'Microfone: aguardando'), sound=h('span',{},svgIcon('sound',16),'Som: pronto');
  media.append(mic,sound);
  const bar=h('progress',{max:'1',value:'0','aria-label':'Progresso da comunicação'});
  const el=h('section',{class:'conversation-panel'},h('small',{class:'conversation-title'},title),icon,headline,detail,media,bar);
  let previous='';
  return {el,media(kind,label,ok=false){const node=kind==='mic'?mic:sound;if(node.dataset.label===label)return;node.dataset.label=label;node.classList.toggle('active',ok);node.replaceChildren(svgIcon(kind==='mic'?'mic':'sound',16),label);},set(state,desc='',success=false){const key=state+'|'+desc+'|'+success;if(key===previous)return;previous=key;headline.textContent=state;detail.textContent=desc;el.classList.toggle('success',success);icon.replaceChildren(svgIcon(success?'check':'sound',32));},progress(p){bar.value=Math.max(0,Math.min(1,p));}};
}
function channelOptions(...children){return h('details',{class:'conversation-options'},h('summary',{},'Mais opções · QR, texto e áudio manual'),...children);}

export function sendTab(ctx, refresh, cleanup) {
  const { chain, wallet } = ctx;
  if (!wallet.ready) return needWallet();
  void unlockSound();
  let pairPlayer = null, pairTimer = null, pairRelease = null, pairTask = Promise.resolve(), destRx = null, inTransfer = false, pairEpoch=0;
  const cancelPair=()=>{pairEpoch++;clearTimeout(pairTimer);pairRelease?.();pairRelease=null;pairPlayer?.stop();pairPlayer=null;pairTask=Promise.resolve();};
  cleanup.add(cancelPair);
  let dest = null, destLoc = null, destProfile = null, destSession = null, sendClosed = false, resuming=false;
  let sendingAudio=()=>false;
  ctx.audioBusy=()=>!!(destRx?.isListening()||pairPlayer||sendingAudio());
  cleanup.add(()=>{ctx.audioBusy=null;});
  cleanup.add(() => { sendClosed = true; });
  const root = h('div', { class: 'screen flow' });
  const panel = conversationPanel('Enviar');
  const content = h('div',{class:'conversation-content'});
  root.append(panel.el,content);

  const stepDest = () => {
    cancelPair(); const epoch=pairEpoch;
    destRx?.destroy(); destSession = null; dest = null; destLoc = null; destProfile = null;
    panel.set('Procurando destinatário','Aproxime os aparelhos'); panel.progress(0);
    let paired = false;
    const rx = makeReceiver({
      onState: (state,error) => { if(paired||sendClosed)return;if(state==='permission'){panel.media('mic','Solicitando permissão');panel.set('Permita o microfone','Confirme a solicitação do telefone');}else if(state==='blocked'){panel.media('mic','Microfone indisponível');panel.set('Ative o microfone',error||'Permita o acesso e tente novamente');}else {panel.media('mic','Microfone ativo',true);panel.set(state==='receiving'?'Conectando…':'Procurando destinatário','Aproxime os aparelhos');} },
      onPacket: async (bytes, origin, profile) => {
        if (paired || sendClosed || epoch!==pairEpoch || isPairingHint(bytes) || isSessionReceipt(bytes)) return;
        const session = isSessionHello(bytes) ? await readReceiptSession(bytes) : null;
        const p = session || decodePacket(bytes);
        if (paired || sendClosed || epoch!==pairEpoch) return;
        if (p.type !== PKT.RECEIVE) { toast('isso não é um código de receber', 'err'); return; }
        paired = true; destSession = session;
        dest = p.addrs[0]; destLoc = p.locator?.length ? p.locator : null; destProfile = origin === 'som' ? profile : null; rx.destroy();panel.media('mic','Microfone em espera');
        panel.set('Destinatário encontrado','Confira o código antes de pagar',true);panel.progress(1);
        if(origin==='som') pairTask=(async()=>{try{const hint=await pairingHint(bytes);await new Promise(resolve=>{pairRelease=resolve;pairTimer=setTimeout(resolve,1600);});if(sendClosed||epoch!==pairEpoch||!dest)return;pairRelease=null;const player=await playPacket(hint,profile||'normal',{volume:0.8});if(sendClosed||epoch!==pairEpoch){player.stop();return;}pairPlayer=player;await player.done;if(pairPlayer===player)pairPlayer=null;}catch{}})();
        stepValue();
      },
    });
    destRx=rx; cleanup.add(rx.destroy);
    const retry=h('button',{class:'cta',onclick:()=>{void unlockSound();void listen();}},svgIcon('mic',20),'Ativar microfone');retry.hidden=true;
    const listen=async()=>{retry.hidden=true;const ok=await rx.startListening('normal');if(!sendClosed&&!paired)retry.hidden=!!ok;};
    content.replaceChildren(h('p',{class:'cue'},'A outra pessoa só precisa tocar em Receber.'),retry,channelOptions(rx.el),pendingSends());
    void listen();
  };

  const stepValue = async () => {
    const bal = wallet.balance(chain);
    const avail = bal.spendable + bal.incoming;
    const epoch=pairEpoch;
    const destText = await addressToText(dest);
    if(sendClosed||epoch!==pairEpoch||inTransfer)return;
    const input = h('input', { class: 'amount', inputmode: 'decimal', placeholder: '0', autocomplete: 'off' });
    const sign = h('button', { class: 'cta reveal' }, svgIcon('shield', 18), 'assinar e enviar');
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
    let authorizing = false;
    sign.onclick = async () => {
      if (authorizing || inTransfer || sendClosed) return;
      const v = read();
      if (!(v > 0 && v + FEE <= avail)) return;
      authorizing = true; sign.disabled = true;
      try {
        if (!(await askPin(wallet, `assinar ${fmtLMN(v)} LMN`)) || sendClosed) return;
        await pairTask; if(sendClosed)return;
        panel.set('Preparando pagamento','Aguarde a assinatura');panel.progress(0);
        sign.classList.add('busy'); sign.replaceChildren(h('i', { class: 'spinner' }), 'assinando');
        const { bytes, txidHex } = await wallet.pay(chain, dest, v, FEE);
        inTransfer=true; // from here never authorize a replacement payment as a recovery action
        await resumeSigned(bytes,v,txidHex,destSession,!!destProfile);
      } catch (e) { if(!sendClosed)panel.set(inTransfer?'Pagamento assinado':'Não foi possível assinar',e.message);toast(e.message, 'err'); } finally {
        authorizing = false; sign.disabled = inTransfer; sign.classList.remove('busy'); sign.replaceChildren(svgIcon('shield', 18), 'assinar e enviar');
      }
    };
    upd();
    content.replaceChildren(
      h('div', { class: 'center-panel' },
        h('div', { class: 'amount-wrap' }, input, h('span', {}, 'LMN')),
        h('div', { class: 'pills' }, ...[5, 10].map((x) => x * COIN).filter((x) => x + FEE <= avail).map((x) => quick(x)), avail > FEE ? quick(avail - FEE, 'tudo') : null),
        after,
        destSession ? h('p', { class: 'conversation-code' }, `Confira o código: ${destSession.fingerprint}`) : h('p',{class:'whisper'},'Destino sem recibo de sessão'),
        sign,
        h('div', { class: 'dest' }, 'para ', h('code', { title: destText }, shortHex(destText, 6)), h('button', { class: 'link', onclick: () => { if(authorizing||pairPlayer)return;dest = null; stepDest(); } }, 'trocar'))));
    input.focus();
  };

  const resumeSigned = async (bytes,value,txidHex,session=null,automatic=false) => {
    if(resuming||sendClosed)return;resuming=true;
    inTransfer=true;destRx?.destroy();
    if(!sendClosed)panel.set('Verificando pagamento assinado','Nenhuma nova assinatura será criada');
    try { const result=await chain.addTx(bytes);if(!['aceita','duplicada','confirmada'].includes(result.status))throw new Error(result.reason||'Pagamento ainda não validado');
      if(!sendClosed)transmit(bytes,value,txidHex,session,automatic);
    }catch(e){if(!sendClosed){panel.set('Pagamento assinado','Não foi possível validar: '+e.message);content.replaceChildren(h('button',{class:'cta',onclick:()=>void resumeSigned(bytes,value,txidHex,session,automatic)},'Tentar validar novamente'),h('button',{class:'link',onclick:()=>go('luz')},'Voltar à carteira'));}} finally {resuming=false;}
  };
  const transmit = (bytes, value, txidHex, receiptSession = null, automatic = false) => {
    destRx?.destroy(); inTransfer=true;
    panel.set('Enviando pagamento','Mantenha os aparelhos próximos');panel.progress(0);
    const pkg = txidHex ? chain.packageFor(txidHex) : [];
    // Sem internet, quem recebe pode não ter os blocos das moedas que você gasta: o pagamento
    // leva junto os blocos que faltam a ele (sabemos quais pelo ponto que veio no código de receber).
    const proof = destLoc ? chain.blocksAfterLocator(destLoc, 24_000) : { blocks: [], complete: true };
    const tx = makeTransmitter(encodePayment(pkg.length ? pkg : [bytes], proof.blocks), { filename: 'lumen-pagamento', preferredProfile: destProfile || 'normal', beforeSound: profile => ackRx.startListening(profile), onProgress:p=>panel.progress(p), onState:(s,error)=>{if(verified||sendClosed)return;if(s==='mic-blocked'){panel.media('mic','Microfone indisponível');return;}panel.media('sound',s==='sending'?'Som transmitindo':s==='sent'?'Som transmitido':s==='blocked'?'Som bloqueado':'Preparando som',s==='sending'||s==='sent');panel.set(s==='sent'?'Aguardando recibo':s==='blocked'?'Pagamento assinado':'Enviando pagamento',s==='blocked'?error||'Toque em Ativar som para reenviar':'Mantenha os aparelhos próximos');} });
    cleanup.add(tx.destroy);
    const state = h('div', { class: 'pay-state' });
    let arrived = false, verified = false, retryTimer=null, retries=0;
    cleanup.add(()=>clearTimeout(retryTimer));
    const waitForReceipt=()=>{clearTimeout(retryTimer);if(sendClosed||verified||arrived)return;retryTimer=setTimeout(()=>{if(sendClosed||verified||arrived)return;if(retries===0&&!tx.isPlaying()&&!ackRx.isBusy()&&proof.complete&&receiptSession&&pkg.reduce((n,b)=>n+b.length,0)+proof.blocks.reduce((n,b)=>n+b.length,0)<1200){retries++;panel.set('Recuperando entrega','Reenviando o mesmo pagamento');void tx.startSound().then(ok=>{if(ok)waitForReceipt();});}else panel.set('Pagamento assinado','Sem recibo ainda · confira o destinatário ou use Mais opções');},60000);};
    const ackRx = makeReceiver({ onState:(s,error)=>{if(verified||sendClosed)return;if(s==='permission')panel.media('mic','Solicitando permissão');if(s==='listening'||s==='receiving')panel.media('mic','Microfone ativo',true);if(s==='blocked'){panel.media('mic','Microfone indisponível');retryMic.hidden=false;panel.set('Ative o microfone',error||'Permita para receber o recibo');}},ignoreSound: () => tx.isPlaying(), onRepair: (frame, origin) => { if (origin === 'som' && !verified) { clearTimeout(retryTimer);void tx.repair(frame).then(()=>waitForReceipt()).catch(e => {waitForReceipt();toast(e.message, 'err');}); } }, onPacket: async (ackBytes) => {
      try {
        if (isSessionReceipt(ackBytes)) {
          if (receiptSession && !verified && await receiptSession.verify(ackBytes, fromHexStr(txidHex)) && !sendClosed) {
            verified = true; arrived = true; clearTimeout(retryTimer);panel.progress(1);panel.set('Recebimento verificado','Recibo da sessão recebido · liquidação separada',true);panel.media('mic','Microfone desligado');paint(); ackRx.destroy();
            toast('Recibo da sessão verificado · liquidação depende da cadeia', 'ok');
          }
          return;
        }
        const p = decodePacket(ackBytes);
        if (p.type === PKT.ACK && toHex(p.txid) === txidHex && !arrived) {
          arrived = true; clearTimeout(retryTimer);panel.set('Sinal de recebimento','Recibo sem autenticação · aguarde a cadeia');paint();
          toast('Sinal de recebimento detectado. Aguardando validação da rede.', 'info');
        }
      } catch { /* pacote não é uma confirmação */ }
    } });
    cleanup.add(ackRx.destroy);
    sendingAudio=()=>!verified&&(tx.isPlaying()||ackRx.isBusy());
    const paint = () => {
      const height = txidHex ? chain.txLoc.get(txidHex) : undefined;
      const st = ctx.netStatus;
      const pub = txidHex && ctx.net?.published?.has?.(txidHex);
      const online = st?.running && st.connected > 0;
      state.replaceChildren(
        h('div', {}, h('i', { class: 'ok' }), 'assinado'),
        !proof.complete ? h('div', {}, h('i', { class: 'off' }), 'quem recebe está muito atrás: sincronize antes (menu ⋯ → cadeia)') : '',
        h('div', {}, h('i', { class: verified ? 'ok' : 'wait' }), verified ? 'recibo da sessão verificado' : arrived ? 'sinal de recebimento · não autenticado' : 'aguardando sinal por som…'),
        pub || online ? h('div', {}, h('i', { class: pub ? 'ok' : 'wait' }), pub ? 'na internet' : 'publicando…') : '',
        h('div', {}, h('i', { class: height !== undefined ? 'ok' : 'wait' }), height !== undefined ? `confirmado · bloco #${n(height)}` : 'confirmando…'));
    };
    paint();
    const iv = setInterval(paint, 1500);
    cleanup.add(() => clearInterval(iv));
    const retryMic=h('button',{class:'link',onclick:async()=>{void unlockSound();retryMic.hidden=!!await ackRx.startListening(destProfile||'normal');}},svgIcon('mic',18),'Ativar microfone');retryMic.hidden=true;
    const retrySound=h('button',{class:'cta',onclick:()=>{void unlockSound();void sendSound();}},svgIcon('sound',18),'Ativar som / reenviar');retrySound.hidden=automatic;
    const sendSound=async()=>{retrySound.hidden=true;const ok=await tx.startSound();if(sendClosed||verified)return;if(ok)waitForReceipt();else{retrySound.hidden=false;panel.set('Pagamento assinado','Toque em Ativar som para reenviar; não assine novamente');}};
    const alternatives=channelOptions(tx.el,ackRx.el);alternatives.open=!automatic;
    if(!automatic)panel.set('Pagamento assinado','Escolha o canal de entrega');
    content.replaceChildren(
      h('p', { class: 'conversation-amount' }, `${fmtLMN(value)} LMN`),
      state, retryMic,retrySound,alternatives,
      h('button', { class: 'link', onclick: () => { tx.destroy(); ackRx.destroy(); go('luz'); } }, 'voltar à carteira'));
    if(automatic) void sendSound();
  };

  // pagamentos assinados que ainda não confirmaram: dá para entregar de novo
  const pendingSends = () => {
    const sent = (wallet.state.sent || []).slice(0, 3);
    if (!sent.length) return '';
    return h('div', { class: 'ledger-mini' }, h('p', { class: 'whisper' }, 'Reenviar pagamento já assinado'), ...sent.map((s) =>
      h('div', { class: 'lm-row' }, h('b', {}, `−${fmtLMN(s.amount)}`), h('span', {}, fmtTime(s.t)),
        h('button', { class: 'link', onclick: () => { if(!inTransfer)void resumeSigned(fromBase64(s.bytes), s.amount, s.txidHex); } }, 'entregar de novo'))));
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
  void unlockSound();
  const root = h('div', { class: 'screen flow' });
  const panel=conversationPanel('Receber'), content=h('div',{class:'conversation-content'});
  root.append(panel.el,content);panel.set('Preparando recebimento','Aproxime os aparelhos');
  let discovery=null, expectedHint=null, paired=false, ackTimer=null;
  cleanup.add(()=>{discovery?.stop();clearTimeout(ackTimer);});
  const seen = new Set();
  let codeTx = null, rx = null, eye = null, ackTx = null, done = false, processing = 0, closed = false, receiveEpoch = 0, receiptSession = null;
  ctx.audioBusy=()=>!!(rx?.isListening()||codeTx?.isPlaying()||ackTx?.isPlaying());
  cleanup.add(() => { closed = true; receiveEpoch++;ctx.audioBusy=null; });
  const stopAll = () => { discovery?.stop(); discovery=null; expectedHint=null; codeTx?.destroy(); codeTx = null; rx?.destroy(); rx = null; eye?.stop(); eye = null; ackTx?.destroy(); ackTx = null; };
  cleanup.add(stopAll);

  const accept = async (bytes, origin, profile) => {
    if (done || closed) return;
    if(isPairingHint(bytes)){if(origin==='som'&&expectedHint&&matchesPairingHint(bytes,expectedHint)){paired=true;discovery?.stop();panel.set('Conexão encontrada','Aguardando o pagamento');}return;}
    if (isSessionHello(bytes) || isSessionReceipt(bytes)) return;
    panel.set('Validando pagamento','Conferindo os dados recebidos');
    processing++;
    let r;
    try { r = await handlePacket(ctx, bytes, origin); } finally { processing--; }
    if (done || closed) return;
    if (r.kind === 'code') { toast('código de recebimento detectado · use Enviar no outro aparelho', 'info'); return; }
    if (r.kind === 'blocks') { toast(`blocos: ${Object.entries(r.counts).map(([k, v]) => `${v} ${k}`).join(' · ')}`, 'ok'); return; }
    if (r.kind !== 'tx') return;
    const key = `${r.txidHex}:${r.status}`;
    if (seen.has(key)) return; // a câmera lê o mesmo pagamento várias vezes
    seen.add(key);
    let mine = 0;
    for (const o of r.outputs || []) if (wallet.isMine(toHex(o.addr))) mine += o.value;
    if (mine && (r.status === 'aceita' || r.status === 'duplicada' || r.status === 'confirmada')) {
      const matching = receiptSession && r.outputs.some(o => o.value > 0 && toHex(o.addr) === toHex(receiptSession.address));
      void success(mine, r.txidHex, origin === 'som' ? profile : null, matching ? receiptSession : null); return;
    }
    if(r.status==='pendente'&&mine)panel.set('Aguardando dados da cadeia','Pagamento ainda não validado');
    if(r.status==='conflito'&&mine)panel.set('Pagamento não aceito','Conflito com outra transação');
    const why = {
      aceita: 'pagamento válido, mas não é para esta carteira',
      pendente: 'este aparelho está atrás na cadeia · conecte à internet ou sincronize (menu ⋯ → cadeia)',
      conflito: 'recusado: essas moedas já foram gastas (gasto duplo)',
    }[r.status] || `recusado: ${r.reason || r.status}`;
    toast(why, r.status === 'pendente' ? 'info' : 'err', 7000);
  };

  const stepWait = async (legacy = false) => {
    stopAll(); receiptSession = null; paired=false;
    const token = ++receiveEpoch;
    panel.set('Preparando recebimento','Aproxime os aparelhos');panel.progress(0);
    const receiver=makeReceiver({onPacket:accept,autoRepair:true,ignoreSound:()=>codeTx?.isPlaying(),onProgress:p=>panel.progress(p),onState:(state,error)=>{if(closed||done||token!==receiveEpoch)return;if(state==='permission'){panel.media('mic','Solicitando permissão');panel.set('Permita o microfone','Confirme a solicitação do telefone');}if(state==='listening'||state==='receiving')panel.media('mic','Microfone ativo',true);if(state==='receiving')panel.set('Recebendo dados','Mantenha os aparelhos próximos');if(state==='repairing')panel.set('Recuperando sinal','Não é necessário fazer outro pagamento');if(state==='blocked'){panel.media('mic','Microfone indisponível');panel.set('Ative o microfone',error||'Permita o acesso e tente novamente');}}});
    rx=receiver;
    content.replaceChildren(channelOptions(receiver.el));
    const listening=receiver.startListening('normal');
    const addrs = await wallet.receiveAddresses(chain, 1);
    const text = await addressToText(addrs[0]);
    const locator = chain.locator(4);
    let session = null;
    if (!legacy) { try { session = await createReceiptSession(addrs[0], locator); } catch (e) { console.warn('Recibo de sessão indisponível', e.message); } }
    if (closed || done || token !== receiveEpoch) return;
    receiptSession = session;
    const hello=session?.hello || encodeReceiveCode(addrs,locator);
    expectedHint=await pairingHint(hello);
    if(closed||done||token!==receiveEpoch)return;
    codeTx = makeTransmitter(hello, { filename: 'lumen-endereco', preferredProfile:'normal', onState:(state,error)=>{if(closed||done||token!==receiveEpoch)return;panel.media('sound',state==='sending'?'Som transmitindo':state==='sent'?'Som transmitido':state==='blocked'?'Som bloqueado':'Preparando som',state==='sending'||state==='sent');if(state==='blocked')panel.set('Ative o som',error||'Toque no botão abaixo');}, beforeSound: () => receiver.isListening() });
    content.replaceChildren(
      session ? h('p', { class: 'conversation-code' }, `Código: ${session.fingerprint}`) : h('p',{class:'whisper'},'Modo compatível · recibo sem autenticação'),
      h('p',{class:'cue'},'Quem paga deve tocar em Enviar.'),
      channelOptions(codeTx.el,receiver.el,h('div', { class: 'row center wrap' },
        h('button', { class: 'addr', onclick: () => copyText(text), title: 'copiar endereço' }, shortHex(text, 8)),
        h('button', { class: 'link', onclick: stepOther }, 'usar QR como alternativa'),
        h('button', { class: 'link', onclick: () => stepWait(!!session) }, session ? 'modo compatível antigo' : 'tentar sessão segura'))));
    const startDiscovery=()=>{if(closed||done||token!==receiveEpoch||paired)return;discovery?.stop();discovery=new Discovery({emit:()=>codeTx.startSound(),busy:()=>receiver.isBusy()||!!processing,status:state=>{if(closed||done)return;if(state==='broadcast')panel.set('Anunciando sua carteira','Aproxime os aparelhos');if(state==='listening')panel.set('Aguardando pagamento','O outro aparelho pode encontrar você');if(state==='exhausted')panel.set('Aguardando conexão','Toque em Ativar som e microfone se necessário');if(state==='blocked')panel.set('Ative o som','Toque em Ativar som e microfone');}});discovery.start();};
    const retry=h('button',{class:'cta',onclick:async()=>{void unlockSound();if(receiver.isBusy()||processing||codeTx?.isPlaying())return;paired=false;await receiver.startListening('normal');startDiscovery();}},svgIcon('sound',18),'Ativar som e microfone');content.append(retry);
    if(await listening)startDiscovery();else if(!closed&&!done&&token===receiveEpoch){panel.media('mic','Microfone indisponível');startDiscovery();}
  };

  const stepOther = () => {
    receiveEpoch++; stopAll();
    eye = eyeCam(accept, 'esperando pagamento por QR');
    panel.set('Receber por QR','Aproxime o código do outro aparelho');
    content.replaceChildren(h('p', { class: 'cue big' }, 'receba o pagamento por QR'), eye.el, h('button', { class: 'link', onclick: () => stepWait() }, 'voltar ao som'));
  };

  // sucesso: o valor, a prova, a confirmação ao vivo — e o "recebido" pela luz para quem pagou
  const success = async (value, txidHex, automaticProfile = null, session = null) => {
    if (done || closed) return;
    done = true;
    stopAll();panel.media('mic','Microfone desligado');panel.progress(1);panel.set('Pagamento recebido','Validado neste aparelho · aguardando a cadeia',true);
    const st = h('div', { class: 'pay-state center' });
    const paint = () => {
      const height = chain.txLoc.get(txidHex);
      st.replaceChildren(
        h('div', {}, h('i', { class: 'ok' }), 'assinatura verificada localmente'),
        h('div', {}, h('i', { class: height !== undefined ? 'ok' : 'wait' }), height !== undefined ? `incluído · bloco #${n(height)}` : chain.mempool.has(txidHex) ? 'recebido · aguardando bloco' : 'pagamento precisa ser reconciliado'));
    };
    paint();
    const iv = setInterval(paint, 1200);
    cleanup.add(() => clearInterval(iv));
    let ack = encodeAck(fromHexStr(txidHex)), signed = false;
    if (session) { try { ack = await session.receipt(fromHexStr(txidHex)); signed = true; } catch (e) { console.warn('Recibo não assinado:', e.message); } }
    if (closed) return;
    ackTx = makeTransmitter(ack, { filename: 'lumen-recebido', preferredProfile: automaticProfile,onState:s=>panel.media('sound',s==='sending'?'Enviando recibo':s==='sent'?'Recibo transmitido':s==='blocked'?'Som bloqueado':'Preparando som',s==='sending'||s==='sent') });
    content.replaceChildren(h('div', { class: 'received' },
      h('div', { class: 'r-glow' }),
      h('small', {}, 'recebido'),
      h('b', {}, `+${fmtLMN(value, 4)}`),
      h('span', {}, 'LMN'),
      st,
      channelOptions(h('div', { class: 'ack' }, ackTx.el, h('p', { class: 'whisper' }, signed ? 'recibo de sessão · toque para repetir se necessário' : 'sinal de recebimento por som · toque para repetir se necessário'))),
      h('button', { class: 'cta', onclick: () => go('luz') }, 'pronto')));
    if (automaticProfile) { let attempt=0;const reply=async()=>{if(closed)return;attempt++;panel.set('Pagamento recebido','Enviando recibo ao pagador…',true);const ok=await ackTx?.startSound();if(closed)return;panel.set('Pagamento recebido',ok?'Recibo transmitido · aguarde a cadeia':'Recibo não transmitido · use Mais opções',true);if(ok&&signed&&attempt===1)ackTimer=setTimeout(()=>void reply(),8000);};ackTimer=setTimeout(()=>void reply(),1600); }
  };

  // pagamento que chega pela internet enquanto o código está na tela
  const before = new Set(wallet.history(chain, 50).filter((i) => i.kind === 'recebido').map((i) => i.txid));
  const off = chain.onChange(() => {
    if (done || closed || processing || paired || rx?.isBusy()) return;
    const fresh = wallet.history(chain, 50).find((i) => i.kind === 'recebido' && !before.has(i.txid));
    if (fresh && !rx?.isListening()) void success(fresh.value, fresh.txid);
  });
  cleanup.add(off);

  void stepWait().catch(e=>{if(!closed)panel.set('Não foi possível iniciar',e.message);});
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
    label.textContent = on ? 'minerando · toque para parar' : 'toque na luz';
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
    stage,
    h('div', { class: 'readout' }, rate, h('span', {}, 'hash/s')),
    h('div', { class: 'stream-wrap' }, sample),
    h('div', { class: 'difficulty' }, info),
    h('p', { class: 'whisper' }, 'a dificuldade é da rede, não sua · mais mineradores, mais difícil'),
    session,
    found);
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

