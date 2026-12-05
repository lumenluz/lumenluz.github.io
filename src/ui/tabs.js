// LUMEN — as cinco telas. Princípio: pouca palavra, dado preciso, o gesto explica.
import { h, svgIcon, toast, copyText, downloadBlob, pickFile, fmtTime, fmtDuration } from './dom.js';
import { makeTransmitter, makeReceiver } from './channels.js';
import { drawNoteSeal, Constellation, MinerOrb, logoSVG } from './visual.js';
import { addressToText, shortHex } from '../core/address.js';
import { decodePacket, PKT_NOTES, PKT_RECEIVE_CODE, noteValue, MIN_BITS, verifyNote, ownersOf, noteIdOf } from '../core/note.js';
import { toHex, fromBase64, leadingZeroBits } from '../core/bytes.js';
import { Miner } from '../core/miner.js';

export const burst = (color) => window.dispatchEvent(new CustomEvent('lumen:burst', { detail: color }));
export const go = (tab) => window.dispatchEvent(new CustomEvent('lumen:go', { detail: tab }));
const n = (v) => v.toLocaleString('pt-BR');

/** Hash com os zeros da prova de trabalho acesos. */
function hashView(hex, bits) {
  const zeros = Math.floor(bits / 4);
  return h('span', { class: 'hash' }, h('b', {}, hex.slice(0, zeros)), hex.slice(zeros));
}

function seal(id, size) {
  const c = h('canvas', { class: 'seal' });
  requestAnimationFrame(() => drawNoteSeal(c, id, size));
  return c;
}

function orbNote(note, { selected, onToggle } = {}) {
  const el = h('button', { class: `orb-note ${selected ? 'sel' : ''}`, onclick: onToggle, title: `#${note.id.slice(0, 16)}` },
    seal(note.id, 64), h('b', {}, n(note.value)), h('small', {}, `${note.bits}b · ${note.hops}↗`));
  return el;
}

function steps(active, labels) {
  return h('div', { class: 'steps' }, ...labels.map((l, i) => h('span', { class: i === active ? 'on' : i < active ? 'done' : '' }, h('i'), l)));
}

// ================================================================= LUZ (saldo)

export function walletTab(wallet, refresh, cleanup) {
  if (!wallet.ready) return onboarding(wallet, refresh);
  const notes = wallet.ownedNotes();
  const detail = h('div', { class: 'star-detail' });
  const canvas = h('canvas', { class: 'constellation' });
  const pick = (note) => {
    if (!note) { detail.classList.remove('open'); return; }
    detail.replaceChildren(seal(note.id, 84), h('div', {},
      h('div', { class: 'big-val' }, n(note.value), h('span', {}, 'LMN')),
      h('dl', { class: 'facts' },
        h('dt', {}, 'id'), h('dd', {}, hashView(note.id.slice(0, 24), note.bits), '…'),
        h('dt', {}, 'prova'), h('dd', {}, `${note.bits} bits · ${n(2 ** note.bits)} hashes`),
        h('dt', {}, 'elos'), h('dd', {}, note.hops ? `${note.hops}` : 'gênese')),
      h('button', { class: 'link', onclick: () => { sessionStorage.setItem('lumen.inspect', note.id); go('cadeia'); } }, svgIcon('chain', 14), 'ver na cadeia')));
    detail.classList.add('open');
  };
  requestAnimationFrame(() => { const c = new Constellation(canvas, notes, pick); cleanup.add(() => c.destroy()); });

  const phrase = h('div', { class: 'phrase blur' }, ...(wallet.state.phrase || '').split(' ').filter(Boolean).map((w, i) => h('span', {}, h('i', {}, i + 1), w)));
  return h('div', { class: 'screen wallet' },
    h('div', { class: 'balance' },
      h('small', {}, 'saldo'),
      h('b', {}, n(wallet.balance())),
      h('span', {}, `LMN · ${notes.length} ${notes.length === 1 ? 'estrela' : 'estrelas'}`)),
    h('div', { class: 'sky' }, canvas,
      notes.length ? null : h('button', { class: 'first-light', onclick: () => go('minerar') }, svgIcon('mine', 22), 'acender a primeira luz'),
      detail),
    h('details', { class: 'vault' },
      h('summary', {}, svgIcon('vault', 16), 'cofre'),
      h('div', { class: 'vault-in' },
        phrase,
        h('div', { class: 'row center wrap' },
          h('button', { class: 'icon-btn', title: 'Mostrar frase', onclick: () => phrase.classList.toggle('blur') }, svgIcon('eye', 18)),
          h('button', { class: 'icon-btn', title: 'Copiar frase', onclick: () => copyText(wallet.state.phrase || '') }, svgIcon('copy', 18)),
          h('button', { class: 'icon-btn', title: 'Exportar backup (notas + chaves)', onclick: () => downloadBlob(new Blob([wallet.exportBackup()], { type: 'application/json' }), `lumen-backup-${Date.now()}.json`) }, svgIcon('download', 18)),
          h('button', { class: 'icon-btn', title: 'Importar backup', onclick: async () => {
            const f = await pickFile('.json,application/json'); if (!f) return;
            try { wallet.importBackup(await f.text()); toast('backup restaurado', 'ok'); refresh(); } catch (e) { toast(e.message, 'err'); }
          } }, svgIcon('upload', 18)),
          h('button', { class: 'icon-btn danger', title: 'Apagar carteira deste aparelho', onclick: () => {
            if (confirm('Apagar a carteira deste aparelho? Sem frase e backup, as notas se perdem.')) { wallet.wipe(); refresh(); }
          } }, svgIcon('trash', 18))),
        h('p', { class: 'whisper' }, 'a frase guarda as chaves · o backup guarda as notas'))),
  );
}

