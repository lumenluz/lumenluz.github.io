// LUMEN — Testes da Fase 2: Caução Offline (BOND 1x) e Confisco Automático (SLASH).
// Rode com: node tests/bond.test.mjs
import assert from 'node:assert/strict';
import { Chain, memoryChainStore } from '../src/core/chain.js';
import { KeyWallet, memoryKeyStore } from '../src/core/keys.js';
import { NETWORKS, COIN } from '../src/core/params.js';
import { encodeBlock, hashMeetsTarget } from '../src/core/block.js';
import { encodeTx, decodeTx, txidOf, sighash, buildSlashTx } from '../src/core/tx.js';
import { wotsSign } from '../src/core/wots.js';
import { fromHex, toHex } from '../src/core/bytes.js';

const NET = { ...NETWORKS.teste, powLimitBits: 6, coinbaseMaturity: 3, bondMinLockBlocks: 5 };

let passed = 0;
async function test(name, fn) {
  const t0 = performance.now();
  await fn();
  passed++;
  console.log(`  ✓ ${name} (${(performance.now() - t0).toFixed(0)} ms)`);
}

async function device(name) {
  const dev = { name, now: NET.genesisTime + 60 };
  dev.chain = await new Chain(memoryChainStore(), { net: NET, clock: () => dev.now }).init();
  dev.wallet = new KeyWallet(memoryKeyStore());
  await dev.wallet.createNew();
  return dev;
}

async function mine(dev, n = 1) {
  for (let k = 0; k < n; k++) {
    dev.now += 60;
    const tpl = await dev.chain.template(await dev.wallet.minerAddress(), `bond-test ${dev.name}`);
    const hb = tpl.headerBytes.slice();
    for (let nonce = 0; ; nonce++) {
      hb[77] = nonce >>> 24; hb[78] = (nonce >>> 16) & 255;
      hb[79] = (nonce >>> 8) & 255; hb[80] = nonce & 255;
      const h = new Uint8Array(await crypto.subtle.digest('SHA-256', hb));
      if (hashMeetsTarget(h, tpl.target)) {
        const r = await dev.chain.addBlock(encodeBlock({ ...tpl.header, nonce: hb.slice(73, 81) }, tpl.txs));
        assert.equal(r.status, 'aceito', `${dev.name}: bloco recusado (${r.reason})`);
        break;
      }
    }
  }
}

console.log('LUMEN — Fase 2 (Caução Offline 1x + SLASH)');

await test('pagador honesto trava caução 1x, não saca antes do prazo e recupera 100% ao vencer', async () => {
  const alice = await device('alice');
  await mine(alice, 5);
  const guardAddr = await alice.wallet.newAddress('offline-guard');
  const bondAmount = 40 * COIN;

  const { bytes: bondBytes, txidHex: bondTxid, bondIndex, unlockHeight } = await alice.wallet.createBond(alice.chain, guardAddr, bondAmount, 5);
  assert.equal((await alice.chain.addTx(bondBytes)).status, 'aceita');
  await mine(alice, 1);

  // Enquanto travada, aparece em `bonded` e não em `spendable`
  assert.equal(alice.wallet.balance(alice.chain).bonded, bondAmount);

  // Tentar gastar a caução antes do prazo é rejeitado pelo consenso
  const bondUtxo = alice.chain.utxo.get(`${bondTxid}:${bondIndex}`);
  const bondKey = alice.wallet.state.keys[bondUtxo.addrHex];
  const earlyTx = {
    coinbase: null,
    inputs: [{ prevTxid: fromHex(bondTxid), prevIndex: bondIndex, sig: new Uint8Array(304) }],
    outputs: [{ value: bondAmount, addr: await alice.wallet.newAddress('saque-cedo') }],
  };
  const earlyTxid = await txidOf(earlyTx);
  earlyTx.inputs[0].sig = await wotsSign(alice.wallet.master, bondKey.index, await sighash(earlyTxid, 0));
  const earlyRes = await alice.chain.addTx(encodeTx(earlyTx));
  assert.equal(earlyRes.status, 'inválida');
  assert.match(earlyRes.reason, /travada/i);

  // Avança blocos até vencer o prazo da caução
  while (alice.chain.height + 1 < unlockHeight) await mine(alice, 1);
  assert.equal(alice.wallet.balance(alice.chain).bonded, 0);

  // Agora o resgate honesto passa e entra em bloco
  assert.equal((await alice.chain.addTx(encodeTx(earlyTx))).status, 'aceita');
  await mine(alice, 1);
  assert.ok(alice.chain.txLoc.has(toHex(earlyTxid)));
});

