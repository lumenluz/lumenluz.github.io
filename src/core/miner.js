// LUMEN — mineração justa (Proof-of-Work SHA-256) em Web Workers.
//
// Cada nota minerada é travada num endereço NOVO da carteira (chave de uso único).
// Gênese (33 B): minerador(20) | tempo u32 | bits u8 | nonce(8)
// Válida se SHA-256(gênese) tiver >= `bits` zeros à esquerda. Valor = 2^(bits-16) LMN.
//
// O código do worker é uma função serializada num Blob: funciona servido por HTTP ou
// dentro do HTML único offline, sem arquivo separado.

import { concatBytes, u32be } from './bytes.js';

function workerMain() {
  let running = false;
  const lzb = (u8) => {
    let n = 0;
    for (let i = 0; i < u8.length; i++) {
      if (u8[i] === 0) { n += 8; continue; }
      return n + Math.clz32(u8[i]) - 24;
    }
    return n;
  };
  self.onmessage = async (e) => {
    const m = e.data;
    if (m.cmd === 'stop') { running = false; return; }
    if (m.cmd !== 'start') return;
    running = true;
    const base = new Uint8Array(m.genesis);
    const bits = m.bits;
    const hi = m.hi >>> 0;
    let lo = 0;
    const BATCH = 512;
    let count = 0;
    let last = performance.now();
    base[25] = (hi >>> 24) & 255; base[26] = (hi >>> 16) & 255; base[27] = (hi >>> 8) & 255; base[28] = hi & 255;
    while (running) {
      const bufs = new Array(BATCH);
      const proms = new Array(BATCH);
      for (let i = 0; i < BATCH; i++) {
        const b = base.slice();
        const n = (lo + i) >>> 0;
        b[29] = (n >>> 24) & 255; b[30] = (n >>> 16) & 255; b[31] = (n >>> 8) & 255; b[32] = n & 255;
        bufs[i] = b;
        proms[i] = crypto.subtle.digest('SHA-256', b);
      }
      const res = await Promise.all(proms);
      for (let i = 0; i < BATCH; i++) {
        if (lzb(new Uint8Array(res[i])) >= bits) {
          running = false;
          self.postMessage({ type: 'found', genesis: bufs[i] });
          break;
        }
      }
      lo = (lo + BATCH) >>> 0;
      count += BATCH;
      const now = performance.now();
      if (now - last > 250) {
        const sample = Array.from(new Uint8Array(res[BATCH - 1]).slice(0, 12), (x) => x.toString(16).padStart(2, '0')).join('');
        self.postMessage({ type: 'rate', hashes: count, ms: now - last, sample });
        count = 0; last = now;
      }
      if (lo === 0) { running = false; self.postMessage({ type: 'exhausted' }); }
    }
  };
}

const WORKER_URL = (() => {
  try { return URL.createObjectURL(new Blob([`(${workerMain.toString()})()`], { type: 'application/javascript' })); } catch { return null; }
})();

/** Gerenciador de mineração com N workers em paralelo. */
export class Miner {
  constructor(wallet, handlers = {}) {
    this.wallet = wallet;
    this.h = handlers;
    this.workers = [];
    this.running = false;
    this.rates = new Map();
  }

  get hashrate() { let s = 0; for (const v of this.rates.values()) s += v; return s; }

  async start({ bits, threads = 2, continuous = true }) {
    if (this.running) return;
    this.running = true;
    this.bits = bits; this.threads = threads; this.continuous = continuous;
    await this._round();
  }

  async _round() {
    if (!this.running) return;
    this.h.onStatus?.('Gerando endereço de uso único para a nova nota…');
    const addr = await this.wallet.newAddress('minerar');
    const genesis = concatBytes(addr, u32be(Math.floor(Date.now() / 1000)), Uint8Array.of(this.bits), new Uint8Array(8));
    this._killWorkers();
    this.h.onStatus?.(`Minerando com ${this.threads} worker(s)…`);
    const roundId = Symbol('round');
    this.roundId = roundId;
    for (let t = 0; t < this.threads; t++) {
      const w = new Worker(WORKER_URL);
      w.onmessage = async (e) => {
        if (this.roundId !== roundId) return;
        const m = e.data;
        if (m.type === 'rate') { this.rates.set(t, (m.hashes / m.ms) * 1000); this.h.onRate?.(this.hashrate, m.sample); }
        if (m.type === 'found') {
          this.roundId = null;
          this._killWorkers();
          const result = await this.wallet.addMined(new Uint8Array(m.genesis));
          this.h.onFound?.(result);
          if (this.running && this.continuous) this._round(); else this.stop();
        }
        if (m.type === 'exhausted' && this.roundId === roundId) { this.roundId = null; this._round(); }
      };
      const hi = (crypto.getRandomValues(new Uint32Array(1))[0] & 0xffffff00) | t;
      w.postMessage({ cmd: 'start', genesis, bits: this.bits, hi });
      this.workers.push(w);
    }
  }

  _killWorkers() {
    for (const w of this.workers) w.terminate();
    this.workers = [];
    this.rates.clear();
  }

  stop() {
    this.running = false;
    this.roundId = null;
    this._killWorkers();
    this.h.onRate?.(0);
    this.h.onStop?.();
  }
}
