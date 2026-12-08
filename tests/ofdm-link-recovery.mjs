import assert from 'node:assert/strict';
import {AcousticLink,LINK,readLink,linkFrame} from '../src/transport/link.js';
import {estimateSeconds} from '../src/transport/modem.js';
import {bytesEqual} from '../src/core/bytes.js';
async function simulate({name,drops=[],legacy=false,mode='ofdm-full'}){
 let now=0,seq=0,collisions=0;const jobs=[],trace=[],links=[],busy=[false,false],connected=[0,0];let negotiated=null;
 const addr=Uint8Array.from({length:20},(_,i)=>i*7),nonce=Uint8Array.of(5,4,3,2,1,8,7,6);
 const schedule=(fn,ms)=>{const e={fn,t:now+ms,id:seq++,cancelled:false};jobs.push(e);return e;};
 const cancel=e=>{e.cancelled=true;};
 const remaining=new Map();for(const d of drops)remaining.set(d,(remaining.get(d)||0)+1);
 function emit(from,bytes,profile){return new Promise(resolve=>{
   const {kind}=readLink(bytes),isOFDM=profile.startsWith('ofdm'),duration=isOFDM?1594:Math.ceil(estimateSeconds(bytes.length,profile)*1000+250);
   assert.equal(busy[from],false,'same device cannot emit twice');
   busy[from]=true;const n=remaining.get(kind)||0;if(n)remaining.set(kind,n-1);
   const incompatible=legacy&&from===1&&profile==='ofdm-full',drop=n>0||incompatible;
   trace.push({now,from,kind,profile,drop});
   schedule(()=>{if(!drop){if(busy[1-from])collisions++;else links[1-from].receive(bytes,profile);}},duration-150);
   schedule(()=>{busy[from]=false;resolve(true);},duration);
 });}
 for(let i=0;i<2;i++)links.push(new AcousticLink({role:i?'receive':'send',address:addr,nonce,preferred:legacy&&i===0?'ofdm':mode,emit:(p,v)=>emit(i,p,v),schedule,cancel,onConnected:(offer,profile)=>{connected[i]++;if(i===0){assert.ok(bytesEqual(offer.addrs[0],addr));negotiated=profile;}}}));
 links[1].start();schedule(()=>links[0].receive(linkFrame(LINK.READY,new Uint8Array(8)),'ofdm-full'),200);
 for(let i=0;i<400&&jobs.length&&now<180000&&!connected.every(Boolean);i++){jobs.sort((a,b)=>a.t-b.t||a.id-b.id);const e=jobs.shift();if(e.cancelled)continue;now=e.t;e.fn();for(let k=0;k<8;k++)await Promise.resolve();}
 links.forEach(l=>l.stop());
 console.log('OFDM LINK RECOVERY',JSON.stringify({name,now,connected,negotiated,collisions,trace}));
 assert.deepEqual(connected,[1,1],name+' must connect exactly once');
 assert.equal(negotiated,legacy?'ofdm':mode,name+' negotiated profile');
}
await simulate({name:'clean'});
for(const kind of Object.values(LINK))await simulate({name:'lost '+kind,drops:[kind]});
await simulate({name:'two lost probes',drops:[LINK.PROBE,LINK.PROBE]});
await simulate({name:'browser fault pattern',drops:[LINK.PROBE,LINK.ACCEPT,LINK.READY]});
await simulate({name:'three lost readiness frames retain the negotiated OFDM codec',drops:[LINK.READY,LINK.READY,LINK.READY]});
await simulate({name:'old peer fallback',legacy:true});

await simulate({name:'v1 browser fault pattern',mode:'ofdm',drops:[LINK.PROBE,LINK.ACCEPT,LINK.READY]});
await simulate({name:'v1 two lost probes',mode:'ofdm',drops:[LINK.PROBE,LINK.PROBE]});
