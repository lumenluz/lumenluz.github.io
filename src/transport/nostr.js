// LUMEN — sincronização OPCIONAL pela internet, usando relays públicos do protocolo Nostr (NIP-01).
//
// Por que Nostr? São servidores públicos, gratuitos e independentes que só guardam e repassam
// mensagens assinadas. O LUMEN não tem servidor próprio e não confia nos relays: todo bloco e toda
// transação que chega por eles passa pela MESMA validação completa do que chega por som ou luz.
// Se um relay mentir, omitir ou sumir, o pior que acontece é a sincronização atrasar.
//
// Eventos (tipo "regular", guardados pelos relays):
//   kind 4747 = bloco      tags: ["t","lumen-<rede>"], ["x", hash do bloco], ["h", altura]
//   kind 4748 = transação  tags: ["t","lumen-<rede>"], ["x", txid]
//   content  = base64 dos bytes
// A assinatura Schnorr (secp256k1, BIP-340) é exigida pelo Nostr só para o transporte. Ela usa uma
// chave aleatória deste aparelho, sem ligação com a sua carteira. As moedas continuam protegidas só
// pelas assinaturas W-OTS+ pós-quânticas.

import { toHex, fromHex, toBase64, fromBase64, textEncoder, randomBytes, bytesEqual } from '../core/bytes.js';
import { sha256 } from '../core/hash.js';
import { decodeTx, txidOf } from '../core/tx.js';
import { freshTipMatches, INTERNET_EVIDENCE_MS } from './sync-evidence.js';

export const RELAYS = ['wss://relay.damus.io', 'wss://nos.lol', 'wss://relay.primal.net'];
export const KIND_BLOCK = 4747;
export const KIND_TX = 4748;

function schnorrLib() {
  const s = globalThis.nobleSchnorr?.schnorr;
  if (!s) throw new Error('Biblioteca Schnorr não carregada');
  return s;
}

/** Monta e assina um evento Nostr conforme o NIP-01. */
export async function makeEvent(sk, kind, tags, content, createdAt = Math.floor(Date.now() / 1000)) {
  const s = schnorrLib();
  const pubkey = toHex(s.getPublicKey(sk));
  const serial = JSON.stringify([0, pubkey, createdAt, kind, tags, content]);
  const id = await sha256(textEncoder.encode(serial));
  const sig = s.sign(id, sk, randomBytes(32));
  return { id: toHex(id), pubkey, created_at: createdAt, kind, tags, content, sig: toHex(sig) };
}

export class NostrSync {
  constructor(chain, { relays = RELAYS, WebSocketImpl = globalThis.WebSocket, store = null, onStatus = null, retainFor = null, backlog = 200, gapMs = 600, repairMs = 60_000, okTimeoutMs = 20_000 } = {}) {
    this.chain = chain;
    this.relays = relays;
    this.WS = WebSocketImpl;
    this.store = store; // { get(key), set(key, value) } — localStorage no app
    this.onStatus = onStatus;
    this.retainFor = retainFor;
    this.backlogSize = backlog;
    this.gapMs = gapMs;
    this.repairMs = repairMs;
    this.okTimeoutMs = okTimeoutMs;
    this.inflight = new Map();   // id do evento → item enviado, esperando o "OK" do relay
    this.tag = `lumen-${chain.net.id}`;
    this.conns = new Map();
    this.known = new Set();      // blocos/transações que já vieram ou já foram publicados
    this.requested = new Set();  // pais já pedidos
    this.queue = [];
    this.stats = { received: 0, accepted: 0, published: 0 };
    this.running = false;
    const saved = store?.get('lumen.nostr.sk');
    this.sk = saved ? fromHex(saved) : randomBytes(32);
    this.epoch = 0;
    if (!saved) store?.set('lumen.nostr.sk', toHex(this.sk));
    // Só conta como publicado o que algum relay confirmou com OK (v0.2.2).
    this.published = new Set();
    try {
      const ids = JSON.parse(store?.get(`lumen.nostr.ok.${chain.net.id}`) ?? 'null');
      if (Array.isArray(ids)) this.published = new Set(ids.filter(id => /^[a-f0-9]{64}$/.test(id)));
    } catch { /* recibos locais ilegíveis serão reconstruídos pelo relay */ }
    this._off = chain.onChange((ev) => this._onChain(ev));
  }

  // ------------------------------------------------------------ conexão

