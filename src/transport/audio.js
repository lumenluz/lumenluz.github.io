// LUMEN — ponte entre o modem (puro) e a Web Audio API do navegador.
import { modulate, AutoDemodulator, Demodulator } from './modem.js';

let sharedCtx = null;
function audioContext() {
  if (!sharedCtx || sharedCtx.state === 'closed') sharedCtx = new (window.AudioContext || window.webkitAudioContext)();
  return sharedCtx;
}

// Call during the original click before any crypto or permission await.
export function unlockSound() {
  try { const ctx = audioContext(); return ctx.state === 'suspended' ? ctx.resume().then(()=>true,()=>false) : Promise.resolve(true); }
  catch { return Promise.resolve(false); }
}

/** Toca um pacote no alto-falante. Retorna { done: Promise, stop(), seconds }. */
export async function playPacket(bytes, profileId, { volume = 0.7, repeat = 1, onProgress } = {}) {
  const ctx = audioContext();
  if (ctx.state === 'suspended') await ctx.resume();
  const samples = modulate(bytes, profileId, ctx.sampleRate, { volume, repeat });
  const buffer = ctx.createBuffer(1, samples.length, ctx.sampleRate);
  buffer.copyToChannel(samples, 0);
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  src.connect(ctx.destination);
  const seconds = samples.length / ctx.sampleRate;
  const t0 = ctx.currentTime;
  let raf = 0;
  const tick = () => { onProgress?.(Math.min(1, (ctx.currentTime - t0) / seconds)); raf = requestAnimationFrame(tick); };
  const done = new Promise((resolve) => { src.onended = () => { cancelAnimationFrame(raf); onProgress?.(1); resolve(); }; });
  src.start();
  tick();
  return { done, seconds, stop: () => { try { src.stop(); } catch { /* já parou */ } } };
}

/** Gera um WAV PCM 16-bit mono — para gravar em fita, mandar por rádio ou arquivar. */
export function packetToWav(bytes, profileId, { volume = 0.7, repeat = 2, sampleRate = 44100 } = {}) {
  const samples = modulate(bytes, profileId, sampleRate, { volume, repeat });
  const data = new DataView(new ArrayBuffer(44 + samples.length * 2));
  const str = (o, s) => { for (let i = 0; i < s.length; i++) data.setUint8(o + i, s.charCodeAt(i)); };
  str(0, 'RIFF'); data.setUint32(4, 36 + samples.length * 2, true); str(8, 'WAVE');
  str(12, 'fmt '); data.setUint32(16, 16, true); data.setUint16(20, 1, true); data.setUint16(22, 1, true);
  data.setUint32(24, sampleRate, true); data.setUint32(28, sampleRate * 2, true); data.setUint16(32, 2, true); data.setUint16(34, 16, true);
  str(36, 'data'); data.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) data.setInt16(44 + i * 2, Math.max(-1, Math.min(1, samples[i])) * 0x7fff, true);
  return new Blob([data.buffer], { type: 'audio/wav' });
}

/** Decodifica um arquivo de áudio gravado (WAV/MP3/OGG...) procurando pacotes LUMEN. */
export async function decodeAudioFile(file, handlers) {
  const ctx = audioContext();
  const audio = await ctx.decodeAudioData(await file.arrayBuffer());
  const ch = audio.getChannelData(0);
  const demod = new AutoDemodulator(audio.sampleRate, handlers);
  demod.setSensitivity(0.0005);
  for (let i = 0; i < ch.length; i += 4096) {
    demod.push(ch.subarray(i, i + 4096));
    if (i % (4096 * 64) === 0) await new Promise((r) => setTimeout(r)); // não trava a interface
  }
  demod.push(new Float32Array(Math.round(audio.sampleRate * 0.5))); // silêncio final
  return audio.duration;
}

