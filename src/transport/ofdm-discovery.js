// Experimental OFDM discovery only. Native FSK remains the payment/archive modem.
import {crc32,concatBytes,u16be,u32be,readU16be,readU32be} from '../core/bytes.js';
import {readLink} from './link.js';
const modules=new Map(),HEADER=5,MAX=128,MODE=16;
export function ofdmEnabled(){try{return new URLSearchParams(location.search).get('codec')==='ofdm';}catch{return false;}}
export function ofdmSupported(rate){return (rate===44100||rate===48000)&&typeof WebAssembly!=='undefined'&&!!globalThis.LUMEN_OFDM_WASM?.['encoder-'+rate]&&!!globalThis.LUMEN_OFDM_WASM?.['decoder-'+rate];}
function instance(kind,rate){
 if(!ofdmSupported(rate))throw Error('Frequência OFDM indisponível');
 const key=kind+'-'+rate;
 if(!modules.has(key)){const bytes=Uint8Array.from(atob(globalThis.LUMEN_OFDM_WASM[key]),c=>c.charCodeAt(0));modules.set(key,new WebAssembly.Module(bytes));}
 const w=new WebAssembly.Instance(modules.get(key)).exports;w.__wasm_call_ctors();return w;
}
export function wrapDiscovery(b){
 if(!(b instanceof Uint8Array)||b.length>MAX||!readLink(b))throw Error('Descoberta inválida');
 return concatBytes(Uint8Array.of(76,79,1),u16be(b.length),b,u32be(crc32(b)));
}
export function unwrapDiscovery(b){
 if(b.length<HEADER+4||b[0]!==76||b[1]!==79||b[2]!==1)return null;
 const len=readU16be(b,3);if(len<12||len>MAX||len+HEADER+4>b.length)return null;
 const body=b.slice(HEADER,HEADER+len);
 if(crc32(body)!==readU32be(b,HEADER+len))return null;
 try{return readLink(body)?body:null;}catch{return null;}
}
export function encodeOfdmDiscovery(bytes,rate,volume=.85){
 const w=instance('encoder',rate),data=wrapDiscovery(bytes);
 const chunks=[new Float32Array(Math.round(rate*.25))];
 const take=n=>{if(n<0||n>rate*4)throw Error('Quadro OFDM inválido');chunks.push(new Float32Array(w.memory.buffer,w.audio.value,n).slice());};
 let mode=MODE;
 if(w.start(mode)<0||w.payload_length()<data.length)mode++;
 take(w.start(mode));if(w.payload_length()<data.length)throw Error('Descoberta longa demais');
 new Uint8Array(w.memory.buffer,w.payload.value,data.length).set(data);
 if(w.begin(data.length,123456n)!==0)throw Error('Falha na emissão OFDM');
 let n,steps=0;while((n=w.next())>0){if(++steps>512)throw Error('Limite OFDM');take(n);}take(w.stop());chunks.push(new Float32Array(Math.round(rate*.25)));
 const samples=new Float32Array(chunks.reduce((a,c)=>a+c.length,0));let pos=0;for(const c of chunks){samples.set(c,pos);pos+=c.length;}
 for(let i=0;i<samples.length;i++)samples[i]*=Math.max(0,Math.min(1,volume));
 return samples;
}
export function createOfdmDiscoveryDecoder(rate,onPacket){
 let w=instance('decoder',rate);let block=new Float32Array(w.memory.buffer,w.samples.value,1024);
 return {push(samples){
  if(!w)return;
  for(let pos=0;w&&pos<samples.length;pos+=1024){
   const part=samples.subarray(pos,pos+1024);block.set(part);let off=0;
   while(w&&off<part.length){const n=w.feed(off,part.length-off);if(n<=0||n>part.length-off)throw Error('Decodificação OFDM inválida');off+=n;
    if(w.events()&(1<<11)){const len=w.payload_length();if(len<0||len>8192)continue;const b=unwrapDiscovery(new Uint8Array(w.memory.buffer,w.payload.value,len));if(b)onPacket(b,'ofdm');}
   }
  }
 },destroy(){w=null;block=null;}};
}
