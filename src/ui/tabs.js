import {diag} from '../transport/diagnostics.js';
import {AcousticLink,readLink} from '../transport/link.js';
import {ofdmEnabled,fullOfdmEnabled} from '../transport/ofdm-discovery.js';
import {handlePacket,directProofStatus,sharedCoinKeys,paymentEnvelope} from '../transport/delivery.js';
import {materialIcon} from './material-icon.js';
import {shareLumenApp} from './product-shell.js';
// LUMEN v0.2 — as cinco telas sobre a Cadeia de Luz. Pouca palavra, dado preciso.
import { h, svgIcon, toast, copyText, downloadBlob, pickFile, fmtTime, fmtDuration } from './dom.js';
import { makeTransmitter, makeReceiver } from './channels.js';
import {unlockSound,playPacket} from '../transport/audio.js';
import { drawNoteSeal, Constellation, MinerOrb, logoSVG, celebrate,emissionWave } from './visual.js';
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

// Wallet creation is the only entry screen; the authorized wallet lives in the universe.
export function walletTab(ctx,refresh){return onboarding(ctx,refresh);}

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

function conversationStage(root){
  const heading=h('h2',{class:'conversation-title',role:'status','aria-live':'polite'});
  const note=h('p',{class:'conversation-note'});
  const content=h('div',{class:'conversation-content'});
  const extra=h('div',{class:'conversation-extra'});
  const outgoing=root.classList.contains('product-send');
  const directions=h('nav',{class:'payment-directions','aria-label':'Direção do pagamento'},...[
   ['enviar','Transferir','send'],['receber','Receber','receive']
  ].map(([id,label,glyph])=>h('button',{class:'payment-direction',type:'button','aria-pressed':String(outgoing? id==='enviar':id==='receber'),onclick:()=>go(id)},materialIcon(glyph,20),label)));
  const progress=h('div',{class:'payment-stage-track','aria-label':'Etapas do pagamento'});
  const steps=(outgoing?['Conectar','Valor','Enviar','Retorno']:['Conectar','Aguardar','Validar','Retorno']).map(label=>h('span',{},h('i'),label));progress.append(...steps);
  root.replaceChildren(directions,heading,note,progress,content,extra);
  const mount=(...panels)=>{content.replaceChildren(...panels);};
  const show=(stage,title,description,panel)=>{
    diag('phase',{role:root.classList.contains('product-send')?'send':'receive',phase:stage,online:navigator.onLine});root.dataset.phase=stage;heading.textContent=title;note.textContent=description||'';const n=outgoing?({amount:1,send:2,listen:3,manual:2,choice:2}[stage]??0):({payment:1,validate:2,ack:3,repair:1}[stage]??0);progress.hidden=stage==='channel';steps.forEach((s,i)=>s.dataset.step=i<n?'done':i===n?'active':'next');
    for(const el of content.children)el.hidden=el!==panel;
  };
  return {mount,show,extra};
}

function outgoingSignal(){const wave=emissionWave();return {...wave,el:h('div',{class:'link-pulse spectrum-wrap emission-panel'},wave.canvas,h('span',{class:'emission-glyph'},materialIcon('sound',48)))};}
// Controlled regression comparison. Existing default paths are unchanged.
function directAudio(){return new URLSearchParams(location.search).get('flow')==='direct';}
function directFull(){return directAudio()&&fullOfdmEnabled();}
function channelChoice(onChoose){
 const options=[['mic','Som','sound'],['cam','QR','light'],['file','Gravação','file'],['text','Texto','text']];
 return h('div',{class:'channel-choice',role:'group','aria-label':'Meios de conexão'},...options.map(([mode,label,icon])=>h('button',{class:'material-command channel-choice-symbol',type:'button',title:label,'aria-label':label,'data-channel':mode,onclick:()=>onChoose(mode)},materialIcon(icon,42))));
}
function changeChannel(onChoose){return h('button',{class:'material-command channel-shortcut',title:'Trocar meio de conexão','aria-label':'Trocar meio de conexão',onclick:onChoose},svgIcon('chain',26));}