function onboarding(wallet, refresh) {
  const root = h('div', { class: 'screen genesis' });
  const input = h('input', { class: 'mono', placeholder: '9 palavras', autocomplete: 'off', spellcheck: 'false' });
  const restore = h('div', { class: 'restore hidden' }, input, h('button', { class: 'icon-btn', onclick: async () => {
    try { await wallet.restore(input.value); toast('carteira restaurada', 'ok'); refresh(); } catch (e) { toast(e.message, 'err'); }
  } }, svgIcon('check', 18)));
  const ignite = h('button', { class: 'ignite' }, h('i'), h('span', {}, 'acender'));
  ignite.onclick = async () => {
    ignite.classList.add('busy');
    const phrase = await wallet.createNew();
    burst();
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
    restore);
  return root;
}

// ================================================================= ENVIAR

export function sendTab(wallet, refresh, cleanup) {
  if (!wallet.ready) return needWallet();
  let dest = null;
  const selected = new Set();
  const root = h('div', { class: 'screen' });
  const labels = ['destino', 'estrelas', 'emitir'];

  const stepDest = () => {
    const rx = makeReceiver({
      onPacket: (bytes) => {
        const p = decodePacket(bytes);
        if (p.type !== PKT_RECEIVE_CODE) { toast('isso é um pagamento · abra em Receber', 'err'); return; }
        dest = p.addrs; rx.destroy(); render();
      },
    });
    cleanup.add(rx.destroy);
    root.replaceChildren(steps(0, labels), h('div', { class: 'panel' }, h('p', { class: 'cue' }, 'capte o código de quem vai receber'), rx.el), history());
  };

  const render = async () => {
    if (!dest) { stepDest(); return; }
    const addrTexts = await Promise.all(dest.map(addressToText));
    const notes = wallet.ownedNotes();
    const total = () => notes.filter((x) => selected.has(x.id)).reduce((s, x) => s + x.value, 0);
    const totalEl = h('b', {}, '0');
    const sign = h('button', { class: 'cta', disabled: true }, svgIcon('shield', 18), 'assinar');
    const grid = h('div', { class: 'orbs' }, ...notes.map((note) => {
      const el = orbNote(note, { onToggle: () => {
        if (selected.has(note.id)) selected.delete(note.id);
        else if (selected.size < dest.length) selected.add(note.id);
        else { toast(`máximo ${dest.length} por envio`, 'err'); return; }
        el.classList.toggle('sel', selected.has(note.id));
        totalEl.textContent = n(total());
        sign.disabled = !selected.size;
      } });
      return el;
    }));
    sign.onclick = async () => {
      if (!confirm(`Assinar ${n(total())} LMN? Depois de assinada, a luz deixa de ser sua.`)) return;
      sign.disabled = true; sign.replaceChildren(h('i', { class: 'spinner' }), 'assinando');
      try { const packet = await wallet.spend([...selected], dest); selected.clear(); transmit(packet); }
      catch (e) { toast(e.message, 'err'); sign.disabled = false; sign.replaceChildren(svgIcon('shield', 18), 'assinar'); }
    };
    root.replaceChildren(steps(1, labels),
      h('div', { class: 'panel' },
        h('div', { class: 'dest' }, svgIcon('send', 16), ...addrTexts.map((t) => h('code', { title: t }, shortHex(t, 6))),
          h('button', { class: 'link', onclick: () => { dest = null; selected.clear(); render(); } }, 'trocar')),
        notes.length ? grid : h('div', { class: 'void' }, 'sem estrelas para enviar'),
        h('div', { class: 'sum' }, h('div', {}, totalEl, h('span', {}, 'LMN')), sign)));
  };

  const transmit = (packet) => {
    const tx = makeTransmitter(packet, { filename: 'lumen-pagamento' });
    cleanup.add(tx.destroy);
    root.replaceChildren(steps(2, labels), h('div', { class: 'panel' }, tx.el),
      h('div', { class: 'row center' }, h('button', { class: 'link', onclick: () => { tx.destroy(); dest = null; refresh(); } }, 'concluir')));
  };

  const history = () => {
    const sent = wallet.state.sent.slice(0, 6);
    if (!sent.length) return null;
    return h('div', { class: 'ledger-mini' }, ...sent.map((s) => h('div', { class: 'lm-row' },
      h('b', {}, `−${n(s.value)}`), h('span', {}, fmtTime(s.t)),
      h('button', { class: 'link', onclick: () => transmit(fromBase64(s.packet)) }, 'reemitir'))));
  };

  render();
  return root;
}

