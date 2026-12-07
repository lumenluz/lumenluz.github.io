// Audio bridge for an external, legally operated radio or wired bench.
// No direct RF control, automatic tuning, privileged relay, or consensus change.
import {decodePacket,encodeBlocks,encodeLocator,PKT} from '../core/packets.js';
import {paymentEnvelope,paymentLocator,handlePacket} from './delivery.js';
import {toBase64,fromBase64} from '../core/bytes.js';
export const RADIO_BATCH_BYTES=1800;
export const RADIO_QUEUE_MAX=20;
export const RADIO_PACKET_MAX=24000;
export function radioRequest(chain){return encodeLocator(paymentLocator(chain));}
export function radioReply(chain,bytes){
 const p=decodePacket(bytes);
 if(p.type!==PKT.LOCATOR||!p.hashes.length||p.hashes.length>11||p.hashes.some(h=>h.length!==8)||bytes.length!==5+p.hashes.length*8)throw Error('Pedido de blocos inválido');
 const proof=chain.blocksAfterLocator(p.hashes,RADIO_BATCH_BYTES-64);
 const blocks=[];let size=6;
 for(const block of proof.blocks){if(size+4+block.length>RADIO_BATCH_BYTES)break;blocks.push(block);size+=4+block.length;}
 if(proof.blocks.length&&!blocks.length)throw Error('Bloco grande: use arquivo ou outro canal');
 return encodeBlocks(blocks);
}
export function radioQueue(wallet){return Array.isArray(wallet.state.radioQueue)?wallet.state.radioQueue:[];}
export function queueRadioPayment(wallet,chain,signed,locator,due,amount){
 const queue=radioQueue(wallet);
 const existing=queue.find(x=>x.txid===signed.txidHex);if(existing)return existing;
 if(queue.length>=RADIO_QUEUE_MAX)throw Error('Fila de rádio cheia');
 if(!Number.isFinite(due)||due<0)throw Error('Data inválida');
 const {packet}=paymentEnvelope(chain,locator,signed.txidHex,signed.bytes);
 if(packet.length>RADIO_PACKET_MAX)throw Error('Pagamento grande demais para a fila de rádio; assinatura preservada no histórico');
 const entry={txid:signed.txidHex,packet:toBase64(packet),due,amount,created:Date.now(),attempts:0};
 wallet.state.radioQueue=[...queue,entry];wallet.save();return entry;
}
export function radioPacket(entry,now=Date.now()){
 if(now<entry.due)throw Error('Ainda não chegou o horário programado');
 const bytes=fromBase64(entry.packet);if(bytes.length>RADIO_PACKET_MAX)throw Error('Pacote fora do limite');
 const p=decodePacket(bytes);if(p.type!==PKT.PAYMENT&&p.type!==PKT.TX)throw Error('Pagamento inválido');return bytes;
}
// The queue is an outbound reservation. Validate/release only when locally due;
// storing a signature is not permission to broadcast or mine it early.
export async function releaseRadioPayment(chain,entry,now=Date.now()){
 const bytes=radioPacket(entry,now),p=decodePacket(bytes);
 const r=await chain.addTx(p.tx);
 if(!['aceita','duplicada','confirmada'].includes(r.status)||r.txidHex!==entry.txid)throw Error(r.reason||'Pagamento não aceito na cadeia local');
 return bytes;
}
export async function radioImport(ctx,bytes){
 const p=decodePacket(bytes);
 if(p.type!==PKT.BLOCKS&&p.type!==PKT.PAYMENT&&p.type!==PKT.TX)throw Error('Pacote de rádio não utilizado');
 return handlePacket(ctx,bytes,'radio');
}