export function sendTab(ctx, refresh, cleanup) {
  const { chain, wallet } = ctx;
  if (!wallet.ready) return needWallet();
  let dest = null, destLoc = null, destOrigin=null,destFast=false, closed=false, epoch=0,pairPlayer=null,pairReady=Promise.resolve(),discoveryRx=null,stopDiscovery=null;
  cleanup.add(()=>{closed=true;epoch++;pairPlayer?.stop();});
  const root = h('div', { class: 'screen flow product-send conversation-flow' });
  const labels = ['Destino', 'Valor', 'Entrega'];

  const chooseDest=()=>{root.lumenPause=()=>true;root.lumenResume=()=>{};epoch++;stopDiscovery?.();discoveryRx?.destroy();pairPlayer?.stop();delete root.dataset.keepTransfer;delete root.dataset.linkPhase;const stage=conversationStage(root),panel=channelChoice(stepDest);stage.mount(panel);stage.show('channel','Conectar carteira','',panel);const pending=pendingSends();if(pending)stage.extra.append(h('details',{class:'conversation-pending'},h('summary',{},'Pagamentos anteriores'),pending));};
  const stepDest=(channel='mic')=>{
    destFast=false;
    if(channel==='mic')void unlockSound();
    delete root.dataset.keepTransfer;const token=++epoch;let paired=false,link,player=null,playing=false,discoveryTimer=null;stopDiscovery?.();discoveryRx?.destroy();pairPlayer?.stop();pairPlayer=null;pairReady=Promise.resolve();
    const stage=conversationStage(root),wave=outgoingSignal(),signal=wave.el,retry=h('button',{class:'cta',hidden:true},'Tentar novamente');
    const live=()=>!closed&&token===epoch&&!paired;
    const finish=(p,origin)=>{if(!live())return;root.lumenPause=()=>true;root.lumenResume=()=>{};paired=true;root.dataset.keepTransfer='true';clearTimeout(discoveryTimer);dest=p.addrs[0];destLoc=p.locator?.length?p.locator:null;destOrigin=origin;link.stop();rx.destroy();void stepValue();};
    const rx=makeReceiver({guided:true,initialMode:channel,hidePicker:true,discovery:channel==='mic'&&(!directAudio()||directFull())&&ofdmEnabled(),fullOfdm:fullOfdmEnabled(),ignoreSound:()=>playing,
      onPacket:async(bytes,origin,profile)=>{
        if(!live())return;
        if(origin==='som'&&!directAudio()&&link.receive(bytes,profile)){if(profile?.startsWith('ofdm'))root.dataset.ofdmReceived='true';return;}
        if(readLink(bytes))return;
        const p=decodePacket(bytes);if(p.type!==PKT.RECEIVE)return;
        // QR/text and legacy audio remain usable. The new acoustic path requires READY.
        if(origin==='som'&&directAudio()){if(directFull()&&profile!=='ofdm-full'){toast('Sinal incompatível com este modo.','err');return;}destFast=directFull();root.dataset.paymentCodec=destFast?'ofdm-full':'fsk';if(destFast)root.dataset.ofdmReceived='true';pairReady=new Promise(resolve=>setTimeout(resolve,2500));}
        if(origin==='som'&&!directAudio()){link.stop();pairReady=(async()=>{await new Promise(r=>setTimeout(r,900));if(closed||token!==epoch)return;try{const p2=await playPacket(encodePair(p.addrs[0]),'normal',{volume:.8});if(closed||token!==epoch){p2.stop();return;}pairPlayer=p2;await p2.done;}catch{}})();}
        finish(p,origin);
      }});
    link=new AcousticLink({role:'send',preferred:fullOfdmEnabled()?'ofdm-full':ofdmEnabled()?'ofdm':'normal',quality:()=>rx.quality(),
      emit:async(bytes,profile)=>{if(!live())return false;playing=true;try{const p=await playPacket(bytes,profile,{volume:.85,onWave:(pcm,sr)=>{if(live())wave.feed(pcm,sr);}});if(!live()){p.stop();return false;}player=p;return await p.done;}finally{wave.stop();playing=false;player=null;}},
      onState:(phase,detail)=>{if(!live())return;diag('link',{role:root.classList.contains('product-send')?'send':'receive',link:phase,codec:detail?.profile});root.dataset.linkPhase=phase;retry.hidden=phase!=='retry';const talk=['reply','accept'].includes(phase);stage.show(phase==='retry'?'retry':talk?'pairing':'discover',phase==='retry'?'Não conectou':talk?'Respondendo ao sinal':phase==='discover'?'Procurando carteira':'Confirmando conexão',phase==='retry'?(detail?.reason||'Aproxime os aparelhos.'):'Aproxime os aparelhos e mantenha o som ligado.',talk?signal:rx.el);},
      onConnected:(p,profile)=>{destFast=profile==='ofdm-full'&&fullOfdmEnabled();root.dataset.paymentCodec=destFast?'ofdm-full':'fsk';pairReady=new Promise(resolve=>setTimeout(resolve,1200));finish(p,'som');}});
    retry.onclick=()=>{if(live()&&!link.closed){void rx.startListening().then(ok=>{if(ok&&live()){retry.hidden=true;link.retry();}});}else stepDest(channel);};
    root.lumenPause=()=>{epoch++;stopDiscovery?.();return true;};root.lumenResume=()=>stepDest(channel);
    discoveryRx=rx;stopDiscovery=()=>{clearTimeout(discoveryTimer);link.stop();player?.stop();wave.stop();rx.destroy();};cleanup.add(stopDiscovery);stage.mount(rx.el,signal);stage.show(channel==='mic'?'discover':'manual',channel==='mic'?'Procurando carteira':'Ler destino',channel==='mic'?'Aproxime o aparelho que vai receber.':'',rx.el);stage.extra.append(retry,changeChannel(chooseDest));
    const pending=pendingSends();if(pending)stage.extra.append(h('details',{class:'conversation-pending'},h('summary',{},'Pagamentos anteriores'),pending));
    if(channel!=='mic')return;
    discoveryTimer=setTimeout(()=>{if(live()){epoch++;link.stop();player?.stop();rx.pause();retry.hidden=false;stage.show('retry','Carteira não detectada','Aproxime os aparelhos e tente novamente.',rx.el);}},120000);
    void rx.startListening().then(ok=>{if(live()&&!ok){retry.hidden=false;stage.show('retry','Ative o microfone','',rx.el);}});
  };

  const stepValue = async () => {
    const bal = wallet.balance(chain);
    const avail = bal.spendable + bal.incoming;
    const token=epoch;
    const destText = await addressToText(dest);
    if(closed||token!==epoch)return;
    const shared=v=>sharedCoinKeys(chain,wallet,destLoc,v+FEE);
    const compatible=v=>!!shared(v)||!directFull()||destOrigin!=='som'||directProofStatus(chain,destLoc).ok;
    const showSync=()=>toast('Este valor precisa de moedas ainda desconhecidas pelo destino. Sincronize a cadeia ou escolha um valor menor. Nada foi assinado.','info',7000);
    let authorizing=false,signed=false;root.lumenPause=()=>!authorizing;root.lumenResume=()=>{};
    const input = h('input', { class: 'amount', inputmode: 'decimal', placeholder: '0', autocomplete: 'off' });
    const sign = h('button', { class: 'cta reveal' }, svgIcon('shield', 18), 'Enviar');
    sign.setAttribute('aria-label','assinar');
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
      if(!compatible(v)){showSync();return;}
      authorizing=true;sign.disabled=true;
      try{
        if (!(await askPin(wallet, `Enviar ${fmtLMN(v)} LMN`,cleanup))||closed||token!==epoch)return;
        if(!compatible(v)){showSync();return;}
        sign.classList.add('busy'); sign.replaceChildren(h('i', { class: 'spinner' }), 'assinando');
        const { bytes, txidHex } = await wallet.pay(chain, dest, v, FEE,{eligibleKeys:shared(v)});
        signed=true;
        const saved=wallet.state.sent.find(x=>x.txidHex===txidHex);if(saved&&destLoc){saved.locator=destLoc.map(toHex);wallet.save();}
        const result=await chain.addTx(bytes);
        if(!['aceita','duplicada','confirmada'].includes(result.status))throw Error(result.reason||'Pagamento assinado ainda não aceito');
        if(!closed)transmit(bytes, v, txidHex, destOrigin==='som',destOrigin,destFast);
      } catch (e) { toast(e.message, 'err'); sign.classList.remove('busy'); sign.replaceChildren(svgIcon('shield', 18), signed?'Pagamento assinado':'assinar'); }finally{authorizing=false;sign.disabled=signed;}
    };
    upd();
    const stage=conversationStage(root);
    const panel=h('div', { class: 'center-panel' },
        h('div', { class: 'amount-wrap' }, input, h('span', {}, 'LMN')),
        h('div', { class: 'pills' }, ...[5, 10].map((x) => x * COIN).filter((x) => x + FEE <= avail).map((x) => quick(x)), avail > FEE ? quick(avail - FEE, 'tudo') : null),
        after,
        sign,
        h('div', { class: 'dest' }, 'para ', h('code', { title: destText }, shortHex(destText, 6)), h('button', { class: 'link', onclick: () => { if(!authorizing&&!signed){dest = null; chooseDest();} } }, 'trocar')));
    stage.mount(panel);stage.show('amount','Carteira detectada','Quanto deseja enviar?',panel);
    input.focus();
  };

  const transmit=(bytes,value,txidHex,automatic=false,origin=null,fast=false)=>{
    root.dataset.keepTransfer='true';
    const {packet,proof}=paymentEnvelope(chain,destLoc,txidHex,bytes);diag('session',{role:'send',kind:'payment',bytes:packet.length,proofBlocks:proof.blocks.length,chainHeight:chain.height,codec:fast?'ofdm-full':'fsk'});const amount=fmtLMN(value)+' LMN';
    const stage=conversationStage(root);
    let ended=false,arrived=false,waitTimer=null,absoluteTimer=null,starting=false,tx,ackRx,allowLong=false,attempt=0,paused=false,resumePhase='';
    const endMedia=()=>{clearTimeout(waitTimer);clearTimeout(absoluteTimer);waitTimer=null;absoluteTimer=null;tx?.pause();ackRx?.pause();};
    const record=(receipt)=>{if(ended||closed)return;ended=true;endMedia();tx.destroy();ackRx.destroy();ctx.transferRecord={txid:txidHex,value,kind:'enviado',receipt};go('transacao');};
    const retry=h('button',{class:'cta',hidden:true,onclick:()=>void start(allowLong)},'Reenviar mesmo pagamento');
    const native=h('button',{class:'link',hidden:true,onclick:()=>{tx.useNative();fast=false;void start(false);}},'Tentar som compatível');
    const qr=h('button',{class:'link',onclick:()=>{endMedia();tx.selectQR();stage.show('manual','Mostre o QR','O outro aparelho deve escolher Receber por QR.',tx.el);long.hidden=true;retry.hidden=true;}},'Enviar por QR');
    const long=h('button',{class:'link',hidden:true,onclick:()=>void start(true)},'Enviar por som (mais lento)');
    const view=h('button',{class:'link',onclick:()=>record(arrived?'signal':'unknown')},'Ver registro');
    const failure=(why)=>{if(ended||closed||paused)return;endMedia();stage.show('retry','Entrega não confirmada',why,tx.el);retry.hidden=false;qr.hidden=false;view.hidden=false;native.hidden=!fast;long.hidden=tx.duration()<=45;};
    const wait=()=>{if(ended||closed||arrived)return;stage.show('listen','Aguardando resposta',amount,ackRx.el);clearTimeout(waitTimer);waitTimer=setTimeout(()=>failure('Nenhuma resposta válida. Você pode reenviar a mesma transação.'),70000);};
    tx=makeTransmitter(packet,{filename:'lumen-pagamento',guided:true,initialMode:origin==='luz'?'luz':origin==='texto'?'texto':'som',initialProfile:'rapido',fullTransport:fast,maxRepairs:2,onRequestSound:()=>void start(allowLong),
      onState:event=>{if(ended||closed||arrived||paused)return;if(event==='sending'){clearTimeout(waitTimer);stage.show('send','Enviando pagamento',amount,tx.el);}if(event==='sent')wait();if(event==='interrupted')failure('O som foi interrompido.');},
      onMode:mode=>{endMedia();stage.show('manual','Entregar pagamento',mode==='luz'?'Mostre o QR ao destinatário.':amount,tx.el);}});
    ackRx=makeReceiver({guided:true,discovery:fast,fullOfdm:fast,ignoreSound:()=>tx.isPlaying(),onRepair:async frame=>{await new Promise(r=>setTimeout(r,1100));if(!ended&&!closed&&absoluteTimer)await tx.repair(frame);},onPacket:ackBytes=>{
      if(ended||closed||arrived||paused)return;
      try{const p=decodePacket(ackBytes);if(p.type!==PKT.ACK||toHex(p.txid)!==txidHex){diag('receipt',{role:'send',matched:false});return;}diag('receipt',{role:'send',matched:true,result:'signal'});
        arrived=true;record('signal');
      }catch{}
    }});
    const start=async(extended=false)=>{
      if(ended||closed||arrived||paused||starting||tx.isPlaying())return;
      if(tx.mode()!=='som'){failure('Escolha Som em Outros meios para reenviar.');return;}
      if(!extended&&tx.duration()>45){endMedia();stage.show('choice','Pagamento com blocos adicionais','Áudio estimado: '+fmtDuration(tx.duration())+'. Use QR para agilizar ou autorize o áudio longo.',tx.el);retry.hidden=true;long.hidden=false;qr.hidden=false;view.hidden=false;return;}
      allowLong=extended;const token=++attempt;starting=true;native.hidden=true;retry.hidden=true;long.hidden=true;qr.hidden=true;view.hidden=true;
      try{await pairReady;if(ended||closed||paused||token!==attempt)return;const listening=await ackRx.startListening();if(ended||closed||paused||token!==attempt)return;
        if(!listening){failure('Ative o microfone para receber o retorno.');return;}
        absoluteTimer=setTimeout(()=>failure('Tempo máximo da tentativa atingido.'),Math.min(600000,Math.max(120000,(tx.duration()*2+100)*1000)));
        const ok=await tx.startSound();if(!ok&&!ended&&!closed&&!paused&&token===attempt)failure('Não foi possível concluir a emissão.');
      }finally{if(token===attempt)starting=false;}
    };
    root.lumenPause=()=>{resumePhase=root.dataset.phase;paused=true;attempt++;starting=false;endMedia();return true;};
    root.lumenResume=()=>{paused=false;if(resumePhase==='send'){void start(allowLong);}else if(resumePhase==='listen'){void ackRx.startListening().then(ok=>{if(!paused&&!ended){if(ok)wait();else failure('Ative o microfone para receber o retorno.');}});}else if(tx.mode()==='luz')tx.resumeVisual();};
    stage.mount(tx.el,ackRx.el);stage.extra.append(qr,long,retry,native,view);
    if(!proof.complete)stage.extra.append(h('p',{class:'conversation-warning'},'O destino pode precisar de mais blocos no Scan.'));
    stage.show('manual','Entregar pagamento',amount,tx.el);if(automatic)void start();else{long.hidden=tx.mode()!=='som';}
    cleanup.add(()=>{ended=true;endMedia();tx.destroy();ackRx.destroy();});
  };

  // pagamentos assinados que ainda não confirmaram: dá para entregar de novo
  const pendingSends = () => {
    const sent = wallet.state.sent.filter((s) => chain.mempool.has(s.txidHex)||chain.txLoc.has(s.txidHex)).slice(0, 3);
    if (!sent.length) return '';
    return h('div', { class: 'ledger-mini' }, h('p', { class: 'whisper' }, 'Reentregar pagamentos assinados (sem assinar novamente)'), ...sent.map((s) =>
      h('div', { class: 'lm-row' }, h('b', {}, `−${fmtLMN(s.amount)}`), h('span', {}, fmtTime(s.t)),
        h('button', { class: 'link', onclick: () => {epoch++;stopDiscovery?.();discoveryRx?.destroy();destLoc=s.locator?.map(fromHexStr)||null;transmit(fromBase64(s.bytes), s.amount, s.txidHex,false);} }, 'entregar de novo'))));
  };

  chooseDest();
  return root;
}