// ================================================================= RECEBER

export function receiveTab(wallet, refresh, cleanup) {
  if (!wallet.ready) return needWallet();
  const codeBox = h('div', { class: 'panel' });
  const results = h('div', { class: 'ledger-mini' });
  let codeTx = null;

  const renderCode = async () => {
    const { addrs, packet } = await wallet.receiveCode(4);
    const texts = await Promise.all(addrs.map(addressToText));
    codeTx?.destroy();
    codeTx = makeTransmitter(packet, { filename: 'lumen-codigo' });
    cleanup.add(codeTx.destroy);
    codeBox.replaceChildren(h('p', { class: 'cue' }, h('span', { class: 'num' }, '1'), 'mostre seu código'), codeTx.el,
      h('details', { class: 'addr-list' }, h('summary', {}, `${texts.length} endereços de uso único`),
        ...texts.map((t) => h('button', { class: 'addr', onclick: () => copyText(t) }, t))));
  };

  const rx = makeReceiver({
    onPacket: async (bytes, origin) => {
      const p = decodePacket(bytes);
      if (p.type === PKT_RECEIVE_CODE) { toast('isso é um código · use Enviar', 'err'); return; }
      if (p.type !== PKT_NOTES) return;
      const res = await wallet.ingestPacketNotes(p.notes, origin);
      const got = res.filter((r) => r.status === 'aceita').reduce((s, r) => s + r.value, 0);
      if (got) { burst(); toast(`+${n(got)} LMN · verificado`, 'ok', 6000); }
      for (const r of res) {
        results.prepend(h('div', { class: `lm-row ${r.status}` },
          h('b', {}, r.status === 'aceita' ? `+${n(r.value)}` : r.status),
          h('span', {}, `#${(r.idHex || '').slice(0, 10)}`),
          h('span', { class: 'why' }, r.status === 'aceita' ? 'assinaturas ✓ · prova ✓' : r.msg)));
      }
      if (res.some((r) => r.status === 'aceita')) renderCode();
    },
  });
  cleanup.add(rx.destroy);
  renderCode();
  return h('div', { class: 'screen duo' }, codeBox,
    h('div', { class: 'panel' }, h('p', { class: 'cue' }, h('span', { class: 'num' }, '2'), 'receba a luz'), rx.el, results));
}

// ================================================================= MINERAR

