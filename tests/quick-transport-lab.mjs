import assert from 'node:assert/strict';
import { bytesEqual } from '../src/core/bytes.js';
import { encodeSessionHello } from '../src/core/packets.js';
import { transportLab, unwrapFull, wrapFull } from '../src/transport/ofdm-discovery.js';

const seed = 3119020147;
let state = seed;
const next = () => state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
const cases = Number(process.env.LUMEN_QA_CODEC_CASES ?? 10_000);
assert.ok(Number.isSafeInteger(cases) && cases > 0);
const nonce = new Uint8Array(8);
const nonceWords = new Uint32Array(nonce.buffer);
const staleURLs = ['', '?codec=fsk', '?flow=direct', '?codec=ofdm-full&flow=direct', '?lab=audio&codec=fsk'];
for (const path of staleURLs) assert.equal(transportLab(path), null);
assert.deepEqual(transportLab('?lab=transport&codec=fsk&flow=direct'), { codec: 'fsk', direct: true });

for (let i = 0; i < cases; i++) {
  nonceWords[0] = next();
  nonceWords[1] = next();
  const packet = encodeSessionHello(nonce);
  const frame = wrapFull(packet);
  assert.ok(bytesEqual(unwrapFull(frame), packet), 'o nonce deve chegar intacto');
  const bit = (next() >>> 8) % (frame.length * 8);
  frame[bit >>> 3] ^= 1 << (bit & 7);
  assert.equal(unwrapFull(frame), null, 'um quadro alterado deve ser rejeitado');
}
console.log(JSON.stringify({ seed, cases, validFrames: cases, corruptedFramesRejected: cases }));
