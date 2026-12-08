import assert from 'node:assert/strict';
import { Chain, memoryChainStore } from '../src/core/chain.js';
import { KeyWallet, memoryKeyStore } from '../src/core/keys.js';
import { NETWORKS, COIN, blockReward } from '../src/core/params.js';
import { encodeBlock, encodeHeader, decodeBlock, hashMeetsTarget, merkleRoot } from '../src/core/block.js';
import { encodeTx, txidOf, sighash, decodeTx } from '../src/core/tx.js';
import { wotsSign } from '../src/core/wots.js';
import { encodeLocator, encodeBlocks, encodeTxPacket, encodePayment, encodeReceiveCode, decodePacket } from '../src/core/packets.js';
import { toHex, fromHex } from '../src/core/bytes.js';
import { sharedCoinKeys, paymentEnvelope, handlePacket, sharedHeight } from '../src/transport/delivery.js';

const NET = { ...NETWORKS.teste, powLimitBits: 8, coinbaseMaturity: 3 }; // rápido para teste

let passed = 0;
async function test(name, fn) {
  const t0 = performance.now();
  await fn();
  passed++;
  console.log(`  ✓ ${name} (${(performance.now() - t0).toFixed(0)} ms)`);
}

/** Um "aparelho": cadeia + carteira + relógio próprio. */
async function device(name, offset = 0) {
  const dev = { name, now: NET.genesisTime + 60 + offset };
  dev.chain = await new Chain(memoryChainStore(), { net: NET, clock: () => dev.now }).init();
  dev.wallet = new KeyWallet(memoryKeyStore());
  await dev.wallet.createNew();
  return dev;
}

/** Minera n blocos no aparelho (CPU, sequencial). */
async function mine(dev, n = 1) {
  for (let k = 0; k < n; k++) {
    dev.now += 60;
    const tpl = await dev.chain.template(await dev.wallet.minerAddress(), `teste ${dev.name}`);
    const hb = tpl.headerBytes.slice();
    for (let nonce = 0; ; nonce++) {
      hb[77] = nonce >>> 24; hb[78] = (nonce >>> 16) & 255; hb[79] = (nonce >>> 8) & 255; hb[80] = nonce & 255;
      const h = new Uint8Array(await crypto.subtle.digest('SHA-256', hb));
      if (hashMeetsTarget(h, tpl.target)) {
        const r = await dev.chain.addBlock(encodeBlock({ ...tpl.header, nonce: hb.slice(73, 81) }, tpl.txs));
        assert.equal(r.status, 'aceito', `${dev.name}: bloco minerado recusado: ${r.reason}`);
        break;
      }
    }
  }
}


console.log('ORBITAL / SHIELD — simulated store-and-forward, no RF or IP connection');
await test('radio relay is not a consensus authority: replay, corrupt block, missing parent, catch-up',async()=>{
 const A=await device('orbital-source'),B=await device('orbital-receiver');
 await mine(A,8);B.now=A.now;
 const blocks=A.chain.allBlocks(),archive=encodeBlocks(blocks);
 const invalid=blocks[0].slice();invalid[invalid.length-1]^=1;
 await handlePacket({chain:B.chain},encodeBlocks([invalid]),'arquivo');
 assert.equal(B.chain.height,0,'corrupt block must not advance chain');
 await handlePacket({chain:B.chain},encodeBlocks([blocks.at(-1)]),'arquivo');
 assert.equal(B.chain.height,0,'missing parents must not advance chain');
 const {fragmentPacket,FragmentReceiver}=await import('../src/transport/fragments.js');
 const transfer=await fragmentPacket(archive),rx=new FragmentReceiver();
 let reconstructed;
 for(const frame of [...transfer.frames].reverse()){
   const r=await rx.push(frame);if(r.packet)reconstructed=r.packet;
 }
 assert.ok(reconstructed);assert.deepEqual(reconstructed,archive);
 await handlePacket({chain:B.chain},reconstructed,'arquivo');
 assert.equal(B.chain.tipHex,A.chain.tipHex);
 const before=B.chain.tipHex;
 await handlePacket({chain:B.chain},reconstructed,'arquivo');
 assert.equal(B.chain.tipHex,before,'replay must not mint or change balances');
 const state=c=>JSON.stringify([...c.utxo].sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>[k,v.value,v.addrHex,v.height,v.coinbase]));
 assert.equal(state(B.chain),state(A.chain));
 console.log('ORBITAL simulated verified block catch-up',blocks.length,'blocks',archive.length,'bytes',transfer.frames.length,'frames');
});
await test('offline isolated receivers can accept competing spends; local conflict is detected on exchange',async()=>{
 const A=await device('payer'),B=await device('recipient1'),C=await device('recipient2');
 await mine(A,5);B.now=C.now=A.now;
 await B.chain.importBlocks(A.chain.allBlocks());await C.chain.importBlocks(A.chain.allBlocks());
 const clone=new KeyWallet(memoryKeyStore());clone.importBackup(A.wallet.exportBackup());
 const addrB=await B.wallet.newAddress(),addrC=await C.wallet.newAddress();
 const p=await A.wallet.pay(A.chain,addrB,COIN,1000);
 const q=await clone.pay(A.chain,addrC,COIN,1000);
 const pi=decodeTx(p.bytes).tx.inputs[0],qi=decodeTx(q.bytes).tx.inputs[0];
 assert.equal(toHex(pi.prevTxid),toHex(qi.prevTxid));assert.equal(pi.prevIndex,qi.prevIndex);
 assert.equal((await B.chain.addTx(p.bytes)).status,'aceita');
 assert.equal((await C.chain.addTx(q.bytes)).status,'aceita');
 assert.equal((await B.chain.addTx(q.bytes)).status,'conflito');
 assert.equal((await C.chain.addTx(p.bytes)).status,'conflito');
 console.log('SHIELD: local acceptance is not global settlement; cloned state remains a risk');
});
console.log('ORBITAL/SHIELD',passed,'tests passed');
