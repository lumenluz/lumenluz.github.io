// Testes do núcleo criptográfico — rode com: node tests/core.test.mjs
import assert from 'node:assert/strict';
import { Wallet, memoryAdapter } from '../src/core/wallet.js';
import { seedToPhrase, phraseToSeed, generateSeed } from '../src/core/seed.js';
import { wotsKeygen, wotsSign, wotsAddressFromSig } from '../src/core/wots.js';
import { encodeGenesis, decodePacket, MIN_BITS, verifyNote } from '../src/core/note.js';
import { leadingZeroBits, bytesEqual, randomBytes } from '../src/core/bytes.js';
import { addressToText, addressFromText } from '../src/core/address.js';

let passed = 0;
async function test(name, fn) {
  const t0 = performance.now();
  await fn();
  passed++;
  console.log(`  ✓ ${name} (${(performance.now() - t0).toFixed(0)} ms)`);
}

async function mineGenesis(miner, bits = MIN_BITS) {
  const g = { miner, time: Math.floor(Date.now() / 1000), bits, nonce: new Uint8Array(8) };
  const buf = encodeGenesis(g);
  for (let n = 0; ; n++) {
    buf[29] = (n >>> 24) & 255; buf[30] = (n >>> 16) & 255; buf[31] = (n >>> 8) & 255; buf[32] = n & 255;
    const h = new Uint8Array(await crypto.subtle.digest('SHA-256', buf));
    if (leadingZeroBits(h) >= bits) return buf;
  }
}

console.log('LUMEN — testes do núcleo');

await test('frase-semente ida e volta + checksum', async () => {
  const seed = generateSeed();
  const phrase = await seedToPhrase(seed);
  assert.equal(phrase.split(' ').length, 9);
  assert.ok(bytesEqual(await phraseToSeed(phrase), seed));
  const broken = phrase.split(' '); broken[0] = broken[0] === 'babab' ? 'babad' : 'babab';
  await assert.rejects(() => phraseToSeed(broken.join(' ')));
});

await test('W-OTS: assina, verifica, rejeita mensagem adulterada', async () => {
  const master = randomBytes(32);
  const k = await wotsKeygen(master, 7);
  const digest = randomBytes(16);
  const sig = await wotsSign(master, 7, digest);
  assert.equal(sig.length, 304);
  assert.ok(bytesEqual(await wotsAddressFromSig(sig, digest), k.address));
  const other = digest.slice(); other[3] ^= 1;
  assert.ok(!bytesEqual(await wotsAddressFromSig(sig, other), k.address));
});

await test('endereço textual com checksum', async () => {
  const addr = randomBytes(20);
  const t = await addressToText(addr);
  assert.ok(t.startsWith('lm1'));
  assert.ok(bytesEqual(await addressFromText(t), addr));
  const bad = t.slice(0, 10) + (t[10] === 'a' ? 'b' : 'a') + t.slice(11);
  await assert.rejects(() => addressFromText(bad));
});

const alice = new Wallet(memoryAdapter());
const bob = new Wallet(memoryAdapter());
const carol = new Wallet(memoryAdapter());
let mintedId;

await test('criar carteiras + minerar nota (PoW 16 bits)', async () => {
  await alice.createNew(); await bob.createNew(); await carol.createNew();
  const addr = await alice.newAddress('minerar');
  const g = await mineGenesis(addr);
  const r = await alice.addMined(g);
  assert.equal(r.status, 'aceita');
  assert.equal(alice.balance(), 1);
  mintedId = r.idHex;
});

let packetAB;
await test('Alice → Bob: assinatura, pacote e verificação offline', async () => {
  const code = await bob.receiveCode(4);
  const decoded = decodePacket(code.packet);
  packetAB = await alice.spend([mintedId], decoded.addrs);
  console.log(`      tamanho do pacote: ${packetAB.length} bytes`);
  assert.equal(alice.balance(), 0);
  const p = decodePacket(packetAB);
  const [r] = await bob.ingestPacketNotes(p.notes, 'teste');
  assert.equal(r.status, 'aceita');
  assert.equal(bob.balance(), 1);
  const [again] = await bob.ingestPacketNotes(p.notes, 'teste');
  assert.equal(again.status, 'duplicada');
});

await test('Alice não consegue gastar de novo pela carteira', async () => {
  const code = await carol.receiveCode(4);
  await assert.rejects(() => alice.spend([mintedId], code.addrs), /não é sua/);
});

await test('gasto duplo forjado é detectado quando as versões se encontram', async () => {
  // Alice "trapaceira" restaura a carteira antiga (antes do envio) e paga a Carol com a mesma nota.
  const cheat = new Wallet(memoryAdapter());
  cheat.importBackup(alice.exportBackup());
  // volta o estado da nota para antes do envio (simula backup antigo)
  const rec = cheat.state.notes[mintedId];
  const { decodeNote, encodeNote } = await import('../src/core/note.js');
  const { fromBase64, toBase64, toHex } = await import('../src/core/bytes.js');
  const n = decodeNote(fromBase64(rec.data)).note; n.hops = [];
  rec.data = toBase64(encodeNote(n)); rec.ownerHex = toHex(n.genesis.miner);
  const code = await carol.receiveCode(4);
  const packetAC = await cheat.spend([mintedId], code.addrs, { force: true });
  const [rc] = await carol.ingestPacketNotes(decodePacket(packetAC).notes, 'teste');
  assert.equal(rc.status, 'aceita'); // Carol sozinha não tem como saber (limite físico do offline)
  // Carol sincroniza o ledger com Bob (fofoca): agora a fraude aparece.
  const counts = await carol.importLedger(bob.exportLedger());
  assert.equal(counts.fraude, 1);
  assert.equal(carol.state.frauds.length, 1);
});

await test('recibo antigo é rejeitado depois que a nota avançou', async () => {
  const dave = new Wallet(memoryAdapter());
  await dave.createNew();
  const code = await dave.receiveCode(4);
  const pktBD = await bob.spend([mintedId], code.addrs);
  await dave.ingestPacketNotes(decodePacket(pktBD).notes, 'teste');
  const [old] = await dave.ingestPacketNotes(decodePacket(packetAB).notes, 'teste');
  assert.equal(old.status, 'antiga');
  assert.equal(dave.balance(), 1);
});

await test('nota adulterada (PoW falso) é rejeitada', async () => {
  const p = decodePacket(packetAB);
  p.notes[0].genesis.bits = 30;
  const v = await verifyNote(p.notes[0]);
  assert.equal(v.ok, false);
});

console.log(`\n${passed} testes passaram.`);
