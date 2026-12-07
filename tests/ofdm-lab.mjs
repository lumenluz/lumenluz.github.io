// Experimental comparison only. No wallet, network or consensus access.
import assert from 'node:assert/strict';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {linkFrame,LINK} from '../src/transport/link.js';
import {modulate,AutoDemodulator} from '../src/transport/modem.js';
import {crc32,concatBytes,u16be,u32be,readU16be,readU32be,bytesEqual} from '../src/core/bytes.js';
const root=process.argv[2]||'upstream-ofdm/docs/temp';
const pins={44100:{encoder:'f669ef5731c137f3b7c1e69cef87ec34ec33949a',decoder:'5207aa29aa893a4cddf2647b99014569aec25f5d'},48000:{encoder:'e75103a29c315454f6079e7c4554155085e13530',decoder:'80b8df2a1d967320f1bd757c678a2083880163d9'}};
async function moduleAt(type,rate){
 const b=await readFile(root+'/'+type+'_'+rate+'.wasm');
 const hash=createHash('sha1').update('blob '+b.length+'\0').update(b).digest('hex');
 assert.equal(hash,pins[rate][type]);
 return new WebAssembly.Module(b);
}
function instance(module){const w=new WebAssembly.Instance(module).exports;w.__wasm_call_ctors();return w;}
function wrap(b){return concatBytes(Uint8Array.of(76,79,1),u16be(b.length),b,u32be(crc32(b)));}
function unwrap(b){
 if(b.length<9||b[0]!==76||b[1]!==79||b[2]!==1)return null;
 const n=readU16be(b,3);if(n>2048||n+9>b.length)return null;
 const data=b.slice(5,5+n);return crc32(data)===readU32be(b,5+n)?data:null;
}
function encode(module,rate,payload,mod){
 const w=instance(module),data=wrap(payload);let mode=mod*16;
 while(mode<=mod*16+1){if(w.start(mode)>=0&&w.payload_length()>=data.length)break;mode++;}
 if(mode>mod*16+1)return null;
 const chunks=[new Float32Array(Math.round(rate*.25))];
 const take=n=>{assert.ok(n>=0);chunks.push(new Float32Array(w.memory.buffer,w.audio.value,n).slice());};
 take(w.start(mode));new Uint8Array(w.memory.buffer,w.payload.value,data.length).set(data);assert.equal(w.begin(data.length,123456n),0);
 let n,steps=0;while((n=w.next())>0){assert.ok(++steps<512);take(n);}take(w.stop());
 chunks.push(new Float32Array(Math.round(rate*.25)));
 const all=new Float32Array(chunks.reduce((s,c)=>s+c.length,0));let i=0;for(const c of chunks){all.set(c,i);i+=c.length;}
 return all;
}
function decode(module,rate,wave,expected){
 const w=instance(module),block=new Float32Array(w.memory.buffer,w.samples.value,1024);let got=false,wrong=0;
 for(let pos=0;pos<wave.length+rate*2;pos+=block.length){
  block.fill(0);block.set(wave.subarray(pos,pos+block.length));
  for(let off=0;off<block.length;){const n=w.feed(off,block.length-off);assert.ok(n>0&&n<=block.length-off);off+=n;
   if(w.events()&(1<<11)){const size=w.payload_length();if(size<0||size>8192)continue;const b=unwrap(new Uint8Array(w.memory.buffer,w.payload.value,size));if(b){if(bytesEqual(b,expected))got=true;else wrong++;}}
  }
 }
 return {got,wrong};
}
function fsk(wave,rate,expected){let got=false,wrong=0;const d=new AutoDemodulator(rate,{onPacket:b=>{if(bytesEqual(b,expected))got=true;else wrong++;}});d.setSensitivity(.0004);for(let i=0;i<wave.length;i+=1024)d.push(wave.subarray(i,i+1024));return {got,wrong};}
function impair(src,rate,kind){const out=new Float32Array(src.length+rate),lag=Math.round(rate*.027);let s=92345,low=0;const gain=kind==='quiet'?.05:kind==='room'?.25:1,noise=kind==='quiet'?.001:kind==='room'?.006:0,echo=kind==='room'?.24:0;
 for(let i=0;i<src.length;i++){s=(Math.imul(s,1664525)+1013904223)>>>0;const j=i+Math.round(rate*.25);low+=(src[i]-low)*.65;out[j]=Math.max(-1,Math.min(1,gain*low+noise*(s/4294967296-.5)+(i>=lag?echo*out[j-lag]:0)));}return out;
}
const rows=[],nonce=Uint8Array.of(0,255,128,1,2,3,4,5);
for(const rate of [44100,48000]){
 const tx=await moduleAt('encoder',rate),rx=await moduleAt('decoder',rate);
 for(const size of [12,46,202,420]){
  const payload=size===12?linkFrame(LINK.PROBE,nonce):Uint8Array.from({length:size},(_,i)=>(i*73+17)%256);
  const modes=[['LUMEN normal',modulate(payload,'normal',rate,{volume:.7}),w=>fsk(w,rate,payload)]];
  for(const [name,mod] of [['OFDM BPSK',0],['OFDM QPSK',1],['OFDM QAM16',3]]){const wave=encode(tx,rate,payload,mod);if(wave)modes.push([name,wave,w=>decode(rx,rate,w,payload)]);}
  for(const [name,wave,read] of modes)for(const scenario of ['clean','quiet','room']){
   const result=read(impair(wave,rate,scenario)),row={rate,size,name,scenario,seconds:wave.length/rate,...result};rows.push(row);console.log(JSON.stringify(row));
  }
 }
}
await mkdir('qa-acoustic',{recursive:true});await writeFile('qa-acoustic/ofdm.json',JSON.stringify({upstream:'8fb4ea7c6db4c68af25fc715d5119ecf91fab2ff',rows},null,2));
assert.ok(rows.filter(x=>x.scenario==='clean').every(x=>x.got),'clean PCM must round-trip');assert.equal(rows.reduce((s,x)=>s+x.wrong,0),0,'no wrong accepted payload');
// Distorted cases are reported even if they fail; no claims about physical hardware.
