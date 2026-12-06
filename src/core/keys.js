// LUMEN — carteira de chaves da Cadeia de Luz.
//
// Guarda a semente e as chaves de uso único (W-OTS+). Cada saída recebida mora num endereço
// novo; cada troco vai para outro endereço novo. Uma chave NUNCA assina duas mensagens
// diferentes: a carteira marca a chave como usada antes de assinar e só reassina a mesma
// transação (reenvio), nunca outra.
// O saldo NÃO fica guardado aqui: ele é lido da cadeia (UTXO) a cada momento.

import { toHex, fromHex, toBase64, fromBase64 } from './bytes.js';
import { generateSeed, seedToPhrase, phraseToSeed, deriveMaster } from './seed.js';
import { wotsKeygen, wotsSign } from './wots.js';
import { encodeTx, txidOf, sighash, outKey } from './tx.js';

// Observed signatures permanently retire one-time keys, even after a reorganization.
function observedKeys(chain){
  const owners=new Set(),used=new Map();
  const visit=t=>{for(const o of t.tx.outputs)owners.add(toHex(o.addr));for(const input of t.tx.inputs){const o=chain.allOutputs.get(toHex(input.prevTxid))?.[input.prevIndex];if(o){const addr=toHex(o.addr);owners.add(addr);used.set(addr,t.txidHex);}}};
  for(const e of chain.entries.values())if(e.status==='valid')for(const t of e.txs)visit(t);
  for(const t of chain.mempool.values())visit(t);
  return {owners,used};
}

const EMPTY = () => ({ v: 2, phrase: null, masterHex: null, nextKey: 0, keys: {}, receive: [], sent: [], createdAt: Date.now() });

