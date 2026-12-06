import assert from 'node:assert/strict';
import {packetToFrames,FrameAssembler,packetToText,textToPacket,CHUNK_BYTES,CameraReceiver} from '../src/transport/optical.js';
import {toBase64,fromBase64} from '../src/core/bytes.js';
let seed=0x4c554d45;
const next=()=>{seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;return seed>>>0;};
const data=n=>Uint8Array.from({length:n},()=>next()&255);
const edit=(frame,fn)=>{const b=fromBase64(frame.slice(3));fn(b);return 'LQ:'+toBase64(b);};
let count=0;
for(const length of [1,109,110,111,220,221,4096,255*CHUNK_BYTES]){
 const p=data(length),frames=packetToFrames(p),seen=[];
 const rx=new FrameAssembler(b=>seen.push(b));
 for(const f of [...frames].reverse()){assert.equal(rx.push(f),true);assert.equal(rx.push(f),true);}
 assert.equal(seen.length,1);assert.deepEqual(seen[0],p);
 assert.deepEqual(textToPacket(packetToText(p)),p);count++;
}
assert.throws(()=>packetToFrames(new Uint8Array()));
assert.throws(()=>packetToFrames(data(255*CHUNK_BYTES+1)));
const frames=packetToFrames(data(221));let deliveries=0;const rx=new FrameAssembler(()=>deliveries++);
assert.equal(rx.push(edit(frames[0],b=>b[0]=255)),false);
assert.equal(rx.push(edit(frames[0],b=>b[1]=0)),false);
assert.equal(rx.push(frames[0]),true);
assert.equal(rx.push(edit(frames[0],b=>b[6]^=1)),false);
assert.equal(rx.push(edit(frames[1],b=>b[1]=4)),false);
assert.equal(rx.push(frames[1]),true);assert.equal(rx.push(frames[2]),true);
assert.equal(deliveries,1);
assert.equal(rx.push('LQ:'+'A'.repeat(5000)),false);
assert.throws(()=>textToPacket('x'.repeat(1_400_001)));
const tx=packetToText(data(100));const raw=fromBase64(tx.slice(6));raw[2]^=1;
assert.throws(()=>textToPacket('lumen:'+toBase64(raw)));
let fuzzDeliveries=0;const fuzz=new FrameAssembler(()=>fuzzDeliveries++);
for(let i=0;i<10000;i++){const b=data(next()%160);fuzz.push('LQ:'+toBase64(b));assert.ok(fuzz.parts.size<=255);}
assert.equal(fuzzDeliveries,0);
// Cancellation while the OS permission prompt is still pending.
let resolve,stopped=0;
Object.defineProperty(globalThis,'navigator',{configurable:true,value:{mediaDevices:{getUserMedia:()=>new Promise(r=>resolve=r)}}});
globalThis.document={createElement:()=>({})};
const video={srcObject:null};
const camera=new CameraReceiver({video,onPacket:()=>assert.fail('stale delivery')});
const pending=camera.start();camera.stop();
resolve({getTracks:()=>[{stop:()=>stopped++}]});
await assert.rejects(pending,/cancelada/);assert.equal(stopped,1);assert.equal(camera.running,false);assert.equal(video.srcObject,null);
console.log('✓ QR/texto: '+count+' tamanhos, ordem inversa, duplicatas, inconsistências, corrupção, 10.000 entradas fuzz, limite e cancelamento de câmera.');
