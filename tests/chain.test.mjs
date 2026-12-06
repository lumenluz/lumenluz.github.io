// Testes da Cadeia de Luz — inclui o PORTÃO DA FASE 1:
// "3 aparelhos separados voltam a concordar na mesma cadeia".
// Rode com: node tests/chain.test.mjs
import assert from 'node:assert/strict';
import { Chain, memoryChainStore } from '../src/core/chain.js';
import { KeyWallet, memoryKeyStore } from '../src/core/keys.js';
import { NETWORKS, COIN, blockReward } from '../src/core/params.js';
import { encodeBlock, encodeHeader, hashMeetsTarget, merkleRoot } from '../src/core/block.js';
import { encodeTx, txidOf, sighash, decodeTx } from '../src/core/tx.js';
import { wotsSign } from '../src/core/wots.js';
import { encodeLocator, encodeBlocks, encodeTxPacket, encodePayment, encodeReceiveCode, encodeAck, decodePacket } from '../src/core/packets.js';
import { toHex, fromHex } from '../src/core/bytes.js';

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

/** Sincronização como no app: B manda "meu ponto"; A responde com os blocos que faltam. */
async function sync(from, to) {
  const loc = decodePacket(encodeLocator(to.chain.locator()));
  let rounds = 0;
  for (;;) {
    const { blocks, complete } = from.chain.blocksAfterLocator(loc.hashes, 30_000);
    const pkt = decodePacket(encodeBlocks(blocks));
    await to.chain.importBlocks(pkt.blocks);
    for (const m of from.chain.mempool.values()) await to.chain.addTx(m.bytes);
    if (complete || ++rounds > 50) break;
    loc.hashes = to.chain.locator();
  }
}

const utxoFingerprint = (c) => [...c.utxo.keys()].sort().join('|');

console.log('LUMEN — testes da Cadeia de Luz (rede de teste)');

await test('recompensa e halving: 50 → 25 LMN a cada 210.000 blocos', async () => {
  assert.equal(blockReward(1), 50 * COIN);
  assert.equal(blockReward(210_000), 50 * COIN);
  assert.equal(blockReward(210_001), 25 * COIN);
  let total = 0;
  for (let era = 0; era < 64; era++) total += blockReward(1 + era * 210_000) * 210_000;
  assert.ok(total <= 21_000_000 * COIN, 'oferta máxima respeitada');
  console.log(`      oferta total final: ${(total / COIN).toLocaleString('pt-BR')} LMN`);
});

const A = await device('A'), B = await device('B', 7), C = await device('C', 13);

await test('mineração: blocos aceitos, recompensa amadurece', async () => {
  await mine(A, 6);
  assert.equal(A.chain.height, 6);
  const bal = A.wallet.balance(A.chain);
  assert.equal(bal.spendable + bal.immature, 6 * 50 * COIN);
  assert.ok(bal.spendable > 0 && bal.immature > 0);
});

await test('sincronização por "meu ponto" + pacote de blocos', async () => {
  await sync(A, B); await sync(A, C);
  assert.equal(B.chain.tipHex, A.chain.tipHex);
  assert.equal(C.chain.tipHex, A.chain.tipHex);
});

let payTx;
await test('pagamento com troco por pacote de som: A → B 7,5 LMN', async () => {
  const [addrB] = await B.wallet.receiveAddresses(B.chain, 1);
  const { bytes } = await A.wallet.pay(A.chain, addrB, 7.5 * COIN, 1000);
  payTx = bytes;
  const pkt = decodePacket(encodeTxPacket(bytes));
  const r = await B.chain.addTx(pkt.tx);
  assert.equal(r.status, 'aceita');
  assert.equal(B.wallet.balance(B.chain).incoming, 7.5 * COIN);
  const ra = await A.chain.addTx(bytes);
  assert.equal(ra.status, 'aceita');
  const { tx } = decodeTx(bytes);
  assert.equal(tx.outputs.length, 2, 'tem troco');
  await mine(B, 1);
  assert.equal(B.wallet.balance(B.chain).spendable >= 7.5 * COIN, true);
});

