// LUMEN: bounded acoustic framing. Transport integrity only, not payment authentication.
// Small LM packets still use the original modem frame; LF frames carry larger packets.
// LF | version | kind | SHA-256(packet) | total length u32 | index u16 | payload
// Repair: LF | version | kind=2 | SHA-256(packet) | total length u32 | missing bitmap
import { concatBytes, u16be, u32be, readU16be, readU32be, toHex, bytesEqual } from '../core/bytes.js';
import { sha256 } from '../core/hash.js';

export const FRAGMENT_BYTES = 160;
export const MAX_TRANSFER_BYTES = 131072;
const HEADER = 40, DATA = 1, REPAIR = 2;
const prefix = kind => Uint8Array.of(76, 70, 1, kind);
const countOf = len => Math.ceil(len / FRAGMENT_BYTES);
export function isFragmentFrame(b) { return b.length >= 2 && b[0] === 76 && b[1] === 70; }
function info(b) {
  if (!(b instanceof Uint8Array) || !isFragmentFrame(b) || b.length < HEADER || b[2] !== 1) throw new Error('Quadro de som inválido');
  const total = readU32be(b, 36);
  if (!total || total > MAX_TRANSFER_BYTES) throw new Error('Transferência fora do limite');
  return { hash: b.slice(4, 36), total, count: countOf(total), kind: b[3] };
}
export async function fragmentPacket(packet) {
  if (!(packet instanceof Uint8Array) || !packet.length || packet.length > MAX_TRANSFER_BYTES) throw new Error('Transferência fora do limite');
  const hash = await sha256(packet);
  const header = concatBytes(prefix(DATA), hash, u32be(packet.length));
  const frames = Array.from({ length: countOf(packet.length) }, (_, i) =>
    concatBytes(header, u16be(i), packet.slice(i * FRAGMENT_BYTES, (i + 1) * FRAGMENT_BYTES)));
  return { hash, total: packet.length, frames };
}
export function decodeRepair(frame, transfer) {
  const f = info(frame);
  if (f.kind !== REPAIR || !bytesEqual(f.hash, transfer.hash) || f.total !== transfer.total) return null;
  const bytes = Math.ceil(f.count / 8);
  if (frame.length !== HEADER + bytes) throw new Error('Pedido de recuperação inválido');
  const missing = [];
  for (let i = 0; i < bytes * 8; i++) if (frame[HEADER + (i >> 3)] & (1 << (i & 7))) {
    if (i >= f.count) throw new Error('Índice de recuperação inválido');
    missing.push(i);
  }
  return missing;
}
export function isRepairFrame(b) { return isFragmentFrame(b) && b[2] === 1 && b[3] === REPAIR; }

export class FragmentReceiver {
  constructor({ maxSessions = 4, ttl = 20 * 60_000, clock = Date.now } = {}) {
    this.sessions = new Map(); this.completed = new Map(); this.maxSessions = maxSessions; this.ttl = ttl; this.clock = clock;
  }
  prune() {
    const now = this.clock();
    for (const [key, s] of this.sessions) if (now - s.t > this.ttl) this.sessions.delete(key);
    for (const [key,t] of this.completed) if(now-t>this.ttl)this.completed.delete(key);
  }
  async push(frame) {
    this.prune();
    const f = info(frame);
    if (f.kind !== DATA || frame.length < HEADER + 2) throw new Error('Fragmento inválido');
    const index = readU16be(frame, HEADER);
    const expected = Math.min(FRAGMENT_BYTES, f.total - index * FRAGMENT_BYTES);
    if (index >= f.count || frame.length !== HEADER + 2 + expected) throw new Error('Tamanho de fragmento inválido');
    const key = toHex(f.hash);
    if(this.completed.has(key))return {key,received:f.count,count:f.count,duplicate:true};
    let s = this.sessions.get(key);
    if (!s) {
      if (this.sessions.size >= this.maxSessions) throw new Error('Fila de recepção cheia');
      s = { ...f, parts: new Map(), t: this.clock() }; this.sessions.set(key, s);
    }
    if (s.total !== f.total) throw new Error('Transferência inconsistente');
    const part = frame.slice(HEADER + 2);
    const old = s.parts.get(index);
    if (old && !bytesEqual(old, part)) throw new Error('Fragmento conflitante');
    if (!old) { s.parts.set(index, part); s.t = this.clock(); }
    const progress = { key, received: s.parts.size, count: s.count, last: index === s.count - 1 };
    if (s.parts.size !== s.count) return progress;
    const packet = new Uint8Array(s.total);
    for (const [i, bytes] of s.parts) packet.set(bytes, i * FRAGMENT_BYTES);
    this.sessions.delete(key);
    if (!bytesEqual(await sha256(packet), f.hash)) throw new Error('Integridade do pacote não confere — envie novamente');
    this.completed.set(key,this.clock());while(this.completed.size>32)this.completed.delete(this.completed.keys().next().value);
    return { ...progress, packet };
  }
  repair(key) {
    this.prune();
    const s = this.sessions.get(key);
    if (!s || s.parts.size === s.count) return null;
    const bitmap = new Uint8Array(Math.ceil(s.count / 8));
    for (let i = 0; i < s.count; i++) if (!s.parts.has(i)) bitmap[i >> 3] |= 1 << (i & 7);
    return concatBytes(prefix(REPAIR), s.hash, u32be(s.total), bitmap);
  }
}
