// LUMEN v0.2 — as cinco telas sobre a Cadeia de Luz. Pouca palavra, dado preciso.
import { h, svgIcon, toast, copyText, downloadBlob, pickFile, fmtTime, fmtDuration } from './dom.js';
import { makeTransmitter, makeReceiver } from './channels.js';
import { drawNoteSeal, Constellation, MinerOrb, logoSVG } from './visual.js';
import { addressToText, shortHex } from '../core/address.js';
import { decodePacket, encodeReceiveCode, encodePayment, encodeLocator, encodeBlocks, PKT } from '../core/packets.js';
import { decodeTx } from '../core/tx.js';
import { toHex, fromBase64, textDecoder } from '../core/bytes.js';
import { COIN, fmtLMN, parseLMN, blockReward } from '../core/params.js';
import { targetZeroBits, compactToTarget } from '../core/block.js';
import { Miner } from '../core/miner.js';
import { drawQR } from '../transport/optical.js';

export const burst = (color) => window.dispatchEvent(new CustomEvent('lumen:burst', { detail: color }));
export const go = (tab) => window.dispatchEvent(new CustomEvent('lumen:go', { detail: tab }));
const FEE = 10_000; // 0,0001 LMN por transação (rede de teste)
const n = (v) => v.toLocaleString('pt-BR');

function hashView(hex, zeros) {
  const z = Math.max(0, Math.min(hex.length, zeros ?? hex.match(/^0*/)[0].length));
  return h('span', { class: 'hash' }, h('b', {}, hex.slice(0, z)), hex.slice(z));
}

function seal(id, size) {
  const c = h('canvas', { class: 'seal' });
  requestAnimationFrame(() => drawNoteSeal(c, id.padEnd(64, '0').slice(0, 64), size));
  return c;
}

function steps(active, labels) {
  return h('div', { class: 'steps' }, ...labels.map((l, i) => h('span', { class: i === active ? 'on' : i < active ? 'done' : '' }, h('i'), l)));
}

function needWallet() {
  return h('div', { class: 'screen center-msg' }, h('button', { class: 'cta', onclick: () => go('luz') }, 'acender uma carteira'));
}

/** Trata qualquer pacote que chegue por som/luz/texto/arquivo. */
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

// ================================================================= LUZ (saldo)

