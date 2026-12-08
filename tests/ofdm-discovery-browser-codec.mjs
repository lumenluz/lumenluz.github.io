import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import '../src/vendor/ofdm-encoder-44100.js';
import '../src/vendor/ofdm-decoder-44100.js';
import '../src/vendor/ofdm-encoder-48000.js';
import '../src/vendor/ofdm-decoder-48000.js';
import {wrapDiscovery,unwrapDiscovery,encodeOfdmDiscovery,createOfdmDiscoveryDecoder,ofdmSupported} from '../src/transport/ofdm-discovery.js';
import {linkFrame,LINK} from '../src/transport/link.js';
import {encodeReceiveCode,encodeAck} from '../src/core/packets.js';
import {fragmentPacket,FragmentReceiver} from '../src/transport/fragments.js';
import {wrapFull,unwrapFull} from '../src/transport/ofdm-discovery.js';
import {bytesEqual} from '../src/core/bytes.js';
import {decodePacket,encodeSessionHello,encodeSessionOffer,encodeSessionAckSeen,encodeTxPacket} from '../src/core/packets.js';
import {createReceiptKey,signReceipt,verifyReceipt} from '../src/transport/payment-session.js';
const pins={44100:{encoder:"f669ef5731c137f3b7c1e69cef87ec34ec33949a",decoder:"5207aa29aa893a4cddf2647b99014569aec25f5d"},48000:{encoder:"e75103a29c315454f6079e7c4554155085e13530",decoder:"80b8df2a1d967320f1bd757c678a2083880163d9"}};
for(const rate of [44100,48000])for(const kind of ['encoder','decoder']){
 const b=Buffer.from(globalThis.LUMEN_OFDM_WASM[kind+'-'+rate],'base64');
 assert.equal(createHash('sha1').update('blob '+b.length+'\0').update(b).digest('hex'),pins[rate][kind]);
}
assert.equal(ofdmSupported(32000),false);
const nonce=Uint8Array.of(0,255,128,42,4,3,2,1),addr=Uint8Array.from({length:20},(_,i)=>i*13);
const offer=encodeReceiveCode([addr],Array.from({length:4},(_,j)=>Uint8Array.from({length:8},(_,i)=>255-i-j)));
for(const kind of Object.values(LINK)){
 const frame=linkFrame(kind,nonce,kind===LINK.OFFER?offer:undefined),bad=wrapDiscovery(frame);bad[7]^=1;assert.equal(unwrapDiscovery(bad),null);
 for(const rate of [44100,48000]){
  const wave=encodeOfdmDiscovery(frame,rate),got=[],rx=createOfdmDiscoveryDecoder(rate,b=>got.push(b));
  let pos=0,i=0;while(pos<wave.length){const n=[127,256,1024,1536][i++%4];rx.push(wave.subarray(pos,pos+n));pos+=n;}
  rx.push(new Float32Array(rate*2));rx.destroy();
  assert.ok(got.some(x=>bytesEqual(x,frame)),'exact OFDM frame '+kind+' at '+rate);assert.ok(got.every(x=>bytesEqual(x,frame)));
  console.log('OFDM DISCOVERY',kind,rate,frame.length,wave.length/rate);
 }
}

const payload=Uint8Array.from({length:1100},(_,i)=>(i*73+5)%256),transfer=await fragmentPacket(payload);
for(const rate of [44100,48000]){
 const collector=new FragmentReceiver(),got=[];const rx=createOfdmDiscoveryDecoder(rate,b=>got.push(b),{full:true});
 const frames=[...transfer.frames,encodeAck(new Uint8Array(32))];
 for(const frame of frames){const bad=wrapFull(frame);bad[7]^=1;assert.equal(unwrapFull(bad),null);assert.equal(unwrapDiscovery(wrapFull(frame)),null);const wave=encodeOfdmDiscovery(frame,rate,.8,true);for(let i=0;i<wave.length;i+=1024)rx.push(wave.subarray(i,i+1024));rx.push(new Float32Array(rate));}
 rx.destroy();assert.equal(got.length,frames.length);
 let result;for(let i=0;i<transfer.frames.length;i++){assert.ok(bytesEqual(got[i],frames[i]));const r=await collector.push(got[i]);if(r.packet)result=r.packet;}
 assert.ok(bytesEqual(result,payload));assert.ok(bytesEqual(got.at(-1),frames.at(-1)));console.log('FULL OFDM fragments and ACK',rate,'Hz',got.length);
}

