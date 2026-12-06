import {h,svgIcon} from './dom.js';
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
  const commands=[['conectar','Conectar','sound'],['enviar','Transferir','send'],['receber','Receber','receive'],['minerar','Mineração','mine'],['confirmacoes','Confirmações','shield'],['cadeia','Cadeia','audit'],['cofre','Cofre','vault'],['trancar','Trancar','shield']];
  const summary=h('summary',{class:'dock-btn product-trigger material-command','aria-label':'Operações',title:'Operações'},materialIcon('menu',compact?24:27));
  const panel=h('div',{class:'product-command-panel'},...commands.map(([id,label,icon])=>h('button',{class:'product-command',onclick:()=>{details.open=false;go(id);}},svgIcon(icon,22),h('span',{},label))));
  const details=h('details',{class:'product-command-menu',onkeydown:e=>{if(e.key==='Escape'){e.stopPropagation();details.open=false;summary.focus();}}},summary,panel);
  return details;
}
export function productActions(){
  return h('section',{class:'product-actions','aria-label':'Operações da carteira'},...[
    ['enviar','Transferir','send'],['receber','Receber','receive']
  ].map(([id,label,icon])=>h('button',{class:'product-tile material-command','aria-label':label,title:label,onclick:()=>go(id)},materialIcon(icon,38))));
}
export function connectTab(){
  // Routing only: no fabricated connection, identity or successful handshake.
  return h('section',{class:'screen product-connect'},h('h2',{class:'product-heading'},'Conectar carteiras'),h('p',{class:'product-sub'},'Por som ou luz'),h('div',{class:'product-sonic-art','aria-hidden':'true'},svgIcon('wallet',48),h('div',{class:'product-wave'},...Array.from({length:23},(_,i)=>h('i',{style:{height:(5+36*Math.pow(Math.sin(Math.PI*i/22),2)*(0.55+0.45*Math.cos(i*1.9)))+'px'}}))),svgIcon('wallet',48)),h('button',{class:'product-choice',onclick:()=>go('enviar')},svgIcon('send',24),h('span',{},h('b',{},'Quero enviar'),h('small',{},'Encontrar o destinatário')), '›'),h('button',{class:'product-choice',onclick:()=>go('receber')},svgIcon('receive',24),h('span',{},h('b',{},'Quero receber'),h('small',{},'Apresentar meu endereço')), '›'));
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