// ================================================================= RECEBER
// Uma tela só: o QR do seu código e, embaixo, a câmera já esperando o pagamento. Tela com
// tela com quem paga, o pagamento chega sozinho. Depois, o "recebido" volta pela luz.

export function receiveTab(ctx, refresh, cleanup) {
  const { chain, wallet } = ctx;
  if (!wallet.ready) return needWallet();
  const root = h('div', { class: 'screen flow product-receive conversation-flow' });
  let stage=null;
  const seen = new Set();
  let codeTx = null, rx = null, eye = null, ackTx = null, done = false, closed=false, generation=0, processing=0,announceTimer=null,announceAddress=null,paired=false,quietUntil=0,link=null,linkPlayer=null,linkPlaying=false,receiveTimer=null,receiveAbsolute=null;
  cleanup.add(()=>{closed=true;generation++;});
  const stopAll = () => { clearTimeout(receiveTimer);clearTimeout(receiveAbsolute);link?.stop();link=null;linkPlayer?.stop();linkPlayer=null;linkPlaying=false;clearTimeout(announceTimer);announceTimer=null;announceAddress=null;paired=false;root.dataset.peerDetected='false';codeTx?.destroy(); codeTx = null; rx?.destroy(); rx = null; eye?.stop(); eye = null; ackTx?.destroy(); ackTx = null; };
  cleanup.add(stopAll);

  const accept = async (bytes, origin, profile) => {
    if(done||closed||(origin==='som'&&(codeTx?.isPlaying()||linkPlaying)))return;
    if(origin==='som'&&link?.receive(bytes,profile)){if(profile?.startsWith('ofdm'))root.dataset.ofdmReceived='true';return;}
    if(readLink(bytes))return;
    if(origin==='som'){
      const p=decodePacket(bytes);
      if(p.type===PKT.PAIR){if(announceAddress&&toHex(p.addr)===toHex(announceAddress)){paired=true;root.dataset.keepTransfer='true';root.dataset.peerDetected='true';clearTimeout(announceTimer);announceTimer=null;if(stage&&rx)stage.show('payment','Conectado','Aguardando pagamento',rx.el);}return;}
      if(p.type===PKT.PAYMENT||p.type===PKT.TX){link?.stop();paired=true;root.dataset.peerDetected='true';clearTimeout(announceTimer);announceTimer=null;if(stage&&rx)stage.show('validate','Validando pagamento','',rx.el);}
    }
    processing++;let r;try{r=await handlePacket(ctx,bytes,origin);diag('validation',{role:'receive',origin,codec:profile,result:r.status,chainHeight:chain.height});}catch(e){diag('validation',{role:'receive',result:'invalid'});throw e;}finally{processing--;}
    if(closed||done)return;
    if (r.kind === 'code') { toast('código de recebimento detectado · use Enviar no outro aparelho', 'info'); return; }
    if (r.kind === 'blocks') { toast(`blocos: ${Object.entries(r.counts).map(([k, v]) => `${v} ${k}`).join(' · ')}`, 'ok'); return; }
    if (r.kind !== 'tx') return;
    const key = `${r.txidHex}:${r.status}`;
    if (seen.has(key)) return; // a câmera lê o mesmo pagamento várias vezes
    seen.add(key);
    let mine = 0;
    for (const o of r.outputs || []) if (wallet.isMine(toHex(o.addr))) mine += o.value;
    if (mine && (r.status === 'aceita' || r.status === 'duplicada' || r.status === 'confirmada')) { success(mine, r.txidHex,origin==='som',profile==='ofdm-full'); return; }
    const why = {
      aceita: 'pagamento válido, mas não é para esta carteira',
      pendente: 'este aparelho está atrás na cadeia · conecte à internet ou sincronize (menu ⋯ → cadeia)',
      conflito: 'recusado: essas moedas já foram gastas (gasto duplo)',
    }[r.status] || `recusado: ${r.reason || r.status}`;
    if(stage&&rx)stage.show('payment','Pagamento ainda não aceito',why,rx.el);
    toast(why, r.status === 'pendente' ? 'info' : 'err', 7000);
  };

  const chooseReceive=()=>{root.lumenPause=()=>true;root.lumenResume=()=>{};generation++;stopAll();delete root.dataset.keepTransfer;delete root.dataset.linkPhase;stage=conversationStage(root);const panel=channelChoice(mode=>{void (mode==='mic'?stepWait():stepManual(mode)).catch(e=>{if(!closed)toast(e.message,'err');});});stage.mount(panel);stage.show('channel','Receber','',panel);};
  const stepWait=async()=>{
    if(directAudio())return stepDirect();
    void unlockSound();
    delete root.dataset.keepTransfer;stopAll();const token=++generation;stage=conversationStage(root);
    const live=()=>!closed&&!done&&token===generation;
    const wave=outgoingSignal(),signal=wave.el,retry=h('button',{class:'cta',hidden:true},'Tentar novamente');
    const expire=()=>{if(!live())return;generation++;clearTimeout(receiveTimer);clearTimeout(receiveAbsolute);link?.stop();linkPlayer?.stop();rx?.pause();retry.hidden=false;stage.show('retry','Recebimento interrompido','Não chegou um pagamento válido. Tente novamente.',rx.el);};
    const arm=(ms)=>{clearTimeout(receiveTimer);receiveTimer=setTimeout(expire,ms);};
    rx=makeReceiver({guided:true,hidePicker:true,discovery:ofdmEnabled(),fullOfdm:fullOfdmEnabled(),onPacket:accept,autoRepair:true,maxRepairs:2,ignoreSound:()=>linkPlaying||!!codeTx?.isPlaying(),
      onState:(event,progress)=>{if(!live()||!paired)return;if(event==='repair')stage.show('repair','Recuperando sinal','',rx.el);if(event==='fragment'){link?.stop();arm(90000);stage.show('payment','Recebendo pagamento',Math.round(progress*100)+'%',rx.el);}}});
    stage.mount(rx.el);stage.show('prepare','Preparando recebimento','',rx.el);
    const listening=rx.startListening(),addrs=await wallet.receiveAddresses(chain,1),text=await addressToText(addrs[0]);if(!live())return;
    announceAddress=addrs[0].slice();
    codeTx=makeTransmitter(encodeReceiveCode(addrs,chain.locator(4)),{filename:'lumen-endereco',guided:true});
    link=new AcousticLink({role:'receive',preferred:fullOfdmEnabled()?'ofdm-full':ofdmEnabled()?'ofdm':'normal',address:addrs[0],locator:chain.locator(4),quality:()=>rx.quality(),
      emit:async(bytes,profile)=>{if(!live())return false;linkPlaying=true;try{const p=await playPacket(bytes,profile,{volume:.85,onWave:(pcm,sr)=>{if(live())wave.feed(pcm,sr);}});if(!live()){p.stop();return false;}linkPlayer=p;return await p.done;}finally{wave.stop();if(token===generation){linkPlaying=false;linkPlayer=null;}}},
      onState:(phase,detail)=>{if(!live())return;diag('link',{role:root.classList.contains('product-send')?'send':'receive',link:phase,codec:detail?.profile});root.dataset.linkPhase=phase;retry.hidden=phase!=='retry';root.dataset.peerDetected=String(phase==='connected');const talk=['announce','offer','ready'].includes(phase);stage.show(phase==='retry'?'retry':talk?'announce':phase==='connected'?'payment':'listen',phase==='retry'?'Não conectou':phase==='connected'?'Conectado':talk?'Emitindo sinal':'Ouvindo resposta',phase==='retry'?(detail?.reason||'Aproxime os aparelhos.'):phase==='connected'?'Aguardando pagamento':'',talk?signal:rx.el);},
      onConnected:()=>{paired=true;root.dataset.keepTransfer='true';root.dataset.peerDetected='true';arm(120000);}});
    stage.mount(signal,rx.el,codeTx.el);stage.show('prepare','Preparando recebimento','',rx.el);
    retry.onclick=()=>{if(live()&&!link.closed&&!paired){void rx.startListening().then(ok=>{if(ok&&live()){retry.hidden=true;arm(120000);link.retry();}});}else void stepWait();};
    stage.extra.append(retry,changeChannel(chooseReceive));
    root.lumenPause=()=>{if(processing||done)return false;clearTimeout(receiveTimer);clearTimeout(receiveAbsolute);if(paired){link?.stop();linkPlayer?.stop();linkPlayer=null;linkPlaying=false;rx.pause();}else{generation++;stopAll();}wave.stop();return true;};
    root.lumenResume=()=>{if(paired){void rx.startListening().then(ok=>{if(ok&&live()){arm(120000);receiveAbsolute=setTimeout(expire,600000);}});}else void stepWait();};
    const ready=await listening;if(live()){if(ready){arm(120000);receiveAbsolute=setTimeout(expire,600000);link.start();}else{stage.show('prepare','Ative o microfone','',rx.el);retry.hidden=false;}}
  };

  // Explicit half-duplex baseline: one address emission per gesture, then listen.
  // No PROBE/REPLY/OFFER/ACCEPT/READY, no autonomous announcement loop.
  const stepDirect=async()=>{
    void unlockSound();stopAll();delete root.dataset.keepTransfer;
    const token=++generation;stage=conversationStage(root);
    const live=()=>!closed&&!done&&token===generation;
    const wave=outgoingSignal(),signal=wave.el;
    const announce=h('button',{class:'cta',hidden:true},'Emitir endereço');
    const retryListen=h('button',{class:'link',hidden:true},'Ativar escuta');
    let addressPacket=null,busy=false,paused=false,emissionAttempt=0;
    const listen=async()=>{if(!live()||paused)return false;stage.show('prepare','Preparando recebimento','',rx.el);
      const ok=rx.isListening()||await rx.startListening();if(!live()||paused)return false;
      retryListen.hidden=ok;announce.hidden=!addressPacket;
      stage.show(ok?'payment':'retry',ok?'Aguardando pagamento':'Ative o microfone','',rx.el);return ok;};
    rx=makeReceiver({guided:true,hidePicker:true,discovery:directFull(),fullOfdm:directFull(),onPacket:accept,autoRepair:true,maxRepairs:2,
      ignoreSound:()=>busy,onState:(event,progress)=>{if(!live())return;if(event==='fragment')stage.show('payment','Recebendo pagamento',Math.round(progress*100)+'%',rx.el);if(event==='repair')stage.show('repair','Recuperando sinal','',rx.el);}});
    stage.mount(signal,rx.el);stage.show('prepare','Preparando recebimento','',rx.el);
    stage.extra.append(announce,retryListen,changeChannel(chooseReceive));
    cleanup.add(()=>wave.stop());retryListen.onclick=()=>void listen();
    announce.onclick=async()=>{if(!live()||busy||paused||!addressPacket)return;
      const attempt=++emissionAttempt;busy=true;announce.hidden=true;retryListen.hidden=true;if(!directFull())rx.pause();stage.show('announce','Emitindo endereço','',signal);
      try{const p=await playPacket(addressPacket,directFull()?'ofdm-full':'normal',{volume:.8,onWave:(pcm,sr)=>{if(live())wave.feed(pcm,sr);}});
        if(!live()||paused||attempt!==emissionAttempt){p.stop();return;}linkPlayer=p;await p.done;
      }catch{if(live()&&!paused&&attempt===emissionAttempt)toast('Não foi possível emitir o endereço','err');}
      finally{if(attempt===emissionAttempt){wave.stop();if(live()&&!paused){busy=false;linkPlayer=null;await listen();}}}
    };
    root.lumenPause=()=>{if(processing||done||!addressPacket)return false;paused=true;emissionAttempt++;linkPlayer?.stop();linkPlayer=null;busy=false;wave.stop();rx.pause();return true;};root.lumenResume=()=>{paused=false;void listen();};
    const listening=rx.startListening(),addrs=await wallet.receiveAddresses(chain,1);
    if(!live())return;announceAddress=addrs[0].slice();addressPacket=encodeReceiveCode(addrs,directFull()?chain.locator(4).slice(0,1):chain.locator(4));
    const ready=await listening;if(!live())return;
    root.dataset.keepTransfer='true';root.dataset.linkPhase='direct';
    announce.hidden=false;retryListen.hidden=ready;
    stage.show('payment','Endereço pronto','Emita quando o outro aparelho estiver escutando.',rx.el);
  };

  const stepManual=async(mode)=>{
    generation++;stopAll();delete root.dataset.keepTransfer;const token=generation;
    stage=conversationStage(root);
    const live=()=>!closed&&!done&&token===generation;
    const panel=h('div',{class:'manual-channel-panel'});
    stage.mount(panel);stage.show('manual','Receber','',panel);stage.extra.append(changeChannel(chooseReceive));
    root.lumenPause=()=>{if(processing||done||(!codeTx&&!rx))return false;codeTx?.pause();rx?.pause();return true;};root.lumenResume=()=>{codeTx?.resumeVisual();rx?.resume();};
    const addrs=await wallet.receiveAddresses(chain,1);if(!live())return;
    const text=await addressToText(addrs[0]);if(!live())return;
    codeTx=makeTransmitter(encodeReceiveCode(addrs,chain.locator(4)),{filename:'lumen-endereco',guided:true,initialMode:mode==='cam'?'luz':mode==='file'?'som':'texto'});
    const code=codeTx.el;code.querySelector('.channel-alternatives')?.remove();
    const scan=h('button',{class:'material-command channel-shortcut',title:mode==='cam'?'Ler pagamento por QR':mode==='file'?'Ler gravação':'Colar pagamento','aria-label':mode==='cam'?'Ler pagamento por QR':mode==='file'?'Ler gravação':'Colar pagamento'},materialIcon(mode==='cam'?'camera':mode==='file'?'file':'text',32));
    scan.onclick=()=>{
      if(!live())return;codeTx?.destroy();codeTx=null;rx?.destroy();
      rx=makeReceiver({guided:true,initialMode:mode,hidePicker:true,onPacket:(bytes,origin,profile)=>{if(live())return accept(bytes,origin,profile);}});
      panel.replaceChildren(rx.el);
    };
    panel.replaceChildren(code,scan);
    if(mode!=='cam')panel.append(h('button',{class:'material-command channel-shortcut',title:'Copiar endereço','aria-label':'Copiar endereço',onclick:()=>copyText(text)},svgIcon('copy',22)));
  };

  // sucesso: o valor, a prova, a confirmação ao vivo — e o "recebido" pela luz para quem pagou
  const success=(value,txidHex,automatic=false,fast=false)=>{
    if(closed||done)return;root.lumenPause=()=>false;root.dataset.keepTransfer='true';done=true;stopAll();
    stage=conversationStage(root);
    const finish=receipt=>{if(closed)return;diag('receipt',{role:'receive',result:receipt});ackTx?.destroy();ackTx=null;ctx.transferRecord={txid:txidHex,value,kind:'recebido',receipt};go('transacao');};
    if(!automatic){finish('local');return;}
    const wave=outgoingSignal(),signal=wave.el;
    stage.mount(signal);stage.show('ack','Pagamento recebido','Enviando resposta',signal);
    // Exactly one receipt. No microphone, repeating announcement or interactive retry here.
    let player=null,cancelled=false;
    const timer=setTimeout(()=>{if(!closed&&!cancelled)finish('local');},10000);
    cleanup.add(()=>{cancelled=true;clearTimeout(timer);player?.stop();wave.stop();});
    void (async()=>{try{await new Promise(r=>setTimeout(r,1000));if(closed||cancelled)return;
      player=await playPacket(encodeAck(fromHexStr(txidHex)),fast?'ofdm-full':'rapido',{volume:.8,onWave:(pcm,sr)=>{if(!closed&&!cancelled)wave.feed(pcm,sr);}});
      if(closed||cancelled){player.stop();return;}
      const ok=await player.done;if(!closed&&!cancelled){clearTimeout(timer);finish(ok?'sent':'local');}
    }catch{if(!closed&&!cancelled){clearTimeout(timer);finish('local');}}})();
  };

  chooseReceive();
  return root;
}

