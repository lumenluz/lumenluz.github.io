import assert from 'node:assert/strict';
import { fragmentPacket, FragmentReceiver, decodeRepair, isRepairFrame, FRAGMENT_BYTES, MAX_TRANSFER_BYTES } from '../src/transport/fragments.js';
import { estimateSeconds, PROFILES, modulate, Demodulator } from '../src/transport/modem.js';
const payload = Uint8Array.from({length: 1103}, (_,i) => (i * 67 + 31) & 255);
const t = await fragmentPacket(payload);
assert.equal(t.frames.length, Math.ceil(payload.length / FRAGMENT_BYTES));
for (const p of Object.keys(PROFILES)) for (const frame of t.frames) assert.ok(estimateSeconds(frame.length, p) < 40);

// Missing frames, duplicate delivery, reordered frames, selective recovery.
const rx = new FragmentReceiver();
let r;
for (const i of [6, 4, 4, 2, 0, 5]) r = await rx.push(t.frames[i]);
assert.equal(r.received, 5);
assert.equal(r.packet, undefined);
const req = rx.repair(r.key);
assert.ok(isRepairFrame(req));
assert.deepEqual(decodeRepair(req, t), [1, 3]);
for (const i of decodeRepair(req, t)) r = await rx.push(t.frames[i]);
assert.deepEqual(r.packet, payload);
assert.equal(rx.repair(r.key), null);

// Wrong transfer and malformed repair bitmap cannot cause selection of unrelated data.
const other = await fragmentPacket(Uint8Array.of(9));
assert.equal(decodeRepair(req, other), null);
const badReq = req.slice(); badReq[badReq.length-1] |= 128;
assert.throws(() => decodeRepair(badReq, t));
assert.throws(() => decodeRepair(req.slice(0,-1), t));

// Corruption, conflicting duplicate, impossible index, truncated frame and oversized data.
const corrupt = t.frames[0].slice(); corrupt[corrupt.length-1] ^= 1;
const conflict = new FragmentReceiver(); await conflict.push(t.frames[0]);
await assert.rejects(() => conflict.push(corrupt), /conflitante/);
await assert.rejects(() => new FragmentReceiver().push(t.frames[0].slice(0,-1)), /Tamanho/);
const badIndex = t.frames[0].slice(); badIndex[40]=255; badIndex[41]=255;
await assert.rejects(() => new FragmentReceiver().push(badIndex), /Tamanho/);
await assert.rejects(() => fragmentPacket(new Uint8Array(MAX_TRANSFER_BYTES+1)), /limite/);
const bad = new FragmentReceiver(); await bad.push(corrupt);
for (const frame of t.frames.slice(1,-1)) await bad.push(frame);
await assert.rejects(() => bad.push(t.frames.at(-1)), /Integridade/);

// Local limits and expiry with a deterministic clock.
let now=0; const limited = new FragmentReceiver({ maxSessions: 1, ttl: 1000, clock: () => now });
await limited.push(t.frames[0]);
const second = await fragmentPacket(new Uint8Array(321).fill(7));
await assert.rejects(() => limited.push(second.frames[0]), /cheia/);
now=1001; assert.equal((await limited.push(second.frames[0])).received, 1);

// Actual modem loopback with two fragmented frames, reordered and reassembled.
const small = await fragmentPacket(Uint8Array.from({length: 211}, (_,i)=>i));
const got=[]; const demod = new Demodulator(44100, 'normal', {onPacket: b=>got.push(b)});
for(const frame of [...small.frames].reverse()){
  const samples=modulate(frame,'normal',44100);
  for(let off=0;off<samples.length;off+=1024) demod.push(samples.subarray(off,off+1024));
}
assert.equal(got.length, 2);
const audioRx = new FragmentReceiver(); for(const f of got) r=await audioRx.push(f);
assert.deepEqual(r.packet, Uint8Array.from({length:211},(_,i)=>i));
console.log('✓ fragmentação acústica: perda, reordenação, duplicação, reparo seletivo, corrupção, limites e modem');
