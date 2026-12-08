// LUMEN — mineração de blocos da Cadeia de Luz em Web Workers.
//
// Cada worker testa nonces no cabeçalho (81 bytes; nonce = últimos 8 bytes) até achar
// SHA-256(cabeçalho) ≤ alvo. O código do worker é serializado num Blob: funciona servido
// por HTTP ou dentro do HTML único offline.
// Quando chega um bloco novo de outra pessoa (sincronização), a rodada recomeça em cima dele.

import { encodeBlock, targetBytes } from './block.js';

const REWARD_ADDRESS_RESERVE = 4;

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
    const BATCH = 256;
    while (running) {
      const started = performance.now();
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
      // Ocupa no máximo cerca de metade do tempo em lotes de hash, mesmo em CPU rápida.
      if (running) await new Promise(resolve => setTimeout(resolve, Math.max(4, now - started)));
    }
  };
}

const WORKER_URL = (() => {
  try { return URL.createObjectURL(new Blob([`(${workerMain.toString()})()`], { type: 'application/javascript' })); } catch { return null; }
})();

export class Miner {
  constructor(chain, wallet, handlers = {}) {
    this.chain = chain; this.wallet = wallet; this.h = handlers;
    this.workers = []; this.running = false; this.rates = new Map();this.epoch=0;this.roundEpoch=0;this.submitting=false;
    this.starting = false; this.waitingForWallet = false; this.error = '';
    // Recomeça o bloco quando a ponta muda OU quando chega um pagamento novo (entra já neste bloco).
    chain.onChange((ev) => { if (this.running && !this.submitting && this.template && (ev.type === 'tx' ? this.chain.mempool.has(ev.txidHex) : (ev.type === 'block' || ev.type === 'sync') && this.chain.tipHex !== this.templateTip)) this._round(); });
  }

  get hashrate() { let s = 0; for (const v of this.rates.values()) s += v; return s; }

  async start({ threads = 1, prepare } = {}) {
    if (this.running) return;
    if (this.walletState !== this.wallet.state) this.addr = null;
    this.walletState = this.wallet.state;
    this.running = true;
    this.starting = true;
    this.error = '';
    this.threads = threads;
    const generation = ++this.epoch;
    const active = () => this.running && generation === this.epoch;
    this.h.onState?.();
    try { if (prepare) await prepare(active); }
    catch (error) { if (active()) this._fail(error); return; }
    if (!active()) return;
    this.starting = false;
    await this._round();
    if (!active()) return;
    this.refresh = setInterval(() => { if (this.running) this._round(); }, 30_000); // atualiza tempo e mempool
  }

  resumeWithWallet() {
    if (this.waitingForWallet && this.running) void this._round();
  }

  _fail(error) {
    this.error = error.message || 'Mineração indisponível';
    this.stop();
  }

  async _round() {
    if (!this.running || this.starting || this.submitting || (this.waitingForWallet && this.wallet.locked)) return;
    if (this.walletState !== this.wallet.state) { this.stop(); return; }
    this.roundId = null;
    this._kill();
    const token = ++this.roundEpoch;
    const generation = this.epoch;
    const current = () => this.running && token === this.roundEpoch && generation === this.epoch;
    let tpl;
    try {
      const addr = this.addr || await this.wallet.minerAddress();
      if (!current()) return;
      this.addr = addr;
      this.waitingForWallet = false;
      tpl = await this.chain.template(addr, 'LUMEN · minerado na luz');
    } catch (error) {
      if (!current()) return;
      if (!this.addr && this.wallet.locked && !this.wallet.state.minerPool?.length) {
        this.waitingForWallet = true;
        this.h.onState?.();
      } else this._fail(error);
      return;
    }
    if (!current()) return;
    this.template = tpl; this.templateTip = this.chain.tipHex;
    this.h.onTemplate?.(tpl);
    const id = Symbol('round');
    this.roundId = id;
    for (let t = 0; t < this.threads; t++) {
      let w;
      try { w = new Worker(WORKER_URL); }
      catch (error) { this._fail(error); return; }
      this.workers.push(w);
      w.onerror = event => { if (this.roundId === id) this._fail(new Error(event.message || 'Mineração indisponível')); };
      w.onmessage = async (e) => {
        if (this.roundId !== id) return;
        const m = e.data;
        if (m.type === 'rate') { this.rates.set(t, (m.hashes / m.ms) * 1000); this.h.onRate?.(this.hashrate, m.sample); }
        if (m.type === 'found') {
          this.roundId = null; this._kill();
          const header = new Uint8Array(m.header);
          const bytes = encodeBlock(decodeHeaderLite(header, tpl.header), tpl.txs);
          // Retire this address before chain listeners can start another template.
          this.addr=null;this.submitting=true;
          let r;try{r=await this.chain.addBlock(bytes);}finally{this.submitting=false;}
          this.h.onFound?.(r,tpl);
          if(this.running)void this._round();
        }
        if (m.type === 'exhausted') this._round();
      };
      const hi = (crypto.getRandomValues(new Uint32Array(1))[0] & 0xffffff00) | t;
      w.postMessage({ cmd: 'start', header: tpl.headerBytes, target: targetBytes(tpl.target), hi });
    }
    if (this.wallet.ready && !this.reserveRequest && (this.wallet.state.minerPool?.length ?? 0) < REWARD_ADDRESS_RESERVE) {
      // Workers only receive a public block template. Reserve public destinations while the vault is open.
      this.reserveRequest = this.wallet.prepareMinerAddresses(REWARD_ADDRESS_RESERVE, () => this.running && generation === this.epoch)
        .catch(() => {}).finally(() => { this.reserveRequest = null; });
    }
  }

  _kill() { for (const w of this.workers) w.terminate(); this.workers = []; this.rates.clear(); }

  stop() {
    this.running = false; this.roundId = null;this.epoch++;this.roundEpoch++;
    this.starting = false; this.waitingForWallet = false;
    clearInterval(this.refresh);
    this._kill();
    this.h.onRate?.(0); this.h.onStop?.();
  }
}

/** Reaproveita o cabeçalho do molde trocando só o nonce achado pelo worker. */
function decodeHeaderLite(headerBytes, tplHeader) {
  return { ...tplHeader, nonce: headerBytes.slice(73, 81) };
}
