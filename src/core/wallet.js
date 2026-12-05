// LUMEN — carteira + livro-razão local (ledger).
//
// Responsabilidades:
//  1. Guardar a semente e derivar chaves de uso único (uma por nota recebida/minerada).
//  2. NUNCA assinar duas mensagens diferentes com a mesma chave (regra do W-OTS).
//  3. Manter o histórico de todas as notas já vistas e rejeitar:
//     - recibos antigos/já consumidos (versão mais curta de uma cadeia já conhecida);
//     - gasto duplo (duas cadeias que divergem): grava uma PROVA DE FRAUDE contra o endereço
//       que assinou duas vezes.
//
// Persistência: um adaptador { load(), save(obj) } — localStorage no navegador, memória nos testes.

import { toHex, fromHex, toBase64, fromBase64, bytesEqual } from './bytes.js';
import { generateSeed, seedToPhrase, phraseToSeed, deriveMaster } from './seed.js';
import { wotsKeygen, wotsSign } from './wots.js';
import {
  verifyNote, encodeNote, decodeNote, hopDigest, noteIdOf, encodeNotesPacket, encodeReceiveCode, decodeGenesis, encodeGenesis,
} from './note.js';

const MAX_EVENTS = 500;

export function localStorageAdapter(key = 'lumen.wallet.v1') {
  return {
    load() {
      try { const raw = localStorage.getItem(key); return raw ? JSON.parse(raw) : null; } catch { return null; }
    },
    save(obj) { localStorage.setItem(key, JSON.stringify(obj)); },
    clear() { localStorage.removeItem(key); },
  };
}

export function memoryAdapter() {
  let data = null;
  return { load: () => (data ? JSON.parse(data) : null), save: (o) => { data = JSON.stringify(o); }, clear: () => { data = null; } };
}

function emptyState() {
  return { v: 1, createdAt: Date.now(), phrase: null, masterHex: null, nextKey: 0, keys: {}, receiveCode: [], notes: {}, sent: [], events: [], frauds: [] };
}

export class Wallet {
  constructor(storage) {
    this.storage = storage;
    this.state = storage.load() || emptyState();
    this.master = this.state.masterHex ? fromHex(this.state.masterHex) : null;
    this.listeners = new Set();
  }

  get ready() { return !!this.master; }

  onChange(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }

  save() {
    this.storage.save(this.state);
    for (const fn of this.listeners) { try { fn(); } catch (e) { console.error(e); } }
  }

  log(kind, msg, extra = {}) {
    this.state.events.unshift({ t: Date.now(), kind, msg, ...extra });
    if (this.state.events.length > MAX_EVENTS) this.state.events.length = MAX_EVENTS;
  }

  // ---------- Semente ----------

  async createNew() {
    const seed = generateSeed();
    const phrase = await seedToPhrase(seed);
    await this._init(seed, phrase);
    return phrase;
  }

  async restore(phrase) {
    const seed = await phraseToSeed(phrase);
    await this._init(seed, await seedToPhrase(seed));
  }

  async _init(seed, phrase) {
    const master = await deriveMaster(seed);
    const keepNotes = this.state.notes; // o ledger de notas vistas não depende da semente
    this.state = emptyState();
    this.state.notes = keepNotes || {};
    this.state.phrase = phrase;
    this.state.masterHex = toHex(master);
    this.master = master;
    this.log('wallet', 'Carteira inicializada');
    // Recupera notas já presentes no ledger que pertençam a esta semente (até 200 chaves).
    await this._rescan(200);
    this.save();
  }

  async _rescan(limit) {
    const owners = new Set(Object.values(this.state.notes).map((n) => n.ownerHex));
    if (!owners.size) return;
    for (let i = 0; i < limit; i++) {
      const k = await wotsKeygen(this.master, i);
      const hex = toHex(k.address);
      if (owners.has(hex)) {
        this.state.keys[hex] = { index: i, used: null, purpose: 'recuperada', createdAt: Date.now() };
        this.state.nextKey = Math.max(this.state.nextKey, i + 1);
      }
    }
  }

  wipe() {
    this.storage.clear?.();
    this.state = emptyState();
    this.master = null;
    this.save();
  }

  // ---------- Chaves ----------

  /** Cria uma chave nova (endereço de uso único). */
  async newAddress(purpose = 'receber') {
    if (!this.master) throw new Error('Carteira não inicializada');
    const index = this.state.nextKey++;
    const k = await wotsKeygen(this.master, index);
    this.state.keys[toHex(k.address)] = { index, used: null, purpose, createdAt: Date.now() };
    this.save();
    return k.address;
  }

  isMine(addrHex) { return !!this.state.keys[addrHex]; }

  /** Endereço livre = nunca assinou e não guarda nenhuma nota. */
  _addressFree(hex) {
    const k = this.state.keys[hex];
    if (!k || k.used) return false;
    return !Object.values(this.state.notes).some((n) => n.ownerHex === hex);
  }

