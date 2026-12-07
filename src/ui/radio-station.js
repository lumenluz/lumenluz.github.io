import { h, copyText, downloadBlob, pickFile } from './dom.js';
import { materialIcon } from './material-icon.js';
import { makeReceiver, makeTransmitter } from './channels.js';
import { encodeReceiveCode, decodePacket, PKT } from '../core/packets.js';
import { addressFromText, addressToText } from '../core/address.js';
import { parseLMN, fmtLMN } from '../core/params.js';
import { fromHex, toHex } from '../core/bytes.js';
import { packetToText, textToPacket } from '../transport/optical.js';
import { acousticPayment, paymentEnvelope, paymentFunding, paymentLocator } from '../transport/delivery.js';
import { radioRequest, radioReply, radioImport, radioTipMatches, RADIO_FILE_BYTES } from '../transport/radio.js';
import { ARCHIVE_MAX_BYTES } from '../transport/archive.js';
import { RADIO_EVIDENCE_MS } from '../transport/sync-evidence.js';

export function radioStation(ctx, cleanup, { authorize, fee, openRecord }) {
  const { chain, wallet } = ctx;
  let closed = false, listening = false, transmitting = false, preparing = false, signalTimer;
  let tx, request, lastReceived;
  const antenna = h('div', { class: 'radio-antenna', 'aria-hidden': 'true' }, materialIcon('radio', 30));
  const signal = h('p', { role: 'status' }, 'Escuta desligada');
  const sync = h('p', { class: 'radio-sync', role: 'status' });
  const radioStatus = h('div', { class: 'radio-status' }, antenna, h('div', {}, signal, sync));
  const outgoing = h('div', { class: 'radio-outgoing', hidden: true });
  const result = h('p', { role: 'status' });
  const destination = h('textarea', { class: 'code', rows: 2, placeholder: 'Endereço ou código LUMEN', 'aria-label': 'Destino do pagamento por rádio' });
  const amount = h('input', { class: 'amount', inputmode: 'decimal', placeholder: '0', 'aria-label': 'Valor em LMN' });
  const addressCode = h('textarea', { class: 'code', rows: 2, readonly: true, hidden: true, 'aria-label': 'Meu código de recebimento' });

  function state(kind, label) {
    if (closed) return;
    antenna.dataset.signal = kind;
    signal.textContent = label;
  }

  function updateSync() {
    const tip = ctx.radioTip;
    const matches = radioTipMatches(chain, tip);
    radioStatus.dataset.synchronized = String(matches);
    sync.textContent = matches ? `Sincronizado com a ponta anunciada · #${tip.height.toLocaleString('pt-BR')}`
      : tip ? `Ponta local diferente da anunciada · local #${chain.height.toLocaleString('pt-BR')}` : 'Sincronização por rádio pendente';
  }

  function signalDetected() {
    clearTimeout(signalTimer);
    state('signal', 'Recebendo sinal');
    signalTimer = setTimeout(() => { if (listening && !transmitting) state('listening', 'Escutando rádio'); }, 45000);
  }

  function action(label, handler, opts = {}) {
    return h('button', { type: 'button', class: 'link', ...opts, onclick: async () => {
      try { await handler(); } catch (error) { if (!closed) result.textContent = error.message; }
    } }, label);
  }

  const receiptButton = action('Ver pagamento recebido', () => {
    ctx.transferRecord = lastReceived;
    openRecord();
  }, {hidden:true});

  function prepare(packet, filename, label, filePacket = packet) {
    if (closed || transmitting) return;
    tx?.destroy();
    tx = null;
    result.textContent = label;
    outgoing.hidden = false;
    outgoing.replaceChildren(action('Baixar pacote .lumen', () => {
      downloadBlob(new Blob([filePacket], { type: 'application/octet-stream' }), `${filename}.lumen`);
    }));
    if (!packet || packet.length > ARCHIVE_MAX_BYTES) return;
    tx = makeTransmitter(packet, {
      filename, guided: true, initialProfile: 'robusto',
      onState(event) {
        if (event === 'sending') {
          transmitting = true;
          clearTimeout(signalTimer);
          state('transmitting', 'Transmitindo');
        }
        if (event === 'sent' || event === 'interrupted') {
          transmitting = false;
          state(listening ? 'listening' : 'off', listening ? 'Escutando rádio' : 'Escuta desligada');
          result.textContent = event === 'sent' ? 'Emissão concluída · entrega a confirmar' : 'Emissão interrompida';
        }
      },
      onMode() {
        transmitting = false;
        state(listening ? 'listening' : 'off', listening ? 'Escutando rádio' : 'Escuta desligada');
      }
    });
    outgoing.append(tx.el);
  }

  const respond = action('Preparar resposta ao pedido', () => {
    const sound = radioReply(chain, request);
    const file = radioReply(chain, request, RADIO_FILE_BYTES);
    prepare(sound.tooLarge ? null : sound.packet, 'lumen-blocos-radio', sound.tooLarge
      ? 'O próximo bloco excede o limite de áudio. Envie o pacote .lumen.' : 'Resposta de sincronização pronta', file.packet);
  }, { hidden: true });

  async function receive(bytes, origin) {
    if (closed) return;
    const received = await radioImport(ctx, bytes, origin);
    if (closed) return;
    if (origin === 'som') {
      clearTimeout(signalTimer);
      state('decoded', 'Dados de rádio recebidos');
    }
    if (received.kind === 'station-blocks') {
      ctx.radioTip = received.valid ? received.tip : null;
      const cursor = received.cursor;
      if (cursor && (ctx.radioCursor?.target !== cursor.target || ctx.radioCursor.height < cursor.height)) ctx.radioCursor = cursor;
      if (origin === 'som' && listening) ctx.radioEvidence = received.valid ? { ...received.tip, expires: Date.now() + RADIO_EVIDENCE_MS } : null;
      updateSync();
      result.textContent = !received.valid ? 'O lote contém blocos inválidos ou faltam blocos anteriores.'
        : radioTipMatches(chain, received.tip) ? 'Ponta da estação verificada'
        : 'Lote verificado · peça mais blocos se a estação tiver uma cadeia mais adiantada.';
    } else if (received.kind === 'locator') {
      request = received.packet.hashes;
      respond.hidden = false;
      result.textContent = 'Pedido de blocos recebido';
    } else if (received.kind === 'code' && received.packet.addrs.length === 1) {
      destination.value = packetToText(bytes);
      result.textContent = 'Código de destino recebido · confira antes de assinar';
    } else if (received.kind === 'tx') {
      const value = received.outputs.reduce((sum, output) => wallet.isMine(toHex(output.addr)) ? sum + output.value : sum, 0);
      const pending = received.status === 'pendente' && received.stored;
      const validated = ['aceita', 'duplicada', 'confirmada'].includes(received.status);
      if (value > 0 && (pending || validated)) {
        lastReceived = { txid: received.txidHex, value, kind: 'recebido', receipt: pending ? 'pending-local' : 'local' };
        receiptButton.hidden = false;
      }
      result.textContent = value > 0 && pending ? 'Pagamento guardado · aguardando validação'
        : value > 0 && validated ? 'Pagamento para sua carteira · validado localmente'
        : `Transação · ${received.status}`;
    } else if (received.kind === 'blocks') result.textContent = `Blocos processados · altura local #${chain.height.toLocaleString('pt-BR')}`;
    else result.textContent = 'Pacote sem ação nesta estação';
  }

  const rx = makeReceiver({ guided: true, hidePicker: true, micLabel: 'Escutar rádio', onPacket: receive, ignoreSound: () => transmitting,
    onSignal: signalDetected, onState(event, progress) {
      if (event === 'active') { listening = true; state('listening', 'Escutando rádio'); }
      if (event === 'requesting') state('listening', 'Abrindo entrada de áudio');
      if (event === 'error' || event === 'off') {
        listening = false;
        if (!closed) ctx.radioEvidence = null;
        clearTimeout(signalTimer);
        state('off', event === 'error' ? 'Entrada de áudio indisponível' : 'Escuta desligada');
      }
      if (event === 'fragment') {
        signalDetected();
        state('signal', `Recebendo dados · ${Math.round(progress * 100)}%`);
      }
    }
  });
  const archive = makeReceiver({ guided: true, hidePicker: true, initialMode: 'file', onPacket: receive });
  cleanup.add(chain.onChange(updateSync));
  cleanup.add(() => { closed = true; clearTimeout(signalTimer); rx.destroy(); archive.destroy(); tx?.destroy(); });

  async function showAddress() {
    const addrs = await wallet.receiveAddresses(chain, 1);
    if (closed || transmitting) return;
    const packet = encodeReceiveCode(addrs, paymentLocator(chain));
    addressCode.hidden = false;
    addressCode.value = packetToText(packet);
    prepare(packet, 'lumen-endereco-radio', 'Código de recebimento pronto');
  }

  function preparePayment(payment, locator = payment.locator?.map(fromHex) ?? null) {
    const bytes = wallet.sentTx(payment.txidHex);
    if (!bytes) throw Error('Pagamento assinado indisponível');
    const audio = acousticPayment(chain, payment.txidHex, bytes);
    const { packet: file } = paymentEnvelope(chain, locator, payment.txidHex, bytes);
    prepare(audio, 'lumen-pagamento-radio', 'Pagamento assinado · pronto para transmitir', file);
  }

  const recent = action('Preparar último pagamento assinado por rádio', () => {
    const payment = wallet.state.sent.find(entry => entry.radio && (chain.mempool.has(entry.txidHex) || chain.txLoc.has(entry.txidHex)));
    if (payment) preparePayment(payment);
  }, { hidden: !wallet.state.sent.some(entry => entry.radio && (chain.mempool.has(entry.txidHex) || chain.txLoc.has(entry.txidHex))) });

  const sign = action('Assinar pagamento', async () => {
    if (closed || preparing || transmitting) return;
    preparing = true;
    sign.disabled = true;
    try {
      const raw = destination.value.trim();
      let addr, locator;
      if (/^lm1/i.test(raw)) addr = await addressFromText(raw);
      else {
        const code = decodePacket(textToPacket(raw));
        if (code.type !== PKT.RECEIVE || code.addrs.length !== 1) throw Error('Código de destino inválido');
        [addr] = code.addrs;
        locator = code.locator;
      }
      const value = parseLMN(amount.value);
      if (value <= 0) throw Error('Informe um valor maior que zero');
      const address = await addressToText(addr);
      if (closed || !await authorize(`Enviar ${fmtLMN(value)} LMN para ${address.slice(0, 9)}…${address.slice(-6)}`) || closed || wallet.locked) return;
      const plan = paymentFunding(chain, wallet, locator, value + fee);
      const { bytes, txidHex } = await wallet.pay(chain, addr, value, fee, { eligibleKeys: plan?.keys ?? null });
      const payment = wallet.state.sent.find(entry => entry.txidHex === txidHex);
      payment.radio = true;
      if (locator) payment.locator = locator.map(toHex);
      wallet.save();
      const accepted = await chain.addTx(bytes);
      if (!['aceita', 'duplicada', 'confirmada'].includes(accepted.status)) throw Error(accepted.reason || 'Transação assinada aguarda validação local');
      if (!closed) { preparePayment(payment, locator); recent.hidden = false; amount.value = ''; }
    } finally { preparing = false; sign.disabled = false; }
  });

  updateSync();
  return h('section', { class: 'screen radio-station' }, h('h2', { class: 'product-heading' }, 'Estação de rádio'),
    h('p', { class: 'whisper' }, 'Use a entrada e a saída de áudio de um rádio externo.'), radioStatus,
    h('div', { class: 'radio-actions' }, action('Pedir blocos', () => {
      prepare(radioRequest(chain, ctx.radioCursor), 'lumen-pedido-radio', 'Pedido de sincronização pronto');
    }), respond), rx.el,
    h('details', { class: 'scan-option' }, h('summary', {}, 'Receber pagamento por rádio'),
      action('Preparar meu código de recebimento', showAddress), addressCode,
      action('Copiar meu código', () => { if (addressCode.value) return copyText(addressCode.value); })),
    h('details', { class: 'scan-option' }, h('summary', {}, 'Enviar pagamento por rádio'), destination,
      h('label', { class: 'radio-actions' }, amount, 'LMN'), sign, recent),
    h('details', { class: 'scan-option' }, h('summary', {}, 'Importar pacote ou gravação'),
      action('Importar pacote .lumen', async () => {
        const file = await pickFile('.lumen,application/octet-stream');
        if (!file || closed) return;
        if (file.size > RADIO_FILE_BYTES) throw Error('Pacote acima do limite da estação');
        await receive(new Uint8Array(await file.arrayBuffer()), 'arquivo');
      }), archive.el), result, receiptButton, outgoing);
}