export function walletTab(ctx, refresh, cleanup) {
  const { chain, wallet } = ctx;
  if (!wallet.ready) return onboarding(ctx, refresh);
  const bal = wallet.balance(chain);
  const coins = [
    ...bal.coins.spendable.map((c) => ({ ...c, kind: 'disponível' })),
    ...bal.coins.immature.map((c) => ({ ...c, kind: 'amadurecendo' })),
    ...bal.coins.incoming.map((c) => ({ ...c, kind: 'a confirmar', dim: true })),
  ].map((c) => ({ ...c, id: c.key.replace(':', '').slice(0, 64), lmn: c.value / COIN }));
  const detail = h('div', { class: 'star-detail' });
  const canvas = h('canvas', { class: 'constellation' });
  const pick = (c) => {
    if (!c) { detail.classList.remove('open'); return; }
    detail.replaceChildren(seal(c.id, 84), h('div', {},
      h('div', { class: 'big-val' }, fmtLMN(c.value), h('span', {}, 'LMN')),
      h('dl', { class: 'facts' },
        h('dt', {}, 'estado'), h('dd', {}, c.kind),
        h('dt', {}, 'origem'), h('dd', {}, c.coinbase ? 'recompensa de mineração' : 'pagamento / troco'),
        h('dt', {}, 'confirmações'), h('dd', {}, c.unconfirmed ? '0' : String(c.confirmations)),
        h('dt', {}, 'saída'), h('dd', {}, `${c.key.slice(0, 16)}…:${c.key.split(':')[1]}`))));
    detail.classList.add('open');
  };
  requestAnimationFrame(() => { const k = new Constellation(canvas, coins.map((c) => ({ ...c, value: c.lmn })), pick); cleanup.add(() => k.destroy()); });

  const phrase = h('div', { class: 'phrase blur' }, ...(wallet.state.phrase || '').split(' ').filter(Boolean).map((w, i) => h('span', {}, h('i', {}, i + 1), w)));
  // Saldo = o que já é seu + o que chegou e espera bloco (inclui seu troco). Assim quem paga vê
  // o valor sair e quem recebe vê o valor entrar NA HORA, sem esperar mineração.
  const sub = [];
  if (bal.immature) {
    // recompensa minerada só pode ser gasta depois de N blocos (proteção contra blocos descartados)
    const next = Math.min(...bal.coins.immature.map((c) => c.height + chain.net.coinbaseMaturity - (chain.height + 1)));
    sub.push(`${fmtLMN(bal.immature)} amadurecendo · libera em ${Math.max(1, next)} ${next <= 1 ? 'bloco' : 'blocos'}`);
  }
  if (bal.incoming) sub.push(`${fmtLMN(bal.incoming)} a confirmar`);
  const online = ctx.net?.running && ctx.net.connected > 0;
  const stuck = bal.incoming > 0 && !online && !(miner?.running) && miner?.optOut;
  const hint = stuck ? h('button', { class: 'confirm-hint', onclick: () => go('minerar') }, 'confirmação pausada: toque para minerar') : null;
  return h('div', { class: 'screen wallet' },
    h('div', { class: 'balance' },
      h('small', {}, 'saldo'),
      h('b', {}, fmtLMN(bal.spendable + bal.immature + bal.incoming, 4)),
      h('span', {}, `LMN · ${coins.length} ${coins.length === 1 ? 'estrela' : 'estrelas'}`),
      sub.length ? h('em', { class: 'sub-bal' }, sub.join(' · ')) : null,
      hint),
    h('div', { class: 'sky' }, canvas,
      coins.length ? null : h('button', { class: 'first-light', onclick: () => go('minerar') }, svgIcon('mine', 22), 'acender a primeira luz'),
      detail),
    historyView(ctx),
    h('div', { class: 'net-badge' }, h('i'), `rede de teste ${chain.net.id} · bloco ${n(chain.height)} · moedas de teste, sem valor`),
    h('details', { class: 'vault' },
      h('summary', {}, svgIcon('vault', 16), 'cofre'),
      h('div', { class: 'vault-in' },
        phrase,
        h('div', { class: 'row center wrap' },
          h('button', { class: 'icon-btn', title: 'Mostrar frase', onclick: () => phrase.classList.toggle('blur') }, svgIcon('eye', 18)),
          h('button', { class: 'icon-btn', title: 'Copiar frase', onclick: () => copyText(wallet.state.phrase || '') }, svgIcon('copy', 18)),
          h('button', { class: 'icon-btn', title: 'Exportar chaves (backup)', onclick: () => downloadBlob(new Blob([wallet.exportBackup()], { type: 'application/json' }), `lumen-chaves-${Date.now()}.json`) }, svgIcon('download', 18)),
          h('button', { class: 'icon-btn', title: 'Importar chaves', onclick: async () => {
            const f = await pickFile('.json,application/json'); if (!f) return;
            try { wallet.importBackup(await f.text()); toast('chaves restauradas', 'ok'); refresh(); } catch (e) { toast(e.message, 'err'); }
          } }, svgIcon('upload', 18)),
          h('button', { class: 'icon-btn danger', title: 'Apagar carteira deste aparelho', onclick: () => {
            if (confirm('Apagar as chaves deste aparelho? Sem a frase, as moedas ficam inacessíveis.')) { wallet.wipe(); refresh(); }
          } }, svgIcon('trash', 18))),
        h('p', { class: 'whisper' }, 'as moedas vivem na cadeia · a frase recupera todas'))),
  );
}

/** Histórico: cada movimento como uma linha de luz (minerado, recebido, enviado). */
function historyView(ctx) {
  const { chain, wallet } = ctx;
  const items = wallet.history(chain, 40);
  const icon = { minerado: 'mine', recebido: 'receive', enviado: 'send' };
  const sign = { minerado: '+', recebido: '+', enviado: '−' };
  return h('section', { class: 'history' },
    h('p', { class: 'cue' }, 'histórico'),
    items.length
      ? h('div', { class: 'h-list' }, ...items.map((it) => h('div', { class: `h-row h-${it.kind} ${it.height == null ? 'pending' : ''}`, title: `txid ${it.txid}` },
        h('span', { class: 'h-ico' }, svgIcon(icon[it.kind], 18)),
        h('div', { class: 'h-main' },
          h('b', {}, it.kind),
          h('small', {}, it.height == null ? 'a confirmar · entra no próximo bloco' : `bloco #${n(it.height)} · ${it.confirmations} ${it.confirmations === 1 ? 'confirmação' : 'confirmações'}`)),
        h('div', { class: 'h-val' },
          h('b', {}, `${sign[it.kind]}${fmtLMN(it.value, 4)}`),
          h('small', {}, new Date(it.time * 1000).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }))))))
      : h('div', { class: 'void' }, 'nenhum movimento ainda'));
}

