// LUMEN — receipt authentication, deliberately separate from monetary signatures.
// Ephemeral P-256 session proof; does not prove control of a wallet address, identity,
// finality, or post-quantum security. Never use monetary WOTS keys for receipts.
import { concatBytes, bytesEqual, randomBytes, textEncoder, u16be, readU16be, toHex } from '../core/bytes.js';
import { encodeReceiveCode, decodePacket, PKT } from '../core/packets.js';
import { sha256 } from '../core/hash.js';

const CURVE = { name: 'ECDSA', namedCurve: 'P-256' };
const SIGN = { name: 'ECDSA', hash: 'SHA-256' };
const HELLO = 1, RECEIPT = 2;
const head = kind => Uint8Array.of(76, 83, 1, kind);
const domain = textEncoder.encode('LUMEN/receipt/session/v1');
const NONCE = 16, PUBLIC = 65, SIGNATURE = 64;
const HELLO_HEAD = 4 + NONCE + PUBLIC + 2;
const MAX_AGE_MS = 30 * 60_000;

export function isSessionHello(b) {
  return b instanceof Uint8Array && b[0] === 76 && b[1] === 83 && b[2] === 1 && b[3] === HELLO;
}
export function isSessionReceipt(b) {
  return b instanceof Uint8Array && b[0] === 76 && b[1] === 83 && b[2] === 1 && b[3] === RECEIPT;
}
function requireBytes(b, length) {
  if (!(b instanceof Uint8Array) || b.length !== length) throw new Error('Campo de sessão inválido');
}
const message = (helloHash, txid) => concatBytes(domain, helloHash, txid);
const fingerprint = hash => toHex(hash.slice(0, 5)).toUpperCase().replace(/(.{5})(.{5})/, '$1-$2');
export async function createReceiptSession(address, locator = [], { clock = Date.now } = {}) {
  requireBytes(address, 20);
  const keys = await crypto.subtle.generateKey(CURVE, false, ['sign', 'verify']);
  const pub = new Uint8Array(await crypto.subtle.exportKey('raw', keys.publicKey));
  requireBytes(pub, PUBLIC);
  const nonce = randomBytes(NONCE), legacy = encodeReceiveCode([address], locator);
  const hello = concatBytes(head(HELLO), nonce, pub, u16be(legacy.length), legacy);
  const helloHash = await sha256(hello);
  const expires = clock() + MAX_AGE_MS;
  let issued = null, signing = null;
  return {
    hello, address: address.slice(), fingerprint: fingerprint(helloHash),
    async receipt(txid) {
      requireBytes(txid, 32);
      if (clock() > expires) throw new Error('Sessão expirada');
      if (issued && !bytesEqual(issued, txid)) throw new Error('Sessão já vinculada a outro pagamento');
      if (!signing) {
        issued = txid.slice();
        signing = (async () => {
          const sig = new Uint8Array(await crypto.subtle.sign(SIGN, keys.privateKey, message(helloHash, issued)));
          requireBytes(sig, SIGNATURE);
          return concatBytes(head(RECEIPT), nonce, issued, sig);
        })();
      }
      return (await signing).slice();
    },
  };
}
export async function readReceiptSession(hello, { clock = Date.now } = {}) {
  if (!isSessionHello(hello) || hello.length < HELLO_HEAD || hello.length > HELLO_HEAD + 2070) throw new Error('Sessão de recebimento inválida');
  const n = readU16be(hello, HELLO_HEAD - 2);
  if (hello.length !== HELLO_HEAD + n) throw new Error('Comprimento de sessão inválido');
  const nonce = hello.slice(4, 4 + NONCE);
  const pub = hello.slice(4 + NONCE, 4 + NONCE + PUBLIC);
  const p = decodePacket(hello.slice(HELLO_HEAD));
  if (p.type !== PKT.RECEIVE || p.addrs.length !== 1) throw new Error('Destino da sessão inválido');
  const key = await crypto.subtle.importKey('raw', pub, CURVE, false, ['verify']);
  const helloHash = await sha256(hello);
  const expires = clock() + MAX_AGE_MS;
  return {
    ...p, fingerprint: fingerprint(helloHash),
    async verify(receipt, txid) {
      if (clock() > expires || !isSessionReceipt(receipt) || receipt.length !== 4 + NONCE + 32 + SIGNATURE || !(txid instanceof Uint8Array) || txid.length !== 32) return false;
      if (!bytesEqual(receipt.slice(4, 4 + NONCE), nonce) || !bytesEqual(receipt.slice(4 + NONCE, 4 + NONCE + 32), txid)) return false;
      try { return await crypto.subtle.verify(SIGN, key, receipt.slice(4 + NONCE + 32), message(helloHash, txid)); }
      catch { return false; }
    },
  };
}