import {directProofStatus} from '../src/transport/delivery.js';
const tip=Uint8Array.of(1,2,3,4,5,6,7,8),directAddress=encodeReceiveCode([addr],[tip]),directAck=encodeAck(new Uint8Array(32));
for(const rate of [44100,48000]){
 const frames=[directAddress,directAck],got=[],rx=createOfdmDiscoveryDecoder(rate,b=>got.push(b),{full:true});
 const lengths=[];for(const frame of frames){const wave=encodeOfdmDiscovery(frame,rate,.8,true);lengths.push(wave.length);for(let i=0;i<wave.length;i+=1024)rx.push(wave.subarray(i,i+1024));rx.push(new Float32Array(rate));}
 rx.destroy();assert.equal(got.length,2);assert.ok(got.every((x,i)=>bytesEqual(x,frames[i])));assert.equal(lengths[0],lengths[1]);assert.ok(lengths[0]/rate<2);console.log('DIRECT OFDM address and receipt',rate,lengths[0]/rate);
}
const chain={best:['0102030405060708'+'0'.repeat(48)],blocksAfterLocator:()=>({fork:0,blocks:[],complete:true})};
assert.ok(directProofStatus(chain,[tip]).ok);
assert.equal(directProofStatus(chain,[new Uint8Array(8)]).reason,'different-chain');
assert.equal(directProofStatus(chain,[]).reason,'unknown-tip');
chain.blocksAfterLocator=()=>({fork:0,blocks:[],complete:false});assert.equal(directProofStatus(chain,[tip]).reason,'incomplete-proof');
console.log('DIRECT PREFLIGHT: shared tip, unknown tip, divergent tip and incomplete proof');

const locator11=Array.from({length:11},(_,i)=>Uint8Array.from({length:8},(_,j)=>(i*31+j)&255));
const sparse=encodeReceiveCode([addr],locator11);
for(const rate of [44100,48000]){
 const got=[],rx=createOfdmDiscoveryDecoder(rate,b=>got.push(b),{full:true});
 const wave=encodeOfdmDiscovery(sparse,rate,.8,true);
 for(let i=0;i<wave.length;i+=1024)rx.push(wave.subarray(i,i+1024));rx.push(new Float32Array(rate));rx.destroy();
 assert.equal(got.length,1);assert.ok(bytesEqual(got[0],sparse));console.log('SPARSE LOCATOR',rate,sparse.length,'bytes',wave.length/rate,'seconds');
}

globalThis.nobleSchnorr = new Function(`${readFileSync(new URL('../src/vendor/noble-schnorr.js', import.meta.url), 'utf8')}; return nobleSchnorr;`)();
const session = { ...createReceiptKey(), nonce, address: addr };
const txid = Uint8Array.from({ length: 32 }, (_, i) => i);
const receipt = await signReceipt(session, txid, true);
const parsed = decodePacket(receipt);
assert.ok(await verifyReceipt(session, parsed));
assert.ok(!await verifyReceipt(session, { ...parsed, pending: false }));
assert.ok(!await verifyReceipt(session, { ...parsed, txid: new Uint8Array(32) }));
assert.ok(!await verifyReceipt({ ...session, address: new Uint8Array(20) }, parsed));
assert.ok(!await verifyReceipt({ ...session, nonce: new Uint8Array(8) }, parsed));
assert.ok(!await verifyReceipt({ ...session, ...createReceiptKey() }, parsed));
const quickFrames = [encodeSessionHello(nonce), encodeSessionOffer(nonce, session.publicKey, addr, locator11.slice(0, 6)),
  encodeTxPacket(Uint8Array.from({ length: 396 }, (_, i) => (i * 31) % 256)), receipt, encodeSessionAckSeen(parsed.signature)];
