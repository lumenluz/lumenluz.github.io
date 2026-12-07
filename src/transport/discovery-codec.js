// Experimental, opt-in discovery only. Never decode payments or wallet keys here.
import {crc32,concatBytes,u32be,readU32be,toBase64,fromBase64,textDecoder} from '../core/bytes.js';
import {readLink} from './link.js';
let loading=null;
export function experimentalDiscovery(){
 try{return new URLSearchParams(location.search).get('codec')==='ggwave';}catch{return false;}
}
export async function loadDiscoveryCodec(){
 if(!loading)loading=Promise.resolve().then(()=>globalThis.ggwave_factory()).catch(e=>{loading=null;throw e;});
 return loading;
}
const MODEM_RATE=48000;
function parameters(g){
 const p=g.getDefaultParameters();p.sampleRateInp=MODEM_RATE;p.sampleRateOut=MODEM_RATE;
 p.sampleFormatInp=g.SampleFormat.GGWAVE_SAMPLE_FORMAT_F32;p.sampleFormatOut=g.SampleFormat.GGWAVE_SAMPLE_FORMAT_F32;
 return p;
}
export function discoveryEnvelope(bytes){
 if(!readLink(bytes)||bytes.length>128)throw Error('Pacote de descoberta inválido');
 return concatBytes(bytes,u32be(crc32(bytes)));
}
export function decodeDiscoveryEnvelope(bytes){
 if(bytes.length<16||bytes.length>132)return null;
 const body=bytes.slice(0,-4);
 if(readU32be(bytes,bytes.length-4)!==crc32(body))return null;
 try{return readLink(body)?body:null;}catch{return null;}
}
// Continuous linear interpolation across capture chunk boundaries, avoiding the
// codec's native sample-rate conversion. No samples are invented at a chunk edge.
export function streamResampler(inputRate,outputRate){
 if(inputRate===outputRate)return chunk=>chunk;
 if(!(inputRate>0&&outputRate>0))throw Error('Frequência inválida');
 let seen=0,next=0,previous=0;const step=inputRate/outputRate;
 return chunk=>{if(!chunk.length)return new Float32Array();const out=[];const end=seen+chunk.length-1;
  while(next<end){const i=Math.floor(next),frac=next-i,k=i-seen;const a=k<0?previous:chunk[k],b=chunk[k+1];out.push(a+(b-a)*frac);next+=step;}
  seen+=chunk.length;previous=chunk[chunk.length-1];return Float32Array.from(out);
 };
}
export function encodeDiscovery(g,bytes,sampleRate,volume=.7){
 const id=g.init(parameters(g));if(id<0)throw Error('Modem indisponível');
 try{
   const text=toBase64(discoveryEnvelope(bytes));
   if(text.length>140)throw Error('Descoberta excede limite do modem');
   const raw=g.encode(id,text,g.ProtocolId.GGWAVE_PROTOCOL_AUDIBLE_FAST,Math.round(volume*100));
   if(!raw?.length||raw.byteLength%4!==0)throw Error('Falha ao emitir descoberta');
   const convert=streamResampler(MODEM_RATE,sampleRate);
   const samples=convert(new Float32Array(Uint8Array.from(raw).buffer)),out=new Float32Array(samples.length+Math.round(sampleRate*.5));
   out.set(samples,Math.round(sampleRate*.25));return out;
 }finally{g.free(id);}
}
export function createDiscoveryDecoder(g,sampleRate,onPacket){
 const id=g.init(parameters(g));if(id<0)throw Error('Modem indisponível');let closed=false;
 const convert=streamResampler(sampleRate,MODEM_RATE);
 return {push(samples){if(closed)return;const pcm=convert(samples);if(!pcm.length)return;
   const raw=g.decode(id,new Int8Array(pcm.buffer,pcm.byteOffset,pcm.byteLength));
   if(raw?.length){try{const text=textDecoder.decode(Uint8Array.from(raw));if(!/^[A-Za-z0-9+/]+={0,2}$/.test(text)||text.length>140)return;const b=decodeDiscoveryEnvelope(fromBase64(text));if(b)onPacket(b,'ggwave');}catch{}}
 },destroy(){if(!closed){closed=true;g.free(id);}}};
}
