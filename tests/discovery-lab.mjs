import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {AcousticLink,LINK,linkFrame,readLink} from '../src/transport/link.js';
import {modulate,estimateSeconds,AutoDemodulator} from '../src/transport/modem.js';
import {bytesEqual} from '../src/core/bytes.js';
const out='qa-acoustic';await mkdir(out,{recursive:true});
const seed=0x1a2b3c4d;
const rng=seed=>()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
const bytes=(r,n)=>Uint8Array.from({length:n},()=>r()*256);
const quant=(a,p)=>[...a].sort((x,y)=>x-y)[Math.min(a.length-1,Math.floor(a.length*p))]??null;
async function scenario(i){
 const r=rng(seed+i),nonce=bytes(r,8),addr=bytes(r,20),locator=[bytes(r,8),bytes(r,8),bytes(r,8),bytes(r,8)],events=[],trace=[],active=[false,false],links=[];
 let time=0,serial=0,wrong=0,collisions=0,connected=[false,false],received;
 const schedule=(fn,ms)=>{const event={id:++serial,t:time+ms,fn,cancelled:false};events.push(event);return event;};
 const cancel=event=>{event.cancelled=true;};
 // A: sender; B: receiver. Deterministic single loss across all five message types, plus random multi-loss.
 const target=i<500?1+i%5:null,loss=i<500?0:i<1000?.06:.20;let dropped=false;
 const emit=(from,p,profile)=>new Promise(resolve=>{
   const m=readLink(p),ms=estimateSeconds(p.length,profile)*1000+250;
   if(active[from])throw Error('Two simultaneous emissions by one device');active[from]=true;
   const drop=(!dropped&&m.kind===target)||r()<loss;
   if(m.kind===target&&drop)dropped=true;
   trace.push({t:time,from,kind:m.kind,profile,drop});
   schedule(()=>{if(!drop){if(active[1-from])collisions++;else links[1-from].receive(p,profile);}},Math.max(0,ms-170+r()*120));
   schedule(()=>{active[from]=false;resolve(true);},ms);
 });
 for(const [id,role] of ['send','receive'].entries()){
   links.push(new AcousticLink({role,address:addr,locator,nonce,emit:(p,profile)=>emit(id,p,profile),quality:()=>({rms:i%3?.08:.009,toneFraction:.65}),schedule,cancel,onConnected:offer=>{connected[id]=true;if(id===0){received=offer;if(!bytesEqual(offer.addrs[0],addr))wrong++;}}}));
 }
 links[1].start();
 // Inject an unrelated READY while a real discovery is in progress.
 schedule(()=>links[0].receive(linkFrame(LINK.READY,bytes(r,8)),'normal'),10000);
 let steps=0;while(events.length&&steps++<300&&time<240000&&!connected.every(Boolean)){
   events.sort((a,b)=>a.t-b.t||a.id-b.id);const e=events.shift();if(e.cancelled)continue;time=e.t;e.fn();for(let q=0;q<6;q++)await Promise.resolve();
 }
 links.forEach(l=>l.stop());
 return {i,ok:connected.every(Boolean),time,wrong,collisions,frames:trace.length,trace:connected.every(Boolean)?undefined:trace};
}
const cases=[];for(let i=0;i<1500;i++){cases.push(await scenario(i));}
const summary=Array.from({length:3},(_,k)=>{const rows=cases.slice(k*500,k*500+500),ok=rows.filter(x=>x.ok);return{group:['single-loss','moderate-loss','severe-loss'][k],total:rows.length,ok:ok.length,p50ms:quant(ok.map(x=>x.time),.5),p95ms:quant(ok.map(x=>x.time),.95),wrong:rows.reduce((s,x)=>s+x.wrong,0),collisions:rows.reduce((s,x)=>s+x.collisions,0)};});
console.log('DISCOVERY SESSION MATRIX',JSON.stringify(summary));
// Independently scaled environmental noise, band-limited speaker/microphone response,
// gain changes, echo tails, clipped startup, and streaming chunk jitter. These are models, not phone recordings.
function capture(src,sr,options,r){
 const {gain,noise,cut,echo,agc,clip,interference}=options,n=src.length-cut,lead=Math.floor(r()*sr*.15),result=new Float32Array(Math.max(0,n)+lead+sr/2|0);
 let low=0,base=0,env=.02;const delay=Math.floor(sr*.027),alpha=1-Math.exp(-2*Math.PI*3300/sr),beta=1-Math.exp(-2*Math.PI*220/sr);
 for(let i=0;i<n;i++){
   const input=src[i+cut]*gain;low+=alpha*(input-low);base+=beta*(low-base);
   let x=low-base+(r()+r()+r()+r()-2)*noise;
   if(interference)x+=interference*Math.sin(i*2*Math.PI*(800+50*Math.sin(i/sr*3))/sr)*(.55+.45*Math.sin(i/sr*8));
   x+=i>delay?echo*result[lead+i-delay]:0;env=.999*env+.001*Math.abs(x);if(agc)x*=Math.max(.45,Math.min(5,.11/Math.max(.004,env)));
   result[lead+i]=Math.max(-clip,Math.min(clip,x));
 }
 return result;
}
function decoded(packet,profile,options,r){
 const sr=[12000,16000,24000][Math.floor(r()*3)],pcm=modulate(packet,profile,sr,{volume:.85}),wave=capture(pcm,sr,{...options,cut:Math.floor(options.cut*sr)},r);
 let got=false,wrong=0;const demod=new AutoDemodulator(sr,{onPacket:b=>{if(bytesEqual(b,packet))got=true;else wrong++;}});demod.setSensitivity(.0004);
 for(let i=0;i<wave.length;){const len=[97,128,256,480,1024][Math.floor(r()*5)];demod.push(wave.subarray(i,i+len));i+=len;}
 return {got,wrong};
}
const pcm=[];
for(let i=0;i<1200;i++){
 const r=rng(seed+10000+i),group=Math.floor(i/400),packet=linkFrame(1+i%2,bytes(r,8));
 const gain=group===0?.12+r()*.48:group===1?.045+r()*.26:.006+r()*.12;
 const options={gain,noise:group===0?.002:group===1?.002+r()*.008:.008+r()*.025,cut:group===0?r()*.12:group===1?r()*.43:r()*.82,echo:r()*(group===2?.32:.12),agc:i%3===0,clip:i%4===0?.12:1,interference:group===2?r()*.015:0};
 const first=decoded(packet,'normal',options,r),retry=first.got?{got:true,wrong:0}:decoded(packet,'robusto',{...options,cut:Math.min(.45,options.cut)},r);
 pcm.push({i,group,options,first:first.got,ok:retry.got,wrong:first.wrong+retry.wrong});
 if((i+1)%200===0)console.log('DISCOVERY PCM',i+1);
}
const captureSummary=Array.from({length:3},(_,group)=>{const rows=pcm.filter(x=>x.group===group);return{group,total:rows.length,first:rows.filter(x=>x.first).length,afterRetry:rows.filter(x=>x.ok).length,wrong:rows.reduce((a,x)=>a+x.wrong,0)};});
console.log('DISCOVERY CAPTURE MATRIX',JSON.stringify(captureSummary));
await writeFile(out+'/discovery.json',JSON.stringify({seed,summary,captureSummary,cases,pcm},null,2));
assert.equal(summary[0].ok,500,'all single-message-loss cases must recover');
assert.ok(summary[1].ok>=490,'moderate loss must recover at least 98%');
assert.equal(summary.reduce((a,x)=>a+x.wrong,0),0,'no wrong destination accepted');
assert.equal(captureSummary.reduce((a,x)=>a+x.wrong,0),0,'no false payload');
assert.ok(captureSummary[0].afterRetry>=396,'clean capture must recover at least 99%');
assert.ok(captureSummary[1].afterRetry>=380,'moderate capture must recover at least 95%');
// Severe scenarios remain reported, never hidden, and are not a guarantee of operation.