await test('PORTÃO DA FASE 1: 3 aparelhos separados voltam a concordar', async () => {
  await sync(B, A); await sync(B, C);
  // partição: cada um minera sozinho, com relógios diferentes
  await mine(A, 3); await mine(B, 5); await mine(C, 2);
  assert.notEqual(A.chain.tipHex, B.chain.tipHex);
  assert.notEqual(B.chain.tipHex, C.chain.tipHex);
  // reencontro em ordem qualquer (como pen drive passando de mão em mão)
  await sync(C, A); await sync(A, C); await sync(B, C); await sync(C, A); await sync(A, B);
  assert.equal(A.chain.tipHex, B.chain.tipHex);
  assert.equal(B.chain.tipHex, C.chain.tipHex);
  assert.equal(utxoFingerprint(A.chain), utxoFingerprint(B.chain));
  assert.equal(utxoFingerprint(B.chain), utxoFingerprint(C.chain));
  console.log(`      todos na altura ${A.chain.height}, ponta ${A.chain.tipHex.slice(0, 16)}…`);
  // o pagamento A→B continua valendo na cadeia vencedora
  const txid = toHex(await txidOf(decodeTx(payTx).tx));
  assert.ok(A.chain.txLoc.has(txid), 'pagamento confirmado na cadeia final');
});

await test('gasto duplo: duas versões em galhos diferentes — só uma sobrevive', async () => {
  const P = await device('P', 3), Q = await device('Q', 5);
  await sync(A, P); await sync(A, Q);
  // A trapaceia: assina à mão duas transações diferentes gastando a MESMA moeda (reuso de chave)
  const coin = A.wallet.coins(A.chain).spendable[0];
  const key = A.wallet.state.keys[coin.addrHex];
  const [h, i] = coin.key.split(':');
  const make = async (dest) => {
    const tx = { coinbase: null, inputs: [{ prevTxid: fromHex(h), prevIndex: +i, sig: new Uint8Array(304) }], outputs: [{ value: coin.value - 1000, addr: dest }] };
    const id = await txidOf(tx);
    tx.inputs[0].sig = await wotsSign(A.wallet.master, key.index, await sighash(id, 0));
    return encodeTx(tx);
  };
  const tx1 = await make(await P.wallet.newAddress()), tx2 = await make(await Q.wallet.newAddress());
  assert.equal((await P.chain.addTx(tx1)).status, 'aceita');
  assert.equal((await Q.chain.addTx(tx2)).status, 'aceita');
  assert.equal((await P.chain.addTx(tx2)).status, 'conflito', 'mesmo aparelho recusa a segunda versão');
  await mine(P, 1); await mine(Q, 2);
  await sync(Q, P); await sync(P, Q);
  assert.equal(P.chain.tipHex, Q.chain.tipHex);
  const id1 = toHex(await txidOf(decodeTx(tx1).tx)), id2 = toHex(await txidOf(decodeTx(tx2).tx));
  assert.ok(P.chain.txLoc.has(id2) && !P.chain.txLoc.has(id1), 'vale a versão da cadeia mais pesada');
  assert.ok(!P.chain.mempool.has(id1), 'a versão perdedora não volta para a mempool');
  assert.equal(P.wallet.balance(P.chain).spendable + P.wallet.balance(P.chain).incoming, 0, 'quem aceitou a versão perdedora fica sem — por isso se espera confirmações');
});