assert.deepEqual(decodePacket(quickFrames.at(-1)).tag, parsed.signature.subarray(0, 16));
for (const rate of [44100,48000]) {
  const decoded = [], rx = createOfdmDiscoveryDecoder(rate, bytes => decoded.push(bytes), { full: true });
  let airtime = 0;
  for (const frame of quickFrames) {
    const wave = encodeOfdmDiscovery(frame, rate, .8, true);
    airtime += wave.length / rate;
    for (let i = 0; i < wave.length; i += 1024) rx.push(wave.subarray(i, i + 1024));
    rx.push(new Float32Array(rate / 2));
  }
  rx.destroy();
  assert.deepEqual(decoded, quickFrames);
  assert.ok(airtime < 10);
  console.log('QUICK OFDM', rate, 'Hz', airtime.toFixed(3), 'seconds');
}

function modelAudio(samples, outputRate, inputRate, condition, seed) {
  const step = inputRate / outputRate, lag = Math.round(outputRate * .027);
  const length = Math.floor((samples.length - 1) / step);
  const output = new Float32Array(length + outputRate);
  let random = seed;
  for (let i = 0; i < length; i++) {
    const x = i * step, start = Math.floor(x), fraction = x - start;
    const sample = samples[start] * (1 - fraction) + samples[start + 1] * fraction;
    random = (Math.imul(random, 1664525) + 1013904223) >>> 0;
    const noise = (random / 2 ** 32 - .5) * condition.noise;
    output[i] = sample * condition.gain + noise + (i >= lag ? output[i - lag] * condition.echo : 0);
  }
  return output;
}

const roomModels = [
  { name: 'limpo', gain: 1, noise: 0, echo: 0 },
  { name: 'baixo', gain: .08, noise: .002, echo: 0 },
  { name: 'sala', gain: .3, noise: .012, echo: .13 },
  { name: 'eco forte', gain: .12, noise: .018, echo: .4 },
];
const results = Object.fromEntries(roomModels.map(({name}) => [name, {total:0,exact:0}]));
for (const sendRate of [44100,48000]) {
  const legacy = encodeOfdmDiscovery(linkFrame(LINK.PROBE,nonce),sendRate);
  for (const receiveRate of [44100,48000]) {
    for (const condition of roomModels) {
      for (const [i, frame] of quickFrames.entries()) {
        const signal = encodeOfdmDiscovery(frame,sendRate,.8,true);
        for (const seed of [11,29,47,83]) {
          const received=[];
          const rx=createOfdmDiscoveryDecoder(receiveRate,(bytes,profile)=>received.push({bytes,profile}),{full:true,onlyFull:true});
          const feed = data => {
            for(let offset=0;offset<data.length;offset+=1024)rx.push(data.subarray(offset,offset+1024));
          };
          if(i===0 && seed===11) {
            feed(modelAudio(legacy,receiveRate,sendRate,roomModels[0],seed));
            assert.equal(received.length,0,'o receptor padrão ignora a descoberta antiga');
          }
          feed(modelAudio(signal,receiveRate,sendRate,condition,seed));
          rx.destroy();
          assert.ok(received.every(({bytes,profile})=>profile==='ofdm-full' && bytesEqual(bytes,frame)));
          results[condition.name].total++;
          if(received.length)results[condition.name].exact++;
        }
      }
    }
  }
}
assert.equal(results.limpo.exact,results.limpo.total);
console.log('QUICK PCM CROSS-RATE',JSON.stringify(results));