// ---- senha (PIN): a frase e a chave-mestra ficam CIFRADAS no aparelho (AES-GCM 256, chave
// derivada da senha com PBKDF2-SHA256). Sem a senha, quem pega o aparelho não assina nada.
// Limite honesto: com acesso ao armazenamento do navegador e tempo, uma senha de 6 números
// pode ser testada por força bruta (horas num computador potente); senha longa resiste mais.
const PIN_ITER = 310_000;
const te = new TextEncoder();
async function pinKey(pin, salt) {
  const base = await crypto.subtle.importKey('raw', te.encode(pin), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: PIN_ITER }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

export function localKeyStore(key = 'lumen.keys.teste-1') {
  return {
    load() { try { const r = localStorage.getItem(key); return r ? JSON.parse(r) : null; } catch { return null; } },
    save(o) { localStorage.setItem(key, JSON.stringify(o)); },
    clear() { localStorage.removeItem(key); },
  };
}

export function memoryKeyStore() {
  let d = null;
  return { load: () => (d ? JSON.parse(d) : null), save: (o) => { d = JSON.stringify(o); }, clear: () => { d = null; } };
}

export class KeyWallet {
  constructor(store) {
    this.store = store;
    this.state = store.load() || EMPTY();
    this.master = !this.state.lock && this.state.masterHex ? fromHex(this.state.masterHex) : null;
    this.secret = null; // frase decifrada, só na memória e só enquanto destrancada
    this._payments=Promise.resolve();this._walletEpoch=0;this._locking=false;
  }

  get ready() { return !!this.master; }
  /** Existe carteira neste aparelho (trancada ou não). */
  get exists() { return !!(this.state.lock || this.state.masterHex); }
  get protected() { return !!this.state.lock; }
  get locked() { return this.protected && !this.master; }
  get phrase() { return this.secret?.phrase ?? this.state.phrase; }

  /** Define a senha: cifra frase + chave-mestra e apaga as versões abertas do armazenamento. */
  async setPin(pin) {
    if (!this.master) throw new Error('Carteira trancada');
    if (!/^\d{6,}$/.test(pin)) throw new Error('A senha precisa ter pelo menos 6 números');
    const secret = { phrase: this.phrase, masterHex: toHex(this.master) };
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await pinKey(pin, salt), te.encode(JSON.stringify(secret))));
    this.state.lock = { v: 1, iter: PIN_ITER, salt: toBase64(salt), iv: toBase64(iv), ct: toBase64(ct) };
    this.state.phrase = null; this.state.masterHex = null;
    this.secret = secret;
    this.save();
  }

  async _open(pin) {
    const L = this.state.lock;
    try {
      const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromBase64(L.iv) }, await pinKey(pin, fromBase64(L.salt)), fromBase64(L.ct));
      return JSON.parse(new TextDecoder().decode(pt));
    } catch { throw new Error('Senha errada'); }
  }

  /** Destranca com a senha (erro 'Senha errada' se não bater). */
  async unlock(pin) {
    if(this._locking)throw Error('Bloqueio em andamento');const epoch=this._walletEpoch,state=this.state;
    const s=await this._open(pin);if(epoch!==this._walletEpoch||state!==this.state||this._locking)throw Error('Carteira alterada');
    this.secret=s;this.master=fromHex(s.masterHex);
  }

  /** Confere a senha sem mudar nada (para assinar e para mostrar a frase). */
  async checkPin(pin) { if (!this.protected) return true; try { await this._open(pin); return true; } catch { return false; } }

  /** Tranca: tira a chave-mestra da memória. Deixa chaves prontas para a mineração continuar. */
  async lock() {
    if(!this.protected||!this.master||this._locking)return;
    this._locking=true;this._walletEpoch++;
    const master=this.master,state=this.state;
    // Immediately remove access for new signing requests. Prepare public addresses privately.
    this.master=null;this.secret=null;
    try{state.minerPool=state.minerPool||[];
      while(state===this.state&&state.minerPool.length<40){const index=state.nextKey++;this.save();const k=await wotsKeygen(master,index);if(state!==this.state)break;const hex=toHex(k.address);state.keys[hex]={index,used:null,label:'minerar'};state.minerPool.push(hex);this.save();}
    }finally{master.fill(0);this._locking=false;}
  }
  save() { this.store.save(this.state); }

  async createNew() {
    const seed = generateSeed();
    const phrase = await seedToPhrase(seed);
    await this._init(seed, phrase);
    return phrase;
  }

  async restore(phrase, chain) {
    const seed = await phraseToSeed(phrase);
    await this._init(seed, await seedToPhrase(seed));
    if (chain) await this.rescan(chain);
  }

  async _init(seed, phrase) {
    if(this._locking)throw Error('Bloqueio em andamento');this._walletEpoch++;
    this.master = await deriveMaster(seed);
    this.state = EMPTY();
    this.state.phrase = phrase;
    this.state.masterHex = toHex(this.master);
    this.save();
  }

  /** Reencontra moedas de uma semente restaurada: para depois de `gap` chaves seguidas sem moeda. */
  async rescan(chain, limit = 2000, gap = 30) {
    const {owners,used}=observedKeys(chain);
    const master=this.master,state=this.state,epoch=this._walletEpoch;if(!master)throw Error('Carteira trancada');
    let last=-1;
    for (let i = 0; i < limit && i - last <= gap; i++) {
      const k=await wotsKeygen(master,i);
      if(epoch!==this._walletEpoch||state!==this.state||!this.master)throw Error('Recuperação interrompida');
      const hex=toHex(k.address);
      if(owners.has(hex)){const prior=state.keys[hex];state.keys[hex]={index:i,used:prior?.used||used.get(hex)||null,label:prior?.label||'recuperada'};last=i;}
    }
    this.state.nextKey = Math.max(this.state.nextKey, last + 1);
    this.save();
    return last + 1;
  }

  wipe() {this._walletEpoch++;this.master?.fill(0);this.store.clear();this.state=EMPTY();this.master=null;this.secret=null;}

  async newAddress(label = 'receber') {
    if(!this.master||this._locking)throw Error('Carteira trancada');
    const master=this.master,state=this.state,epoch=this._walletEpoch;
    const index=state.nextKey++;this.save(); // never roll back an allocated index after a crash
    const k=await wotsKeygen(master,index);
    if(epoch!==this._walletEpoch||state!==this.state||!this.master)throw Error('Carteira alterada');
    const hex=toHex(k.address);if(state.keys[hex])throw Error('Endereço já reservado');
    state.keys[hex]={index,used:null,label};
    this.save();
    return k.address;
  }

  isMine(addrHex) { return !!this.state.keys[addrHex]; }

  /** Endereços para receber. Troca automaticamente os que já receberam algo. */
  async receiveAddresses(chain, n = 2) {
    const {owners:seen}=observedKeys(chain);
    const fresh = this.state.receive.filter((h) => !seen.has(h) && !this.state.keys[h]?.used);
    while (fresh.length < n) fresh.push(toHex(await this.newAddress('receber')));
    if (fresh.join() !== this.state.receive.join()) { this.state.receive = fresh; this.save(); }
    return fresh.map(fromHex);
  }

  // ------------------------------------------------------------ saldo (lido da cadeia)

  coins(chain) {
    const spentInMempool = chain._mempoolSpent();
    const out = { spendable: [], immature: [], incoming: [], outgoing: 0 };
    for (const [k, u] of chain.utxo) {
      if (!this.isMine(u.addrHex)) continue;
      const item = { key: k, ...u, confirmations: chain.height - u.height + 1 };
      if (spentInMempool.has(k)||this.state.keys[u.addrHex]?.used) continue;
      if (u.coinbase && chain.height + 1 - u.height < chain.net.coinbaseMaturity) out.immature.push(item);
      else out.spendable.push(item);
    }
    for (const m of chain.mempool.values()) {
      m.tx.outputs.forEach((o, i) => { if (this.isMine(toHex(o.addr))&&!spentInMempool.has(outKey(m.txidHex,i))&&!this.state.keys[toHex(o.addr)]?.used) out.incoming.push({ key: outKey(m.txidHex, i), value: o.value, addrHex: toHex(o.addr), unconfirmed: true }); });
    }
    return out;
  }

  balance(chain) {
    const c = this.coins(chain);
    const sum = (a) => a.reduce((s, x) => s + x.value, 0);
    return { spendable: sum(c.spendable), immature: sum(c.immature), incoming: sum(c.incoming), coins: c };
  }

  // ------------------------------------------------------------ pagar

  /**
   * Monta e assina uma transação: `amount` fótons para `toAddr`, troco para um endereço novo.
   * Usa também saídas recebidas ainda pendentes (mempool), para poder passar adiante offline.
   */
  pay(chain,toAddr,amount,fee=0){
    const epoch=this._walletEpoch;
    const run=this._payments.then(()=>{if(epoch!==this._walletEpoch)throw Error('Autorização interrompida');return this._pay(chain,toAddr,amount,fee);});
    this._payments=run.catch(()=>{});return run;
  }
  async _pay(chain, toAddr, amount, fee = 0) {
    if(!this.master||this._locking)throw Error('Carteira trancada');
    const state=this.state,epoch=this._walletEpoch,master=this.master;
    const live=()=>{if(epoch!==this._walletEpoch||state!==this.state||!this.master||this._locking)throw Error('Autorização interrompida');};
    const {used}=observedKeys(chain);let changed=false;
    for(const [addr,id] of used){if(state.keys[addr]&&!state.keys[addr].used){state.keys[addr].used=id;changed=true;}}
    if(changed)this.save();
    if(!Number.isSafeInteger(amount)||amount<=0||!Number.isSafeInteger(fee)||fee<0||!Number.isSafeInteger(amount+fee))throw new Error('Valor ou taxa inválida');
    if (this.isMine(toHex(toAddr))) throw new Error('Esse endereço é da sua própria carteira');
    const c = this.coins(chain);
    const pool = [...c.spendable, ...c.incoming].sort((a, b) => b.value - a.value);
    const picked = [],pickedAddresses=new Set();
    let total = 0;
    for (const u of pool) {
      if (total >= amount + fee) break;
      const key = this.state.keys[u.addrHex];
      if(key.used||pickedAddresses.has(u.addrHex))continue;
      pickedAddresses.add(u.addrHex); // one WOTS signature per key, including within one payment
      picked.push(u); total += u.value;
      if (picked.length >= 50) break;
    }
    if (total < amount + fee) throw new Error(`Saldo disponível insuficiente (${total} < ${amount + fee} fótons)`);
    const outputs = [{ value: amount, addr: toAddr }];
    const change = total - amount - fee;
    if (change > 0) outputs.push({ value: change, addr: await this.newAddress('troco') });
    const tx = { coinbase: null, inputs: picked.map((u) => { const [h, i] = u.key.split(':'); return { prevTxid: fromHex(h), prevIndex: +i, sig: new Uint8Array(304) }; }), outputs };
    const txid = await txidOf(tx);
    const txidHex = toHex(txid);
    live();
    // No async gap between checking the reservations and persisting them.
    for(const u of picked)if(state.keys[u.addrHex]?.used)throw Error('Chave já utilizada');
    for (const u of picked) state.keys[u.addrHex].used = txidHex;
    this.save();
    // 2) assina
    for (let i = 0; i < picked.length; i++) {
      const digest=await sighash(txid,i);live();
      tx.inputs[i].sig=await wotsSign(master,state.keys[picked[i].addrHex].index,digest);live();
    }
    const bytes = encodeTx(tx);
    this.state.sent.unshift({ t: Date.now(), txidHex, bytes: toBase64(bytes), amount, to: toHex(toAddr), fee });
    this.state.sent = this.state.sent.slice(0, 100);
    this.save();
    return { bytes, txidHex };
  }

  /**
   * Histórico da carteira, lido da cadeia: minerado, recebido e enviado (mais os pendentes).
   * Cada item: { kind, value, fee?, height|null, time, txid, confirmations }
   */
  history(chain, limit = 60) {
    const out = [];
    const classify = (t, height, time) => {
      let inMine = 0, outMine = 0, outOther = 0;
      if (!t.tx.coinbase) {
        for (const inp of t.tx.inputs) {
          const o = chain.allOutputs.get(toHex(inp.prevTxid))?.[inp.prevIndex];
          if (o && this.isMine(toHex(o.addr))) inMine += o.value;
        }
      }
      for (const o of t.tx.outputs) { if (this.isMine(toHex(o.addr))) outMine += o.value; else outOther += o.value; }
      const base = { height, time, txid: t.txidHex, confirmations: height == null ? 0 : chain.height - height + 1 };
      if (t.tx.coinbase) { if (outMine) out.push({ ...base, kind: 'minerado', value: outMine }); return; }
      if (inMine) out.push({ ...base, kind: 'enviado', value: outOther, fee: inMine - outMine - outOther });
      else if (outMine) out.push({ ...base, kind: 'recebido', value: outMine });
    };
    for (const m of chain.mempool.values()) classify(m, null, Math.floor(m.t / 1000));
    for (let h = chain.height; h >= 1 && out.length < limit; h--) {
      const e = chain.entryAt(h);
      for (const t of [...e.txs].reverse()) classify(t, h, e.header.time);
    }
    return out.slice(0, limit);
  }

  /** Chave dedicada para receber a recompensa de mineração. */
  async minerAddress() {
    if (!this.master) { // trancada: usa chaves já preparadas
      const hex = this.state.minerPool?.shift();
      if (!hex) throw new Error('Carteira trancada');
      this.save();
      return fromHex(hex);
    }
    return this.newAddress('minerar');
  }

  exportBackup() {
    return JSON.stringify({ lumenKeys: 2, network: 'teste-1', exportedAt: new Date().toISOString(), state: this.state }, null, 2);
  }

  importBackup(json) {
    const o = JSON.parse(json);
    if (o.lumenKeys !== 2 || !o.state) throw new Error('Arquivo não é um backup de chaves LUMEN v2');
    if(this._locking)throw Error('Bloqueio em andamento');this._walletEpoch++;this.master?.fill(0);
    this.state = o.state;
    this.master = !this.state.lock && this.state.masterHex ? fromHex(this.state.masterHex) : null;
    this.secret = null;
    this.save();
  }

  sentTx(txidHex) { const s = this.state.sent.find((x) => x.txidHex === txidHex); return s ? fromBase64(s.bytes) : null; }
}