let miner = null;
export function mineTab(wallet, refresh, cleanup) {
  if (!wallet.ready) return needWallet();
  const cores = navigator.hardwareConcurrency || 2;
  let bits = +(localStorage.getItem('lumen.bits') || 18);
  const threads = Math.max(1, Math.min(cores - 1, 6));
  const canvas = h('canvas', { class: 'orb-canvas' });
  const orb = new MinerOrb(canvas);
  cleanup.add(() => orb.destroy());
  const rate = h('b', {}, '0');
  const sample = h('div', { class: 'stream' });
  const found = h('div', { class: 'found' });
  const label = h('span', { class: 'tap' }, 'toque na luz');
  const bitsEl = h('b', {});
  const valEl = h('span', {});
  const etaEl = h('small', {});
  const targetEl = h('div', { class: 'target' });
  let lastRate = 0;
  const upd = () => {
    bitsEl.textContent = `${bits}`;
    targetEl.textContent = `alvo · ${bits} bits zero · ${'0'.repeat(Math.floor(bits / 4))}…`;
    valEl.textContent = `${n(noteValue(bits))} LMN`;
    etaEl.textContent = lastRate ? `≈ ${fmtDuration(2 ** bits / lastRate)}` : `${n(2 ** bits)} hashes`;
  };
  const setBits = (b) => { if (miner?.running) return; bits = Math.max(MIN_BITS, Math.min(30, b)); localStorage.setItem('lumen.bits', bits); upd(); };

  miner = miner || new Miner(wallet, {});
  const sync = () => {
    const on = !!miner.running;
    orb.running = on;
    label.textContent = on ? 'minerando · toque para parar' : 'toque na luz';
    stage.classList.toggle('on', on);
  };
  miner.h = {
    onRate: (r, s) => {
      if (r) lastRate = r;
      rate.textContent = n(Math.round(r));
      if (s) {
        const z = s.match(/^0*/)[0].length;
        sample.prepend(h('div', {}, h('span', { class: 'tgt' }, s.slice(0, z)), s.slice(z)));
        while (sample.childNodes.length > 5) sample.lastChild.remove();
      }
      upd();
    },
    onFound: (r) => {
      orb.found(); burst();
      found.prepend(h('span', { class: 'mini-star', title: `#${r.idHex}` }, `+${n(r.value)}`));
      toast(`+${n(r.value)} LMN · nova estrela`, 'ok');
    },
    onStop: sync,
  };
  const stage = h('button', { class: 'orb-stage', onclick: () => {
    if (miner.running) miner.stop(); else miner.start({ bits, threads, continuous: true });
    sync();
  } }, canvas, label);
  upd(); sync();

  return h('div', { class: 'screen mine' },
    stage,
    h('div', { class: 'readout' }, rate, h('span', {}, 'hash/s')),
    h('div', { class: 'stream-wrap' }, targetEl, sample),
    h('div', { class: 'difficulty' },
      h('button', { class: 'icon-btn', title: 'Mais fácil', onclick: () => setBits(bits - 1) }, svgIcon('minus', 18)),
      h('div', { class: 'diff-val' }, h('div', {}, bitsEl, h('i', {}, ' bits')), valEl, etaEl),
      h('button', { class: 'icon-btn', title: 'Mais difícil (vale o dobro)', onclick: () => setBits(bits + 1) }, svgIcon('plus', 18))),
    found);
}

// ================================================================= CADEIA DE LUZ

