import {h,svgIcon} from './dom.js';
import {fmtLMN} from '../core/params.js';
import {NEBULA,ACCRETION} from './universe-art.js';

export function installProductArt(){
  document.documentElement.style.setProperty('--product-nebula','url("'+NEBULA+'")');
  document.documentElement.style.setProperty('--product-accretion','url("'+ACCRETION+'")');
}
const go=id=>dispatchEvent(new CustomEvent('lumen:go',{detail:id}));
export function productNav(active){
  const items=[['luz','Carteira','wallet'],['universo','Universo','star'],['minerar','Mineração','mine'],['receber','Receber','receive'],['cofre','Cofre','vault']];
  return h('nav',{class:'dock product-dock','aria-label':'Navegação principal'},...items.map(([id,label,icon])=>h('button',{class:'dock-btn'+(active===id?' on':''),'aria-current':active===id?'page':null,onclick:()=>go(id)},svgIcon(icon,22),h('span',{},label))));
}
export function productActions(){
  const items=[['conectar','Conectar','Som ou luz','sound'],['enviar','Transferir','Enviar LMN','send'],['receber','Receber','Meu endereço','receive'],['minerar','Mineração','Blocos locais','mine'],['confirmacoes','Confirmações','Histórico local','shield'],['cadeia','Cadeia','Sincronização','audit']];
  return h('section',{class:'product-actions','aria-label':'Operações da carteira'},...items.map(([id,label,desc,icon])=>h('button',{class:'product-tile',onclick:()=>go(id)},svgIcon(icon,26),h('b',{},label),h('small',{},desc))));
}
export function connectTab(){
  // Routing only: no fabricated connection, identity or successful handshake.
  return h('section',{class:'screen product-connect'},h('h2',{class:'product-heading'},'Conectar carteiras'),h('p',{class:'product-sub'},'Escolha como você quer participar da transferência.'),h('div',{class:'product-sonic-art','aria-hidden':'true'},svgIcon('wallet',48),h('div',{class:'product-wave'},...Array.from({length:23},(_,i)=>h('i',{style:{height:(5+36*Math.pow(Math.sin(Math.PI*i/22),2)*(0.55+0.45*Math.cos(i*1.9)))+'px'}}))),svgIcon('wallet',48)),h('button',{class:'product-choice',onclick:()=>go('enviar')},svgIcon('send',24),h('span',{},h('b',{},'Quero enviar'),h('small',{},'Encontrar o destinatário')), '›'),h('button',{class:'product-choice',onclick:()=>go('receber')},svgIcon('receive',24),h('span',{},h('b',{},'Quero receber'),h('small',{},'Apresentar meu endereço')), '›'),h('p',{class:'product-sub'},'Use som, QR ou texto conforme a disponibilidade dos aparelhos.'));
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
      return h('details',{class:'product-confirmation'},h('summary',{},svgIcon(included?'check':'chain',23),h('span',{},h('b',{},it.kind==='enviado'?'Pagamento enviado':'Pagamento recebido'),h('small',{},status)),h('strong',{},(it.kind==='enviado'?'−':'+')+fmtLMN(it.value,4)+' LMN')),h('div',{class:'product-proof'},included?'Bloco #'+it.height:'Aguardando inclusão em bloco',h('code',{},it.txid)));
    }):[h('p',{class:'product-empty'},'Ainda não há transferências nesta carteira.')]));
  };
  update();cleanup.add(ctx.chain.onChange(update));
  return h('section',{class:'screen product-confirmations'},h('h2',{class:'product-heading'},'Confirmações'),h('p',{class:'product-sub'},'Registro da sua carteira. Inclusão em bloco local não equivale a liquidação global definitiva.'),list,h('button',{class:'cta',onclick:()=>go('enviar')},'Nova transferência'));
}