const fromHexStr = (hex) => Uint8Array.from(hex.match(/../g).map((x) => parseInt(x, 16)));

// ================================================================= MINERAR

let miner = null;
/** Um único minerador por aparelho (a aba Minerar e a confirmação automática usam o mesmo). */
export function getMiner(ctx) { return (miner = miner || new Miner(ctx.chain, ctx.wallet, {})); }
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
  const shareApp = shareLumenApp;
  const passBox = h('div', { class: 'panel pass' },
    h('p', { class: 'cue' }, 'passar o LUMEN para outra pessoa'),
    h('div', { class: 'pass-row' }, qrSite,
      h('div', {},
        h('p', { class: 'whisper' }, 'com internet: a pessoa aponta a câmera e abre'),
        h('p', { class: 'whisper' }, 'sem internet: mande o app como arquivo (Quick Share, Bluetooth, AirDrop). No computador e no Android abre direto; no iPhone o arquivo não roda'),
        h('button', { class: 'link', onclick: shareApp }, 'enviar o app como arquivo'))));

  return h('div', { class: 'screen chain' },
    h('h2',{class:'title'},'LUMEN Scan'),
    stats,
    h('div',{class:'panel'},h('p',{class:'cue'},'Últimos blocos'),list),detail,
    h('details',{class:'scan-option'},h('summary',{},'Internet'),netBox),
    h('details',{class:'scan-option'},h('summary',{},'Sincronizar blocos'),syncBox),
    h('details',{class:'scan-option'},h('summary',{},'Compartilhar LUMEN'),passBox));
}