await test('blocos inválidos são recusados (recompensa inflada, PoW falsa, horário velho)', async () => {
  const D = await device('D');
  await sync(A, D);
  D.now += 60;
  const tpl = await D.chain.template(await D.wallet.minerAddress());
  // recompensa inflada
  const cb = decodeTx(tpl.txs[0]).tx;
  cb.outputs[0].value += 1;
  const cbBytes = encodeTx(cb);
  const header = { ...tpl.header, merkle: await merkleRoot([await txidOf(cb), ...tpl.txs.slice(1).map((b) => null)].filter(Boolean)) };
  const solve = async (hdr) => {
    const hb = encodeHeader(hdr);
    for (let n = 0; ; n++) {
      hb[80] = n & 255; hb[79] = (n >>> 8) & 255;
      if (hashMeetsTarget(new Uint8Array(await crypto.subtle.digest('SHA-256', hb)), tpl.target)) return { ...hdr, nonce: hb.slice(73, 81) };
    }
  };
  const r1 = await D.chain.addBlock(encodeBlock(await solve(header), [cbBytes]));
  assert.equal(r1.status, 'inválido'); assert.match(r1.reason, /recompensa/);
  // PoW falsa: nonce que não satisfaz o alvo
  let bad;
  for (let n = 0; ; n++) {
    const hb = tpl.headerBytes.slice(); hb[80] = n;
    if (!hashMeetsTarget(new Uint8Array(await crypto.subtle.digest('SHA-256', hb)), tpl.target)) { bad = hb; break; }
  }
  const r2 = await D.chain.addBlock(encodeBlock({ ...tpl.header, nonce: bad.slice(73, 81) }, tpl.txs));
  assert.equal(r2.status, 'inválido'); assert.match(r2.reason, /trabalho/);
  // horário anterior à mediana
  const old = await solve({ ...tpl.header, time: NET.genesisTime });
  const r3 = await D.chain.addBlock(encodeBlock(old, tpl.txs));
  assert.equal(r3.status, 'inválido'); assert.match(r3.reason, /mediana/);
});

await test('restaurar pela frase reencontra as moedas', async () => {
  const phrase = B.wallet.state.phrase;
  const before = B.wallet.balance(B.chain).spendable + B.wallet.balance(B.chain).immature;
  const R = new KeyWallet(memoryKeyStore());
  await R.restore(phrase, B.chain);
  const after = R.balance(B.chain).spendable + R.balance(B.chain).immature;
  assert.equal(after, before);
});

await test('carga da cadeia salva (reabrir o app)', async () => {
  const store = memoryChainStore();
  const E = { now: A.now };
  const c1 = await new Chain(store, { net: NET, clock: () => E.now }).init();
  await c1.importBlocks(A.chain.allBlocks());
  const c2 = await new Chain(store, { net: NET, clock: () => E.now }).init();
  assert.equal(c2.tipHex, A.chain.tipHex);
  assert.equal(utxoFingerprint(c2), utxoFingerprint(A.chain));
});

await test('pagamento por luz leva junto o troco ainda não confirmado (bug "não chegou")', async () => {
  // A paga B duas vezes seguidas sem minerar: o 2º pagamento gasta o troco do 1º.
  // B só capta o 2º (o 1º nunca chegou a ele). Antes: "pendente" para sempre. Agora: aceito.
  const P = await device('P', 0);
  const Q = await device('Q', 0);
  await mine(P, NET.coinbaseMaturity + 2);
  await sync(P, Q);
  for (const m of [...Q.chain.mempool.keys()]) Q.chain.mempool.delete(m);
  const qAddr = (await Q.wallet.receiveAddresses(Q.chain, 1))[0];
  const all = P.wallet.balance(P.chain).spendable;
  const first = await P.wallet.pay(P.chain, qAddr, all - COIN - 10_000, 10_000); // sobra 1 LMN de troco, não confirmado
  assert.equal((await P.chain.addTx(first.bytes)).status, 'aceita');
  const before = P.wallet.balance(P.chain).spendable;
  const second = await P.wallet.pay(P.chain, qAddr, COIN / 2, 10_000);
  assert.equal((await P.chain.addTx(second.bytes)).status, 'aceita');
  // sem o pacote: o 2º sozinho fica pendente no recebedor
  const lone = Q.chain;
  const old = decodePacket(encodeTxPacket(second.bytes));
  const rOld = await lone.addTx(old.tx);
  assert.equal(rOld.status, 'pendente', 'sem dependências deveria ficar pendente');
  lone.pendingTx.clear();
  // com o pacote: dependência + pagamento, nessa ordem
  const pkg = P.chain.packageFor(second.txidHex);
  assert.ok(pkg.length >= 2, `pacote deveria trazer o troco anterior (veio ${pkg.length})`);
  const p = decodePacket(encodePayment(pkg));
  for (const dep of p.txs.slice(0, -1)) await Q.chain.addTx(dep);
  const r = await Q.chain.addTx(p.tx);
  assert.equal(r.status, 'aceita', r.reason);
  assert.equal(r.txidHex, second.txidHex);
  void before;
});

