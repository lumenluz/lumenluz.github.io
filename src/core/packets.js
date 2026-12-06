// LUMEN — pacotes que viajam por som, luz, texto ou arquivo.
//   "LM" | versão u8 (=2) | tipo u8 | corpo
//   tipo 2    CÓDIGO DE RECEBER: n u8 | endereços (20 B cada) [| m u8 | ponto da cadeia de quem recebe (8 B cada)]
//   tipo 0x10 TRANSAÇÃO:         bytes da transação
//   tipo 0x11 MEU PONTO:         n u8 | hashes truncados (8 B cada) — pedido de sincronização
//   tipo 0x12 BLOCOS:            n u16 | (tamanho u32 | bloco) × n
//   tipo 0x13 PAGAMENTO:         n u8 | (tamanho u16 | transação) × n — dependências primeiro, o pagamento por último
//   tipo 0x14 PAGAMENTO+PROVA:   nb u16 | (tamanho u32 | bloco) × nb | depois igual ao 0x13 — leva os blocos que quem
//                                recebe ainda não tem (moedas mineradas offline), para conferir sem internet

import { concatBytes, u16be, readU16be, u32be, readU32be } from './bytes.js';

export const PACKET_VERSION = 2;
export const PKT = { RECEIVE: 2, TX: 0x10, LOCATOR: 0x11, BLOCKS: 0x12, PAYMENT: 0x13, PAYMENT_PROOF: 0x14, ACK: 0x15 };

const head = (type) => Uint8Array.of(0x4c, 0x4d, PACKET_VERSION, type);

export function encodeReceiveCode(addrs, locator = []) {
  if (!addrs.length || addrs.length > 255 || addrs.some(a => a.length !== 20) || locator.some(h => h.length !== 8)) throw new Error('Código de recebimento inválido');
  const loc = locator.slice(0, 255);
  return concatBytes(head(PKT.RECEIVE), Uint8Array.of(addrs.length), ...addrs, ...(loc.length ? [Uint8Array.of(loc.length), ...loc] : []));
}
export function encodeTxPacket(txBytes) { return concatBytes(head(PKT.TX), txBytes); }
export function encodePayment(txs, blocks = []) {
  if (!txs.length || txs.length > 255 || txs.some(t => !t.length || t.length > 65535) || blocks.length > 65535) throw new Error('Pacote de pagamento inválido');
  const body = [Uint8Array.of(txs.length), ...txs.flatMap((t) => [u16be(t.length), t])];
  if (!blocks.length) return concatBytes(head(PKT.PAYMENT), ...body);
  return concatBytes(head(PKT.PAYMENT_PROOF), u16be(blocks.length), ...blocks.flatMap((b) => [u32be(b.length), b]), ...body);
}
// tipo 0x15 RECEBIDO: txid (32 B) — quem recebeu devolve pela luz; quem pagou vê "chegou"
export function encodeAck(txid) { return concatBytes(head(PKT.ACK), txid); }
export function encodeLocator(hashes) { return concatBytes(head(PKT.LOCATOR), Uint8Array.of(hashes.length), ...hashes); }
export function encodeBlocks(blocks) {
  if (blocks.length > 65535 || blocks.some(b => b.length < 83 || b.length > 65536)) throw new Error('Pacote de blocos inválido');
  return concatBytes(head(PKT.BLOCKS), u16be(blocks.length), ...blocks.flatMap((b) => [u32be(b.length), b]));
}

export function decodePacket(u8) {
  if (!(u8 instanceof Uint8Array) || u8.length < 4 || u8[0] !== 0x4c || u8[1] !== 0x4d) throw new Error('Não é um pacote LUMEN');
  if (u8[2] === 1) throw new Error('Pacote da versão antiga (v0.1, notas). Esta versão usa a Cadeia de Luz.');
  if (u8[2] !== PACKET_VERSION) throw new Error(`Versão de pacote desconhecida (${u8[2]})`);
  const type = u8[3];
  let off = 4;
  const need = n => { if (!Number.isSafeInteger(n) || n < 0 || n > u8.length - off) throw new Error('Pacote truncado'); };
  const take = n => { need(n); const out = u8.slice(off, off + n); off += n; return out; };
  const u8read = () => { need(1); return u8[off++]; };
  const u16read = () => { need(2); const n = readU16be(u8, off); off += 2; return n; };
  const u32read = () => { need(4); const n = readU32be(u8, off); off += 4; return n; };
  const finish = value => { if (off !== u8.length) throw new Error('Bytes sobrando no pacote'); return value; };
  const readBlocks = () => {
    const n = u16read();
    need(n * 4);
    const blocks = [];
    for (let i = 0; i < n; i++) {
      const len = u32read();
      if (len < 83 || len > 65536) throw new Error('Tamanho de bloco inválido');
      blocks.push(take(len));
    }
    return blocks;
  };
  if (type === PKT.RECEIVE) {
    const n = u8read();
    if (!n) throw new Error('Código de recebimento vazio');
    const addrs = Array.from({ length: n }, () => take(20));
    const locator = off < u8.length ? Array.from({ length: u8read() }, () => take(8)) : [];
    return finish({ type, addrs, locator });
  }
  if (type === PKT.TX) {
    if (off === u8.length || u8.length - off > 65535) throw new Error('Tamanho de transação inválido');
    return finish({ type, tx: take(u8.length - off) });
  }
  if (type === PKT.PAYMENT || type === PKT.PAYMENT_PROOF) {
    const blocks = type === PKT.PAYMENT_PROOF ? readBlocks() : [];
    const n = u8read();
    if (!n) throw new Error('Pagamento vazio');
    const txs = [];
    for (let i = 0; i < n; i++) {
      const len = u16read();
      if (!len) throw new Error('Transação vazia');
      txs.push(take(len));
    }
    return finish({ type: PKT.PAYMENT, txs, tx: txs[txs.length - 1], blocks });
  }
  if (type === PKT.ACK) return finish({ type, txid: take(32) });
  if (type === PKT.LOCATOR) {
    const n = u8read();
    return finish({ type, hashes: Array.from({ length: n }, () => take(8)) });
  }
  if (type === PKT.BLOCKS) return finish({ type, blocks: readBlocks() });
  throw new Error(`Tipo de pacote desconhecido (${type})`);
}
