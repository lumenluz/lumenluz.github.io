import {materialIcon} from './material-icon.js';
// LUMEN — transmissor e receptor (Som · Luz · Texto). Mínimo de palavras: o gesto explica.
import { h, svgIcon, toast, copyText, downloadBlob, pickFile, fmtDuration } from './dom.js';
import { PROFILES, estimateSeconds, bitrate } from '../transport/modem.js';
import { playPacket, packetToWav, decodeAudioFile, MicReceiver, unlockSound } from '../transport/audio.js';
import { animateQR, CameraReceiver, packetToText, textToPacket } from '../transport/optical.js';
import { Spectrum } from './visual.js';
import { encodeReceiveCode } from '../core/packets.js';
import { addressFromText } from '../core/address.js';

const prefs = (() => { try { return JSON.parse(localStorage.getItem('lumen.prefs') || '{}'); } catch { return {}; } })();
// v0.3.1: Luz (QR) é o canal principal; o som fica para códigos curtos. Migra uma vez.
// v0.4.4: o QR é SEMPRE o primeiro. 'outro jeito' vale só para aquela vez (antes ficava salvo e um
// teste com Som deixava o aparelho tocando som em vez de mostrar o QR para sempre).
if (prefs.v !== 4) { prefs.v = 4; delete prefs.txMode; delete prefs.rxMode; try { localStorage.setItem('lumen.prefs', JSON.stringify(prefs)); } catch { /* ok */ } }
const SOUND_MAX_SECONDS = 40; // acima disso o som falha demais entre aparelhos diferentes
const savePrefs = () => { try { localStorage.setItem('lumen.prefs', JSON.stringify(prefs)); } catch { /* ok */ } };

const PROFILE_NAMES = { rapido: 'Perto', normal: 'Sala', robusto: 'Rádio · K7' };
const profilesPanel=(children)=>h('details',{class:'audio-options'},h('summary',{'aria-label':'Configurar áudio',title:'Configurar áudio'},materialIcon('stats',22)),children,h('small',{},'Use o mesmo perfil nos dois aparelhos.'));

/** Seletor de modos com ícones grandes. */
function modes(options, value, onChange) {
  const wrap = h('div', { class: 'modes' });
  const render = (v) => wrap.replaceChildren(...options.map((o) => h('button', {
    class: `mode material-command ${o.value === v ? 'on' : ''}`, title: o.label, 'aria-label':o.label,'aria-pressed':String(o.value===v),
    onclick: () => { if (o.value !== v) { render(o.value); onChange(o.value); } },
  }, materialIcon(o.icon, 26))));
  render(value);
  return wrap;
}

function pills(options, value, onChange) {
  const wrap = h('div', { class: 'pills' });
  const render = (v) => wrap.replaceChildren(...options.map((o) => h('button', {
    class: `pill-b ${o.value === v ? 'on' : ''}`, onclick: () => { render(o.value); onChange(o.value); },
  }, o.label)));
  render(value);
  return wrap;
}

// ------------------------------------------------------------------ TRANSMISSOR