function onboarding(ctx, refresh) {
  const { chain, wallet } = ctx;
  const root = h('div', { class: 'screen genesis' });
  const input = h('input', { class: 'mono', placeholder: '9 palavras', autocomplete: 'off', spellcheck: 'false' });
  const restore = h('div', { class: 'restore hidden' }, input, h('button', { class: 'icon-btn', onclick: async () => {
    try { toast('procurando suas moedas na cadeia…'); await wallet.restore(input.value, chain); toast('carteira restaurada', 'ok'); refresh(); } catch (e) { toast(e.message, 'err'); }
  } }, svgIcon('check', 18)));
  const ignite = h('button', { class: 'ignite' }, h('i'), h('span', {}, 'acender'));
  ignite.onclick = async () => {
    ignite.classList.add('busy');
    const phrase = await wallet.createNew();
    root.replaceChildren(
      h('div', { class: 'brand-big', html: logoSVG(54) }),
      h('div', { class: 'phrase' }, ...phrase.split(' ').map((w, i) => h('span', {}, h('i', {}, i + 1), w))),
      h('p', { class: 'whisper' }, 'escreva no papel · só existe aqui'),
      h('button', { class: 'cta', onclick: refresh }, 'anotei'));
  };
  root.append(
    h('div', { class: 'brand-big', html: logoSVG(64) }),
    h('h1', { class: 'wordmark' }, 'LUMEN'),
    h('p', { class: 'tagline' }, 'valor feito de luz e som'),
    ignite,
    h('button', { class: 'link', onclick: () => restore.classList.toggle('hidden') }, 'tenho uma frase'),
    restore,
    h('p', { class: 'whisper' }, `rede de teste ${chain.net.id} · moedas sem valor`));
  return root;
}

// ================================================================= ENVIAR