  start() {
    if (this.running) return;
    this.running = true;
    for (const url of this.relays) this._connect(url, 0);
    this.timer = setInterval(() => this._repair(), this.repairMs);
    // iPhone/celular: com a tela apagada ou o app em segundo plano o sistema mata a conexão
    // sem avisar. Ao voltar (ou ao recuperar a rede), reconecta e puxa o que perdeu.
    if (typeof document !== 'undefined' && typeof addEventListener === 'function') {
      this._wake = () => { if (document.visibilityState !== 'hidden') this.reconnect(); };
      document.addEventListener('visibilitychange', this._wake);
      addEventListener('online', this._wake);
      addEventListener('pageshow', this._wake);
    }
    this._status();
  }

  /** Fecha e reabre todas as conexões já (sem esperar o recuo exponencial). */
  reconnect() {
    if (!this.running) return;
    for (const c of [...this.conns.values()]) {
      this._disconnect(c);
      this._connect(c.url, 0);
    }
    this._status();
  }

  /**
   * Conserto periódico: reenvia o que nenhum relay confirmou, republica blocos recentes que
   * faltarem e volta a pedir pais de blocos órfãos (outro aparelho pode tê-los publicado depois).
   */
  _repair() {
    if (!this.running) return;
    const now = Date.now();
    for (const [evId, p] of this.inflight) {
      if (now - p.at > this.okTimeoutMs) { this.inflight.delete(evId); this._enqueue(p.q.id, p.q.kind, p.q.tags, p.q.bytes); }
    }
    this.publishBacklog();
    // Puxa de novo o recente (a assinatura ao vivo pode ter morrido sem aviso). Conexão que
    // não responde nada há 3 ciclos está morta: reabre.
    for (const c of [...this.conns.values()]) {
      if (c.state === 'conectado' && now - (c.lastMsg || 0) > this.repairMs * 3) { this.reconnect(); break; }
      this._send(c, ['REQ', 'lumen', { kinds: [KIND_BLOCK, KIND_TX], '#t': [this.tag], since: Math.floor(now / 1000) - 3 * 3600, limit: 300 }]);
    }
    for (const prevHex of this.chain.orphans.keys()) {
      this.requested.delete(prevHex);
      this._requestParentHex(prevHex);
    }
  }

  stop() {
    this.running = false;
    this.synced = false;
    this.epoch++;
    this.queue.unshift(...Array.from(this.inflight.values(), pending => pending.q));
    this.inflight.clear();
    clearInterval(this.timer);
    if (this._wake) {
      document.removeEventListener('visibilitychange', this._wake);
      removeEventListener('online', this._wake);
      removeEventListener('pageshow', this._wake);
      this._wake = null;
    }
    for (const c of this.conns.values()) this._disconnect(c);
    this.requested.clear();
    this._status();
  }

  _disconnect(c) {
    clearTimeout(c.retry);
    this.conns.delete(c.url);
    if (!c.ws) return;
    c.ws.onclose = null;
    try { c.ws.close(); } catch { /* ok */ }
  }

  _isCurrent(c) { return this.running && this.conns.get(c.url) === c; }

  destroy() { this.stop(); this._off?.(); }

  _connect(url, attempt) {
    if (!this.running) return;
    const c = { url, state: 'conectando', ws: null, attempt, subs: 0 };
    this.conns.set(url, c);
    let ws;
    try { ws = new this.WS(url); } catch { c.state = 'erro'; this._retry(c); return; }
    c.ws = ws;
    ws.onopen = () => {
      if (!this._isCurrent(c)) return;
      c.state = 'conectado'; c.attempt = 0; c.lastMsg = Date.now();
      this._send(c, ['REQ', 'lumen', { kinds: [KIND_BLOCK, KIND_TX], '#t': [this.tag], limit: 500 }]);
      this._status();
    };
    ws.onmessage = (m) => this._onMessage(c, m.data);
    ws.onerror = () => { if (this._isCurrent(c)) { c.state = 'erro'; this._status(); } };
    ws.onclose = () => {
      if (!this._isCurrent(c)) return;
      if (c.state !== 'erro') c.state = 'fechado';
      this._status(); this._retry(c);
    };
  }

  _retry(c) {
    if (!this._isCurrent(c)) return;
    const wait = Math.min(60_000, 3000 * 2 ** c.attempt);
    c.retry = setTimeout(() => { if (this._isCurrent(c)) this._connect(c.url, c.attempt + 1); }, wait);
  }

  _send(c, msg) {
    if (this._isCurrent(c) && c.ws && c.state === 'conectado') { try { c.ws.send(JSON.stringify(msg)); return true; } catch { /* ok */ } }
    return false;
  }