await test('MODO AVIÃO: moedas mineradas offline — o pagamento leva a prova e confirma', async () => {
  // P minera sozinho, sem nunca ter falado com Q. Q mostra o código (com o ponto da cadeia dele),
  // P paga levando os blocos que faltam a Q, Q confere, minera e confirma; P sincroniza e vê.
  const P = await device('P2', 0);
  const Q = await device('Q2', 0);
  await mine(P, NET.coinbaseMaturity + 3);
  const code = decodePacket(encodeReceiveCode((await Q.wallet.receiveAddresses(Q.chain, 1)), Q.chain.locator(4)));
  assert.ok(code.locator.length >= 1, 'código leva o ponto da cadeia');
  const { bytes, txidHex } = await P.wallet.pay(P.chain, code.addrs[0], 5 * COIN, 10_000);
  await P.chain.addTx(bytes);
  // sem a prova: pendente (o bug relatado)
  const sem = decodePacket(encodePayment(P.chain.packageFor(txidHex)));
  assert.equal((await Q.chain.addTx(sem.tx)).status, 'pendente');
  Q.chain.pendingTx.clear();
  // com a prova
  const proof = P.chain.blocksAfterLocator(code.locator, 24_000);
  assert.ok(proof.complete && proof.blocks.length === P.chain.height, `prova completa (${proof.blocks.length} blocos)`);
  const pkt = decodePacket(encodePayment(P.chain.packageFor(txidHex), proof.blocks));
  await Q.chain.importBlocks(pkt.blocks);
  for (const dep of pkt.txs.slice(0, -1)) await Q.chain.addTx(dep);
  const r = await Q.chain.addTx(pkt.tx);
  assert.equal(r.status, 'aceita', r.reason);
  assert.equal(Q.wallet.balance(Q.chain).incoming, 5 * COIN);
  Q.now = P.now;
  await mine(Q, 1);
  assert.equal(Q.chain.txLoc.has(txidHex), true, 'confirmado na cadeia de quem recebeu');
  assert.equal(Q.wallet.balance(Q.chain).spendable, 5 * COIN);
  await sync(Q, P);
  assert.equal(P.chain.tipHex, Q.chain.tipHex, 'quem pagou recebe o bloco ao sincronizar');
  assert.equal(P.chain.txLoc.has(txidHex), true, 'quem pagou vê confirmado');
});

await test('segurança: entradas duplicadas e bytes extras são recusados antes de entrar na mempool', async () => {
  const dev = await device('duplicatas');
  const inp = { prevTxid: new Uint8Array(32).fill(7), prevIndex: 0, sig: new Uint8Array(304) };
  const malformed = encodeTx({ inputs: [inp, inp], outputs: [{ value: 1, addr: new Uint8Array(20) }] });
  const r = await dev.chain.addTx(malformed);
  assert.equal(r.status, 'inválida'); assert.match(r.reason, /Entrada repetida/);
  const validShape = encodeTx({ inputs: [inp], outputs: [{ value: 1, addr: new Uint8Array(20) }] });
  const trailing = new Uint8Array(validShape.length + 1); trailing.set(validShape);
  assert.equal((await dev.chain.addTx(trailing)).status, 'inválida');
  assert.equal(dev.chain.pendingTx.size, 0);
});