export function sendTab(ctx, refresh, cleanup) {
  const { chain, wallet } = ctx;
  if (!wallet.ready) return needWallet();
  let dest = null, destLoc = null;
  const root = h('div', { class: 'screen' });
  const labels = ['destino', 'valor', 'emitir'];

  const stepDest = () => {
    const rx = makeReceiver({
      onPacket: async (bytes) => {
        const p = decodePacket(bytes);
        if (p.type !== PKT.RECEIVE) { toast('isso não é um código de recebimento', 'err'); return; }
        dest = p.addrs[0]; destLoc = p.locator?.length ? p.locator : null; rx.destroy(); stepValue();
      },
    });
    cleanup.add(rx.destroy);
    root.replaceChildren(steps(0, labels), h('div', { class: 'panel' }, h('p', { class: 'cue' }, 'capte o código de quem vai receber'), rx.el), history());
  };

  const stepValue = async () => {
    const bal = wallet.balance(chain);
    const avail = bal.spendable + bal.incoming;
    const destText = await addressToText(dest);
    const input = h('input', { class: 'amount', inputmode: 'decimal', placeholder: '0', autocomplete: 'off' });
    const sign = h('button', { class: 'cta', disabled: true }, svgIcon('shield', 18), 'assinar');
    const after = h('div', { class: 'meta' });
    const read = () => { try { return parseLMN(input.value || '0'); } catch { return -1; } };
    const upd = () => {
      const v = read();
      const ok = v > 0 && v + FEE <= avail;
      sign.disabled = !ok;
      after.textContent = v > 0 ? `taxa ${fmtLMN(FEE)} · sobra ${fmtLMN(Math.max(0, avail - v - FEE))} LMN` : `disponível ${fmtLMN(avail)} LMN`;
    };
    input.oninput = upd;
    const quick = (v) => h('button', { class: 'pill-b', onclick: () => { input.value = fmtLMN(v).replace(/\./g, ''); upd(); } }, v === avail - FEE ? 'tudo' : fmtLMN(v));
    sign.onclick = async () => {
      const v = read();
      if (!confirm(`Assinar ${fmtLMN(v)} LMN para ${shortHex(destText, 8)}?`)) return;
      sign.disabled = true; sign.replaceChildren(h('i', { class: 'spinner' }), 'assinando');
      try {
        const { bytes, txidHex } = await wallet.pay(chain, dest, v, FEE);
        await chain.addTx(bytes);
        transmit(bytes, v, txidHex);
      } catch (e) { toast(e.message, 'err'); sign.disabled = false; sign.replaceChildren(svgIcon('shield', 18), 'assinar'); }
    };
    upd();
    root.replaceChildren(steps(1, labels),
      h('div', { class: 'panel center-panel' },
        h('div', { class: 'dest' }, svgIcon('send', 16), h('code', { title: destText }, shortHex(destText, 8)),
          h('button', { class: 'link', onclick: () => { dest = null; stepDest(); } }, 'trocar')),
        h('div', { class: 'amount-wrap' }, input, h('span', {}, 'LMN')),
        h('div', { class: 'pills' }, ...[1, 5, 10].map((x) => x * COIN).filter((x) => x + FEE <= avail).map(quick), avail > FEE ? quick(avail - FEE) : null),
        after,
        sign));
    input.focus();
  };

  const transmit = (bytes, value, txidHex) => {
    const pkg = txidHex ? chain.packageFor(txidHex) : [];
    // Sem internet, quem recebe pode não ter os blocos das moedas que você gasta: o pagamento
    // leva junto os blocos que faltam a ele (sabemos quais pelo ponto que veio no código de receber).
    const proof = destLoc ? chain.blocksAfterLocator(destLoc, 24_000) : { blocks: [], complete: true };
    const tx = makeTransmitter(encodePayment(pkg.length ? pkg : [bytes], proof.blocks), { filename: 'lumen-pagamento' });
    cleanup.add(tx.destroy);
    // Estado honesto: assinar não é entregar. Só diz "na internet" depois que um relay confirmou.
    const state = h('div', { class: 'pay-state' });
    const paint = () => {
      const height = txidHex ? chain.txLoc.get(txidHex) : undefined;
      const st = ctx.netStatus;
      const pub = txidHex && ctx.net?.published?.has?.(txidHex);
      const online = st?.running && st.connected > 0;
      state.replaceChildren(
        h('div', {}, h('i', { class: 'ok' }), 'assinado neste aparelho'),
        proof.blocks.length ? h('div', {}, h('i', { class: proof.complete ? 'ok' : 'off' }), proof.complete
          ? `leva ${proof.blocks.length} ${proof.blocks.length === 1 ? 'bloco' : 'blocos'} que quem recebe não tinha`
          : 'quem recebe está muito atrás: sincronize em Cadeia antes de pagar') : null,
        h('div', {}, h('i', { class: pub ? 'ok' : online ? 'wait' : 'off' }),
          pub ? 'publicado na internet' : online ? 'publicando na internet…' : 'sem internet · entregue por som, luz ou texto'),
        h('div', {}, h('i', { class: height !== undefined ? 'ok' : 'wait' }),
          height !== undefined ? `confirmado no bloco #${n(height)}`
            : online || pub ? 'aguardando um bloco'
            : 'confirmando nos aparelhos · o outro vê ao sincronizar em Cadeia'));
    };
    paint();
    const iv = setInterval(paint, 1500);
    cleanup.add(() => clearInterval(iv));
    root.replaceChildren(steps(2, labels),
      h('div', { class: 'panel' }, h('p', { class: 'cue' }, `entregue ${fmtLMN(value)} LMN`), tx.el, state),
      h('div', { class: 'row center' }, h('button', { class: 'link', onclick: () => { tx.destroy(); refresh(); } }, 'concluir')));
  };

  const history = () => {
    const sent = wallet.state.sent.slice(0, 6);
    if (!sent.length) return null;
    return h('div', { class: 'ledger-mini' }, ...sent.map((s) => {
      const height = chain.txLoc.get(s.txidHex);
      const st = height !== undefined ? `bloco ${n(height)}` : chain.mempool.has(s.txidHex) ? 'a confirmar' : 'fora da cadeia';
      return h('div', { class: 'lm-row' },
        h('b', {}, `−${fmtLMN(s.amount)}`), h('span', {}, `${fmtTime(s.t)} · ${st}`),
        h('button', { class: 'link', onclick: () => transmit(fromBase64(s.bytes), s.amount, s.txidHex) }, 'reemitir'));
    }));
  };

  stepDest();
  return root;
}

// ================================================================= RECEBER

