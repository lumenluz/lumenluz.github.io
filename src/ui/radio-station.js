import {h,toast,copyText,downloadBlob,pickFile} from './dom.js';
import {materialIcon} from './material-icon.js';
import {makeReceiver,makeTransmitter} from './channels.js';
import {unlockSound} from '../transport/audio.js';
import {radioRequest,radioReply,radioImport,radioQueue,queueRadioPayment,radioPacket,releaseRadioPayment,RADIO_QUEUE_MAX} from '../transport/radio.js';
import {packetToText,textToPacket} from '../transport/optical.js';
import {addressFromText,addressToText} from '../core/address.js';
import {decodePacket,encodeReceiveCode,PKT} from '../core/packets.js';
import {paymentLocator,paymentFunding} from '../transport/delivery.js';
import {parseLMN,fmtLMN} from '../core/params.js';
import {toHex} from '../core/bytes.js';

export function radioStation(ctx,cleanup,authorize){
 const {wallet,chain}=ctx;
 let closed=false,rx=null,tx=null,respond=false,emitting=false,busy=false,epoch=0,guard=null;
 const status=h('p',{class:'radio-status',role:'status','aria-live':'polite'},'Estação desligada');
 const media=h('div',{class:'radio-media'}),queueBox=h('div',{class:'radio-queue'});
 const say=s=>{if(!closed)status.textContent=s;};
 const stop=()=>{epoch++;clearTimeout(guard);respond=false;emitting=false;rx?.destroy();rx=null;tx?.destroy();tx=null;media.replaceChildren();say('Estação desligada');};
 cleanup.add(()=>{closed=true;stop();});
 const emit=async(bytes,label)=>{
  if(closed||emitting)return false;
  const token=epoch;emitting=true;tx?.destroy();
  tx=makeTransmitter(bytes,{filename:'lumen-radio',initialMode:'som',initialProfile:'robusto',guided:true,
   onRequestSound:()=>{if(!emitting&&!closed)void emit(bytes,label);},onState:(event,v)=>{if(token!==epoch)return;if(event==='progress')say(label+' · '+Math.round(v*100)+'%');}});
  media.replaceChildren(tx.el,...(rx?[rx.el]:[]));say(label);
  try{const ok=await tx.startSound();if(token!==epoch||closed)return false;say(ok?'Sinal emitido · entrega não confirmada':'Emissão interrompida');return ok;}
  finally{if(token===epoch)emitting=false;}
 };
 const ensureListen=async()=>{
  if(closed)return false;
  if(rx?.isListening())return true;
  const token=epoch;rx?.destroy();
  rx=makeReceiver({initialMode:'mic',hidePicker:true,guided:true,ignoreSound:()=>emitting,
   onState:(event,v)=>{if(event==='fragment')say('Recebendo · '+Math.round(v*100)+'%');},
   onPacket:async(bytes)=>{
    if(closed||token!==epoch||emitting)return;
    const p=decodePacket(bytes);
    if(p.type===PKT.LOCATOR){
      if(!respond)return;
      respond=false;const reply=radioReply(chain,bytes);say('Pedido recebido · preparando resposta');
      // One response per explicit local opt-in; no broadcast loop.
      guard=setTimeout(()=>{if(!closed&&token===epoch)void emit(reply,'Retransmitindo blocos');},2500);return;
    }
    if(![PKT.BLOCKS,PKT.PAYMENT,PKT.TX].includes(p.type))return;
    const result=await radioImport(ctx,bytes);if(closed||token!==epoch)return;
    if(result.kind==='blocks')say('Blocos verificados · altura local #'+chain.height+' · '+JSON.stringify(result.counts));
    else {const mine=result.outputs?.some(o=>wallet.isMine(toHex(o.addr)));say('Transação '+result.status+(mine?' · para esta carteira':'')+' · validação local');}
    paintQueue();
   }});
  media.replaceChildren(...(tx?[tx.el]:[]),rx.el);
  const ok=await rx.startListening();if(token!==epoch||closed)return false;
  say(ok?'Escuta de rádio ativa · entrada de áudio':'Microfone indisponível');return ok;
 };
 const action=(label,fn)=>h('button',{class:'cta',onclick:()=>void Promise.resolve(fn()).catch(e=>say(e.message))},label);
 const find=action('Buscar estações',async()=>{if(emitting)return;void unlockSound();if(await ensureListen())await emit(radioRequest(chain),'Pedindo blocos pela entrada/saída de rádio');});
 const listen=action('Escutar rádio',async()=>{void unlockSound();await ensureListen();});
 const offer=action('Responder a um pedido',async()=>{if(emitting)return;void unlockSound();if(await ensureListen()){respond=true;say('Escutando · resposta automática única autorizada');}});
 const dest=h('textarea',{class:'code',rows:2,placeholder:'Endereço lm1… ou código LUMEN do destinatário','aria-label':'Destino do pagamento por rádio'});
 const amount=h('input',{class:'amount',inputmode:'decimal',placeholder:'0','aria-label':'Valor em LMN'});
 const due=h('input',{type:'datetime-local','aria-label':'Não transmitir antes de'});
 const formStatus=h('p',{class:'whisper'});
 const prepare=action('Assinar e guardar na fila',async()=>{
  if(busy||closed||wallet.locked)return;busy=true;prepare.disabled=true;
  try{
   if(radioQueue(wallet).length>=RADIO_QUEUE_MAX)throw Error('Fila cheia');
   let addr,loc=null;const raw=dest.value.trim();
   if(/^lm1/i.test(raw))addr=await addressFromText(raw);else{const p=decodePacket(textToPacket(raw));if(p.type!==PKT.RECEIVE||p.addrs.length!==1)throw Error('Código de destino inválido');addr=p.addrs[0];loc=p.locator;}
   const value=parseLMN(amount.value),time=due.value?new Date(due.value).getTime():0,fee=10000;
   if(!Number.isSafeInteger(value)||value<=0||!Number.isFinite(time))throw Error('Valor ou data inválida');
   if(!await authorize('Programar '+fmtLMN(value)+' LMN')||closed||wallet.locked)return;
   const plan=paymentFunding(chain,wallet,loc,value+fee);
   // Restrict delayed payments to confirmed mature inputs so no pending dependency is lost on reload.
   const keys=plan?.keys||new Set(wallet.coins(chain).spendable.map(c=>c.key));
   const signed=await wallet.pay(chain,addr,value,fee,{eligibleKeys:keys});
   queueRadioPayment(wallet,chain,signed,loc,time,value);formStatus.textContent='Assinado e guardado. A transmissão ainda não ocorreu.';paintQueue();
  }catch(e){formStatus.textContent=e.message;}finally{busy=false;prepare.disabled=false;}
 });
 function paintQueue(){
  if(closed)return;
  queueBox.replaceChildren(...radioQueue(wallet).map(entry=>{
   const label=h('small',{},entry.due>Date.now()?'Programado · '+new Date(entry.due).toLocaleString('pt-BR'):chain.txLoc.has(entry.txid)?'Incluído na cadeia local · entrega não comprovada':'Pendente de entrega · '+entry.attempts+' emissão(ões)');
   const send=action('Transmitir',async()=>{if(emitting)return;void unlockSound();const packet=await releaseRadioPayment(chain,entry);const ok=await emit(packet,'Transmitindo pagamento');if(ok){entry.attempts++;wallet.save();paintQueue();}});
   const file=action('Exportar pacote',async()=>downloadBlob(new Blob([await releaseRadioPayment(chain,entry)],{type:'application/octet-stream'}),'lumen-radio-'+entry.txid.slice(0,12)+'.lumen'));
   const remove=action('Retirar da fila',()=>{if(!confirm('Retirar apenas da fila de rádio? A assinatura e o registro não serão desfeitos.'))return;wallet.state.radioQueue=radioQueue(wallet).filter(x=>x.txid!==entry.txid);wallet.save();paintQueue();});
   return h('section',{class:'radio-queue-entry'},h('strong',{},fmtLMN(entry.amount)+' LMN'),label,h('code',{},entry.txid.slice(0,16)+'…'),h('div',{class:'radio-actions'},send,file,remove));
  }));
  if(!radioQueue(wallet).length)queueBox.append(h('p',{class:'whisper'},'Nenhum pagamento na fila.'));
 }
 const copy=action('Copiar meu código de recebimento',async()=>{const addrs=await wallet.receiveAddresses(chain,1);if(!closed)copyText(packetToText(encodeReceiveCode(addrs,paymentLocator(chain))));});
 const imp=action('Importar pacote de uma estação',async()=>{const file=await pickFile('.lumen,application/octet-stream');if(!file||closed)return;if(file.size>131072)throw Error('Pacote muito grande');const r=await radioImport(ctx,new Uint8Array(await file.arrayBuffer()));say(r.kind==='blocks'?'Blocos verificados · altura #'+chain.height:'Transação '+r.status);paintQueue();});
 paintQueue();
 return h('section',{class:'screen radio-station'},h('h2',{},materialIcon('radio',32),' Estação LUMEN'),h('p',{class:'whisper'},'Rádio terrestre ou terminal satelital externo · ponte de áudio. O navegador não sintoniza RF. Rede de teste sem valor. Use somente equipamento e serviço autorizados.'),
  status,h('div',{class:'radio-actions'},find,listen,offer,action('Desligar estação',stop)),media,imp,copy,
  h('details',{class:'radio-compose'},h('summary',{},'Programar pagamento à distância'),dest,h('div',{class:'radio-actions'},amount,h('span',{},'LMN')),h('label',{},'Não transmitir antes de',due),h('p',{class:'whisper'},'Data local de liberação da fila; reserva saldo agora, mas não publica antes da sua ação. A assinatura não tem timelock de consenso.'),prepare,formStatus),
  h('h3',{},'Fila de pagamentos'),queueBox,h('p',{class:'whisper'},'Sinal emitido não é entrega confirmada. Sincronize a cadeia e valide no destinatário. Nenhum satélite conectado automaticamente.'));
}