await test('segurança: fila de dependências desconhecidas é limitada', async () => {
  const dev = await device('limite');
  dev.chain.maxPendingTx = 3;
  for (let i = 0; i < 3; i++) {
    const bytes = encodeTx({ inputs: [{ prevTxid: new Uint8Array(32).fill(i+1), prevIndex: 0, sig: new Uint8Array(304) }], outputs: [{ value: 1, addr: new Uint8Array(20) }] });
    assert.equal((await dev.chain.addTx(bytes)).status, 'pendente');
  }
  const excess = encodeTx({ inputs: [{ prevTxid: new Uint8Array(32).fill(9), prevIndex: 0, sig: new Uint8Array(304) }], outputs: [{ value: 1, addr: new Uint8Array(20) }] });
  assert.equal((await dev.chain.addTx(excess)).status, 'inválida');
  assert.equal(dev.chain.pendingTx.size, 3);
});

await test('segurança: dois pagamentos simultâneos não reutilizam chave de uso único na mesma instância', async () => {
  const P = await device('concorrência');
  await mine(P, NET.coinbaseMaturity + 1);
  const dest1 = new Uint8Array(20).fill(1), dest2 = new Uint8Array(20).fill(2);
  const amount = P.wallet.balance(P.chain).spendable;
  const result = await Promise.allSettled([P.wallet.pay(P.chain, dest1, amount), P.wallet.pay(P.chain, dest2, amount)]);
  assert.equal(result.filter(x => x.status === 'fulfilled').length, 1);
  assert.equal(result.filter(x => x.status === 'rejected').length, 1);
  const signed = result.find(x => x.status === 'fulfilled').value;
  assert.equal((await P.chain.addTx(signed.bytes)).status, 'aceita');
  assert.equal((await P.chain.addTx(signed.bytes)).status, 'duplicada');
});

await test('segurança: assinatura corrompida no armazenamento é rejeitada na reabertura', async () => {
  const P = await device('disco');
  await mine(P, NET.coinbaseMaturity + 1);
  const { bytes } = await P.wallet.pay(P.chain, new Uint8Array(20).fill(4), COIN);
  assert.equal((await P.chain.addTx(bytes)).status, 'aceita');
  await mine(P);
  const block = P.chain.tip.bytes.slice();
  const lenCb = (block[83] << 8) | block[84];
  const firstInputSignature = 85 + lenCb + 2 + 2 + 33;
  block[firstInputSignature] ^= 1; // cabeçalho e txid não mudam; só a assinatura
  const store = memoryChainStore();
  for (let h = 1; h < P.chain.height; h++) {
    const e = P.chain.entryAt(h);
    await store.saveBlock(e.hex, e.bytes, h);
  }
  await store.saveBlock(P.chain.tipHex, block, P.chain.height);
  const restored = await new Chain(store, { net: NET, clock: () => P.now }).init();
  assert.equal(restored.height, P.chain.height - 1);
});

await test('segurança: transporte rejeita truncamento, campos falsos e bytes excedentes', async () => {
  const packets = [
    encodeLocator([new Uint8Array(8)]),
    encodeAck(new Uint8Array(32)),
    encodeBlocks([A.chain.entryAt(1).bytes]),
    encodePayment([payTx]),
    encodePayment([payTx], [A.chain.entryAt(1).bytes]),
  ];
  for (const p of packets) {
    assert.doesNotThrow(() => decodePacket(p));
    for (let i = 0; i < p.length; i++) assert.throws(() => decodePacket(p.slice(0, i)));
    const trailing = new Uint8Array(p.length + 1); trailing.set(p);
    assert.throws(() => decodePacket(trailing));
  }
  const receive = encodeReceiveCode([new Uint8Array(20)], [new Uint8Array(8)]);
  assert.equal(decodePacket(receive).locator.length, 1);
  assert.throws(() => decodePacket(receive.slice(0, -1)));
  assert.throws(() => decodePacket(Uint8Array.of(76, 77, 2, 2, 0)));
  assert.throws(() => decodePacket(Uint8Array.of(76, 77, 2, 18, 255, 255)));
});