  /** Código de recebimento: N endereços frescos (um por nota que o pagador quiser mandar). */
  async receiveCode(n = 4) {
    let code = this.state.receiveCode.filter((h) => this._addressFree(h));
    if (code.length !== this.state.receiveCode.length || code.length < n) {
      code = [];
      for (let i = 0; i < n; i++) code.push(toHex(await this.newAddress('receber')));
      this.state.receiveCode = code;
      this.save();
    }
    return { addrs: code.map(fromHex), packet: encodeReceiveCode(code.map(fromHex)) };
  }

  // ---------- Saldo ----------

  ownedNotes() {
    return Object.entries(this.state.notes)
      .filter(([, n]) => this.isMine(n.ownerHex))
      .map(([id, n]) => ({ id, ...n }))
      .sort((a, b) => b.value - a.value || a.firstSeen - b.firstSeen);
  }

  balance() { return this.ownedNotes().reduce((s, n) => s + n.value, 0); }

  getNote(idHex) {
    const rec = this.state.notes[idHex];
    return rec ? decodeNote(fromBase64(rec.data)).note : null;
  }

  // ---------- Ledger: ingestão com detecção de gasto duplo ----------

  /**
   * Registra uma nota recebida (som, luz, texto, mineração ou importação).
   * status: aceita | atualizada | duplicada | antiga | fraude | invalida
   */
  async ingest(note, source) {
    const v = await verifyNote(note);
    if (!v.ok) {
      this.log('rejeitada', `Nota inválida (${source}): ${v.error}`, { noteId: v.idHex });
      this.save();
      return { status: 'invalida', idHex: v.idHex, msg: v.error };
    }
    const idHex = v.idHex;
    const ownerHex = toHex(v.owner);
    const mine = this.isMine(ownerHex);
    const existing = this.state.notes[idHex];
    const now = Date.now();
    const record = { data: toBase64(encodeNote(note)), hops: note.hops.length, value: v.value, ownerHex, bits: note.genesis.bits, firstSeen: existing?.firstSeen || now, updatedAt: now };

    if (existing) {
      const old = decodeNote(fromBase64(existing.data)).note;
      let p = 0;
      while (p < old.hops.length && p < note.hops.length && bytesEqual(old.hops[p].to, note.hops[p].to) && bytesEqual(old.hops[p].sig, note.hops[p].sig)) p++;
      if (p === old.hops.length && p === note.hops.length) {
        return { status: 'duplicada', idHex, mine, value: v.value, msg: 'Esta nota já está registrada exatamente assim.' };
      }
      if (p === note.hops.length) {
        this.log('rejeitada', `Recibo antigo/já consumido (${source}): a nota já avançou ${old.hops.length - p} salto(s) além deste.`, { noteId: idHex });
        this.save();
        return { status: 'antiga', idHex, mine: false, value: v.value, msg: 'Recibo já consumido: este dispositivo já viu essa nota ser repassada adiante.' };
      }
      if (p < old.hops.length) {
        // Divergência no salto p: o dono naquela posição assinou duas transferências diferentes.
        const cheaterHex = toHex([old.genesis.miner, ...old.hops.map((h) => h.to)][p]);
        const already = this.state.frauds.some((f) => f.noteId === idHex && f.hop === p);
        if (!already) {
          this.state.frauds.unshift({ t: now, noteId: idHex, hop: p, cheaterHex, otherVersion: record.data });
        }
        this.log('fraude', `GASTO DUPLO detectado na nota ${idHex.slice(0, 12)}… no salto ${p + 1}. Endereço culpado: ${cheaterHex.slice(0, 12)}…`, { noteId: idHex });
        this.save();
        return { status: 'fraude', idHex, mine: false, value: v.value, msg: `Gasto duplo! O dono do salto ${p + 1} assinou duas transferências diferentes. A primeira versão vista é mantida.`, cheaterHex };
      }
      // Nova versão estende a antiga: aceita.
      this.state.notes[idHex] = record;
      this.log(mine ? 'recebida' : 'atualizada', `${mine ? 'Recebida' : 'Atualizada'} nota de ${v.value} LMN (${source})`, { noteId: idHex, value: v.value });
      this.save();
      return { status: mine ? 'aceita' : 'atualizada', idHex, mine, value: v.value, msg: mine ? 'Nota recebida e verificada.' : 'Histórico da nota atualizado (não é sua).' };
    }

    this.state.notes[idHex] = record;
    if (mine && this.state.keys[ownerHex] && this.state.keys[ownerHex].used) {
      this.log('aviso', `Nota chegou num endereço que já assinou antes — ela só poderá ser gasta de forma insegura.`, { noteId: idHex });
    }
    const kind = source === 'mineração' ? 'minerada' : mine ? 'recebida' : 'vista';
    this.log(kind, `${kind === 'minerada' ? 'Minerada' : kind === 'recebida' ? 'Recebida' : 'Registrada'} nota de ${v.value} LMN (${source})`, { noteId: idHex, value: v.value });
    this.save();
    return { status: mine ? 'aceita' : 'atualizada', idHex, mine, value: v.value, msg: mine ? 'Nota verificada e adicionada ao seu saldo.' : 'Nota válida, mas não é endereçada a você — registrada no ledger.' };
  }

