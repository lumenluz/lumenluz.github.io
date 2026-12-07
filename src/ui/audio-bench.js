// Standalone browser-only engineering bench: no wallet, consensus or network access.
import {h,downloadBlob} from './dom.js';
import {playPacket,MicReceiver,unlockSound} from '../transport/audio.js';
import {benchVectors} from '../transport/bench-vectors.js';
import {bytesEqual} from '../core/bytes.js';
import {diagnosticSnapshot} from '../transport/diagnostics.js';
import {ofdmSupported} from '../transport/ofdm-discovery.js';
export async function audioBench(){
 const app=document.getElementById('app'),vectors=await benchVectors();
 const codec=h('select',{'aria-label':'Modem'},...['normal','rapido','robusto','ofdm-full'].map(v=>h('option',{value:v},v)));
 const vector=h('select',{'aria-label':'Sinal de ensaio'},...vectors.map(v=>h('option',{value:v.id},v.id+' · '+v.frames.length+' quadro(s) / '+v.frames.reduce((n,b)=>n+b.length,0)+' bytes')));
 const info=h('p',{role:'status'},'Escolha o mesmo ensaio nos dois aparelhos.');
 const reading=h('pre',{'aria-live':'polite'}),events=[];
 let rx=null,player=null,generation=0,running=false,matched=new Set(),wrong=0,rate=0,selected=null,capture=null;
 const log=(event,extra={})=>{events.push({event,t:Date.now(),...extra});if(events.length>250)events.shift();reading.textContent=JSON.stringify({received:matched.size,expected:selected?.frames.length||0,unrecognized:wrong,sampleRate:rate,ofdmSupported:rate?ofdmSupported(rate):null,capture,events:events.slice(-6)},null,2);};
 const stop=()=>{generation++;running=false;player?.stop();player=null;rx?.stop();rx=null;codec.disabled=false;vector.disabled=false;log('stop');};
 const prepare=()=>{stop();selected=vectors.find(v=>v.id===vector.value);matched=new Set();wrong=0;rate=0;capture=null;codec.disabled=true;vector.disabled=true;running=true;return generation;};
 const listen=h('button',{class:'cta',onclick:async()=>{
   const token=prepare();info.textContent='Iniciando microfone…';log('listen',{vector:selected.id,codec:codec.value});
   const r=new MicReceiver({discovery:true,fullOfdm:true,onCapture:({samples,sampleRate,rms,settings})=>{if(token===generation){capture={samples,sampleRate,rms,settings};}},onError:()=>{if(token===generation)log('decoder-error');},onPacket:(b,p)=>{
     if(token!==generation)return;const i=selected.frames.findIndex(x=>bytesEqual(x,b));
     if(i<0){wrong++;log('unexpected',{codec:p,bytes:b.length});return;}
     const duplicate=matched.has(i);matched.add(i);log('match',{codec:p,bytes:b.length,index:i,duplicate});
     info.textContent=matched.size===selected.frames.length?'Ensaio completo · bytes exatos':'Recebidos '+matched.size+' / '+selected.frames.length;
   }});
   rx=r;r.setSensitivity(.0004);
   try{const sr=await r.start('auto');if(token!==generation){r.stop();return;}rate=sr;log('mic-ready',{sampleRate:sr});info.textContent='Microfone ativo · aguardando sinal';}
   catch(e){if(token===generation){log('mic-error');stop();info.textContent=e.message;}}
 }},'Escutar sinal de ensaio');
 const emit=h('button',{class:'cta',onclick:async()=>{
   const token=prepare();const mode=codec.value;log('emit',{codec:mode,vector:selected.id});
   try{if(!await unlockSound())throw Error('Áudio indisponível');for(const [index,frame] of selected.frames.entries()){
     if(token!==generation)return;
     const p=await playPacket(frame,mode,{volume:.8});if(token!==generation){p.stop();return;}player=p;log('emit-frame',{index,seconds:p.seconds,bytes:frame.length});info.textContent='Emitindo '+(index+1)+' / '+selected.frames.length;
     if(!await p.done||token!==generation)return;player=null;
   }info.textContent='Emissão encerrada · verifique o receptor';}
   catch(e){if(token===generation){log('emit-error');info.textContent=e.message;}}
   finally{if(token===generation){running=false;codec.disabled=false;vector.disabled=false;log('emit-finished');}}
 }},'Emitir sinal de ensaio');
 const exportBtn=h('button',{class:'link',onclick:()=>downloadBlob(new Blob([JSON.stringify({schema:1,kind:'synthetic-audio-bench',vector:vector.value,codec:codec.value,received:matched.size,expected:selected?.frames.length||0,unrecognized:wrong,sampleRate:rate,capture,events,journal:diagnosticSnapshot()},null,2)],{type:'application/json'}),'lumen-bancada-audio.json')},'Exportar resultado');
 app.replaceChildren(h('main',{class:'screen',style:'max-width:520px;margin:20px auto;padding:20px;display:grid;gap:14px'},h('h1',{},'LUMEN · bancada acústica'),h('p',{},'Ensaio sintético. Nenhuma carteira aberta, nenhum pagamento ou áudio ambiente gravado.'),codec,vector,listen,emit,h('button',{class:'link',onclick:()=>{stop();info.textContent='Ensaio interrompido';}},'Parar'),info,reading,exportBtn,h('a',{href:'./'},'Voltar ao LUMEN')));
 addEventListener('pagehide',stop,{once:true});log('ready');
}