await test('LAB: conversa PCM offline entre duas carteiras, prova, perda, reparo, recibo e reenvio', async()=>{
  const {createReceiptSession,readReceiptSession}=await import('../src/transport/session.js');
  const {pairingHint,matchesPairingHint}=await import('../src/transport/conversation.js');
  const {fragmentPacket,FragmentReceiver,decodeRepair}=await import('../src/transport/fragments.js');
  const {modulate,Demodulator}=await import('../src/transport/modem.js');
  const P=await device('PCM-P'), Q=await device('PCM-Q');
  await mine(P,NET.coinbaseMaturity+2);Q.now=P.now;
  const air=(packet,fromRate,toRate)=>{
    const pcm=modulate(packet,'normal',fromRate,{volume:0.65});
    const len=Math.floor((pcm.length-1)*toRate/fromRate);
    const resampled=new Float32Array(len);
    for(let i=0;i<len;i++){const x=i*fromRate/toRate,j=Math.floor(x),f=x-j;resampled[i]=pcm[j]*(1-f)+pcm[j+1]*f;}
    const got=[];
    const demod=new Demodulator(toRate,'normal',{onPacket:b=>got.push(b)});
    for(let i=0;i<len;i+=1024)demod.push(resampled.subarray(i,i+1024));
    demod.push(new Float32Array(Math.round(toRate*.25)));
    assert.equal(got.length,1,'PCM must yield exactly one packet');assert.deepEqual(got[0],packet);return got[0];
  };
  const address=(await Q.wallet.receiveAddresses(Q.chain,1))[0];
  const receiver=await createReceiptSession(address,Q.chain.locator(4));
  const hello=air(receiver.hello,48000,44100);
  const sender=await readReceiptSession(hello);
  assert.equal(sender.fingerprint,receiver.fingerprint);
  assert.ok(matchesPairingHint(air(await pairingHint(hello),44100,48000),await pairingHint(receiver.hello)));
  const value=COIN, fee=1000;
  const pay=await P.wallet.pay(P.chain,sender.addrs[0],value,fee);
  assert.equal((await P.chain.addTx(pay.bytes)).status,'aceita');
  const proof=P.chain.blocksAfterLocator(sender.locator,24000);assert.ok(proof.complete);
  const pkg=encodePayment(P.chain.packageFor(pay.txidHex),proof.blocks);
  const tx=await fragmentPacket(pkg),rx=new FragmentReceiver();
  assert.ok(tx.frames.length>2);let r;
  for(let i=0;i<tx.frames.length;i++){if(i===1)continue;r=await rx.push(air(tx.frames[i],44100,48000));}
  assert.equal(r.packet,undefined);
  const repair=air(rx.repair(r.key),48000,44100);
  assert.deepEqual(decodeRepair(repair,tx),[1]);
  r=await rx.push(air(tx.frames[1],44100,48000));assert.deepEqual(r.packet,pkg);
  const payment=decodePacket(r.packet);
  await Q.chain.importBlocks(payment.blocks);
  for(const dep of payment.txs.slice(0,-1))await Q.chain.addTx(dep);
  assert.equal((await Q.chain.addTx(payment.tx)).status,'aceita');
  assert.equal(Q.wallet.balance(Q.chain).incoming,value);
  const receipt=air(await receiver.receipt(fromHex(pay.txidHex)),48000,44100);
  assert.equal(await sender.verify(receipt,fromHex(pay.txidHex)),true);
  assert.equal(Q.chain.txLoc.has(pay.txidHex),false,'receipt is not block finality');
  assert.equal((await Q.chain.addTx(payment.tx)).status,'duplicada');
  assert.equal(Q.wallet.balance(Q.chain).incoming,value,'no duplicate credit');
  await mine(Q,1);
  assert.ok(Q.chain.txLoc.has(pay.txidHex));
  await sync(Q,P);assert.equal(P.chain.tipHex,Q.chain.tipHex);
});
console.log(`\n${passed} testes passaram.`);
