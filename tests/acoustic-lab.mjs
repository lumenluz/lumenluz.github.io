import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {AutoDemodulator,modulate,PROFILES,estimateSeconds} from '../src/transport/modem.js';
import {FragmentReceiver,fragmentPacket,decodeRepair,FRAGMENT_BYTES} from '../src/transport/fragments.js';
import {encodeReceiveCode,encodePair,encodeAck,encodePayment,decodePacket,PKT} from '../src/core/packets.js';
import {handlePacket} from '../src/transport/delivery.js';
import {Chain,memoryChainStore} from '../src/core/chain.js';
import {KeyWallet,memoryKeyStore} from '../src/core/keys.js';
import {NETWORKS,COIN} from '../src/core/params.js';
import {encodeBlock,hashMeetsTarget} from '../src/core/block.js';
import {bytesEqual,toHex,fromHex} from '../src/core/bytes.js';
const out='qa-acoustic';await mkdir(out,{recursive:true});
const seed=0x1b0ff1ce;
function random(s){return()=>{s=(Math.imul(s,1664525)+1013904223)>>>0;return s/4294967296;};}
const randomBytes=(r,n)=>Uint8Array.from({length:n},()=>Math.floor(r()*256));
const names=Object.keys(PROFILES),rows=[],failed=[],wrong=[];
function channel(src,srIn,srOut,o,r){
  const step=srIn/srOut*o.speed,delay=Math.round(o.echoDelay*srOut),prefix=Math.floor(r()*srOut*.12),n=Math.floor(src.length/step),y=new Float32Array(n+prefix+Math.round(srOut*.35));
  const std=.45*10**(-o.snr/20);let lp=0;
  for(let j=0,t=0;j<n;j++,t+=step*(1+o.flutter*Math.sin(j/srOut*4))){
    const i=Math.floor(t),f=t-i;if(i+1>=src.length)break;
    const v=src[i]*(1-f)+src[i+1]*f;
    const noise=(r()+r()+r()+r()-2)*1.732*std;
    lp=.65*lp+.35*noise;
    const k=j+prefix,echo=k-delay>=prefix?y[k-delay]*o.echo:0;
    y[k]=Math.max(-o.clip,Math.min(o.clip,o.gain*(v+noise*.75+lp*.25)+echo));
  }
  return y;
}
function decode(y,sr,r){
  const packets=[],d=new AutoDemodulator(sr,{onPacket:b=>packets.push(b)});d.setSensitivity(.0004);
  for(let p=0;p<y.length;){const size=[128,256,512,1024,2048][Math.floor(r()*5)];d.push(y.subarray(p,p+size));p+=size;}
  return packets;
}
function passBytes(packet,profile,srIn,srOut,o,r){return decode(channel(modulate(packet,profile,srIn,{volume:.7}),srIn,srOut,o,r),srOut,r);}
const clean={speed:1,flutter:0,snr:42,gain:1,echo:0,echoDelay:.03,clip:1};
const tiers={clean:{total:0,ok:0},ordinary:{total:0,ok:0},stress:{total:0,ok:0}};
const requested=Number(process.env.LUMEN_ACOUSTIC_CASES||1200);
for(let i=0;i<requested;i++){
  const r=random(seed+i),profile=names[i%3],tier=['clean','ordinary','stress'][Math.floor(i/3)%3];
  const srIn=[12000,16000,44100,48000][Math.floor(i/9)%4],srOut=[12000,16000,44100,48000][Math.floor(i/36)%4];
  const addr=randomBytes(r,20),kind=['pair','address','ack'][Math.floor(i/144)%3];
  const packet=kind==='pair'?encodePair(addr):kind==='ack'?encodeAck(randomBytes(r,32)):encodeReceiveCode([addr],Array.from({length:i%5},()=>randomBytes(r,8)));
  const o={...clean};
  if(tier==='ordinary')Object.assign(o,{speed:1+(r()-.5)*.01,snr:16+r()*14,gain:[.015,.06,.25,1][i%4],echo:profile==='rapido'?0:r()*.18,echoDelay:.008+r()*.02,clip:.7});
  if(tier==='stress')Object.assign(o,{speed:1+(r()-.5)*.05,flutter:r()*.008,snr:4+r()*12,gain:[.008,.025,.3,1][i%4],echo:r()*.5,echoDelay:.01+r()*.05,clip:.35});
  const got=passBytes(packet,profile,srIn,srOut,o,r);
  const ok=got.some(b=>bytesEqual(b,packet));
  if(got.some(b=>!bytesEqual(b,packet)))wrong.push({i,tier,profile});
  tiers[tier].total++;if(ok)tiers[tier].ok++;
  const row={i,kind,tier,profile,srIn,srOut,bytes:packet.length,ok,conditions:o};rows.push(row);if(!ok)failed.push(row);
  if((i+1)%100===0)console.log('PCM',i+1,JSON.stringify(tiers));
}
// Packet reassembly scenarios exercise loss, shuffled delivery, duplicates and repair.
let fragmentsOk=0;
for(let i=0;i<1200;i++){
  const r=random(seed+0x10000+i),packet=randomBytes(r,[161,363,800,1600,4000,24000][i%6]);
  const transfer=await fragmentPacket(packet),receiver=new FragmentReceiver();
  const order=transfer.frames.map((_,j)=>j);
  for(let k=order.length-1;k>0;k--){const j=Math.floor(r()*(k+1));[order[k],order[j]]=[order[j],order[k]];}
  const missing=new Set(order.slice(0,Math.min(order.length-1,1+i%5)));
  let result,key;
  for(const j of order){if(missing.has(j))continue;result=await receiver.push(transfer.frames[j]);key=result.key;assert.ok(!result.packet);if(r()<.4)assert.ok(!(await receiver.push(transfer.frames[j])).packet);}
  const repair=receiver.repair(key);assert.deepEqual(decodeRepair(repair,transfer),[...missing].sort((a,b)=>a-b));
  for(const j of decodeRepair(repair,transfer))result=await receiver.push(transfer.frames[j]);
  assert.ok(bytesEqual(result.packet,packet),'reassembled packet must match exactly');
  assert.equal((await receiver.push(transfer.frames[0])).duplicate,true);
  fragmentsOk++;
}
// Rejection of malformed fragments, bit flips and missing payload.
let rejected=0;
for(let i=0;i<120;i++){
  const r=random(seed+0x20000+i),packet=randomBytes(r,363),t=await fragmentPacket(packet),receiver=new FragmentReceiver();
  const frames=t.frames.map(b=>b.slice());
  frames[i%frames.length][frames[i%frames.length].length-1]^=1;
  await assert.rejects(async()=>{for(const f of frames)await receiver.push(f);},/Integridade/);rejected++;
}
// Negative acoustic cases: truncated packet, silence, random noise. No validated packet may emerge.
for(let i=0;i<120;i++){
  const r=random(seed+0x30000+i),sr=12000,packet=encodePair(randomBytes(r,20));
  const wav=modulate(packet,names[i%3],sr);const y=i%3===0?wav.slice(0,Math.floor(wav.length*.45)):i%3===1?new Float32Array(sr*3):Float32Array.from({length:sr*3},()=>r()*.16-.08);
  assert.equal(decode(y,sr,r).length,0,'truncated/noise input must not deliver');rejected++;
}
const report={seed,pcm:tiers,pcmFailures:failed.length,incorrectPackets:wrong,fragmentScenarios:fragmentsOk,negativeScenarios:rejected,rows};
await writeFile(out+'/matrix.json',JSON.stringify(report,null,2));
console.log('LAB MATRIX',JSON.stringify({...report,rows:undefined}));
assert.equal(wrong.length,0,'no wrong bytes accepted');
assert.equal(tiers.clean.ok,tiers.clean.total,'all clean channel tests must pass');
assert.ok(tiers.ordinary.ok>=tiers.ordinary.total*.97,'ordinary channel must pass at least 97% without retries');
// Stress is a measurement, not a promise; a failure is included in the report.
// Real WOTS transaction, independent wallets/stores, mined proof, actual PCM for every frame.
// Reduced difficulty/maturity applies ONLY to isolated test networks.
const net={...NETWORKS.teste,powLimitBits:8,coinbaseMaturity:2};
async function device(){let now=net.genesisTime+60;const chain=await new Chain(memoryChainStore(),{net,clock:()=>now}).init();const wallet=new KeyWallet(memoryKeyStore());await wallet.createNew();return{chain,wallet,advance:()=>now+=60};}
async function mine(dev,n){for(let j=0;j<n;j++){dev.advance();const tpl=await dev.chain.template(await dev.wallet.minerAddress(),'acoustic laboratory');const hdr=tpl.headerBytes.slice();for(let nonce=0;;nonce++){new DataView(hdr.buffer).setUint32(77,nonce);const hash=new Uint8Array(await crypto.subtle.digest('SHA-256',hdr));if(hashMeetsTarget(hash,tpl.target)){assert.equal((await dev.chain.addBlock(encodeBlock({...tpl.header,nonce:hdr.slice(73,81)},tpl.txs))).status,'aceito');break;}}}}
const e2e=[];
for(let k=0;k<3;k++){
  const a=await device(),b=await device();await mine(a,4);
  if(k===0)await b.chain.importBlocks(a.chain.allBlocks());
  const r=random(seed+0x40000+k),address=(await b.wallet.receiveAddresses(b.chain,1))[0];
  const link=(p,profile)=>{const got=passBytes(p,profile,16000,12000,{...clean,snr:24,gain:.2},r);assert.ok(got.some(x=>bytesEqual(x,p)),'PCM end-to-end failed');return got.find(x=>bytesEqual(x,p));};
  const hello=decodePacket(link(encodeReceiveCode([address],b.chain.locator(4)),names[k]));
  assert.ok(bytesEqual(hello.addrs[0],address));
  assert.ok(bytesEqual(decodePacket(link(encodePair(hello.addrs[0]),'normal')).addr,address));
  const value=5*COIN,tx=await a.wallet.pay(a.chain,hello.addrs[0],value,10000);
  assert.equal((await a.chain.addTx(tx.bytes)).status,'aceita');
  const proof=a.chain.blocksAfterLocator(hello.locator,24000),packet=encodePayment(a.chain.packageFor(tx.txidHex),proof.blocks);
  const transfer=await fragmentPacket(packet),assembly=new FragmentReceiver();let rec,key;
  const fastSeconds=transfer.frames.reduce((s,f)=>s+estimateSeconds(f.length,'rapido')+.25,0);
  if(k===0)assert.ok(fastSeconds<=45,'synchronized payment fits guided sound budget');
  if(k!==0)assert.ok(fastSeconds>45,'larger offline proof requires deliberate alternative');
  for(let i=0;i<transfer.frames.length;i++){if(k===2&&i===1)continue;rec=await assembly.push(link(transfer.frames[i],'rapido'));key=rec.key;}
  if(k===2){const request=link(assembly.repair(key),'normal');for(const i of decodeRepair(request,transfer))rec=await assembly.push(link(transfer.frames[i],'rapido'));}
  assert.ok(bytesEqual(rec.packet,packet));
  const result=await handlePacket(b,rec.packet,'som');assert.equal(result.status,'aceita');assert.equal(result.txidHex,tx.txidHex);assert.equal(b.wallet.balance(b.chain).incoming,value);
  assert.equal(toHex(decodePacket(link(encodeAck(fromHex(tx.txidHex)),'normal')).txid),tx.txidHex);
  const duplicate=await handlePacket(b,rec.packet,'som');assert.equal(duplicate.status,'duplicada');assert.equal(b.wallet.balance(b.chain).incoming,value);
  e2e.push({case:k,bytes:packet.length,frames:transfer.frames.length,blocks:proof.blocks.length,repair:k===2,received:value,fastSeconds});
}
report.e2e=e2e;await writeFile(out+'/matrix.json',JSON.stringify(report,null,2));
console.log('LAB E2E',JSON.stringify(e2e));
console.log('Total scenarios:',requested+fragmentsOk+rejected+e2e.length);
