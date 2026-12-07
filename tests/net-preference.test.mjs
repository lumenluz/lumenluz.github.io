import assert from 'node:assert/strict';
import {networkOptIn} from '../src/transport/net-preference.js';
const store=entries=>{const m=new Map(entries);return {get:k=>m.get(k),set:(k,v)=>m.set(k,v)};};
for(const initial of [[],[['lumen.net.v','2'],['lumen.net.on','1']],[['lumen.net.v','2'],['lumen.net.on','0']],[['lumen.net.v','3'],['lumen.net.on','unexpected']]]){
 const s=store(initial);assert.equal(networkOptIn(s),false);assert.equal(s.get('lumen.net.v'),'3');
 s.set('lumen.net.on','1');assert.equal(networkOptIn(s),true);
 s.set('lumen.net.on','0');assert.equal(networkOptIn(s),false);
}
assert.equal(networkOptIn({get:()=>{throw Error('storage unavailable');}}),false);
assert.equal(networkOptIn({get:()=>null,set:()=>{throw Error('storage unavailable');}}),false);
console.log('✓ Network consent: fresh, legacy, invalid, explicit opt-in/out, storage failure');
