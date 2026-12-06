// LUMEN — transmissor e receptor (Som · Luz · Texto). Mínimo de palavras: o gesto explica.
import { h, svgIcon, toast, copyText, downloadBlob, pickFile, fmtDuration } from './dom.js';
import { PROFILES, estimateSeconds, MAX_FRAME_BYTES } from '../transport/modem.js';
import { playPacket, packetToWav, decodeAudioFile, MicReceiver, unlockSound } from '../transport/audio.js';
import { animateQR, CameraReceiver, packetToText, textToPacket } from '../transport/optical.js';
import { Spectrum } from './visual.js';
import { encodeReceiveCode } from '../core/packets.js';
import { addressFromText } from '../core/address.js';
import { fragmentPacket, FragmentReceiver, isFragmentFrame, isRepairFrame, decodeRepair, FRAGMENT_BYTES, MAX_TRANSFER_BYTES } from '../transport/fragments.js';

const prefs = (() => { try { return JSON.parse(localStorage.getItem('lumen.prefs') || '{}'); } catch { return {}; } })();
// v0.3.1: Luz (QR) é o canal principal; o som fica para códigos curtos. Migra uma vez.
// v0.4.4: o QR é SEMPRE o primeiro. 'outro jeito' vale só para aquela vez (antes ficava salvo e um
// teste com Som deixava o aparelho tocando som em vez de mostrar o QR para sempre).
if (prefs.v !== 4) { prefs.v = 4; delete prefs.txMode; delete prefs.rxMode; try { localStorage.setItem('lumen.prefs', JSON.stringify(prefs)); } catch { /* ok */ } }
const SOUND_MAX_SECONDS = 40; // acima disso o som falha demais entre aparelhos diferentes
const savePrefs = () => { try { localStorage.setItem('lumen.prefs', JSON.stringify(prefs)); } catch { /* ok */ } };

const PROFILE_NAMES = { rapido: 'Perto', normal: 'Sala', robusto: 'Rádio · K7' };