export function receiveTab(ctx, refresh, cleanup) {
  const { chain, wallet } = ctx;
  if (!wallet.ready) return needWallet();
  const codeBox = h('div', { class: 'panel' });
  const results = h('div', { class: 'ledger-mini' });
  const seen = new Set();
  let codeTx = null;

  const renderCode = async () => {
    const addrs = await wallet.receiveAddresses(chain, 1);
    const text = await addressToText(addrs[0]);
    codeTx?.destroy();
    codeTx = makeTransmitter(encodeReceiveCode(addrs, chain.locator(4)), { filename: 'lumen-endereco' });
    cleanup.add(codeTx.destroy);
    codeBox.replaceChildren(h('p', { class: 'cue' }, h('span', { class: 'num' }, '1'), 'mostre seu endereço'), codeTx.el,
      h('button', { class: 'addr', onclick: () => copyText(text), title: 'copiar' }, text));
  };

  const rx = makeReceiver({
    onPacket: async (bytes, origin) => {
      const r = await handlePacket(ctx, bytes, origin);
      if (r.kind === 'code') { toast('isso é um código de recebimento · use Enviar', 'err'); return; }
      if (r.kind === 'blocks') { toast(`blocos: ${Object.entries(r.counts).map(([k, v]) => `${v} ${k}`).join(' · ')}`, 'ok'); return; }
      if (r.kind !== 'tx') return;
      let mine = 0;
      for (const o of r.outputs || []) if (wallet.isMine(toHex(o.addr))) mine += o.value;
      const key = `${r.txidHex}:${r.status}`;
      if (seen.has(key)) return; // a câmera lê o mesmo pagamento várias vezes
      seen.add(key);
      if (mine && r.status === 'aceita') renderCode(); // o aviso vem do vigia da carteira (main.js)
      const why = {
        aceita: !mine ? 'válida, mas não é para você'
          : ctx.net?.running && ctx.net.connected > 0 ? 'assinatura verificada · entra no próximo bloco'
          : 'assinatura verificada · confirmando neste aparelho',
        pendente: 'este aparelho está atrás na cadeia · ligue a internet ou sincronize em Cadeia',
        conflito: 'tentativa de gasto duplo',
        confirmada: `já confirmada no bloco ${r.height}`,
        duplicada: 'já recebida',
      }[r.status] || r.reason;
      results.prepend(h('div', { class: `lm-row ${r.status === 'aceita' ? 'aceita' : r.status === 'pendente' || r.status === 'duplicada' || r.status === 'confirmada' ? '' : 'fraude'}` },
        h('b', {}, mine ? `+${fmtLMN(mine)}${r.status === 'aceita' ? '' : ` · ${r.status}`}` : r.status), h('span', {}, `#${(r.txidHex || '').slice(0, 10)}`), h('span', { class: 'why' }, why)));
    },
  });
  cleanup.add(rx.destroy);
  renderCode();
  return h('div', { class: 'screen duo' }, codeBox,
    h('div', { class: 'panel' }, h('p', { class: 'cue' }, h('span', { class: 'num' }, '2'), 'receba a luz'), rx.el, results));
}

// ================================================================= MINERAR

