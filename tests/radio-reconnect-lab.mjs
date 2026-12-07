import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { Chain, memoryChainStore } from '../src/core/chain.js';
import { NET } from '../src/core/params.js';
import { encodeBlock, encodeHeader, hashMeetsTarget } from '../src/core/block.js';
import { decodePacket } from '../src/core/packets.js';
import { radioImport, radioReply, radioRequest } from '../src/transport/radio.js';

const seed = 3119020147;
const clients = 256;
const net = { ...NET, id: 'qa-reconexao', powLimitBits: 4 };
const newChain = () => new Chain(memoryChainStore(), { net, clock: () => net.genesisTime + 1500 }).init();
function randomFor(s) {
  return n => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return Math.floor(s / 2 ** 32 * n); };
}
async function branch(id, height) {
  const chain = await newChain();
  const addr = new Uint8Array(20).fill(id);
  for (let step = 1; step <= height; step++) {
    const template = await chain.template(addr);
    const header = { ...template.header, time: net.genesisTime + 60 * step };
    for (let nonce = 0; ; nonce++) {
      new DataView(header.nonce.buffer).setUint32(0, nonce);
      const hash = createHash('sha256').update(encodeHeader(header)).digest();
      if (hashMeetsTarget(hash, template.target)) break;
    }
    assert.equal((await chain.addBlock(encodeBlock(header, template.txs))).status, 'aceito');
  }
  return chain;
}
const [first, second, third, common] = await Promise.all([branch(1,6), branch(2,9), branch(3,12), branch(4,18)]);
const partitions = [first,second,third];
const expected = common.issuance();
const start = performance.now();
const results = await Promise.all(Array.from({length:clients}, async (_, index) => {
  const random = randomFor(seed ^ Math.imul(index + 1, 0x9e3779b9));
  const local = await newChain();
  const partition = partitions[index % partitions.length];
  await local.importBlocks(partition.allBlocks());
  assert.equal(local.tipHex,partition.tipHex);
  let requests = 0, missed = 0, duplicated = 0;
  let cursor, previous;
  while (local.tipHex !== common.tipHex && requests < 75) {
    requests++;
    const request = decodePacket(radioRequest(local, cursor));
    const { packet } = radioReply(common, request.hashes, 475);
    if (random(5) === 0) { missed++; continue; }
    const result = await radioImport({ chain: local }, packet, 'som');
    assert.ok(result.valid && result.cursor, `nó ${index} sem progresso no pedido ${requests}`);
    if (previous && random(4) === 0) {
      const { counts } = await radioImport({ chain: local }, previous, 'som');
      assert.equal(counts.aceito ?? 0, 0);
      duplicated++;
    }
    cursor = result.cursor;
    previous = packet;
  }
  assert.equal(local.tipHex, common.tipHex);
  assert.deepEqual(local.issuance(),expected);
  assert.equal(local.orphans.size,0);
  return { partitionHeight: partition.height, requests, missed, duplicated };
}));
const total = name => results.reduce((sum,result)=>sum+result[name],0);
console.log(JSON.stringify({
  seed, clients,
  partitions: partitions.map(p => ({ height: p.height, nodes: results.filter(result => result.partitionHeight === p.height).length })),
  converged: results.length, selectedHeight: common.height,
  requests: total('requests'), droppedResponses: total('missed'), duplicateResponses: total('duplicated'),
  hostMs: Math.round(performance.now() - start), environment: 'in-memory',
}));
