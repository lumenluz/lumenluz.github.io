// Test-only comparison: identical ASCII message and acoustic impairments for both codecs.
// GGWave is not part of payment processing, and its decoded output never reaches a wallet.
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import factory from './vendor/ggwave.cjs';
import {AutoDemodulator,modulate} from '../src/transport/modem.js';
const SR=48000, enc=new TextEncoder(),dec=new TextDecoder();
const g=await factory();
const params=g.getDefaultParameters();
params.sampleRateInp=SR;params.sampleRateOut=SR;
params.sampleFormatInp=g.SampleFormat.GGWAVE_SAMPLE_FORMAT_F32;
params.sampleFormatOut=g.SampleFormat.GGWAVE_SAMPLE_FORMAT_F32;
const tx=g.init(params);assert.ok(tx>=0);
function ggWave(text,mode){
  const p=g.ProtocolId['GGWAVE_PROTOCOL_AUDIBLE_'+mode];
  const raw=g.encode(tx,text,p,70);
  assert.ok(raw?.byteLength>0&&raw.byteLength%4===0);
  const bytes=Uint8Array.from(raw);
  return new Float32Array(bytes.buffer);
}
function ggReceive(wave,text){
  const rx=g.init(params);assert.ok(rx>=0);let got=false,wrong=0;
  try{
    for(let i=0;i<wave.length;i+=1024){
      const chunk=wave.subarray(i,i+1024), result=g.decode(rx,new Int8Array(chunk.buffer,chunk.byteOffset,chunk.byteLength));
      if(result?.length){if(dec.decode(Uint8Array.from(result))===text)got=true;else wrong++;}
    }
  }finally{g.free(rx);}
  return {got,wrong};
}
function lumenReceive(wave,text){
  let got=false,wrong=0;
  const rx=new AutoDemodulator(SR,{onPacket:b=>{if(dec.decode(b)===text)got=true;else wrong++;}});rx.setSensitivity(.0004);
  for(let i=0;i<wave.length;i+=1024)rx.push(wave.subarray(i,i+1024));
  return {got,wrong};
}
function channel(src,opt,seed){
  const cut=Math.floor(opt.cut*SR),lead=Math.floor(.25*SR),echo=Math.floor(.027*SR);
  const out=new Float32Array(lead+Math.max(0,src.length-cut)+SR);
  let s=seed>>>0,low=0;const rand=()=>{s=(Math.imul(s,1664525)+1013904223)>>>0;return s/4294967296;};
  const alpha=1-Math.exp(-2*Math.PI*opt.lowpass/SR);
  for(let i=0;i<src.length-cut;i++){
    low+=alpha*(src[i+cut]*opt.gain-low);
    const j=i+lead;
    const x=low+opt.noise*(rand()+rand()-1)+(i>=echo?out[j-echo]*opt.echo:0);
    out[j]=Math.max(-opt.clip,Math.min(opt.clip,x));
  }
  return out;
}
const cases=[
  {name:'clean',gain:1,noise:0,cut:0,echo:0,clip:1,lowpass:20000},
  {name:'quiet',gain:.045,noise:.001,cut:0,echo:0,clip:1,lowpass:12000},
  {name:'room',gain:.20,noise:.008,cut:.04,echo:.25,clip:1,lowpass:8500},
  {name:'clipped',gain:.75,noise:.003,cut:.12,echo:.08,clip:.09,lowpass:10000},
  {name:'voice-band',gain:.25,noise:.004,cut:0,echo:.1,clip:1,lowpass:3000},
];
const modes=[
  ['LUMEN normal',t=>modulate(enc.encode(t),'normal',SR,{volume:.7}),lumenReceive],
  ['LUMEN robusto',t=>modulate(enc.encode(t),'robusto',SR,{volume:.7}),lumenReceive],
  ['GGWave NORMAL',t=>ggWave(t,'NORMAL'),ggReceive],
  ['GGWave FAST',t=>ggWave(t,'FAST'),ggReceive]
];
const rows=[];
try{
 for(const [name,encode,receive] of modes)for(const size of [12,46]){
   const msg=('L'+size+'-0123456789abcdef'.repeat(4)).slice(0,size),wave=encode(msg);
   for(const [i,opt] of cases.entries()){
     const result=receive(channel(wave,opt,1000+size+i),msg);
     const row={name,size,scenario:opt.name,seconds:wave.length/SR,...result};rows.push(row);console.log(JSON.stringify(row));
   }
 }
}finally{g.free(tx);}
const summary=modes.map(([name])=>{const r=rows.filter(x=>x.name===name);return{name,success:r.filter(x=>x.got).length,total:r.length,wrong:r.reduce((n,x)=>n+x.wrong,0),seconds12:r.find(x=>x.size===12).seconds,seconds46:r.find(x=>x.size===46).seconds};});
const bytes=await readFile(new URL('./vendor/ggwave.cjs',import.meta.url));
const blob=createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex');
await mkdir('qa-acoustic',{recursive:true});
await writeFile('qa-acoustic/ggwave-discovery.json',JSON.stringify({sampleRate:SR,upstreamBlob:blob,summary,rows},null,2));
console.log('DISCOVERY CODEC COMPARISON',JSON.stringify(summary));
assert.equal(blob,'b9ca22672b85ebe916ec7baa344bde983421751c','upstream binding must be unchanged');
assert.ok(rows.filter(x=>x.scenario==='clean').every(x=>x.got),'each codec must decode clean PCM');
// No threshold on distorted cases: compare the data without concealing failures.