/** Seletor de modos com ícones grandes. */
function modes(options, value, onChange) {
  const wrap = h('div', { class: 'modes' });
  const render = (v) => wrap.replaceChildren(...options.map((o) => h('button', {
    class: `mode ${o.value === v ? 'on' : ''}`, title: o.label,
    onclick: () => { if (o.value !== v) { render(o.value); onChange(o.value); } },
  }, svgIcon(o.icon, 22), h('span', {}, o.label))));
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

export function makeTransmitter(packet, { filename = 'lumen', beforeSound, preferredProfile, onProgress, onState } = {}) {
  let mode = 'som';
  let profile = PROFILES[preferredProfile] ? preferredProfile : PROFILES[prefs.profile] ? prefs.profile : 'normal';
  let player = null, qr = null, epoch = 0, active = false, destroyed = false;
  let transfer = null, repairRounds = 0, started = false, ring = null, info = null;
  const usesFragments = () => packet.length > 360 || estimateSeconds(packet.length, profile) > SOUND_MAX_SECONDS;
  const body = h('div', { class: 'tx-body' });
  const stopAll = () => { epoch++; active = false; player?.stop(); player = null; qr?.stop(); qr = null; if (ring) { ring.classList.remove('live'); ring.querySelector('.emit-core')?.replaceChildren(svgIcon('play', 26)); } };
  const playSequence = async (indices = null) => {
    if (destroyed || active || mode !== 'som') return false;
    if (packet.length > MAX_TRANSFER_BYTES) { toast('Transferência muito grande para som; use QR ou texto', 'err'); return false; }
    const token = ++epoch, p = profile;
    active = true; onState?.('preparing');
    const ready=unlockSound();
    ring?.classList.add('live'); ring?.querySelector('.emit-core')?.replaceChildren(svgIcon('stop', 22));
    try {
      if (!indices && beforeSound) { const listening=await beforeSound(p); if(listening===false)onState?.('mic-blocked'); }
      if(!await ready && !await unlockSound())throw new Error('Som bloqueado. Toque em Ativar som.');
      if (token !== epoch || destroyed) return false;
      const segmented = !!indices || usesFragments();
      if (segmented && !transfer) transfer = await fragmentPacket(packet);
      if (token !== epoch || destroyed) return false;
      const frames = segmented ? (indices || transfer.frames.map((_, i) => i)).map(i => transfer.frames[i]) : [packet];
      started = true;
      for (let i = 0; i < frames.length; i++) {
        if (token !== epoch || destroyed) return false;
        if (info) info.textContent = frames.length > 1 ? `enviando parte ${i + 1} de ${frames.length}` : 'enviando…';
        const current = await playPacket(frames[i], p, { volume: 0.8, onProgress: x => { if (token === epoch) { const progress = (i + x) / frames.length; ring?.style.setProperty('--p', progress); onProgress?.(progress); } } });
        if (token !== epoch || destroyed) { current.stop(); return false; }
        player = current; onState?.('sending'); const completed=await current.done; if (player === current) player = null;
        if(!completed||token!==epoch||destroyed)return false;
      }
      if (info) info.textContent = 'som enviado · aguardando resposta';
      onState?.('sent'); return true;
    } catch (e) { if (token === epoch) { onState?.('blocked',e.message); toast(e.message, 'err'); } return false; }
    finally { if (token === epoch) { active = false; player = null; ring?.classList.remove('live'); ring?.querySelector('.emit-core')?.replaceChildren(svgIcon('play', 26)); } }
  };
  const repair = async frame => {
    if (!started || !transfer || destroyed || active || mode !== 'som' || repairRounds >= 3) return false;
    const missing = decodeRepair(frame, transfer);
    if (!missing?.length) return false;
    repairRounds++;
    return playSequence(missing);
  };

  const renderSom = () => {
    info = h('div', { class: 'meta' });
    const upd = () => {
      const segmented = usesFragments();
      const count = Math.ceil(packet.length / FRAGMENT_BYTES);
      const sec = segmented ? estimateSeconds(FRAGMENT_BYTES + 42, profile) * count : estimateSeconds(packet.length, profile);
      info.textContent = packet.length > MAX_TRANSFER_BYTES ? 'pacote muito grande · use QR ou texto' : segmented ? `${count} partes · até ${fmtDuration(sec)}` : fmtDuration(sec);
      info.classList.toggle('warn', packet.length > MAX_TRANSFER_BYTES);
    };
    upd();
    ring = h('button', { class: 'emit', title: 'Tocar' }, h('i', { class: 'emit-ring' }), h('i', { class: 'emit-core' }, svgIcon('play', 26)));
    ring.onclick = () => { if (active) stopAll(); else { repairRounds = 0; void playSequence(); } };
    return h('div', { class: 'tx-sound' },
      ring,
      pills(Object.keys(PROFILES).map((id) => ({ value: id, label: PROFILE_NAMES[id] })), profile, (v) => { stopAll(); profile = v; prefs.profile = v; savePrefs(); upd(); }),
      h('div', { class: 'row center' }, info,
        h('button', { class: 'icon-btn', title: 'Baixar áudio .wav (fita, rádio, arquivo)', onclick: () => { if (packet.length > MAX_FRAME_BYTES || estimateSeconds(packet.length, profile) > 120) { toast('Gravação longa demais; use QR ou texto', 'err'); return; } downloadBlob(packetToWav(packet, profile, { volume: 0.8, repeat: 2 }), `${filename}-${profile}.wav`); } }, svgIcon('download', 18))));
  };

  const renderLuz = () => {
    const canvas = h('canvas', { class: 'qr' });
    const counter = h('span', { class: 'meta' });
    const stage = h('div', { class: 'qr-stage' }, canvas);
    requestAnimationFrame(() => { if (destroyed || !canvas.isConnected || mode !== 'luz') return; qr = animateQR(canvas, packet, { fps: 5, onFrame: (i, n) => { counter.textContent = n > 1 ? `${i + 1} / ${n}` : ''; } }); });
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
  // Som primeiro; QR e texto continuam disponíveis.
  const picker = modes([{ value: 'som', label: 'Som', icon: 'sound' }, { value: 'luz', label: 'QR', icon: 'light' }, { value: 'texto', label: 'Texto', icon: 'text' }], mode,
    (v) => { mode = v; render(); });
  const el = h('div', { class: 'tx' }, body, picker);
  render();
  return { el, repair, isPlaying: () => active, startSound: () => playSequence(), destroy: () => { destroyed = true; stopAll(); } };
}

// ------------------------------------------------------------------ RECEPTOR

export function makeReceiver({ onPacket, onRepair, autoRepair = false, ignoreSound, onState, onProgress }) {
  let mode = 'mic';
  let profile = PROFILES[prefs.profile] ? prefs.profile : 'normal';
  const fragments = new FragmentReceiver();
  let destroyed = false, generation = 0, micButton = null, starting = null, repairTimer = null, repairPlayer = null, repairCount = 0, deliverQueue = Promise.resolve();
  let mic = null, cam = null, spectrum = null, fragmentProgress = null, lastPaint = 0, busyUntil = 0;
  const body = h('div', { class: 'rx-body' });
  const status = h('div', { class: 'status' });
  const bar = h('div', { class: 'line' }, h('i'));
  const setStatus = (msg, kind = '') => { const cls = `status ${kind}`; if (status.className !== cls) status.className = cls; if (status.textContent !== msg) status.textContent = msg; };
  const setProg = (p) => { const width = `${(p * 100).toFixed(1)}%`; if (bar.firstChild.style.width !== width) bar.firstChild.style.width = width; };
  const stopAll = () => { generation++; clearTimeout(repairTimer); repairPlayer?.stop(); repairPlayer = null; mic?.stop(); mic = null; starting = null; cam?.stop(); cam = null; spectrum?.destroy(); spectrum = null; };
  const scheduleRepair = (key, delay) => {
    clearTimeout(repairTimer);
    if (!autoRepair || !mic?.running || repairCount >= 3) return;
    const token = generation;
    repairTimer = setTimeout(async () => {
      if (destroyed || token !== generation || !mic?.running || repairCount >= 3) return;
      const request = fragments.repair(key);
      if (!request) return;
      repairCount++;
      try {
        onState?.('repairing'); setStatus('recuperando partes faltantes…', 'live');
        const player = await playPacket(request, profile, { volume: 0.8 });
        if (destroyed || token !== generation) { player.stop(); return; }
        repairPlayer = player; await player.done; if (repairPlayer === player) repairPlayer = null;
        if (token === generation) scheduleRepair(key, 45000);
      } catch (e) { if (token === generation) setStatus('toque no outro aparelho para reenviar', 'warn'); }
    }, delay);
  };
  const deliver = (bytes, origin, receivedProfile) => {
    if (origin === 'som' && (ignoreSound?.() || repairPlayer)) return;
    const token = generation;
    deliverQueue = deliverQueue.then(async () => {
      if (destroyed || token !== generation) return;
      if (isRepairFrame(bytes)) { await onRepair?.(bytes, origin); return; }
      if (isFragmentFrame(bytes)) {
        const r = await fragments.push(bytes);
        if (destroyed || token !== generation) return;
        fragmentProgress = r.received / r.count;
        onProgress?.(fragmentProgress); setProg(fragmentProgress); setStatus(`${r.received} de ${r.count} partes`, 'live');
        if (!r.packet) { if (origin === 'som') scheduleRepair(r.key, r.last ? 1200 : 45000); return; }
        clearTimeout(repairTimer); repairCount = 0; fragmentProgress = null;
        bytes = r.packet; setStatus('pacote completo · verificando', 'ok');
      }
      await onPacket(bytes, origin, receivedProfile);
    }).catch(e => { if (!destroyed && token === generation) { setStatus(e.message.toLowerCase(), 'err'); toast(e.message, 'err'); } });
  };

  const renderMic = () => {
    const canvas = h('canvas', { class: 'spectrum' });
    const btn = h('button', { class: 'listen', title: 'Ouvir' }, svgIcon('mic', 24));
    micButton = btn;
    const start = async () => {
      if (destroyed || mode !== 'mic') return false;
      if (mic?.running) return true;
      if (starting) return starting;
      const token = generation;
      starting = (async () => { try {
        onState?.('permission');setStatus('solicitando acesso ao microfone…','live');
        const receiver = new MicReceiver({
          onFrame: (mag, rms, frac, best) => {if(!spectrum&&canvas.clientWidth>0&&canvas.clientHeight>0){spectrum=new Spectrum(canvas);spectrum.sr=receiver.sampleRate||48000;}spectrum?.feed(mag,rms,frac,best);},
          onStatus: (s) => {
            if (ignoreSound?.() || repairPlayer) return;
            if (s.state === 'sync' || s.state === 'data') { busyUntil = Date.now() + 2000; onState?.('receiving'); }
            if (fragmentProgress !== null) return;
            if (s.state === 'sync') setStatus('sincronizado', 'live');
            if (s.state === 'data' && performance.now() - lastPaint >= 200) { lastPaint = performance.now(); onProgress?.(s.progress); setProg(s.progress); setStatus(`${s.bytes} B · ${(s.progress * 100).toFixed(0)}%`, 'live'); }
          },
          onError: (msg) => { if (ignoreSound?.() || repairPlayer) return; if (fragmentProgress === null) setProg(0); setStatus(fragmentProgress === null ? msg.toLowerCase() : 'parte perdida · recuperando', 'warn'); },
          onPacket: (bytes, detectedProfile) => { if (token !== generation || ignoreSound?.() || repairPlayer) return; deliver(bytes, 'som', detectedProfile || profile); },
        });
        mic = receiver;
        receiver.setSensitivity(0.0004);
        const sr = await receiver.start(profile);
        if (destroyed || token !== generation) { receiver.stop(); return false; }
        receiver.sampleRate=sr;
        if(canvas.clientWidth>0 && canvas.clientHeight>0){if(!spectrum)spectrum = new Spectrum(canvas); spectrum.sr = sr;}
        btn.classList.add('live');
        setStatus(`ouvindo · ${(sr / 1000).toFixed(1)} kHz`, 'live'); onState?.('listening'); return true;
      } catch (e) { if (token === generation) { mic?.stop(); mic = null; onState?.('blocked',e.message); setStatus(`microfone indisponível · ${e.message}`, 'err'); } return false; }
      finally { if (token === generation) starting = null; } })();
      return starting;
    };
    btn.startListening = start;
    btn.onclick = () => { if (mic || starting) { stopAll(); btn.classList.remove('live'); setStatus(''); setProg(0); } else void start(); };
    return h('div', { class: 'rx-mic' },
      h('div', { class: 'spectrum-wrap' }, canvas, btn),
      pills(Object.keys(PROFILES).map((id) => ({ value: id, label: PROFILE_NAMES[id] })), profile, (v) => {
        if (mic || starting) { stopAll(); btn.classList.remove('live'); }
        profile = v; prefs.profile = v; savePrefs();
        setStatus(`perfil ${PROFILE_NAMES[v]} · use o mesmo perfil nos dois aparelhos e toque no microfone`, '');
      }),
      h('small', { class: 'whisper' }, 'os dois aparelhos precisam usar o mesmo perfil de áudio'));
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
    stopAll(); setStatus(''); setProg(fragmentProgress ?? 0);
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
  return { el, startListening: (requestedProfile) => { if (mode === 'mic' && PROFILES[requestedProfile] && requestedProfile !== profile) { profile = requestedProfile; render(); } return micButton?.startListening?.() ?? Promise.resolve(false); }, isListening: () => !!mic?.running, isBusy: () => Date.now() < busyUntil || fragmentProgress !== null || !!repairPlayer, destroy: () => { destroyed = true; stopAll(); } };
}
