// LUMEN — mineração de blocos da Cadeia de Luz em Web Workers.
//
// Cada worker testa nonces no cabeçalho (81 bytes; nonce = últimos 8 bytes) até achar
// SHA-256(cabeçalho) ≤ alvo. O código do worker é serializado num Blob: funciona servido
// por HTTP ou dentro do HTML único offline.
// Quando chega um bloco novo de outra pessoa (sincronização), a rodada recomeça em cima dele.

import { toHex } from './bytes.js';
import { encodeBlock, targetBytes } from './block.js';

function workerMain() {
  let running = false;
  const le = (a, b) => { for (let i = 0; i < 32; i++) { if (a[i] !== b[i]) return a[i] < b[i]; } return true; };
  self.onmessage = async (e) => {
    const m = e.data;
    if (m.cmd === 'stop') { running = false; return; }
    if (m.cmd !== 'start') return;
    running = true;
    const base = new Uint8Array(m.header);
    const target = new Uint8Array(m.target);
    const hi = m.hi >>> 0;
    base[73] = hi >>> 24; base[74] = (hi >>> 16) & 255; base[75] = (hi >>> 8) & 255; base[76] = hi & 255;
    let lo = 0, count = 0, last = performance.now();
    const BATCH = m.eco ? 64 : 512;
    while (running) {
      const bufs = new Array(BATCH), proms = new Array(BATCH);
      for (let i = 0; i < BATCH; i++) {
        const b = base.slice();
        const n = (lo + i) >>> 0;
        b[77] = n >>> 24; b[78] = (n >>> 16) & 255; b[79] = (n >>> 8) & 255; b[80] = n & 255;
        bufs[i] = b; proms[i] = crypto.subtle.digest('SHA-256', b);
      }
      const res = await Promise.all(proms);
      for (let i = 0; i < BATCH; i++) {
        if (le(new Uint8Array(res[i]), target)) { running = false; self.postMessage({ type: 'found', header: bufs[i] }); break; }
      }
      lo = (lo + BATCH) >>> 0; count += BATCH;
      const now = performance.now();
      if (now - last > 250) {
        const sample = Array.from(new Uint8Array(res[BATCH - 1]).slice(0, 12), (x) => x.toString(16).padStart(2, '0')).join('');
        self.postMessage({ type: 'rate', hashes: count, ms: now - last, sample });
        count = 0; last = now;
      }
      if (lo === 0) { running = false; self.postMessage({ type: 'exhausted' }); }
      if (m.eco && running) await new Promise(resolve => setTimeout(resolve, 25));
    }
  };
}

const WORKER_URL = (() => {
  try { return URL.createObjectURL(new Blob([`(${workerMain.toString()})()`], { type: 'application/javascript' })); } catch { return null; }
})();

export class Miner {
  constructor(chain, wallet, handlers = {}) {
    this.chain = chain; this.wallet = wallet; this.h = handlers;
    this.workers = []; this.running = false; this.rates = new Map();
    // Recomeça o bloco quando a ponta muda OU quando chega um pagamento novo (entra já neste bloco).
    chain.onChange((ev) => { if (this.running && this.template && (ev.type === 'tx' ? this.chain.mempool.has(ev.txidHex) : (ev.type === 'block' || ev.type === 'sync') && this.chain.tipHex !== this.templateTip)) this._round(); });
  }

  get hashrate() { let s = 0; for (const v of this.rates.values()) s += v; return s; }

  async start({ threads = 2 } = {}) {
    if (this.running) return;
    this.running = true; this.threads = threads;
    await this._round();
    if (!this.running) return;
    clearInterval(this.refresh);
    this.refresh = setInterval(() => { if (this.running) this._round(); }, 30_000); // atualiza tempo e mempool
  }

  async _round() {
    const id = Symbol('round');
    this.roundId = id;
    this._kill();
    if (!this.running) return;
    let tpl;
    try {
      if (!this.addr) {
        this.addrPromise ||= this.wallet.minerAddress().finally(() => { this.addrPromise = null; });
        const addr = await this.addrPromise;
        if (!this.running || this.roundId !== id) return;
        this.addr = addr;
      }
      tpl = await this.chain.template(this.addr, 'LUMEN · minerado na luz');
      if (!this.running || this.roundId !== id) return;
      if (toHex(tpl.header.prev) !== this.chain.tipHex) return this._round();
    } catch (e) {
      if (this.roundId === id) { this.stop(); this.h.onError?.(e); }
      return;
    }
    this.template = tpl; this.templateTip = toHex(tpl.header.prev);
    this.h.onTemplate?.(tpl);
    for (let t = 0; t < this.threads; t++) {
      const w = new Worker(WORKER_URL);
      w.onmessage = async (e) => {
        if (this.roundId !== id) return;
        const m = e.data;
        if (m.type === 'rate') { this.rates.set(t, (m.hashes / m.ms) * 1000); this.h.onRate?.(this.hashrate, m.sample); }
        if (m.type === 'found') {
          this.roundId = null; this._kill();
          const header = new Uint8Array(m.header);
          const bytes = encodeBlock(decodeHeaderLite(header, tpl.header), tpl.txs);
          const r = await this.chain.addBlock(bytes);
          if (r.status === 'aceito') this.addr = null; // próxima recompensa vai para outra chave
          this.h.onFound?.(r, tpl);
          if (this.running) this._round();
        }
        if (m.type === 'exhausted') this._round();
      };
      const hi = (crypto.getRandomValues(new Uint32Array(1))[0] & 0xffffff00) | t;
      w.postMessage({ cmd: 'start', header: tpl.headerBytes, target: targetBytes(tpl.target), hi, eco: !!this.auto });
      this.workers.push(w);
    }
  }

  _kill() { for (const w of this.workers) w.terminate(); this.workers = []; this.rates.clear(); }

  stop() {
    this.running = false; this.roundId = null;
    clearInterval(this.refresh);
    this._kill();
    this.h.onRate?.(0); this.h.onStop?.();
  }
}

/** Reaproveita o cabeçalho do molde trocando só o nonce achado pelo worker. */
function decodeHeaderLite(headerBytes, tplHeader) {
  return { ...tplHeader, nonce: headerBytes.slice(73, 81) };
}
