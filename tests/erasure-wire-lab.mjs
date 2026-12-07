// Research prototype: two erasures per four data shards. Independent GF(256)
// parity; not RaptorQ or a claim of compatibility with a third-party wire format.
// Only test code imports this module; no production packet format changes.
import assert from 'node:assert/strict';
import {fragmentPacket,FragmentReceiver,FRAGMENT_BYTES} from '../src/transport/fragments.js';
import {concatBytes,bytesEqual,u16be,readU16be,readU32be,toHex} from '../src/core/bytes.js';
const H=42,G=4,N=FRAGMENT_BYTES;
// GF(256), primitive polynomial 0x11d. P=sum(data), Q=sum(alpha_i*data).
function mul(a,b){let v=0;for(;b;b>>=1){if(b&1)v^=a;a<<=1;if(a&256)a^=0x11d;}return v;}
function inv(a){if(!a)throw Error('zero inverse');let x=1;for(let i=0;i<254;i++)x=mul(x,a);return x;}
const coef=i=>1<<i;
function parity(group){
 const p=new Uint8Array(N),q=new Uint8Array(N);
 for(let j=0;j<group.length;j++)for(let k=H;k<group[j].length;k++){const v=group[j][k];p[k-H]^=v;q[k-H]^=mul(coef(j),v);}
 const header=group[0].slice(0,H);header[3]=3;
 return [p,q].map((s,i)=>concatBytes(header,Uint8Array.of(i),s));
}
// Reconstruction uses only received data/parity headers, never missing originals.
function recover(received,checks){
 if(!checks.length)return [];
 const c=checks[0],total=readU32be(c,36),count=Math.ceil(total/N),start=readU16be(c,40),len=Math.min(G,count-start);
 assert.ok(total>0&&total<=131072&&start%G===0&&len>0);
 const key=toHex(c.slice(4,40)),seen=new Map();
 for(const d of received){const index=readU16be(d,40)-start;assert.ok(d[3]===1&&toHex(d.slice(4,40))===key&&index>=0&&index<len&&d.length===H+Math.min(N,total-(start+index)*N));assert.ok(!seen.has(index));seen.set(index,d.slice(H));}
 const equations=new Map();
 for(const check of checks){assert.ok(check[3]===3&&check.length===H+1+N&&toHex(check.slice(4,40))===key&&readU16be(check,40)===start&&check[H]<2&&!equations.has(check[H]));equations.set(check[H],check.slice(H+1));}
 const missing=Array.from({length:len},(_,i)=>i).filter(i=>!seen.has(i));if(!missing.length||missing.length>equations.size)return [];
 for(const [eq,v] of equations)for(const [i,d] of seen)for(let k=0;k<d.length;k++)v[k]^=eq?mul(coef(i),d[k]):d[k];
 let out=[];
 if(missing.length===1){const i=missing[0],eq=equations.has(0)?0:1,v=equations.get(eq);out=[eq?Uint8Array.from(v,x=>mul(x,inv(coef(i)))):v];}
 else{const [i,j]=missing,p=equations.get(0),q=equations.get(1);if(!p||!q)return [];const den=inv(coef(i)^coef(j));const a=Uint8Array.from(p,(v,k)=>mul(q[k]^mul(coef(j),v),den));out=[a,Uint8Array.from(p,(v,k)=>v^a[k])];}
 return out.map((d,k)=>{const i=start+missing[k],head=c.slice(0,40);head[3]=1;return concatBytes(head,u16be(i),d.slice(0,Math.min(N,total-i*N)));});
}
let one=0,two=0,corrupt=0,insufficient=0;
for(const size of [1,159,160,161,639,640,641,1024,4097,10001]){
 const payload=Uint8Array.from({length:size},(_,i)=>(i*73+size)%256),tx=await fragmentPacket(payload);
 for(let start=0;start<tx.frames.length;start+=G){
  const group=tx.frames.slice(start,start+G),checks=parity(group);
  for(let i=0;i<group.length;i++)for(let j=i;j<group.length;j++){
   const lost=new Set([i,j]),kept=group.filter((_,k)=>!lost.has(k));
   const available=lost.size===1?[checks[(i+start)%2]]:checks;
   const recovered=recover(kept,available);
   assert.equal(recovered.length,lost.size);for(const r of recovered)assert.ok(bytesEqual(r,tx.frames[readU16be(r,40)]));
   const r=new FragmentReceiver();let result;
   for(const frame of tx.frames.filter((_,k)=>!lost.has(k-start)).concat(recovered)){const x=await r.push(frame);if(x.packet)result=x.packet;}
   assert.ok(bytesEqual(result,payload));if(lost.size===1)one++;else two++;
   const bad=available.map(x=>x.slice());bad[0][H+1]^=1;
   const wrong=recover(kept,bad),reject=new FragmentReceiver();
   for(const frame of tx.frames.filter((_,k)=>!lost.has(k-start)))await reject.push(frame);
   for(const frame of wrong.slice(0,-1))await reject.push(frame);
   await assert.rejects(reject.push(wrong.at(-1)),/Integridade/);corrupt++;
  }
  if(group.length>=3){assert.equal(recover(group.slice(3),checks).length,0);insufficient++;}
 }
}
console.log('ERASURE WIRE LAB '+JSON.stringify({one,two,corrupt,insufficient,group:G,parity:2,overheadFullGroup:'50% parity payload'}));
