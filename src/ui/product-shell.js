import {h,svgIcon,downloadBlob} from './dom.js';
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
    const rows=ctx.wallet.history(ctx.chain,40,{includeUnverified:true}).filter(x=>x.kind!=='minerado');
    const next=JSON.stringify(rows.map(x=>[x.txid,x.height,x.value,x.kind,x.validation]));if(sig===next)return;sig=next;
    list.replaceChildren(...(rows.length?rows.map(it=>{
      const included=it.height!=null;
      const status=included?'Incluída na cadeia local':it.validation==='waiting'?'Aguardando validação':it.validation==='rejected'?'Validação recusada':'Aguardando inclusão em bloco';
      const title=it.kind==='enviado'?'Pagamento enviado':it.validation?'Pagamento guardado':'Pagamento recebido';
      return h('details',{class:'product-confirmation'},h('summary',{},materialIcon(included?'check':'mine',28),h('span',{},h('b',{},title),h('small',{},status)),h('strong',{},(it.kind==='enviado'?'−':'+')+fmtLMN(it.value,4)+' LMN')),h('div',{class:'product-proof'},included?'Bloco #'+it.height:status,h('code',{},it.txid)));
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
  root.dataset.txid=r.txid;root.dataset.kind=r.kind;
  const outgoing=r.kind==='enviado';
  const state=h('div',{class:'transaction-record-state'});
  const awaiting = ['pending-session','pending-signal','pending-local'].includes(r.receipt);
  const verifiedReceipt = ['pending-session','validated-session'].includes(r.receipt);
  const heading = h('h2');
  const mark = h('div', { class: 'record-mark' });
  const balance=h('div',{class:'record-balance'});
  root.append(mark,heading,
    h('strong',{class:'record-value'},(outgoing?'−':'+')+fmtLMN(r.value,4)+' LMN'),state,balance,
    h('details',{class:'record-proof'},h('summary',{},'Registro da transação'),h('code',{},r.txid)),
    h('button',{class:'cta',onclick:()=>window.dispatchEvent(new CustomEvent('lumen:go',{detail:'universo'}))},'Voltar ao saldo'));
  const update=()=>{
    const height=ctx.chain.txLoc.get(r.txid),pending=ctx.chain.mempool.has(r.txid);
    const validated = height !== undefined || pending;
    const waiting = ctx.chain.pendingTx.has(r.txid);
    heading.textContent = outgoing
      ? awaiting ? 'Entregue para validação' : (verifiedReceipt || r.receipt==='signal') ? 'Pagamento enviado' : r.receipt==='history' ? 'Registro de envio' : 'Pagamento assinado'
      : validated ? 'Pagamento recebido' : waiting ? 'Aguardando validação' : 'Validação recusada';
    mark.replaceChildren(materialIcon(outgoing ? (verifiedReceipt && !awaiting || r.receipt === 'signal') ? 'check' : 'sound' : validated ? 'check' : 'mine',62));
    const b=ctx.wallet.balance(ctx.chain);
    balance.replaceChildren(h('small',{},'Saldo disponível'),h('strong',{},fmtLMN(b.spendable,4)+' LMN'),h('small',{},'Pendente: '+fmtLMN(b.incoming,4)+' LMN · Em maturação: '+fmtLMN(b.immature,4)+' LMN'));
    state.replaceChildren(h('p',{},outgoing?(verifiedReceipt?(awaiting?'Recibo da sessão · validação pendente no destino':'Recibo da sessão · validado no destino'):r.receipt==='signal'||r.receipt==='pending-signal'?'Sinal de recebimento não autenticado':r.receipt==='history'?'Registro local · entrega não comprovada':'Entrega ainda não confirmada'):(validated?'Assinatura validada neste aparelho':waiting?'Dados guardados · valor indisponível':'Valor indisponível')),
      h('p',{},height!==undefined?'Incluída no bloco local #'+height:pending?'Aguardando inclusão em bloco local':waiting?'Aguardando dados da cadeia':'Não consta na cadeia local atual'),
      h('small',{},'Confirmação local não é liquidação global.'));
  };
  update();cleanup.add(ctx.chain.onChange(update));return root;
}
