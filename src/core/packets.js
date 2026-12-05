// LUMEN — pacotes que viajam por som, luz, texto ou arquivo.
//   "LM" | versão u8 (=2) | tipo u8 | corpo
//   tipo 2    CÓDIGO DE RECEBER: n u8 | endereços (20 B cada)
//   tipo 0x10 TRANSAÇÃO:         bytes da transação
//   tipo 0x11 MEU PONTO:         n u8 | hashes truncados (8 B cada) — pedido de sincronização
//   tipo 0x12 BLOCOS:            n u16 | (tamanho u32 | bloco) × n

import { concatBytes, u16be, readU16be, u32be, readU32be } from './bytes.js';

export const PACKET_VERSION = 2;
export const PKT = { RECEIVE: 2, TX: 0x10, LOCATOR: 0x11, BLOCKS: 0x12 };

const head = (type) => Uint8Array.of(0x4c, 0x4d, PACKET_VERSION, type);

export function encodeReceiveCode(addrs) { return concatBytes(head(PKT.RECEIVE), Uint8Array.of(addrs.length), ...addrs); }
export function encodeTxPacket(txBytes) { return concatBytes(head(PKT.TX), txBytes); }
export function encodeLocator(hashes) { return concatBytes(head(PKT.LOCATOR), Uint8Array.of(hashes.length), ...hashes); }
export function encodeBlocks(blocks) {
  return concatBytes(head(PKT.BLOCKS), u16be(blocks.length), ...blocks.flatMap((b) => [u32be(b.length), b]));
}

export function decodePacket(u8) {
  if (u8.length < 4 || u8[0] !== 0x4c || u8[1] !== 0x4d) throw new Error('Não é um pacote LUMEN');
  if (u8[2] === 1) throw new Error('Pacote da versão antiga (v0.1, notas). Esta versão usa a Cadeia de Luz.');
  if (u8[2] !== PACKET_VERSION) throw new Error(`Versão de pacote desconhecida (${u8[2]})`);
  const type = u8[3];
  const body = u8.subarray(4);
  if (type === PKT.RECEIVE) {
    const n = body[0];
    const addrs = [];
    for (let i = 0; i < n; i++) addrs.push(body.slice(1 + i * 20, 21 + i * 20));
    if (addrs.some((a) => a.length !== 20)) throw new Error('Código de recebimento truncado');
    return { type, addrs };
  }
  if (type === PKT.TX) return { type, tx: body.slice() };
  if (type === PKT.LOCATOR) {
    const n = body[0];
    return { type, hashes: Array.from({ length: n }, (_, i) => body.slice(1 + i * 8, 9 + i * 8)) };
  }
  if (type === PKT.BLOCKS) {
    const n = readU16be(body, 0);
    let off = 2;
    const blocks = [];
    for (let i = 0; i < n; i++) {
      const len = readU32be(body, off); off += 4;
      blocks.push(body.slice(off, off + len)); off += len;
    }
    return { type, blocks };
  }
  throw new Error(`Tipo de pacote desconhecido (${type})`);
}
