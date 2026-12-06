import assert from 'node:assert/strict';
import factory from './vendor/ggwave.cjs';
import {encodeDiscovery,createDiscoveryDecoder,discoveryEnvelope,decodeDiscoveryEnvelope,streamResampler} from '../src/transport/discovery-codec.js';
import {linkFrame,LINK} from '../src/transport/link.js';
import {encodeReceiveCode} from '../src/core/packets.js';
const convert=streamResampler(44100,48000),whole=streamResampler(44100,48000);
const source=Float32Array.from({length:4800},(_,i)=>Math.sin(i*.09));
assert.deepEqual([...whole(source)],[...convert(source.subarray(0,123)),...convert(source.subarray(123,1025)),...convert(source.subarray(1025))],'resampling must not depend on capture chunk size');
const g=await factory(),nonce=Uint8Array.of(0,255,42,128,1,2,3,4);
const frames=[linkFrame(LINK.PROBE,nonce),linkFrame(LINK.OFFER,nonce,encodeReceiveCode([Uint8Array.from({length:20},(_,i)=>i*13)],[Uint8Array.from({length:8},(_,i)=>255-i)]))];
for(const frame of frames){
 const corrupt=discoveryEnvelope(frame);corrupt[6]^=1;assert.equal(decodeDiscoveryEnvelope(corrupt),null);
 for(const rate of [48000,44100,32000]){
  const got=[];const wave=encodeDiscovery(g,frame,rate,.7),rx=createDiscoveryDecoder(g,rate,x=>got.push(x));
  for(let i=0;i<wave.length;i+=1024)rx.push(wave.subarray(i,i+1024));
  rx.push(new Float32Array(rate));rx.destroy();
  assert.ok(got.some(x=>Buffer.from(x).equals(Buffer.from(frame))),'exact binary round trip '+rate);
  console.log('GGWave discovery frame',frame.length,'bytes',rate,'Hz',wave.length/rate,'s');
 }
}
