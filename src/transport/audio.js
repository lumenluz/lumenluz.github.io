// LUMEN — ponte entre o modem (puro) e a Web Audio API do navegador.
import { modulate, AutoDemodulator, Demodulator } from './modem.js';

let sharedCtx = null;
function audioContext() {
  if (!sharedCtx || sharedCtx.state === 'closed') sharedCtx = new (window.AudioContext || window.webkitAudioContext)();
  return sharedCtx;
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
  process(inputs) {
    const ch = inputs[0] && inputs[0][0];
    if (ch) this.port.postMessage(ch.slice(0));
    return true;
  }
}
registerProcessor('lumen-tap', LumenTap);
`;

/**
 * Escuta o microfone e entrega pacotes decodificados.
 * Desliga cancelamento de eco, supressão de ruído e ganho automático — eles destroem os tons.
 */
export class MicReceiver {
  constructor(handlers) { this.h = handlers; this.running = false; }

  async start(profileId = 'auto') {
    // iPhone/Safari: o áudio só liga dentro do toque da pessoa. Acordar o contexto ANTES de
    // pedir o microfone (o pedido de permissão quebra o "dentro do toque").
    const ctx = audioContext();
    const woke = ctx.state === 'suspended' ? ctx.resume() : null;
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1 },
    });
    await woke;
    if (ctx.state === 'suspended') await ctx.resume();
    this.stream = stream;
    this.source = ctx.createMediaStreamSource(stream);
    this.demod = profileId === 'auto' ? new AutoDemodulator(ctx.sampleRate, this.h) : new Demodulator(ctx.sampleRate, profileId, this.h);
    if (this.sensitivity) this.demod.setSensitivity(this.sensitivity);
    const feed = (samples) => { if (this.running) this.demod.push(samples); };
    try {
      if (!ctx.audioWorklet) throw new Error('sem AudioWorklet');
      if (!MicReceiver.workletUrl) {
        MicReceiver.workletUrl = URL.createObjectURL(new Blob([WORKLET_SRC], { type: 'application/javascript' }));
        await ctx.audioWorklet.addModule(MicReceiver.workletUrl);
      }
      this.node = new AudioWorkletNode(ctx, 'lumen-tap');
      this.node.port.onmessage = (e) => feed(e.data);
      this.source.connect(this.node);
      // Safari só processa nós ligados à saída: liga num ganho zero (não toca nada).
      this.mute = ctx.createGain(); this.mute.gain.value = 0;
      this.node.connect(this.mute); this.mute.connect(ctx.destination);
    } catch {
      // Fallback para navegadores antigos.
      this.node = ctx.createScriptProcessor(2048, 1, 1);
      this.node.onaudioprocess = (e) => feed(e.inputBuffer.getChannelData(0).slice(0));
      this.source.connect(this.node);
      this.node.connect(ctx.destination);
    }
    this.running = true;
    return ctx.sampleRate;
  }

  setSensitivity(v) { this.sensitivity = v; this.demod?.setSensitivity(v); }

  stop() {
    this.running = false;
    try { this.source?.disconnect(); this.node?.disconnect(); this.mute?.disconnect(); } catch { /* ok */ }
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
  }
}
