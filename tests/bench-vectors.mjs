import assert from 'node:assert/strict';
import '../src/vendor/ofdm-encoder-44100.js';
import '../src/vendor/ofdm-decoder-44100.js';
import '../src/vendor/ofdm-encoder-48000.js';
import '../src/vendor/ofdm-decoder-48000.js';
import {benchVectors} from '../src/transport/bench-vectors.js';
import {encodeOfdmDiscovery,createOfdmDiscoveryDecoder} from '../src/transport/ofdm-discovery.js';
import {bytesEqual} from '../src/core/bytes.js';
const vectors=await benchVectors();assert.equal(vectors[0].frames[0].length,12);assert.equal(vectors[2].frames[0].length,202);assert.equal(vectors[3].frames.length,7);
function resample(x,from,to){if(from===to)return x;const y=new Float32Array(Math.floor(x.length*to/from));for(let i=0;i<y.length;i++){const p=i*from/to,j=Math.floor(p),a=p-j;y[i]=(x[j]||0)*(1-a)+(x[j+1]||0)*a;}return y;}
for(const from of [44100,48000])for(const to of [44100,48000]){
 const expected=vectors.flatMap(v=>v.frames),got=[];const rx=createOfdmDiscoveryDecoder(to,b=>got.push(b),{full:true});
 for(const b of expected){const pcm=resample(encodeOfdmDiscovery(b,from,.8,true),from,to);for(let i=0;i<pcm.length;i+=997)rx.push(pcm.subarray(i,i+997));rx.push(new Float32Array(to/2|0));}
 rx.destroy();assert.equal(got.length,expected.length);for(const [i,b] of got.entries())assert.ok(bytesEqual(b,expected[i]));console.log('BENCH CROSS RATE',from,to,got.length,'exact frames');
}