// AudioWorklet carregado a partir de um Blob — funciona até num HTML único offline.
const WORKLET_SRC = `
class LumenTap extends AudioWorkletProcessor {
  constructor() { super(); this.buf = new Float32Array(1024); this.pos = 0; }
  process(inputs) {
    const ch = inputs[0] && inputs[0][0];
    if (ch) for (let i = 0; i < ch.length; i++) {
      this.buf[this.pos++] = ch[i];
      if (this.pos === this.buf.length) { this.port.postMessage(this.buf, [this.buf.buffer]); this.buf = new Float32Array(1024); this.pos = 0; }
    }
    return true;
  }
}
registerProcessor('lumen-tap', LumenTap);
`;

/**
 * Escuta o microfone e entrega pacotes decodificados.
 * Desliga cancelamento de eco, supressão de ruído e ganho automático — eles destroem os tons.
 */
const workletModules = new WeakMap();
async function prepareWorklet(ctx) {
  let pending = workletModules.get(ctx);
  if (!pending) {
    const url = URL.createObjectURL(new Blob([WORKLET_SRC], { type: 'application/javascript' }));
    pending = ctx.audioWorklet.addModule(url).finally(() => URL.revokeObjectURL(url));
    workletModules.set(ctx, pending);
    pending.catch(() => { if (workletModules.get(ctx) === pending) workletModules.delete(ctx); });
  }
  return pending;
}
export class MicReceiver {
  constructor(handlers) { this.h = handlers; this.running = false; this.generation = 0; }

  async start(profileId = 'auto') {
    this.stop();
    const token = this.generation;
    const ctx = audioContext();
    // Request both inside the user gesture; do not leave a microphone alive after cancellation.
    const woke = ctx.state === 'suspended' ? ctx.resume() : Promise.resolve();
    // Attach a rejection handler before the permission prompt can delay our await.
    woke.catch(() => {});
    let stream;
    const check = () => { if (token !== this.generation) throw new Error('Escuta cancelada'); };
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1 },
      });
      check(); this.stream = stream;
      await woke; check();
      if (ctx.state === 'suspended') await ctx.resume();
      check();
      this.source = ctx.createMediaStreamSource(stream);
      this.demod = profileId === 'auto' ? new AutoDemodulator(ctx.sampleRate, this.h) : new Demodulator(ctx.sampleRate, profileId, this.h);
      if (this.sensitivity) this.demod.setSensitivity(this.sensitivity);
      const feed = samples => { if (this.running && token === this.generation) this.demod.push(samples); };
      try {
        if (!ctx.audioWorklet) throw new Error('sem AudioWorklet');
        await prepareWorklet(ctx); check();
        this.node = new AudioWorkletNode(ctx, 'lumen-tap');
        this.node.port.onmessage = e => feed(e.data);
      } catch {
        check();
        this.node = ctx.createScriptProcessor(2048, 1, 1);
        this.node.onaudioprocess = e => feed(e.inputBuffer.getChannelData(0).slice(0));
      }
      check();
      this.source.connect(this.node);
      this.mute = ctx.createGain(); this.mute.gain.value = 0;
      this.node.connect(this.mute); this.mute.connect(ctx.destination);
      this.running = true;
      return ctx.sampleRate;
    } catch (e) {
      if (token === this.generation) this.stop();
      else stream?.getTracks().forEach(t => t.stop());
      throw e;
    }
  }

  setSensitivity(v) { this.sensitivity = v; this.demod?.setSensitivity(v); }

  stop() {
    this.generation++;
    this.running = false;
    if (this.node?.port) this.node.port.onmessage = null;
    if (this.node && 'onaudioprocess' in this.node) this.node.onaudioprocess = null;
    for (const n of [this.source, this.node, this.mute]) { try { n?.disconnect(); } catch { /* ok */ } }
    this.stream?.getTracks().forEach(t => t.stop());
    this.stream = this.source = this.node = this.mute = this.demod = null;
  }
}