let miner = null;
/** Um único minerador por aparelho (a aba Minerar e a confirmação automática usam o mesmo). */
export function getMiner(ctx) { return (miner = miner || new Miner(ctx.chain, ctx.wallet, {})); }
export function mineTab(ctx, refresh, cleanup) {
  const { chain, wallet } = ctx;
  if (!wallet.ready) return needWallet();
  const cores = navigator.hardwareConcurrency || 2;
  const threads = Math.max(1, Math.min(cores - 1, 6));
  const canvas = h('canvas', { class: 'orb-canvas' });
  const orb = new MinerOrb(canvas);
  cleanup.add(() => orb.destroy());
  const rate = h('b', {}, '0');
  const sample = h('div', { class: 'stream' });
  const found = h('div', { class: 'mined-log' });
  const session = h('div', { class: 'session' });
  let sessBlocks = 0, sessValue = 0;
  const renderSession = () => { session.textContent = sessBlocks ? `nesta sessão · ${sessBlocks} ${sessBlocks === 1 ? 'bloco' : 'blocos'} · +${fmtLMN(sessValue, 4)} LMN` : ''; };
  const label = h('span', { class: 'tap' }, 'toque na luz');
  const info = h('div', { class: 'diff-val' });
  let lastRate = 0;
  const renderInfo = () => {
    const next = chain.height + 1;
    const target = compactToTarget(chain.nextBits(chain.tip));
    const bits = targetZeroBits(target);
    const eta = lastRate ? fmtDuration(2 ** bits / lastRate) : '—';
    info.replaceChildren(
      h('div', {}, h('b', {}, `#${n(next)}`), h('i', {}, ' próximo bloco')),
      h('span', {}, `recompensa ${fmtLMN(blockReward(next, chain.net))} LMN`),
      h('small', {}, `alvo ${bits} bits zero · seu tempo ≈ ${eta} · rede ≈ ${chain.net.blockTime} s`));
  };
  getMiner(ctx);
  const sync = () => {
    const on = !!miner.running;
    orb.running = on;
    label.textContent = on ? 'minerando · toque para parar' : 'toque na luz';
    stage.classList.toggle('on', on);
  };
  miner.h = {
    onTemplate: renderInfo,
    onRate: (r, s) => {
      if (r) lastRate = r;
      rate.textContent = n(Math.round(r));
      if (s) {
        const z = s.match(/^0*/)[0].length;
        sample.prepend(h('div', {}, h('span', { class: 'tgt' }, s.slice(0, z)), s.slice(z)));
        while (sample.childNodes.length > 5) sample.lastChild.remove();
      }
    },
    onFound: (r, tpl) => {
      if (r.status !== 'aceito') { toast(`bloco recusado: ${r.reason}`, 'err'); return; }
      const value = tpl.reward + tpl.fees;
      orb.found(r.hex);
      sessBlocks++; sessValue += value; renderSession();
      found.prepend(h('div', { class: 'mined-row', title: r.hex },
        h('i'),
        h('b', {}, `#${n(tpl.height)}`),
        h('code', {}, hashView(r.hex.slice(0, 16))),
        h('span', {}, `+${fmtLMN(value, 4)}`),
        h('small', {}, new Date().toLocaleTimeString('pt-BR'))));
      while (found.childNodes.length > 8) found.lastChild.remove();
      renderInfo();
    },
    onStop: sync,
  };
  const stage = h('button', { class: 'orb-stage', onclick: async () => {
    if (miner.running && !miner.auto) { miner.stop(); miner.optOut = true; sync(); return; }
    miner.auto = false; miner.optOut = false; // a pessoa assumiu: mineração completa
    if (miner.running) miner.stop();
    // Internet ligada: primeiro baixa a cadeia, para não minerar em cima de uma cadeia velha (galho perdido).
    if (ctx.net?.running && ctx.net.connected > 0 && !ctx.net.synced) {
      label.textContent = 'baixando a cadeia da internet…';
      for (let i = 0; i < 40 && !ctx.net.synced; i++) await new Promise((r) => setTimeout(r, 500));
      await new Promise((r) => setTimeout(r, 1500)); // deixa os blocos recebidos serem conferidos
    }
    miner.start({ threads });
    sync();
  } }, canvas, label);
  renderInfo(); sync();

  return h('div', { class: 'screen mine' },
    stage,
    h('div', { class: 'readout' }, rate, h('span', {}, 'hash/s')),
    h('div', { class: 'stream-wrap' }, sample),
    h('div', { class: 'difficulty' }, info),
    h('p', { class: 'whisper' }, 'a dificuldade é da rede, não sua · mais mineradores, mais difícil'),
    session,
    found);
}

// ================================================================= CADEIA

