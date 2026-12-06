// Shared decoded packet dispatch: used by UI and the acoustic integration laboratory.
import {decodePacket,PKT} from '../core/packets.js';
import {decodeTx} from '../core/tx.js';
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
