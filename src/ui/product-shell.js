import {h,svgIcon,downloadBlob,toast} from './dom.js';
import {diagnosticSnapshot,clearDiagnostic} from '../transport/diagnostics.js';
import {materialIcon} from './material-icon.js';
import {fmtLMN} from '../core/params.js';
import {NEBULA} from './universe-art.js';
import {CORE_ART} from './core-art.js';

export function installProductArt(){
  document.documentElement.style.setProperty('--product-nebula','url("'+NEBULA+'")');
  document.documentElement.style.setProperty('--product-accretion','url("'+CORE_ART+'")');
}
const go=id=>dispatchEvent(new CustomEvent('lumen:go',{detail:id}));
export function productNav(active){
  const route=(id,label,icon)=>h('button',{class:'dock-btn material-command'+(active===id?' on':''),'aria-label':label,title:label,'aria-current':active===id?'page':null,onclick:()=>go(id)},materialIcon(icon,27));
  const details=productCommands();
  const nav=h('nav',{class:'dock product-dock','aria-label':'Navegação principal'},route('luz','Carteira','wallet'),route('universo','Universo','universe'),details);
  return nav;
}
export function productCommands(compact=false){
  const commands=[['cadeia','Scan · cadeia e confirmações','audit'],['trancar','Trancar','shield']];
  const summary=h('summary',{class:'dock-btn product-trigger material-command','aria-label':'Operações',title:'Operações'},materialIcon('menu',compact?24:27));
  const panel=h('div',{class:'product-command-panel'},...commands.map(([id,label,icon])=>h('button',{class:'product-command',onclick:()=>{details.open=false;go(id);}},svgIcon(icon,22),h('span',{},label))));
  panel.append(h('button',{class:'product-command',onclick:()=>{details.open=false;const data=diagnosticSnapshot();downloadBlob(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}),'lumen-historico-diagnostico.json');}},svgIcon('download',22),h('span',{},'Exportar histórico de diagnóstico')),h('button',{class:'product-command',onclick:()=>{if(window.confirm('Apagar apenas os registros locais de diagnóstico? A carteira não será alterada.'))clearDiagnostic();details.open=false;}},svgIcon('close',22),h('span',{},'Limpar diagnóstico')));
  const details=h('details',{class:'product-command-menu',onkeydown:e=>{if(e.key==='Escape'){e.stopPropagation();details.open=false;summary.focus();}}},summary,panel);
  return details;
}
export async function shareLumenApp(){
 try{
  if(location.protocol==='file:'){toast('Compartilhe o arquivo LUMEN.html que você abriu.','ok');return;}
  const response=await fetch('./index.html');if(!response.ok)throw Error('Arquivo do LUMEN indisponível');
  const html=await response.text(),file=new File([html],'LUMEN.html',{type:'text/html'});
  if(navigator.canShare?.({files:[file]}))await navigator.share({files:[file],title:'LUMEN'});
  else downloadBlob(file,'LUMEN.html');
 }catch(e){if(e.name!=='AbortError')toast(e.message,'err');}
}
export function networkControl(ctx,cleanup){
 const label=h('span',{class:'home-net-label'}),knob=h('span',{class:'home-net-switch','aria-hidden':'true'},h('i'));
 const btn=h('button',{class:'home-net-control',role:'switch','aria-label':'Internet do LUMEN',onclick:()=>{
  const on=!ctx.net.running;
  try{localStorage.setItem('lumen.net.on',on?'1':'0');if(on)ctx.net.start();else ctx.net.stop();paint();}
  catch(e){ctx.net.stop();paint();toast('Não foi possível alterar a conexão.','err');}
 }},materialIcon('network',22),label,knob);
 const paint=()=>{const on=!!ctx.net.running;btn.setAttribute('aria-checked',String(on));label.textContent=on?'Internet ligada':'Internet desligada';};
 paint();addEventListener('lumen:net',paint);cleanup.add(()=>removeEventListener('lumen:net',paint));return btn;
}
export function productActions(){
  return h('section',{class:'product-actions','aria-label':'Operações da carteira'},...[
    ['enviar','Transferir','send'],['receber','Receber','receive']
  ].map(([id,label,icon])=>h('button',{class:'product-tile material-command','aria-label':label,title:label,onclick:()=>go(id)},materialIcon(icon,38))));
}
export function connectTab(){
  // Illustration only. Neither animation nor a symbol implies a successful handshake.
  const action=(id,label,glyph)=>h('button',{class:'material-command connection-action','aria-label':label,title:label,onclick:()=>go(id)},materialIcon(glyph,48));
  return h('section',{class:'screen product-connect'},h('h2',{class:'product-heading'},'Conectar'),
    h('div',{class:'product-sonic-art','aria-hidden':'true'},materialIcon('wallet',64),materialIcon('sound',36),materialIcon('wallet',64)),
    h('div',{class:'connection-actions'},action('enviar','Quero enviar','send'),action('receber','Quero receber','receive')));
}
export function confirmationsTab(ctx,refresh,cleanup){
  const list=h('div',{class:'product-history'});
  let sig=null;
  const update=()=>{
    const rows=ctx.wallet.history(ctx.chain,40).filter(x=>x.kind!=='minerado');
    const next=JSON.stringify(rows.map(x=>[x.txid,x.height,x.value,x.kind]));if(sig===next)return;sig=next;
    list.replaceChildren(...(rows.length?rows.map(it=>{
      const included=it.height!=null;
      const status=included?'Incluída na cadeia local':'Pendente na cadeia local';
      return h('details',{class:'product-confirmation'},h('summary',{},materialIcon(included?'check':'mine',28),h('span',{},h('b',{},it.kind==='enviado'?'Pagamento enviado':'Pagamento recebido'),h('small',{},status)),h('strong',{},(it.kind==='enviado'?'−':'+')+fmtLMN(it.value,4)+' LMN')),h('div',{class:'product-proof'},included?'Bloco #'+it.height:'Aguardando inclusão em bloco',h('code',{},it.txid)));
    }):[h('p',{class:'product-empty'},'Ainda não há transferências nesta carteira.')]));
  };
  update();cleanup.add(ctx.chain.onChange(update));
  return h('section',{class:'screen product-confirmations'},h('h2',{class:'product-heading'},'Confirmações'),h('p',{class:'product-sub'},'Confirmação local ≠ liquidação definitiva.'),list);
}


