// Experimental, opt-in discovery only. Never decode payments or wallet keys here.
import {crc32,concatBytes,u32be,readU32be} from '../core/bytes.js';
import {readLink} from './link.js';
let loading=null;
export function experimentalDiscovery(){
 try{return new URLSearchParams(location.search).get('codec')==='ggwave';}catch{return false;}
}
export async function loadDiscoveryCodec(){
 if(!loading)loading=Promise.resolve().then(()=>globalThis.ggwave_factory()).catch(e=>{loading=null;throw e;});
 return loading;
}
function parameters(g,sampleRate){
 const p=g.getDefaultParameters();p.sampleRateInp=sampleRate;p.sampleRateOut=sampleRate;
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
export function encodeDiscovery(g,bytes,sampleRate,volume=.7){
 const id=g.init(parameters(g,sampleRate));if(id<0)throw Error('Modem indisponível');
 try{
   const raw=g.encode(id,discoveryEnvelope(bytes),g.ProtocolId.GGWAVE_PROTOCOL_AUDIBLE_FAST,Math.round(volume*100));
   if(!raw?.length||raw.byteLength%4!==0)throw Error('Falha ao emitir descoberta');
   const samples=new Float32Array(Uint8Array.from(raw).buffer),out=new Float32Array(samples.length+Math.round(sampleRate*.5));
   out.set(samples,Math.round(sampleRate*.25));return out;
 }finally{g.free(id);}
}
export function createDiscoveryDecoder(g,sampleRate,onPacket){
 const id=g.init(parameters(g,sampleRate));if(id<0)throw Error('Modem indisponível');let closed=false;
 return {push(samples){if(closed)return;const raw=g.decode(id,new Int8Array(samples.buffer,samples.byteOffset,samples.byteLength));
   if(raw?.length){const b=decodeDiscoveryEnvelope(Uint8Array.from(raw));if(b)onPacket(b,'ggwave');}
 },destroy(){if(!closed){closed=true;g.free(id);}}};
}
