// Shared decoded packet dispatch: used by UI and the acoustic integration laboratory.
import {decodePacket,encodePayment,PKT} from '../core/packets.js';
import {decodeTx,outKey} from '../core/tx.js';
import {toHex} from '../core/bytes.js';
// Conservative preflight for the experimental direct flow only: no signing when
// the receiver's advertised tip is not on our active chain, or proof is incomplete.
export function directProofStatus(chain,locator){
 if(!locator?.length||locator[0].length!==8)return {ok:false,reason:'unknown-tip'};
 const proof=chain.blocksAfterLocator([locator[0]],24000);
 if(chain.best[proof.fork]?.slice(0,16)!==toHex(locator[0]))return {ok:false,reason:'different-chain'};
 if(!proof.complete)return {ok:false,reason:'incomplete-proof'};
 return {ok:true,proof};
}
// The advertised locator is a hint, never an authority. The receiver always
// validates against its own UTXO and consensus. Find the highest shared prefix.
export function sharedHeight(chain,locator){
 const hints=new Set((locator||[]).filter(x=>x instanceof Uint8Array&&x.length===8).map(toHex));
 for(let h=chain.best.length-1;h>=0;h--)if(hints.has(chain.best[h].slice(0,16)))return h;
 return -1;
}
function knownMatureCoin(chain,coin,height){
 return !!coin&&Number.isInteger(coin.height)&&coin.height<=height&&
   (!coin.coinbase||height+1-coin.height>=chain.net.coinbaseMaturity);
}
// If sufficient already-shared funds exist, use only those. Never reserve keys
// or change balances here. If not, retain the existing proof-bearing route.
export function sharedCoinKeys(chain,wallet,locator,needed){
 if(!Number.isSafeInteger(needed)||needed<=0)return null;
 const height=sharedHeight(chain,locator);if(height<0)return null;
 const eligible=wallet.coins(chain).spendable.filter(c=>knownMatureCoin(chain,c,height)).sort((a,b)=>b.value-a.value);
 const keys=new Set(),addresses=new Set();let sum=0;
 for(const c of eligible){if(addresses.has(c.addrHex))continue;addresses.add(c.addrHex);keys.add(c.key);sum+=c.value;
  if(sum>=needed)return keys;if(keys.size>=50)break;
 }
 return null;
}
// All carriers share this planner. Only omit blocks when every input of the
// single signed transaction is already mature in the advertised shared prefix.
// Otherwise preserve existing dependencies and proof, including on retransmit.
export function paymentEnvelope(chain,locator,txidHex,bytes){
 const pkg=chain.packageFor(txidHex),txs=pkg.length?pkg:[bytes];
 const height=sharedHeight(chain,locator);
 const compact=height>=0&&txs.length===1&&decodeTx(txs[0]).tx.inputs.every(i=>
   knownMatureCoin(chain,chain.utxo.get(outKey(toHex(i.prevTxid),i.prevIndex)),height));
 const proof=compact?{blocks:[],complete:true,sharedHeight:height}:
   locator?chain.blocksAfterLocator(locator,24000):{blocks:[],complete:true};
 return {packet:encodePayment(txs,proof.blocks),proof,compact};
}
export async function handlePacket(ctx, bytes, origin) {
  const { chain } = ctx;
  const p = decodePacket(bytes);
  if (p.type === PKT.TX || p.type === PKT.PAYMENT) {
    // dependências não confirmadas primeiro (troco de pagamentos anteriores), o pagamento por último
    // blocos que este aparelho não tinha (moedas mineradas offline por quem pagou) — conferidos um a um
    if (p.blocks?.length) await chain.importBlocks(p.blocks);
    for (const dep of (p.txs || []).slice(0, -1)) await chain.addTx(dep);
    const r = await chain.addTx(p.tx);
    let outputs = [];
    try { outputs = decodeTx(p.tx).tx.outputs; } catch { /* inválida: o status já diz */ }
    return { kind: 'tx', outputs, ...r };
  }
  if (p.type === PKT.BLOCKS) {
    const c = await chain.importBlocks(p.blocks);
    return { kind: 'blocks', counts: c };
  }
  return { kind: p.type === PKT.RECEIVE ? 'code' : p.type === PKT.LOCATOR ? 'locator' : 'other', packet: p, origin };
}