export function makeTransmitter(packet, { filename = 'lumen' } = {}) {
  let mode = 'som';
  let profile = prefs.profile || 'normal';
  let player = null, qr = null, epoch=0, playing=false, startSound=null;
  const body = h('div', { class: 'tx-body' });
  const stopAll = () => { epoch++;playing=false;player?.stop();player=null;qr?.stop();qr=null; };

  const renderSom = () => {
    const info = h('div', { class: 'meta' });
    const upd = () => {
      const sec = estimateSeconds(packet.length, profile);
      const big = sec > SOUND_MAX_SECONDS;
      info.textContent = big ? `${packet.length} B · grande demais para som (${fmtDuration(sec)}) · use Luz` : `${packet.length} B · ${fmtDuration(sec)}`;
      info.classList.toggle('warn', big);
    };
    upd();
    const ring = h('button', { class: 'emit', title: 'Tocar' }, h('i', { class: 'emit-ring' }), h('i', { class: 'emit-core' }, svgIcon('play', 26)));
    const mark = () => ring.classList.toggle('off', estimateSeconds(packet.length, profile) > SOUND_MAX_SECONDS);
    mark();
    startSound=async()=>{
      if(playing||mode!=='som')return false;
      if(estimateSeconds(packet.length,profile)>SOUND_MAX_SECONDS){info.textContent='Use QR ou texto para este pagamento';info.classList.add('warn');return false;}
      const token=++epoch;playing=true;
      try{
        const ready=unlockSound();
        info.textContent='Preparando som…';
        if(!await ready){if(token===epoch)info.textContent='Som bloqueado · toque para ativar';return false;}if(token!==epoch)return false;
        const p=await playPacket(packet,profile,{volume:.8,onProgress:v=>{if(token===epoch){ring.style.setProperty('--p',v);info.textContent='Transmitindo · '+Math.round(v*100)+'%';}}});
        if(token!==epoch){p.stop();return false;}
        player=p;ring.classList.add('live');ring.querySelector('.emit-core').replaceChildren(svgIcon('stop',22));
        const ok=await p.done;
        if(token!==epoch)return false;
        info.textContent=ok?'Som transmitido':'Transmissão interrompida';
        return !!ok;
      }catch(e){if(token===epoch){info.textContent=e.message;toast(e.message,'err');}return false;}
      finally{if(token===epoch){playing=false;player=null;ring.classList.remove('live');ring.querySelector('.emit-core').replaceChildren(svgIcon('play',26));}}
    };
    ring.onclick=()=>{if(playing){stopAll();ring.classList.remove('live');ring.querySelector('.emit-core').replaceChildren(svgIcon('play',26));info.textContent='Transmissão interrompida';}else void startSound();};
    return h('div', { class: 'tx-sound' },
      ring,
      profilesPanel(pills(Object.keys(PROFILES).map((id) => ({ value: id, label: PROFILE_NAMES[id] })), profile, (v) => { profile = v; prefs.profile = v; savePrefs(); upd(); mark(); })),
      h('div', { class: 'row center' }, info,
        h('button', { class: 'icon-btn', title: 'Baixar áudio .wav (fita, rádio, arquivo)', onclick: () => downloadBlob(packetToWav(packet, profile, { volume: 0.8, repeat: 2 }), `${filename}-${profile}.wav`) }, svgIcon('download', 18))));
  };

  const renderLuz = () => {
    const canvas = h('canvas', { class: 'qr' });
    const counter = h('span', { class: 'meta' });
    const stage = h('div', { class: 'qr-stage' }, canvas);
    requestAnimationFrame(() => { qr = animateQR(canvas, packet, { fps: 5, onFrame: (i, n) => { counter.textContent = n > 1 ? `${i + 1} / ${n}` : ''; } }); });
    return h('div', { class: 'tx-light' }, stage,
      h('div', { class: 'row center' }, counter, h('button', { class: 'icon-btn', title: 'Tela cheia', onclick: () => stage.requestFullscreen?.() }, svgIcon('expand', 18))));
  };

  const renderTexto = () => {
    const text = packetToText(packet);
    return h('div', { class: 'tx-text' },
      h('textarea', { class: 'code', readonly: true, rows: 5 }, text),
      h('div', { class: 'row center' }, h('button', { class: 'icon-btn', title: 'Copiar', onclick: () => copyText(text) }, svgIcon('copy', 18))));
  };

  const render = () => { stopAll(); body.replaceChildren(mode === 'som' ? renderSom() : mode === 'luz' ? renderLuz() : renderTexto()); };
  // Um canal na tela (o escolhido); os outros só aparecem em "outro jeito".
  const picker = modes([{ value: 'luz', label: 'QR', icon: 'light' }, { value: 'som', label: 'Som', icon: 'sound' }, { value: 'texto', label: 'Texto', icon: 'text' }], mode,
    (v) => { mode = v; render(); });
  const el = h('div', { class: 'tx' }, body, picker);
  render();
  return { el, destroy: stopAll, startSound:()=>mode==='som'&&startSound?startSound():Promise.resolve(false), isPlaying:()=>playing };
}