  async ingestPacketNotes(notes, source) {
    const results = [];
    for (const n of notes) results.push(await this.ingest(n, source));
    return results;
  }

  /** Registra uma gênese encontrada pelo minerador. */
  async addMined(genesisBytes) {
    const genesis = decodeGenesis(genesisBytes);
    return this.ingest({ genesis, hops: [] }, 'mineração');
  }

  // ---------- Gastar ----------

  /**
   * Assina a transferência de cada nota para um endereço distinto do código de recebimento.
   * Retorna o pacote binário pronto para transmitir.
   */
  async spend(noteIds, toAddrs, { force = false } = {}) {
    if (!noteIds.length) throw new Error('Selecione ao menos uma nota');
    if (noteIds.length > toAddrs.length) throw new Error(`O código de recebimento só tem ${toAddrs.length} endereço(s) — uma nota por endereço.`);
    const out = [];
    const plan = [];
    for (let i = 0; i < noteIds.length; i++) {
      const idHex = noteIds[i];
      const rec = this.state.notes[idHex];
      if (!rec || !this.isMine(rec.ownerHex)) throw new Error(`Nota ${idHex.slice(0, 10)}… não é sua`);
      const note = decodeNote(fromBase64(rec.data)).note;
      const key = this.state.keys[rec.ownerHex];
      const to = toAddrs[i];
      if (this.isMine(toHex(to))) throw new Error('O destino é um endereço da sua própria carteira.');
      const id = await noteIdOf(note);
      const digest = await hopDigest(id, note.hops.length, to);
      const dHex = toHex(digest);
      if (key.used && key.used !== dHex && !force) {
        throw new Error('A chave dessa nota já assinou outra mensagem. Reassinar enfraquece a segurança (W-OTS é de uso único).');
      }
      plan.push({ idHex, note, key, to, digest, dHex });
    }
    // 1) marca as chaves como usadas ANTES de assinar (à prova de travamento).
    for (const p of plan) p.key.used = p.dHex;
    this.save();
    // 2) assina.
    for (const p of plan) {
      const sig = await wotsSign(this.master, p.key.index, p.digest);
      const newNote = { genesis: p.note.genesis, hops: [...p.note.hops, { to: p.to, sig }] };
      const v = await verifyNote(newNote);
      if (!v.ok) throw new Error(`Falha interna ao assinar: ${v.error}`);
      out.push(newNote);
    }
    // 3) atualiza o ledger local: as notas passam a pertencer ao destino.
    let total = 0;
    for (const n of out) {
      const r = await this.ingest(n, 'envio');
      total += r.value || 0;
    }
    const packet = encodeNotesPacket(out);
    this.state.sent.unshift({ t: Date.now(), packet: toBase64(packet), noteIds: plan.map((p) => p.idHex), value: total });
    this.log('enviada', `Assinado envio de ${total} LMN em ${out.length} nota(s)`, { value: total });
    this.save();
    return packet;
  }

  // ---------- Backup e fofoca (gossip) do ledger ----------

  exportBackup() {
    return JSON.stringify({ lumenBackup: 1, exportedAt: new Date().toISOString(), state: this.state }, null, 2);
  }

  importBackup(json) {
    const obj = JSON.parse(json);
    if (!obj.lumenBackup || !obj.state) throw new Error('Arquivo não é um backup LUMEN');
    this.state = obj.state;
    this.master = this.state.masterHex ? fromHex(this.state.masterHex) : null;
    this.log('wallet', 'Backup restaurado');
    this.save();
  }

  exportLedger() {
    return JSON.stringify({ lumenLedger: 1, exportedAt: new Date().toISOString(), notes: Object.values(this.state.notes).map((n) => n.data) });
  }

  async importLedger(json) {
    const obj = JSON.parse(json);
    if (!obj.lumenLedger || !Array.isArray(obj.notes)) throw new Error('Arquivo não é um ledger LUMEN');
    const counts = {};
    for (const b64 of obj.notes) {
      try {
        const r = await this.ingest(decodeNote(fromBase64(b64)).note, 'importação');
        counts[r.status] = (counts[r.status] || 0) + 1;
      } catch { counts.erro = (counts.erro || 0) + 1; }
    }
    return counts;
  }
}

export { encodeGenesis };
