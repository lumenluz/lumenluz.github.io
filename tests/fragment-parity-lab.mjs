// Independent prototype inspired by erasure recovery; not Blockchain Commons UR wire format.
// Recover one missing equal-sized shard per group, then validate the existing full packet hash.
import assert from 'node:assert/strict';
import {fragmentPacket,FragmentReceiver,FRAGMENT_BYTES} from '../src/transport/fragments.js';
import {concatBytes,bytesEqual,u16be} from '../src/core/bytes.js';
const GROUP=4, HEADER=42;
function parity(frames){const result=new Uint8Array(FRAGMENT_BYTES);for(const f of frames)for(let i=HEADER;i<f.length;i++)result[i-HEADER]^=f[i];return result;}
function restore(group,missing,received,check){
 const v=check.slice();for(const f of received)for(let i=HEADER;i<f.length;i++)v[i-HEADER]^=f[i];
 const template=group[missing];return concatBytes(template.slice(0,HEADER-2),u16be((template[40]<<8)|template[41]),v.slice(0,template.length-HEADER));
}
let count=0;
for(const size of [1,159,160,161,639,640,641,2048,4097]){
 const data=Uint8Array.from({length:size},(_,i)=>(i*37+size)%256),transfer=await fragmentPacket(data);
 for(let start=0;start<transfer.frames.length;start+=GROUP){
  const group=transfer.frames.slice(start,start+GROUP),check=parity(group);
  for(let lost=0;lost<group.length;lost++){
   const r=new FragmentReceiver(),missing=start+lost,rest=group.filter((_,i)=>i!==lost),recovered=restore(group,lost,rest,check);assert.ok(bytesEqual(recovered,group[lost]));
   let packet;for(const f of transfer.frames.filter((_,i)=>i!==missing).concat([recovered])){const out=await r.push(f);if(out.packet)packet=out.packet;}assert.ok(bytesEqual(packet,data));count++;
   const bad=recovered.slice();bad[HEADER]^=1;const reject=new FragmentReceiver();for(const f of transfer.frames.filter((_,i)=>i!==missing))await reject.push(f);await assert.rejects(reject.push(bad),/Integridade/);
  }
 }
}
console.log('PARITY PROTOTYPE: '+count+' single-erasure recoveries; corrupted recovered shards rejected by existing SHA-256');