  _broadcast(msg) { let n = 0; for (const c of this.conns.values()) if (this._send(c, msg)) n++; return n; }

  get connected() { return [...this.conns.values()].filter((c) => c.state === 'conectado').length; }

  get verifiedTip() {
    if (!this.running) return null;
    for (const c of this.conns.values()) {
      if (c.state === 'conectado' && freshTipMatches(this.chain, c.tip)) return c.tip;
    }
    return null;
  }

  _status() {
    this.onStatus?.({
      running: this.running,
      connected: this.connected,
      relays: [...this.conns.values()].map((c) => ({ url: c.url, state: c.state })),
      ...this.stats,
    });
  }

  // ------------------------------------------------------------ receber

  async _onMessage(c, data) {
    if (!this._isCurrent(c) || c.state !== 'conectado') return;
    c.lastMsg = Date.now();
    let msg;
    try { msg = JSON.parse(data); } catch { return; }
    if (!Array.isArray(msg)) return;
    if (msg[0] === 'EOSE' && msg[1] === 'lumen') { this.synced = true; this.publishBacklog(); this._status(); return; }
    if (msg[0] === 'OK') { this._onOk(msg[1], msg[2], String(msg[3] || '')); return; }
    if (msg[0] !== 'EVENT' || !msg[2]) return;
    const ev = msg[2];
    if (ev.kind !== KIND_BLOCK && ev.kind !== KIND_TX) return;
    if (!Array.isArray(ev.tags) || !ev.tags.some((t) => t?.[0] === 't' && t[1] === this.tag)) return;
    const x = ev.tags.find((t) => t?.[0] === 'x')?.[1];
    if (!x) return;
    if (this.known.has(x) || (ev.kind === KIND_BLOCK && this.chain.entries.has(x))) {
      this.known.add(x);
      if (ev.kind === KIND_BLOCK && x === this.chain.tipHex) await this._verifyTip(c, ev);
      return;
    }
    let bytes;
    let remember = false;
    try {
      if (typeof ev.content !== 'string' || ev.content.length > Math.ceil(this.chain.net.maxBlockBytes / 3) * 4) return;
      bytes = fromBase64(ev.content);
      if (ev.kind === KIND_TX) {
        const { tx, off } = decodeTx(bytes);
        if (off !== bytes.length || tx.coinbase || toHex(await txidOf(tx)) !== x || !this._isCurrent(c)) return;
        remember = !!this.retainFor && tx.outputs.some(o => this.retainFor(toHex(o.addr)));
      }
    } catch { return; }
    if (this.known.has(x)) return;
    const existing = ev.kind === KIND_TX && this.chain.mempool.get(x);
    if (existing && !bytesEqual(existing.bytes, bytes)) return;
    this.known.add(x);
    this.stats.received++;
    if (ev.kind === KIND_BLOCK) {
      const r = await this.chain.addBlock(bytes);
      if (!this._isCurrent(c)) return;
      if (r.status === 'aceito') this.stats.accepted++;
      if (r.status === 'órfão') this._requestParent(bytes);
      if (r.hex === this.chain.tipHex && x === r.hex) await this._verifyTip(c, ev, bytes);
    } else {
      const r = await this.chain.addTx(bytes, { remember }).catch(() => null);
      if (!r || !['aceita', 'pendente', 'duplicada', 'confirmada'].includes(r.status)) this.known.delete(x);
      if (!this._isCurrent(c)) return;
      if (r?.status === 'aceita') this.stats.accepted++;
    }
    this._status();
  }

  async _verifyTip(c, event, bytes) {
    const now = Date.now();
    const signedAt = event.created_at * 1000;
    const expires = signedAt + INTERNET_EVIDENCE_MS;
    if (!Number.isSafeInteger(event.created_at) || signedAt > now + 30_000 || expires <= now) return;
    if (typeof event.content !== 'string' || event.content.length > Math.ceil(this.chain.net.maxBlockBytes / 3) * 4) return;
    if (!/^[a-f0-9]{64}$/.test(event.pubkey) || !/^[a-f0-9]{128}$/.test(event.sig)) return;
    const tip = this.chain.tip;
    if (event.tags.find(t => t?.[0] === 'x')?.[1] !== tip.hex || (c.tip?.hex === tip.hex && c.tip.expires >= expires)) return;
    try {
      const schnorr = schnorrLib();
      this.pubkey ??= toHex(schnorr.getPublicKey(this.sk));
      if (event.pubkey === this.pubkey) return;
      if (!bytesEqual(bytes ?? fromBase64(event.content), tip.bytes)) return;
      const serialized = JSON.stringify([0, event.pubkey, event.created_at, event.kind, event.tags, event.content]);
      const digest = await sha256(textEncoder.encode(serialized));
      if (!this._isCurrent(c) || c.state !== 'conectado' || this.chain.tipHex !== tip.hex) return;
      if (c.tip?.hex === tip.hex && c.tip.expires >= expires) return;
      if (event.id !== toHex(digest) || !schnorr.verify(fromHex(event.sig), digest, fromHex(event.pubkey))) return;
      c.tip = { hex: tip.hex, height: tip.height, expires };
      this._status();
    } catch { /* evento sem prova verificável */ }
  }

