// LUMEN — notas (moedas), pacotes e verificação.
//
// Modelo: "notas ao portador assinadas", parecido com dinheiro em espécie.
// - Uma NOTA nasce da mineração (gênese com prova de trabalho) travada no endereço do minerador.
// - Cada transferência acrescenta um SALTO (hop): { para, assinatura do dono atual }.
// - Quem recebe verifica TODA a cadeia sozinho, sem internet: PoW da gênese + cada assinatura.
// - Notas são indivisíveis (como cédulas). Valores são potências de 2 conforme a dificuldade.
//
// Formatos binários (big-endian) — ver docs/PROTOCOL.md:
//   GÊNESE (33 B): minerador(20) | tempo u32 | bits u8 | nonce(8)
//   SALTO (324 B): para(20) | assinatura W-OTS(304)
//   NOTA: gênese(33) | nSaltos u8 | saltos...
//   PACOTE: "LM" | versão u8 | tipo u8 | corpo
//     tipo 1 = NOTAS:            n u8 | notas...
//     tipo 2 = CÓDIGO DE RECEBER: n u8 | endereços(20 cada)

import { concatBytes, u32be, readU32be, leadingZeroBits, bytesEqual, toHex } from './bytes.js';
import { sha256, taggedHash } from './hash.js';
import { ADDR_BYTES, SIG_BYTES, wotsAddressFromSig } from './wots.js';

export const GENESIS_BYTES = 33;
export const HOP_BYTES = ADDR_BYTES + SIG_BYTES;
export const MIN_BITS = 16;
export const MAX_BITS = 40;
export const MAX_HOPS = 255;
export const PACKET_VERSION = 1;
export const PKT_NOTES = 1;
export const PKT_RECEIVE_CODE = 2;

/** Valor da nota em LMN: proporcional ao trabalho esperado (2^(bits-16)). */
export function noteValue(bits) {
  return 2 ** (bits - MIN_BITS);
}

export function encodeGenesis(g) {
  return concatBytes(g.miner, u32be(g.time), Uint8Array.of(g.bits), g.nonce);
}

export function decodeGenesis(u8, off = 0) {
  return {
    miner: u8.slice(off, off + 20),
    time: readU32be(u8, off + 20),
    bits: u8[off + 24],
    nonce: u8.slice(off + 25, off + 33),
  };
}

export function encodeNote(note) {
  const parts = [encodeGenesis(note.genesis), Uint8Array.of(note.hops.length)];
  for (const h of note.hops) parts.push(h.to, h.sig);
  return concatBytes(...parts);
}

export function decodeNote(u8, off = 0) {
  if (u8.length < off + GENESIS_BYTES + 1) throw new Error('Nota truncada');
  const genesis = decodeGenesis(u8, off);
  off += GENESIS_BYTES;
  const n = u8[off++];
  const hops = [];
  for (let i = 0; i < n; i++) {
    if (u8.length < off + HOP_BYTES) throw new Error('Salto truncado');
    hops.push({ to: u8.slice(off, off + ADDR_BYTES), sig: u8.slice(off + ADDR_BYTES, off + HOP_BYTES) });
    off += HOP_BYTES;
  }
  return { note: { genesis, hops }, off };
}

/** ID da nota = SHA-256 da gênese (é também o hash da prova de trabalho). */
export async function noteIdOf(note) {
  return sha256(encodeGenesis(note.genesis));
}

/** Mensagem assinada em cada salto: liga nota, posição e destino. */
export async function hopDigest(noteId, hopIndex, to) {
  return (await taggedHash('lumen/tx/v1', noteId, Uint8Array.of(hopIndex), to)).slice(0, 16);
}

/**
 * Verifica uma nota de ponta a ponta, offline.
 * Retorna { ok, id, idHex, owner, value, error }.
 */
export async function verifyNote(note) {
  const g = note.genesis;
  const id = await noteIdOf(note);
  const base = { id, idHex: toHex(id) };
  if (g.bits < MIN_BITS || g.bits > MAX_BITS) return { ...base, ok: false, error: `Dificuldade fora do intervalo (${g.bits})` };
  const zeros = leadingZeroBits(id);
  if (zeros < g.bits) return { ...base, ok: false, error: `Prova de trabalho inválida (${zeros} < ${g.bits} bits)` };
  let owner = g.miner;
  for (let k = 0; k < note.hops.length; k++) {
    const hop = note.hops[k];
    const digest = await hopDigest(id, k, hop.to);
    const signer = await wotsAddressFromSig(hop.sig, digest);
    if (!bytesEqual(signer, owner)) return { ...base, ok: false, error: `Assinatura inválida no salto ${k + 1}` };
    owner = hop.to;
  }
  return { ...base, ok: true, owner, value: noteValue(g.bits), zeros };
}

/** Dono de cada posição da cadeia (0 = minerador). */
export function ownersOf(note) {
  return [note.genesis.miner, ...note.hops.map((h) => h.to)];
}

// ---------- Pacotes ----------

function header(type) {
  return Uint8Array.of(0x4c, 0x4d, PACKET_VERSION, type); // "LM"
}

export function encodeNotesPacket(notes) {
  if (!notes.length || notes.length > 16) throw new Error('Pacote deve ter de 1 a 16 notas');
  return concatBytes(header(PKT_NOTES), Uint8Array.of(notes.length), ...notes.map(encodeNote));
}

export function encodeReceiveCode(addrs) {
  if (!addrs.length || addrs.length > 16) throw new Error('Código deve ter de 1 a 16 endereços');
  return concatBytes(header(PKT_RECEIVE_CODE), Uint8Array.of(addrs.length), ...addrs);
}

export function decodePacket(u8) {
  if (u8.length < 5 || u8[0] !== 0x4c || u8[1] !== 0x4d) throw new Error('Não é um pacote LUMEN');
  if (u8[2] !== PACKET_VERSION) throw new Error(`Versão de pacote não suportada (${u8[2]})`);
  const type = u8[3];
  const n = u8[4];
  let off = 5;
  if (type === PKT_NOTES) {
    const notes = [];
    for (let i = 0; i < n; i++) {
      const r = decodeNote(u8, off);
      notes.push(r.note); off = r.off;
    }
    return { type, notes };
  }
  if (type === PKT_RECEIVE_CODE) {
    const addrs = [];
    for (let i = 0; i < n; i++) { addrs.push(u8.slice(off, off + ADDR_BYTES)); off += ADDR_BYTES; }
    if (off > u8.length) throw new Error('Código de recebimento truncado');
    return { type, addrs };
  }
  throw new Error(`Tipo de pacote desconhecido (${type})`);
}
