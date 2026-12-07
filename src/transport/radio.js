// The station exchanges public LUMEN packets through audio or files.
import { decodePacket, encodeLocator, encodeRadioBlocks, PKT } from '../core/packets.js';
import { fromHex, toHex } from '../core/bytes.js';
import { handlePacket, paymentLocator } from './delivery.js';
import { MAX_TRANSFER_BYTES } from './fragments.js';

export const RADIO_BATCH_BYTES = 1800;
export const RADIO_FILE_BYTES = MAX_TRANSFER_BYTES;
const RADIO_HEADER_BYTES = 42;

export function radioRequest(chain) {
  return encodeLocator(paymentLocator(chain));
}

export function radioReply(chain, hashes, maxBytes = RADIO_BATCH_BYTES) {
  if (!hashes.length || hashes.length > 11 || hashes.at(-1).length !== 8 ||
      toHex(hashes.at(-1)) !== chain.genesisHex.slice(0, 16)) throw Error('Pedido de blocos de outra rede ou inválido');
  const { blocks } = chain.blocksAfterLocator(hashes, maxBytes - RADIO_HEADER_BYTES);
  const batch = [];
  let size = RADIO_HEADER_BYTES;
  for (const block of blocks) {
    if (size + 4 + block.length > maxBytes) break;
    batch.push(block);
    size += 4 + block.length;
  }
  return { packet: encodeRadioBlocks(fromHex(chain.tipHex), chain.height, batch), tooLarge: blocks.length > 0 && !batch.length };
}

export function radioTipMatches(chain, advertised) {
  return advertised?.hex === chain.tipHex && advertised.height === chain.height;
}

export async function radioImport(ctx, bytes, origin) {
  if (bytes.length > RADIO_FILE_BYTES) throw Error('Pacote acima do limite da estação');
  const packet = decodePacket(bytes);
  if (packet.type === PKT.RADIO_BLOCKS) {
    const counts = await ctx.chain.importBlocks(packet.blocks);
    const tip = { hex: toHex(packet.tip), height: packet.height };
    const valid = !counts['inválido'] && !counts['órfão'];
    return { kind: 'station-blocks', counts, tip, valid };
  }
  return handlePacket(ctx, bytes, origin, { retainFor: ctx.wallet ? hex => ctx.wallet.isMine(hex) : undefined });
}