// ------------------------------------------------------------------ RECEPTOR

export function makeReceiver({ onPacket }) {
  let mode = 'mic';
  let profile = prefs.profile || 'normal';
  let mic = null, cam = null, spectrum = null, startListening=null, generation=0;
  const body = h('div', { class: 'rx-body' });
  const status = h('div', { class: 'status' });
  const bar = h('div', { class: 'line' }, h('i'));
  const setStatus = (msg, kind = '') => { status.className = `status ${kind}`; status.textContent = msg; };
  const setProg = (p) => { bar.firstChild.style.width = `${(p * 100).toFixed(1)}%`; };
  const setMicState=value=>{body.dataset.micState=value;};
  const stopAll = () => { generation++;mic?.stop();mic=null;cam?.stop();cam=null;spectrum?.destroy();spectrum=null;setMicState('off'); };
  const deliver = (bytes, origin) => {
    Promise.resolve().then(() => onPacket(bytes, origin)).catch((e) => { setStatus(e.message.toLowerCase(), 'err'); toast(e.message, 'err'); });
  };

  const renderMic = () => {
    const canvas = h('canvas', { class: 'spectrum' });
    const btn = h('button', { class: 'listen', title: 'Ouvir', 'aria-label':'Ouvir' }, materialIcon('mic', 30));
    startListening=async()=>{
      if(mode!=='mic')return false;
      if(mic)return !!mic.running;
      const token=generation;
      setMicState('requesting');setStatus('Permita o microfone','live');
      const receiver=new MicReceiver({
        onFrame:(mag,rms,frac,best)=>{if(token===generation)spectrum?.feed(mag,rms,frac,best);},
        onStatus:s=>{if(token!==generation)return;if(s.state==='sync')setStatus('Sinal detectado','live');if(s.state==='data'){setProg(s.progress);setStatus('Recebendo · '+Math.round(s.progress*100)+'%','live');}},
        onError:msg=>{if(token===generation){setProg(0);setStatus(msg,'warn');}},
        onPacket:bytes=>{if(token===generation){setProg(1);setStatus('Dados recebidos · verificando','live');deliver(bytes,'som');}},
      });
      mic=receiver;receiver.setSensitivity(.0004);
      try{
        const sr=await receiver.start(profile);
        if(token!==generation||mic!==receiver){receiver.stop();return false;}
        spectrum=new Spectrum(canvas);spectrum.sr=sr;
        btn.classList.add('live');btn.setAttribute('aria-label','Parar escuta');setMicState('active');setStatus('Microfone ativo','live');return true;
      }catch(e){if(token===generation){mic=null;setMicState('error');setStatus(e.message,'err');}return false;}
    };
    btn.onclick=()=>{if(mic){stopAll();btn.classList.remove('live');btn.setAttribute('aria-label','Ouvir');setStatus('Microfone desligado');setProg(0);}else void startListening();};
    return h('div', { class: 'rx-mic' },
      h('div', { class: 'spectrum-wrap' }, canvas, btn),
      profilesPanel(pills(Object.keys(PROFILES).map((id) => ({ value: id, label: PROFILE_NAMES[id] })), profile, (v) => {
        if (mic) { stopAll();btn.classList.remove('live'); }
        profile = v; prefs.profile = v; savePrefs();
        setStatus(`perfil ${PROFILE_NAMES[v]} · use o mesmo perfil nos dois aparelhos e toque no microfone`, '');
      })));
  };

  const renderCam = () => {
    const video = h('video', { class: 'cam', muted: true, playsinline: true });
    const btn = h('button', { class: 'listen cam-btn', title: 'Câmera' }, svgIcon('camera', 24));
    const swap = h('button', { class: 'cam-swap', title: 'Trocar câmera' }, 'trocar câmera');
    swap.style.display = 'none';
    let devId = prefs.camId;
    swap.onclick = async () => {
      const list = await CameraReceiver.cameras();
      if (list.length < 2) return;
      const i = list.findIndex((d) => d.deviceId === cam?.deviceId);
      devId = list[(i + 1) % list.length].deviceId; prefs.camId = devId; savePrefs();
      stopAll(); btn.classList.remove('live'); btn.click();
    };
    btn.onclick = async () => {
      if (cam) { stopAll(); btn.classList.remove('live'); return; }
      try {
        cam = new CameraReceiver({
          video,
          onProgress: (n, t) => { setProg(n / t); setStatus(`${n} / ${t}`, 'live'); },
          onPacket: (bytes) => { setProg(1); setStatus('recebido por luz · completo', 'ok'); deliver(bytes, 'luz'); },
        });
        try { await cam.start(devId); } catch { await cam.start(); } // câmera salva sumiu: volta ao padrão
        btn.classList.add('live');
        setStatus('', 'live');
        swap.style.display = (await CameraReceiver.cameras()).length > 1 ? '' : 'none';
      } catch (e) { cam = null; btn.classList.remove('live'); setStatus(`toque para ligar a câmera · ${e.message}`, 'warn'); }
    };
    // Liga sozinha (um toque a menos). Se o navegador exigir toque, o botão continua ali.
    requestAnimationFrame(() => { if (video.isConnected && !cam) btn.click(); });
    return h('div', {}, h('div', { class: 'cam-wrap' }, video, h('div', { class: 'cam-frame' }), btn), h('div', { class: 'row center' }, swap));
  };

  const renderFile = () => {
    const btn = h('button', { class: 'drop' }, svgIcon('file', 28), h('span', {}, '.wav · .mp3 · gravação'));
    btn.onclick = async () => {
      const f = await pickFile('audio/*,.wav');
      if (!f) return;
      setStatus(`lendo ${f.name}…`, 'live');
      let found = 0;
      try {
        const dur = await decodeAudioFile(f, { onPacket: (bytes) => { found++; deliver(bytes, 'arquivo'); } });
        setStatus(found ? `${found} pacote(s) · ${dur.toFixed(1)} s` : `nada encontrado · ${dur.toFixed(1)} s`, found ? 'ok' : 'warn');
      } catch (e) { setStatus(e.message, 'err'); }
    };
    return btn;
  };

  const renderText = () => {
    const ta = h('textarea', { class: 'code', rows: 4, placeholder: 'lumen:…  ou  lm1…' });
    const btn = h('button', { class: 'icon-btn wide', title: 'Ler' }, svgIcon('check', 18));
    btn.onclick = async () => {
      const v = ta.value.trim();
      try {
        if (/^lm1/i.test(v)) deliver(encodeReceiveCode([await addressFromText(v)]), 'texto');
        else deliver(textToPacket(v), 'texto');
        ta.value = ''; setStatus('ok', 'ok');
      } catch (e) { setStatus(e.message, 'err'); }
    };
    return h('div', { class: 'tx-text' }, ta, h('div', { class: 'row center' }, btn));
  };

  const render = () => {
    stopAll(); setStatus(''); setProg(0);
    body.replaceChildren(mode === 'mic' ? renderMic() : mode === 'cam' ? renderCam() : mode === 'file' ? renderFile() : renderText());
  };

  const picker = modes([
    { value: 'mic', label: 'Som', icon: 'mic' },
    { value: 'cam', label: 'QR', icon: 'camera' },
    { value: 'file', label: 'Gravação', icon: 'file' },
    { value: 'text', label: 'Texto', icon: 'text' },
  ], mode, (v) => { mode = v; render(); });
  const el = h('div', { class: 'rx' }, body, bar, status, picker);
  render();
  return { el, destroy: stopAll, startListening:()=>mode==='mic'&&startListening?startListening():Promise.resolve(false), isListening:()=>!!mic?.running };
}