export function auditTab(wallet, refresh, cleanup) {
  const st = wallet.state;
  const all = Object.entries(st.notes).map(([id, x]) => ({ id, ...x })).sort((a, b) => b.updatedAt - a.updatedAt);
  const detail = h('div', { class: 'chain-view' });

  const inspect = async (id) => {
    const note = wallet.getNote(id);
    const v = await verifyNote(note);
    const nid = toHex(await noteIdOf(note));
    const owners = ownersOf(note);
    const ot = await Promise.all(owners.map(addressToText));
    const you = (i) => (wallet.isMine(toHex(owners[i])) ? ' · você' : '');
    const block = (cls, head, rows) => h('div', { class: `block ${cls}` }, h('header', {}, head), h('dl', { class: 'facts' }, ...rows.flatMap(([k, val]) => [h('dt', {}, k), h('dd', {}, val)])));
    detail.replaceChildren(
      h('div', { class: `verdict ${v.ok ? 'ok' : 'bad'}` }, svgIcon(v.ok ? 'shield' : 'alert', 18), v.ok ? `válida · ${n(v.value)} LMN · verificada agora neste aparelho` : `inválida · ${v.error}`),
      block('b-genesis', h('span', {}, h('i'), 'bloco 0 · gênese'), [
        ['hash', hashView(nid, note.genesis.bits)],
        ['prova', `${leadingZeroBits(fromHexSafe(nid))} zeros ≥ ${note.genesis.bits} exigidos`],
        ['nonce', toHex(note.genesis.nonce)],
        ['tempo', new Date(note.genesis.time * 1000).toLocaleString('pt-BR')],
        ['minerador', `${shortHex(ot[0], 10)}${you(0)}`],
      ]),
      ...note.hops.map((hop, k) => block('b-link', h('span', {}, h('i'), `elo ${k + 1} · W-OTS+`), [
        ['de', `${shortHex(ot[k], 10)}${you(k)}`],
        ['para', `${shortHex(ot[k + 1], 10)}${you(k + 1)}`],
        ['assinatura', `304 B · pubSeed ${toHex(hop.sig.slice(0, 8))}…`],
      ])));
    detail.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const vbtn = h('button', { class: 'icon-btn', title: 'Reverificar todas' }, svgIcon('shield', 18));
  vbtn.onclick = async () => {
    let ok = 0, bad = 0;
    for (const x of all) (await verifyNote(wallet.getNote(x.id))).ok ? ok++ : bad++;
    toast(`${ok} válidas · ${bad} inválidas`, bad ? 'err' : 'ok');
  };

  const pending = sessionStorage.getItem('lumen.inspect');
  if (pending && st.notes[pending]) { sessionStorage.removeItem('lumen.inspect'); setTimeout(() => inspect(pending), 50); }

  return h('div', { class: 'screen chain' },
    h('h2', { class: 'title' }, 'cadeia de luz'),
    h('div', { class: 'stats' },
      h('div', {}, h('b', {}, all.length), h('span', {}, 'notas')),
      h('div', {}, h('b', {}, wallet.ready ? wallet.ownedNotes().length : 0), h('span', {}, 'suas')),
      h('div', {}, h('b', {}, Object.keys(st.keys).length), h('span', {}, 'chaves')),
      h('div', { class: st.frauds.length ? 'bad' : '' }, h('b', {}, st.frauds.length), h('span', {}, 'fraudes'))),
    st.frauds.length ? h('div', { class: 'panel fraud' }, ...st.frauds.map((f) => h('div', { class: 'lm-row fraude' },
      h('b', {}, 'gasto duplo'), h('span', {}, `#${f.noteId.slice(0, 10)} · elo ${f.hop + 1}`), h('code', {}, shortHex(f.cheaterHex, 8))))) : null,
    h('div', { class: 'panel' },
      h('div', { class: 'row between' }, h('p', { class: 'cue' }, 'notas'),
        h('div', { class: 'row' },
          h('button', { class: 'icon-btn', title: 'Exportar ledger (sincronizar com outro aparelho)', onclick: () => downloadBlob(new Blob([wallet.exportLedger()], { type: 'application/json' }), `lumen-ledger-${Date.now()}.json`) }, svgIcon('download', 18)),
          h('button', { class: 'icon-btn', title: 'Importar ledger de outro aparelho', onclick: async () => {
            const f = await pickFile('.json,application/json'); if (!f) return;
            try { const c = await wallet.importLedger(await f.text()); toast(Object.entries(c).map(([k, v]) => `${v} ${k}`).join(' · '), c.fraude ? 'err' : 'ok', 7000); refresh(); } catch (e) { toast(e.message, 'err'); }
          } }, svgIcon('upload', 18)),
          vbtn)),
      all.length ? h('div', { class: 'rows' }, ...all.map((x) => h('button', { class: 'nrow', onclick: () => inspect(x.id) },
        h('span', { class: `dot ${wallet.isMine(x.ownerHex) ? 'mine' : ''}` }),
        h('code', {}, hashView(x.id.slice(0, 16), x.bits)),
        h('b', {}, n(x.value)),
        h('span', {}, `${x.hops} ${x.hops === 1 ? 'elo' : 'elos'}`)))) : h('div', { class: 'void' }, 'vazio')),
    detail,
    h('details', { class: 'events' }, h('summary', {}, 'registro'),
      ...st.events.slice(0, 60).map((e) => h('div', { class: `ev ev-${e.kind}` }, h('span', {}, fmtTime(e.t)), h('span', {}, e.msg)))));
}

function fromHexSafe(hex) {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.substr(i * 2, 2), 16);
  return out;
}

function needWallet() {
  return h('div', { class: 'screen center-msg' }, h('button', { class: 'cta', onclick: () => go('luz') }, 'acender uma carteira'));
}
