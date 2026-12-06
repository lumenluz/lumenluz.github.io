import assert from 'node:assert/strict';
import { Discovery, pairingHint, isPairingHint, matchesPairingHint } from '../src/transport/conversation.js';
const hello=Uint8Array.of(1,2,3), hint=await pairingHint(hello);
assert.ok(isPairingHint(hint));
assert.ok(matchesPairingHint(hint,await pairingHint(hello)));
assert.ok(!matchesPairingHint(hint,await pairingHint(Uint8Array.of(1,2,4))));
for(let i=0;i<hint.length;i++){const bad=hint.slice();bad[i]^=1;assert.ok(!matchesPairingHint(bad,hint));}
const flush=async()=>{await Promise.resolve();await Promise.resolve();await Promise.resolve();};
function scheduler(){let id=0;const q=new Map();return {schedule(fn){q.set(++id,fn);return id;},cancel(id){q.delete(id);},async tick(){const first=q.entries().next().value;assert.ok(first);q.delete(first[0]);first[1]();await flush();},size:()=>q.size};}
const s=scheduler();let count=0,busy=true;const states=[];
const d=new Discovery({emit:async()=>{count++;return true;},busy:()=>busy,status:x=>states.push(x),schedule:s.schedule,cancel:s.cancel,max:2});
d.start();await flush();assert.equal(count,0);busy=false;
await s.tick();assert.equal(count,1);await s.tick();assert.equal(count,2);await s.tick();assert.equal(d.running,false);assert.equal(s.size(),0);assert.equal(states.at(-1),'exhausted');
const t=scheduler();let resolve;const late=new Discovery({emit:()=>new Promise(r=>resolve=r),schedule:t.schedule,cancel:t.cancel});
late.start();late.stop();resolve(true);await flush();assert.equal(t.size(),0);
const blocked=new Discovery({emit:async()=>false,schedule:t.schedule,cancel:t.cancel,status:x=>states.push(x)});
blocked.start();await flush();assert.equal(states.at(-1),'blocked');assert.equal(t.size(),0);
console.log('✓ descoberta acústica: pausa em canal ocupado, limite de anúncios, cancelamento assíncrono, bloqueio e vínculo com o código');
