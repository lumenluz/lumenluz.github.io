// LUMEN — formato textual de endereços.
// "lm1" + base32( endereço(20) || checksum(4) ) — o checksum pega erros de digitação/ditado.
import { base32Encode, base32Decode, concatBytes, bytesEqual } from './bytes.js';
import { taggedHash } from './hash.js';
import { ADDR_BYTES } from './wots.js';

export async function addressToText(addr) {
  const check = (await taggedHash('lumen/addrcheck', addr)).slice(0, 4);
  return 'lm1' + base32Encode(concatBytes(addr, check));
}

export async function addressFromText(text) {
  const t = text.trim().toLowerCase();
  if (!t.startsWith('lm1')) throw new Error('Endereço deve começar com lm1');
  const raw = base32Decode(t.slice(3));
  if (raw.length !== ADDR_BYTES + 4) throw new Error('Endereço com tamanho inválido');
  const addr = raw.slice(0, ADDR_BYTES);
  const check = (await taggedHash('lumen/addrcheck', addr)).slice(0, 4);
  if (!bytesEqual(check, raw.slice(ADDR_BYTES))) throw new Error('Checksum do endereço não confere');
  return addr;
}

/** Forma curta para exibir na interface. */
export function shortHex(hex, n = 6) {
  return hex.length <= n * 2 ? hex : `${hex.slice(0, n)}…${hex.slice(-n)}`;
}