export function chainTab(ctx, refresh, cleanup) {
  const { chain } = ctx;
  const detail = h('div', { class: 'chain-view' });
  const syncBox = h('div', { class: 'panel' });
  const list = h('div', { class: 'rows' });

  const renderList = () => {
    const rows = [];
    for (let hh = chain.height; hh >= Math.max(0, chain.height - 24); hh--) {
      const e = chain.entryAt(hh);
      const zeros = targetZeroBits(e.target);
      rows.push(h('button', { class: 'nrow', onclick: () => inspect(e) },
        h('span', { class: `dot ${hh === chain.height ? 'mine' : ''}` }),
        h('code', {}, hashView(e.hex.slice(0, 20))),
        h('b', {}, `#${n(hh)}`),
        h('span', {}, `${e.txs.length} tx`)));
    }
    list.replaceChildren(...rows);
  };

  const inspect = async (e) => {
    const block = (cls, head, rows) => h('div', { class: `block ${cls}` }, h('header', {}, head), h('dl', { class: 'facts' }, ...rows.flatMap(([k, v]) => [h('dt', {}, k), h('dd', {}, v)])));
    const txBlocks = [];
    for (const t of e.txs) {
      const outs = await Promise.all(t.tx.outputs.map(async (o) => `${fmtLMN(o.value)} → ${shortHex(await addressToText(o.addr), 6)}${ctx.wallet.isMine(toHex(o.addr)) ? ' (você)' : ''}`));
      txBlocks.push(block('b-link', h('span', {}, h('i'), t.tx.coinbase ? 'coinbase · recompensa' : `transação · ${t.tx.inputs.length} entrada(s)`), [
        ['txid', `${t.txidHex.slice(0, 24)}…`],
        ...(t.tx.coinbase ? [['texto', textDecoder.decode(t.tx.coinbase.extra) || '—']] : [['assinaturas', `${t.tx.inputs.length} × W-OTS+ (304 B)`]]),
        ['saídas', h('span', {}, ...outs.map((o) => h('div', {}, o)))],
      ]));
    }
    const zeros = targetZeroBits(e.target);
    detail.replaceChildren(
      h('div', { class: 'verdict ok' }, svgIcon('shield', 18), `bloco #${n(e.height)} · validado neste aparelho · ${e.hex === chain.tipHex ? 'ponta da cadeia' : `${n(chain.height - e.height)} bloco(s) acima`}`),
      block('b-genesis', h('span', {}, h('i'), e.height === 0 ? 'bloco 0 · gênese' : `bloco ${n(e.height)}`), [
        ['hash', hashView(e.hex)],
        ['anterior', e.prevHex ? `${e.prevHex.slice(0, 24)}…` : '—'],
        ['alvo', `${zeros} bits zero`],
        ['nonce', toHex(e.header.nonce)],
        ['tempo', new Date(e.header.time * 1000).toLocaleString('pt-BR')],
        ['tamanho', `${n(e.bytes.length)} bytes`],
      ]),
      ...txBlocks);
    detail.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  // ---- internet opcional (relays Nostr)
  const netBox = h('div', { class: 'panel net-panel' });
  const renderNet = () => {
    const st = ctx.netStatus || { running: false, relays: [], received: 0, published: 0, connected: 0 };
    const sw = h('button', { class: `switch ${st.running ? 'on' : ''}`, title: 'Liga ou desliga a sincronização pela internet', onclick: () => {
      if (ctx.net.running) { ctx.net.stop(); localStorage.setItem('lumen.net.on', '0'); }
      else { ctx.net.start(); localStorage.setItem('lumen.net.on', '1'); }
      renderNet();
    } }, h('i'));
    netBox.replaceChildren(
      h('div', { class: 'row between' }, h('p', { class: 'cue' }, 'internet · opcional'), sw),
      st.running
        ? h('div', { class: 'relays' }, ...st.relays.map((r) => h('div', { class: `relay ${r.state}` }, h('i'), h('code', {}, r.url.replace('wss://', '')), h('span', {}, r.state))),
          h('div', { class: 'meta' }, `${st.received} recebidos · ${st.published} publicados · tudo validado aqui`))
        : h('p', { class: 'whisper' }, 'desligada · o LUMEN funciona sem internet'));
  };
  const onNet = () => renderNet();
  addEventListener('lumen:net', onNet);
  cleanup.add(() => removeEventListener('lumen:net', onNet));
  renderNet();

  // ---- sincronização: "meu ponto" ↔ blocos que faltam
  let syncTx = null;
  const renderSync = () => {
    syncTx?.destroy();
    const rx = makeReceiver({
      onPacket: async (bytes, origin) => {
        const r = await handlePacket(ctx, bytes, origin);
        if (r.kind === 'locator') {
          const { blocks, complete, fork } = chain.blocksAfterLocator(r.packet.hashes, 12_000);
          if (!blocks.length) { toast('o outro aparelho já tem tudo que você tem', 'ok'); return; }
          rx.destroy();
          syncTx = makeTransmitter(encodeBlocks(blocks), { filename: 'lumen-blocos' });
          cleanup.add(syncTx.destroy);
          syncBox.replaceChildren(h('p', { class: 'cue' }, `envie ${blocks.length} bloco(s) a partir do #${n(fork + 1)}${complete ? '' : ' · repita para o resto'}`), syncTx.el,
            h('div', { class: 'row center' }, h('button', { class: 'link', onclick: renderSync }, 'voltar')));
          return;
        }
        if (r.kind === 'blocks') { toast(`blocos: ${Object.entries(r.counts).map(([k, v]) => `${v} ${k}`).join(' · ')}`, r.counts.aceito ? 'ok' : 'info', 6000); renderList(); return; }
        if (r.kind === 'tx') { toast(`transação ${r.status}`, r.status === 'aceita' ? 'ok' : 'info'); return; }
        toast('pacote não usado aqui', 'err');
      },
    });
    cleanup.add(rx.destroy);
    syncTx = makeTransmitter(encodeLocator(chain.locator()), { filename: 'lumen-meu-ponto' });
    cleanup.add(syncTx.destroy);
    syncBox.replaceChildren(
      h('p', { class: 'cue' }, 'sincronizar com outro aparelho'),
      h('div', { class: 'duo-in' },
        h('div', {}, h('p', { class: 'whisper' }, '1 · mostre seu ponto'), syncTx.el),
        h('div', {}, h('p', { class: 'whisper' }, '2 · receba ponto ou blocos'), rx.el)),
      h('div', { class: 'row center wrap' },
        h('button', { class: 'icon-btn', title: 'Exportar a cadeia inteira (arquivo)', onclick: () => downloadBlob(new Blob([encodeBlocks(chain.allBlocks())]), `lumen-cadeia-${chain.net.id}-${chain.height}.lumen`) }, svgIcon('download', 18)),
        h('button', { class: 'icon-btn', title: 'Importar cadeia de arquivo', onclick: async () => {
          const f = await pickFile('.lumen,application/octet-stream'); if (!f) return;
          try { const r = await handlePacket(ctx, new Uint8Array(await f.arrayBuffer()), 'arquivo'); toast(`blocos: ${Object.entries(r.counts || {}).map(([k, v]) => `${v} ${k}`).join(' · ')}`, 'ok', 6000); renderList(); } catch (e) { toast(e.message, 'err'); }
        } }, svgIcon('upload', 18))));
  };

  const off = chain.onChange(() => { renderList(); stats.replaceWith(stats = renderStats()); });
  cleanup.add(off);
  const renderStats = () => {
    const zeros = targetZeroBits(compactToTarget(chain.nextBits(chain.tip)));
    return h('div', { class: 'stats' },
      h('div', {}, h('b', {}, n(chain.height)), h('span', {}, 'altura')),
      h('div', {}, h('b', {}, fmtLMN(chain.supplyAt(chain.height), 0)), h('span', {}, 'LMN emitidos')),
      h('div', {}, h('b', {}, zeros), h('span', {}, 'bits de alvo')),
      h('div', {}, h('b', {}, chain.mempool.size), h('span', {}, 'a confirmar')));
  };
  let stats = renderStats();
  renderList();
  renderSync();

  // PASSAR O LUMEN para quem não tem: QR do endereço (quem tem internet) ou o próprio app como
  // arquivo único, pela folha de compartilhar do aparelho (Quick Share, Bluetooth, AirDrop) —
  // funciona offline. Aberto direto do arquivo, o LUMEN roda sem site nenhum.
  const SITE = 'https://lumenluz.github.io/';
  const qrSite = h('canvas', { class: 'qr site-qr' });
  requestAnimationFrame(() => { try { drawQR(qrSite, SITE, 220); } catch { /* sem QR */ } });
  const shareApp = async () => {
    try {
      if (location.protocol === 'file:') { toast('Você abriu o LUMEN de um arquivo: mande esse mesmo arquivo pelo compartilhar do aparelho', 'ok', 7000); return; }
      const html = await (await fetch('./index.html')).text(); // vem do cache do aparelho, sem internet
      const file = new File([html], 'LUMEN.html', { type: 'text/html' });
      if (navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file], title: 'LUMEN' });
      else downloadBlob(file, 'LUMEN.html');
    } catch (e) { if (e.name !== 'AbortError') toast(e.message, 'err'); }
  };
  const passBox = h('div', { class: 'panel pass' },
    h('p', { class: 'cue' }, 'passar o LUMEN para outra pessoa'),
    h('div', { class: 'pass-row' }, qrSite,
      h('div', {},
        h('p', { class: 'whisper' }, 'com internet: a pessoa aponta a câmera e abre'),
        h('p', { class: 'whisper' }, 'sem internet: mande o app como arquivo (Quick Share, Bluetooth, AirDrop). No computador e no Android abre direto; no iPhone o arquivo não roda'),
        h('button', { class: 'link', onclick: shareApp }, 'enviar o app como arquivo'))));

  return h('div', { class: 'screen chain' },
    h('h2', { class: 'title' }, 'cadeia de luz'),
    stats,
    netBox,
    syncBox,
    passBox,
    h('div', { class: 'panel' }, h('p', { class: 'cue' }, 'últimos blocos'), list),
    detail);
}

