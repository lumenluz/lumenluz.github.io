import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {packetArchive,ARCHIVE_RATE,ARCHIVE_MAX_BYTES} from '../src/transport/archive.js';
import {AutoDemodulator,modulate,frameTones,PROFILES} from '../src/transport/modem.js';
import {FragmentReceiver,fragmentPacket} from '../src/transport/fragments.js';
import {encodePayment} from '../src/core/packets.js';
import {handlePacket} from '../src/transport/delivery.js';
import {Chain,memoryChainStore} from '../src/core/chain.js';
import {KeyWallet,memoryKeyStore} from '../src/core/keys.js';
import {NETWORKS,COIN} from '../src/core/params.js';
import {encodeBlock,hashMeetsTarget} from '../src/core/block.js';
import {bytesEqual} from '../src/core/bytes.js';
const net={...NETWORKS.teste,powLimitBits:8,coinbaseMaturity:2};
async function device(){let now=net.genesisTime+60;const chain=await new Chain(memoryChainStore(),{net,clock:()=>now}).init();const wallet=new KeyWallet(memoryKeyStore());await wallet.createNew();return{chain,wallet,advance:()=>now+=60};}
async function mine(dev,n){for(let j=0;j<n;j++){dev.advance();const tpl=await dev.chain.template(await dev.wallet.minerAddress(),'acoustic laboratory');const hdr=tpl.headerBytes.slice();for(let nonce=0;;nonce++){new DataView(hdr.buffer).setUint32(77,nonce);const hash=new Uint8Array(await crypto.subtle.digest('SHA-256',hdr));if(hashMeetsTarget(hash,tpl.target)){assert.equal((await dev.chain.addBlock(encodeBlock({...tpl.header,nonce:hdr.slice(73,81)},tpl.txs))).status,'aceito');break;}}}}

const out='qa-acoustic';await mkdir(out,{recursive:true});
function rng(seed){return()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};}
function fromWave(data){
  const v=new DataView(data);assert.equal(v.getUint32(24,true),ARCHIVE_RATE);assert.equal(v.getUint16(34,true),16);assert.equal(v.getUint32(40,true),data.byteLength-44);
  const y=new Float32Array((data.byteLength-44)/2);for(let i=0;i<y.length;i++)y[i]=v.getInt16(44+i*2,true)/32768;return y;
}
function demodulate(y){
  const packets=[],d=new AutoDemodulator(ARCHIVE_RATE,{onPacket:b=>packets.push(b)});d.setSensitivity(.0004);
  for(let j=0;j<y.length;j+=1024)d.push(y.subarray(j,j+1024));return packets;
}
async function assemble(frames){
  const receiver=new FragmentReceiver();let packet,duplicates=0;for(const f of frames){const r=await receiver.push(f);if(r.packet){assert.equal(packet,undefined,'only one completion');packet=r.packet;}if(r.duplicate)duplicates++;}
  return {packet,duplicates};
}
function legacyChannel(y,model,r,level=1){
  const sr=ARCHIVE_RATE,delay=Math.round(sr*.019),out=new Float32Array(y.length+sr/2);let low=0,baseline=0;
  const modelParams={radio:[300,3200,.35,.005],ptt:[300,2900,.32,.006],telephone:[300,3300,.45,.004],cassette:[100,3800,.60,.003]};
  const [lo,hi,gain,noise]=modelParams[model],a=1-Math.exp(-2*Math.PI*hi/sr),b=1-Math.exp(-2*Math.PI*lo/sr);
  for(let i=0,t=0;i<y.length;i++){
    if(model==='cassette')t+=1+.014*Math.sin(i/sr*2.7);else t=i;
    const k=Math.floor(t),f=t-k,x=k+1<y.length?y[k]*(1-f)+y[k+1]*f:0;
    low+=a*(x-low);baseline+=b*(low-baseline);
    let sample=(low-baseline)*gain*level+(r()+r()-1)*noise;
    if(model==='telephone')sample=Math.sign(sample)*Math.log1p(31*Math.abs(sample))/Math.log(32);
    if(model==='radio')sample+=i>delay?.12*out[i-delay]:0;
    if(model==='ptt'&&i<sr*.45)sample=0;
    out[i]=Math.max(-.55,Math.min(.55,sample));
  }
  return out;
}
const results=[];
for(const model of ['clean','radio','ptt','telephone','cassette']){
  const a=await device(),b=await device();await mine(a,4);
  if(model==='clean')await b.chain.importBlocks(a.chain.allBlocks());
  const addr=(await b.wallet.receiveAddresses(b.chain,1))[0],value=5*COIN,tx=await a.wallet.pay(a.chain,addr,value,10000);
  assert.equal((await a.chain.addTx(tx.bytes)).status,'aceita');
  const proof=a.chain.blocksAfterLocator(b.chain.locator(4),24000),packet=encodePayment(a.chain.packageFor(tx.txidHex),proof.blocks);
  const archive=await packetArchive(packet,{profile:'robusto',repeat:2});let pcm=fromWave(await archive.blob.arrayBuffer());
  // Drop the first whole fragment in the first recording pass. The second copy is the only repair.
  const transfer=await fragmentPacket(packet);const firstLength=frameTones(transfer.frames[0],'robusto').length*Math.round(PROFILES.robusto.sym*ARCHIVE_RATE)+ARCHIVE_RATE;
  pcm.fill(0,0,firstLength);
  if(model!=='clean')pcm=legacyChannel(pcm,model,rng(19));
  const received=await assemble(demodulate(pcm));
  assert.ok(received.packet&&bytesEqual(received.packet,packet),model+' archive integrity');
  const result=await handlePacket(b,received.packet,'arquivo');
  assert.equal(result.status,'aceita');assert.equal(result.txidHex,tx.txidHex);assert.equal(b.wallet.balance(b.chain).incoming,value);
  const duplicate=await handlePacket(b,received.packet,'arquivo');assert.equal(duplicate.status,'duplicada');assert.equal(b.wallet.balance(b.chain).incoming,value);
  results.push({model,seconds:archive.seconds,bytes:packet.length,fragments:archive.frames,loss:'first fragment',received:value,duplicateAcceptedAsNew:false});
  console.log('ARCHIVE E2E',JSON.stringify(results.at(-1)));
}
await assert.rejects(()=>packetArchive(new Uint8Array(ARCHIVE_MAX_BYTES+1)),/limitada/);
await assert.rejects(()=>packetArchive(new Uint8Array(40),{cancelled:()=>true}),/cancelada/);
await writeFile(out+'/archive.json',JSON.stringify({results,physicalDevices:false,notes:'Digital channel models, not physical recordings. No return channel was used.'},null,2));
console.log('ARCHIVE LAB COMPLETE',results.length);