await test('gasto duplo offline aciona SLASH imediato, confisca caução e indeniza a vítima', async () => {
  const mallory = await device('mallory');
  const victim = await device('vitima');
  const accomplice = await device('cumplice');
  await mine(mallory, 6);

  // 1) Mallory envia 30 LMN para uma chave protegida (`guardAddr`) e trava 30 LMN (1x) em caução
  const guardAddr = await mallory.wallet.newAddress('chave-offline');
  const guardHex = toHex(guardAddr);
  const guardKey = mallory.wallet.state.keys[guardHex];
  const coinValue = 30 * COIN;

  // Financia a chave protegida manualmente a partir de uma coinbase madura
  const spendable = mallory.wallet.coins(mallory.chain).spendable[0];
  const [srcHash, srcIdx] = spendable.key.split(':');
  const srcKey = mallory.wallet.state.keys[spendable.addrHex];
  const fundTx = {
    coinbase: null,
    inputs: [{ prevTxid: fromHex(srcHash), prevIndex: +srcIdx, sig: new Uint8Array(304) }],
    outputs: [
      { value: coinValue, addr: guardAddr },
      { value: spendable.value - coinValue, addr: await mallory.wallet.newAddress('troco-fund') },
    ],
  };
  const fundTxid = await txidOf(fundTx);
  fundTx.inputs[0].sig = await wotsSign(mallory.wallet.master, srcKey.index, await sighash(fundTxid, 0));
  srcKey.used = toHex(fundTxid);
  assert.equal((await mallory.chain.addTx(encodeTx(fundTx))).status, 'aceita');
  await mine(mallory, 1);

  // Cria caução 1x (30 LMN) protegendo `guardAddr` por 20 blocos
  const { bytes: bondBytes, txidHex: bondTxid, bondIndex } = await mallory.wallet.createBond(mallory.chain, guardAddr, coinValue, 20);
  assert.equal((await mallory.chain.addTx(bondBytes)).status, 'aceita');
  await mine(mallory, 1);

  // 2) FRAUDE OFFLINE: Mallory assina DUAS transações diferentes com a MESMA chave W-OTS+ (`guardKey`)
  const victimAddr = await victim.wallet.newAddress('receber-offline');
  const accompliceAddr = await accomplice.wallet.newAddress('cumplice-offline');

  const txA = {
    coinbase: null,
    inputs: [{ prevTxid: fundTxid, prevIndex: 0, sig: new Uint8Array(304) }],
    outputs: [{ value: coinValue, addr: victimAddr }],
  };
  const txidA = await txidOf(txA);
  txA.inputs[0].sig = await wotsSign(mallory.wallet.master, guardKey.index, await sighash(txidA, 0));
  const txBytesA = encodeTx(txA);

  const txB = {
    coinbase: null,
    inputs: [{ prevTxid: fundTxid, prevIndex: 0, sig: new Uint8Array(304) }],
    outputs: [{ value: coinValue, addr: accompliceAddr }],
  };
  const txidB = await txidOf(txB);
  txB.inputs[0].sig = await wotsSign(mallory.wallet.master, guardKey.index, await sighash(txidB, 0));
  const txBytesB = encodeTx(txB);

  // Mallory consegue confirmar txB (para o cúmplice) na cadeia, dando calote na vítima
  assert.equal((await mallory.chain.addTx(txBytesB)).status, 'aceita');
  await mine(mallory, 1);

  // 3) Vítima percebe o calote e monta a prova de fraude SLASH (mesmo antes do prazo da caução vencer!)
  const fee = 50_000;
  const slashVictimAddr = await victim.wallet.newAddress('indenizacao');
  const { bytes: slashBytes, txidHex: slashTxid } = await buildSlashTx({
    bondTxidHex: bondTxid,
    bondIndex,
    bondValue: coinValue,
    txBytesA,
    inputIndexA: 0,
    txBytesB,
    inputIndexB: 0,
    victimAddr: slashVictimAddr,
    fee,
  });

  // Confirma que a codificação/decodificação v2 do SLASH preserva tudo
  const decodedSlash = decodeTx(slashBytes);
  assert.ok(decodedSlash.tx.slash);

  // O consenso aceita o SLASH imediatamente e minera o confisco no próximo bloco
  const slashRes = await mallory.chain.addTx(slashBytes);
  assert.equal(slashRes.status, 'aceita', `SLASH deveria ser aceito: ${slashRes.reason}`);
  await mine(mallory, 1);

  assert.ok(mallory.chain.txLoc.has(slashTxid), 'SLASH deve estar confirmado na cadeia');
  assert.equal(mallory.chain.utxo.has(`${bondTxid}:${bondIndex}`), false, 'Caução do fraudador deve ter sido confiscada');
  const indemnityUtxo = mallory.chain.utxo.get(`${slashTxid}:0`);
  assert.equal(indemnityUtxo.value, coinValue - fee, 'Vítima deve receber a indenização integral menos a taxa do minerador');
});

await test('SLASH com duas assinaturas iguais (falsa denúncia) é rejeitado', async () => {
  const bob = await device('bob');
  const watcher = await device('vigia');
  await mine(bob, 6);
  const guardAddr = await bob.wallet.newAddress('honesto');
  const guardKey = bob.wallet.state.keys[toHex(guardAddr)];
  const bondAmount = 20 * COIN;

  const { bytes: bondBytes, txidHex: bondTxid, bondIndex } = await bob.wallet.createBond(bob.chain, guardAddr, bondAmount, 10);
  assert.equal((await bob.chain.addTx(bondBytes)).status, 'aceita');
  await mine(bob, 1);

  const fakeTx = {
    coinbase: null,
    inputs: [{ prevTxid: fromHex(bondTxid), prevIndex: 0, sig: new Uint8Array(304) }],
    outputs: [{ value: bondAmount, addr: await watcher.wallet.newAddress('tentativa') }],
  };
  const fakeTxid = await txidOf(fakeTx);
  fakeTx.inputs[0].sig = await wotsSign(bob.wallet.master, guardKey.index, await sighash(fakeTxid, 0));
  const fakeBytes = encodeTx(fakeTx);

  const { bytes: badSlash } = await buildSlashTx({
    bondTxidHex: bondTxid,
    bondIndex,
    bondValue: bondAmount,
    txBytesA: fakeBytes,
    txBytesB: fakeBytes,
    victimAddr: await watcher.wallet.newAddress('roubo'),
  });
  const res = await bob.chain.addTx(badSlash);
  assert.equal(res.status, 'inválida');
  assert.match(res.reason, /distintas/i);
});

console.log(`\n${passed} testes da Fase 2 passaram.`);