  /** Resposta do relay a uma publicação. Recusado (ex.: limite de taxa) → tenta de novo mais tarde. */
  _onOk(evId, accepted, message) {
    const p = this.inflight.get(evId);
    if (!p) return;
    this.inflight.delete(evId);
    if (accepted || message.startsWith('duplicate')) {
      if (!this.published.has(p.q.id)) { this.published.add(p.q.id); this.stats.published++; this._savePublished(); }
      this._status();
      return;
    }
    const wait = message.startsWith('rate-limited') ? 10_000 : 30_000;
    setTimeout(() => { if (this.running && !this.published.has(p.q.id)) this._enqueue(p.q.id, p.q.kind, p.q.tags, p.q.bytes); }, wait);
  }

  /** Bloco sem pai: pede o pai pelo hash (tag "x"). A cadeia se completa de trás para frente. */
  _requestParent(blockBytes) { this._requestParentHex(toHex(blockBytes.subarray(1, 33))); }

  _requestParentHex(prevHex) {
    if (this.requested.has(prevHex) || this.chain.entries.has(prevHex)) return;
    this.requested.add(prevHex);
    this._broadcast(['REQ', `p${this.requested.size}`, { kinds: [KIND_BLOCK], '#t': [this.tag], '#x': [prevHex] }]);
  }

  // ------------------------------------------------------------ publicar

  _onChain(ev) {
    if (!this.running) return;
    if (ev.type === 'block' && ev.hex) this.publishBlock(ev.hex);
    if (ev.type === 'sync') this.publishBacklog();
    if (ev.type === 'tx' && ev.txidHex) this.publishTx(ev.txidHex);
  }

  publishBlock(hex) {
    if (this.known.has(hex) || this.published.has(hex)) return; // veio de um relay = já está lá
    const e = this.chain.entries.get(hex);
    if (!e || e.status !== 'valid') return;
    this._enqueue(hex, KIND_BLOCK, [['t', this.tag], ['x', hex], ['h', String(e.height)]], e.bytes);
  }

  publishTx(txidHex) {
    if (this.known.has(txidHex) || this.published.has(txidHex)) return;
    const m = this.chain.mempool.get(txidHex);
    const bytes = m?.bytes || this.chain.pendingTx.get(txidHex);
    if (!bytes) return;
    this._enqueue(txidHex, KIND_TX, [['t', this.tag], ['x', txidHex]], bytes);
  }

  /** Publica os blocos recentes da cadeia principal que os relays talvez não tenham (ex.: minerados offline). */
  publishBacklog() {
    const from = Math.max(1, this.chain.height - this.backlogSize + 1);
    for (let h = from; h <= this.chain.height; h++) this.publishBlock(this.chain.best[h]);
    for (const txid of this.chain.mempool.keys()) this.publishTx(txid);
  }

  _enqueue(id, kind, tags, bytes) {
    if (this.queue.some((q) => q.id === id) || [...this.inflight.values()].some((p) => p.q.id === id)) return;
    this.queue.push({ id, kind, tags, bytes });
    if (!this._draining) this._drain();
  }

  async _drain() {
    this._draining = true;
    while (this.queue.length && this.running) {
      if (!this.connected) { await new Promise((r) => setTimeout(r, 1000)); continue; }
      const q = this.queue.shift();
      const epoch = this.epoch;
      const ev = await makeEvent(this.sk, q.kind, q.tags, toBase64(q.bytes));
      if (epoch === this.epoch && this._broadcast(['EVENT', ev])) this.inflight.set(ev.id, { q, at: Date.now() });
      else this.queue.push(q); // ninguém conectado: guarda para depois
      await new Promise((r) => setTimeout(r, this.gapMs)); // respeita o limite de taxa dos relays
    }
    this._draining = false;
  }

  _savePublished() {
    const list = [...this.published].slice(-3000);
    this.store?.set(`lumen.nostr.ok.${this.chain.net.id}`, JSON.stringify(list));
  }
}