// A terminal local record: no media endpoints or automatic retransmission are mounted.
export function transactionRecordTab(ctx,refresh,cleanup){
  const r=ctx.transferRecord;
  const root=h('section',{class:'screen transaction-record'});
  if(!r){root.append(h('p',{},'Nenhuma transferência selecionada.'));return root;}
  root.dataset.txid=r.txid;root.dataset.kind=r.kind;const successful=r.receipt!=='history'&&(r.kind==='recebido'||r.receipt==='signal');if(successful)root.classList.add('record-success');
  const outgoing=r.kind==='enviado';
  const state=h('div',{class:'transaction-record-state'});
  const title=outgoing?(r.receipt==='signal'?'Pagamento enviado':r.receipt==='history'?'Registro de envio':'Pagamento assinado'):'Pagamento recebido';
  const balance=h('div',{class:'record-balance'});
  root.append(h('div',{class:'record-mark'},materialIcon(outgoing&&r.receipt!=='signal'?'sound':'check',62)),h('h2',{},title),
    h('strong',{class:'record-value'},(outgoing?'−':'+')+fmtLMN(r.value,4)+' LMN'),state,balance,
    h('details',{class:'record-proof'},h('summary',{},'Registro da transação'),h('code',{},r.txid)),
    h('button',{class:'cta',onclick:()=>window.dispatchEvent(new CustomEvent('lumen:go',{detail:'luz'}))},'Ir à carteira'));
  const update=()=>{
    const height=ctx.chain.txLoc.get(r.txid),pending=ctx.chain.mempool.has(r.txid);
    const b=ctx.wallet.balance(ctx.chain);
    balance.replaceChildren(h('small',{},'Saldo disponível'),h('strong',{},fmtLMN(b.spendable,4)+' LMN'),h('small',{},'Pendente: '+fmtLMN(b.incoming,4)+' LMN · Em maturação: '+fmtLMN(b.immature,4)+' LMN'));
    state.replaceChildren(h('p',{},outgoing?(r.receipt==='signal'?'Sinal de recebimento não autenticado':r.receipt==='history'?'Registro local · entrega não comprovada':'Entrega ainda não confirmada'):'Assinatura validada neste aparelho'),
      h('p',{},height!==undefined?'Incluída no bloco local #'+height:pending?'Aguardando inclusão em bloco local':'Não consta na cadeia local atual'),
      h('small',{},'Confirmação local não é liquidação global.'));
  };
  update();cleanup.add(ctx.chain.onChange(update));if(successful){const timer=setTimeout(()=>{if(root.isConnected)go('luz');},3500);cleanup.add(()=>clearTimeout(timer));}return root;
}
