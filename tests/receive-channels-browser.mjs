import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { Chain } from '../src/core/chain.js';
import { KeyWallet, memoryKeyStore } from '../src/core/keys.js';
import { addressToText } from '../src/core/address.js';
import { fromBase64, randomBytes, toBase64 } from '../src/core/bytes.js';
import { COIN, NET } from '../src/core/params.js';
import { encodeBlock, encodeHeader, hashMeetsTarget } from '../src/core/block.js';
import { encodeTxPacket } from '../src/core/packets.js';
import { packetToFrames, packetToText } from '../src/transport/optical.js';
import { packetArchive } from '../src/transport/archive.js';
import { KIND_BLOCK, KIND_TX, makeEvent, RELAYS } from '../src/transport/nostr.js';
const schnorrSource = await readFile(new URL('../src/vendor/noble-schnorr.js', import.meta.url), 'utf8');
globalThis.nobleSchnorr = new Function(`${schnorrSource}; return nobleSchnorr;`)();

const sender = new KeyWallet(memoryKeyStore());
const receiver = new KeyWallet(memoryKeyStore());
await sender.createNew();
await receiver.createNew();
await receiver.setPin('123456');
const chain = await new Chain(undefined, { clock: () => NET.genesisTime + 3600 }).init();
const coinbaseAddress = await sender.minerAddress();
async function mineNext() {
  const tpl = await chain.template(coinbaseAddress);
  const header = { ...tpl.header, time: NET.genesisTime + (chain.height + 1) * NET.blockTime };
  for (let nonce = 0; ; nonce++) {
    new DataView(header.nonce.buffer).setUint32(0, nonce);
    if (hashMeetsTarget(createHash('sha256').update(encodeHeader(header)).digest(), tpl.target)) break;
  }
  assert.equal((await chain.addBlock(encodeBlock(header, tpl.txs))).status, 'aceito');
  return chain.tip;
}
for (let i = 1; i <= NET.coinbaseMaturity + 1; i++) await mineNext();
await sender.setPin('123456');
const senderBeforePayment = structuredClone(sender.state);
const address = (await receiver.receiveAddresses(chain, 1))[0];
const { bytes, txidHex } = await sender.pay(chain, address, COIN + 1, 1000);
const packet = encodeTxPacket(bytes);
const pcm = await packetArchive(packet, { profile: 'rapido', repeat: 1 });
const rows = chain.best.slice(1).map((hex, index) => ({ hex, height: index + 1, bytes: Array.from(chain.entries.get(hex).bytes) }));
const html = await readFile(new URL('../dist/index.html', import.meta.url));
const server = createServer((req, res) => {
  res.setHeader('Content-Type', 'text/html');
  res.end(req.url === '/fixture' ? '<title>LUMEN QA</title>' : html);
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const url = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });

async function internetPayment() {
  const a = await browser.newContext({ viewport: { width: 1087, height: 772 }, serviceWorkers: 'block' });
  const b = await browser.newContext({ viewport: { width: 320, height: 568 }, serviceWorkers: 'block' });
  const receivers = new Set();
  const publications = [];
  const relayKey = randomBytes(32);
  const errors = [];
  const deliver = (socket, event) => socket.send(JSON.stringify(['EVENT', 'lumen', event]));
  try {
    const start = async (context, wallet, receiving) => {
      await context.routeWebSocket(candidate => RELAYS.some(relay => new URL(relay).href === candidate.href), socket => {
        if (receiving) receivers.add(socket);
        socket.onClose(() => receivers.delete(socket));
        socket.onMessage(raw => {
          const [type, data] = JSON.parse(raw);
          if (type === 'REQ') socket.send(JSON.stringify(['EOSE', data]));
          if (type === 'EVENT' && data.kind === KIND_TX && !receiving) publications.push({ socket, event: data });
        });
      });
      const page = await context.newPage();
      page.on('pageerror', error => errors.push(error.message));
      await page.goto(`${url}/fixture`);
      await page.evaluate(({ wallet, rows, net }) => new Promise((resolve, reject) => {
        localStorage.setItem(`lumen.keys.${net}`, JSON.stringify(wallet));
        localStorage.setItem(`lumen.nostr.ok.${net}`, JSON.stringify(rows.map(row => row.hex)));
        const request = indexedDB.open(`lumen-${net}`, 3);
        request.onupgradeneeded = () => {
          const blocks = request.result.createObjectStore('blocks', { keyPath: 'hex' });
          request.result.createObjectStore('payments', { keyPath: 'hex' });
          for (const row of rows) blocks.put(row);
        };
        request.onsuccess = () => { request.result.close(); resolve(); };
        request.onerror = () => reject(request.error);
      }), { wallet, rows, net: NET.id });
      await page.goto(url);
      await page.getByRole('button', { name: 'acender', exact: true }).click();
      await page.getByText('digite sua senha', { exact: true }).waitFor();
      for (const digit of '123456') await page.keyboard.press(digit);
      await page.locator('.universe-live').waitFor();
      return page;
    };
    const [payer, payee] = await Promise.all([start(a, senderBeforePayment, false), start(b, receiver.state, true)]);
    await payee.getByRole('button', { name: 'Carteira', exact: true }).click();
    const shownAddress = await addressToText(address);
    await payee.getByText(shownAddress, { exact: true }).waitFor();
    assert.ok(await payee.getByRole('button', { name: 'Copiar endereço' }).isEnabled());
    await payee.getByRole('button', { name: 'Mostrar QR do endereço' }).click();
    await payee.getByRole('img', { name: 'QR do endereço da carteira' }).waitFor();
    await payee.getByRole('button', { name: 'Fechar carteira' }).click();
    await payee.getByRole('button', { name: 'Receber', exact: true }).click();
    await payee.getByText(shownAddress, { exact: true }).waitFor();
    await payee.getByRole('button', { name: 'Mostrar QR do endereço' }).click();
    const addressQR = await payee.getByRole('img', { name: 'QR do endereço da carteira' }).evaluate(canvas => canvas.toDataURL());
    assert.equal(receivers.size, 0, 'abrir a tela de recebimento preserva a escolha de internet');
    await payee.getByRole('button', { name: 'Ligar internet', exact: true }).click();
    await payee.getByText('Internet conectada', { exact: true }).waitFor();
    await payer.getByRole('button', { name: 'Transferir', exact: true }).click();
    const addressField = payer.getByLabel('Endereço do destinatário');
    await addressField.fill('lm1invalido');
    await payer.getByLabel('Valor em LMN').fill('1.25');
    await payer.getByRole('button', { name: 'Revisar envio' }).click();
    await payer.getByText('Confira o endereço LUMEN (lm1…).', { exact: true }).waitFor();
    await payer.evaluate(() => {
      navigator.mediaDevices.getUserMedia = async () => { throw new DOMException('Denied', 'NotAllowedError'); };
    });
    await payer.getByRole('button', { name: 'Ler QR do endereço' }).click();
    await payer.getByText('Câmera indisponível. Digite ou cole o endereço.', { exact: true }).waitFor();
    assert.equal(await addressField.inputValue(), 'lm1invalido');
    const invalidQR = await payee.evaluate(() => {
      const qr = window.qrcode(0, 'M');
      qr.addData('https://lumenluz.github.io/', 'Byte');
      qr.make();
      return qr.createDataURL(8, 32);
    });
    await payer.evaluate(invalid => {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 520;
      const g = canvas.getContext('2d');
      window.qaShowAddressQR = async source => {
        const image = new Image();
        image.src = source;
        await image.decode();
        window.qaAddressCamera.requestFrame();
        g.imageSmoothingEnabled = false;
        g.fillStyle = '#fff';
        g.fillRect(0, 0, 520, 520);
        g.drawImage(image, 110, 110, 300, 300);
      };
      navigator.mediaDevices.getUserMedia = async ({ video }) => {
        window.qaCameraFacing = video.facingMode;
        const stream = canvas.captureStream(12);
        window.qaAddressCamera = stream.getVideoTracks()[0];
        await window.qaShowAddressQR(invalid);
        return stream;
      };
    }, invalidQR);
    await payer.getByRole('button', { name: 'Ler QR do endereço' }).click();
    await payer.getByText('Confira o endereço LUMEN (lm1…).', { exact: true }).waitFor();
    await payer.getByRole('button', { name: 'Fechar câmera' }).click();
    await payer.waitForFunction(() => window.qaAddressCamera.readyState === 'ended');
    assert.equal(await addressField.inputValue(), 'lm1invalido');
    await payer.getByRole('button', { name: 'Ler QR do endereço' }).click();
    await payer.getByText('Confira o endereço LUMEN (lm1…).', { exact: true }).waitFor();
    await payer.evaluate(qr => window.qaShowAddressQR(qr), addressQR);
    await payer.waitForFunction(text => document.querySelector('.payment-recipient input')?.value === text, shownAddress);
    await payer.waitForFunction(() => window.qaAddressCamera.readyState === 'ended');
    assert.equal(await payer.evaluate(() => window.qaCameraFacing), 'environment');
    assert.equal(await payer.locator('.pin-sheet').count(), 0);
    assert.equal(publications.length, 0);
    await payer.getByRole('button', { name: 'Revisar envio' }).click();
    await payer.getByText('1,25 LMN', { exact: true }).waitFor();
    await payer.getByText('Taxa 0,0001 LMN · Total 1,2501 LMN', { exact: true }).waitFor();
    await payer.getByRole('button', { name: 'Enviar', exact: true }).click();
    await payer.getByText('Conecte a internet para enviar.', { exact: true }).waitFor();
    assert.equal(publications.length, 0);
    await payer.getByRole('button', { name: 'Ligar internet', exact: true }).click();
    await payer.getByText('Internet conectada', { exact: true }).waitFor();
    await payer.getByRole('button', { name: 'Enviar', exact: true }).click();
    for (const digit of '123456') await payer.locator('.pin-sheet').getByRole('button', { name: digit, exact: true }).click();
    const sent = payer.locator('.transaction-record');
    await sent.getByText('Aguardando publicação', { exact: true }).waitFor();
    for (let i = 0; i < 50 && !publications.length; i++) await new Promise(resolve => setTimeout(resolve, 100));
    assert.ok(publications.length, 'o relay recebe os bytes assinados');
    const payment = publications[0].event;
    const accepted = await chain.addTx(fromBase64(payment.content));
    assert.equal(accepted.status, 'aceita');
    assert.equal(await sent.getAttribute('data-txid'), accepted.txidHex);
    for (const { socket, event } of publications) socket.send(JSON.stringify(['OK', event.id, true, '']));
    for (const socket of receivers) deliver(socket, payment);
    await sent.getByText('Publicado', { exact: true }).waitFor();
    await sent.locator('.record-confirmations', { hasText: '0 confirmações' }).waitFor();
    await payee.getByText('+1,25 LMN · 0 confirmações', { exact: true }).waitFor();
    assert.ok(await payee.getByRole('button', { name: 'Copiar endereço' }).isDisabled());
    assert.ok(await payee.getByRole('button', { name: 'Mostrar QR do endereço' }).isDisabled());
    assert.equal(await payee.getByRole('img', { name: 'QR do endereço da carteira' }).count(), 0);
    await payee.getByRole('button', { name: 'Ver transação' }).click();
    const received = payee.locator('.transaction-record');
    assert.equal(await received.getAttribute('data-txid'), accepted.txidHex);
    for (const count of [1, 2]) {
      const tip = await mineNext();
      const block = await makeEvent(relayKey, KIND_BLOCK, [['t', `lumen-${NET.id}`], ['x', tip.hex], ['h', String(tip.height)]], toBase64(tip.bytes));
      for (const socket of [...receivers, ...publications.map(p => p.socket)]) deliver(socket, block);
      const label = count === 1 ? '1 confirmação' : '2 confirmações';
      await Promise.all([sent.getByText(label, { exact: true }).waitFor(), received.getByText(label, { exact: true }).waitFor()]);
    }
    await payee.getByRole('button', { name: 'Voltar ao saldo' }).click();
    await payee.getByRole('button', { name: 'Receber', exact: true }).click();
    await payee.getByRole('button', { name: 'Copiar endereço' }).waitFor();
    await payee.waitForFunction(previous => {
      const current = document.querySelector('.wallet-address-card code')?.textContent;
      return current?.startsWith('lm1') && current !== previous;
    }, shownAddress);
    assert.deepEqual(errors, []);
    console.log('✓ Internet: QR do endereço, leitura pela câmera, revisão da taxa, PIN, publicação, 0 → 1 → 2 confirmações e novo endereço.');
  } finally { await Promise.all([a.close(), b.close()]); }
}

try {
  for (const channel of ['QR', 'Texto', 'Gravação', 'Rádio']) {
    const ctx = await browser.newContext({ viewport: { width: 320, height: 568 }, permissions: ['camera'], serviceWorkers: 'block' });
    try {
      await ctx.addInitScript(() => {
        const NativeWorker = window.Worker;
        window.qaWorkers = 0;
        window.Worker = class extends NativeWorker {
          constructor(...args) { super(...args); window.qaWorkers++; }
        };
      });
      const p = await ctx.newPage();
      const errors = [];
      p.on('pageerror', error => errors.push(error.message));
      await p.goto(`${url}/fixture`);
      await p.evaluate(({ wallet, rows }) => new Promise((resolve, reject) => {
        localStorage.setItem('lumen.keys.teste-1', JSON.stringify(wallet));
        const open = indexedDB.open('lumen-teste-1', 3);
        open.onupgradeneeded = () => {
          const table = open.result.createObjectStore('blocks', { keyPath: 'hex' });
          open.result.createObjectStore('payments', { keyPath: 'hex' });
          for (const row of rows) table.put(row);
        };
        open.onsuccess = () => { open.result.close(); resolve(); };
        open.onerror = () => reject(open.error);
      }), { wallet: receiver.state, rows: channel === 'Rádio' ? [] : rows });
      await p.goto(url);
      await p.getByRole('button',{name:'acender',exact:true}).click();
      await p.getByText('digite sua senha',{exact:true}).waitFor();
      for (const digit of '123456') await p.getByRole('button',{name:digit,exact:true}).click();
      await p.getByRole('button',{name:'Receber',exact:true}).click();
      await p.locator('.channel-choice').getByRole('button',{name:channel,exact:true}).click();

      const upload = async (button, data, name, mimeType) => {
        const [chooser] = await Promise.all([p.waitForEvent('filechooser'), button.click()]);
        await chooser.setFiles({ name, mimeType, buffer:Buffer.from(data) });
      };
      if (channel === 'QR') {
        await p.evaluate(frames => {
          navigator.mediaDevices.getUserMedia = async () => {
            const canvas = document.createElement('canvas');
            canvas.width = canvas.height = 520;
            const g = canvas.getContext('2d');
            let index = frames.length - 1;
            const draw = () => {
              const qr = window.qrcode(0, 'M');
              qr.addData(frames[index], 'Byte'); qr.make();
              index = (index + frames.length - 1) % frames.length;
              const count = qr.getModuleCount(), cell = Math.floor(370 / (count + 8));
              const offset = Math.floor((520 - count * cell) / 2);
              g.fillStyle = '#fff'; g.fillRect(0, 0, 520, 520); g.fillStyle = '#000';
              for (let y = 0; y < count; y++) for (let x = 0; x < count; x++) {
                if (qr.isDark(y, x)) g.fillRect(offset + x * cell, offset + y * cell, cell, cell);
              }
            };
            draw(); const stream = canvas.captureStream(12);
            window.qaCamera = stream.getVideoTracks()[0];
            const timer = setInterval(() => { if (window.qaCamera.readyState === 'ended') clearInterval(timer); else draw(); }, 280);
            return stream;
          };
        }, packetToFrames(packet));
        await p.getByRole('button',{name:'Ler pagamento por QR'}).click();
      } else if (channel === 'Texto') {
        await p.getByRole('button',{name:'Colar pagamento'}).click();
        await p.locator('.rx textarea').fill('código inválido');
        await p.getByTitle('Ler',{exact:true}).click();
        assert.equal(await p.locator('.transaction-record').count(),0);
        await p.locator('.rx textarea').fill(packetToText(packet));
        await p.getByTitle('Ler',{exact:true}).click();
      } else if (channel === 'Gravação') {
        await p.getByRole('button',{name:'Ler gravação'}).click();
        await upload(p.getByText('.wav · .mp3 · gravação',{exact:true}), await pcm.blob.arrayBuffer(), 'pagamento.wav', 'audio/wav');
      } else {
        await p.getByText('Importar pacote ou gravação',{exact:true}).click();
        await upload(p.getByRole('button',{name:'Importar pacote .lumen'}), packet, 'pagamento.lumen', 'application/octet-stream');
        await p.getByText('Pagamento guardado · aguardando validação',{exact:true}).waitFor();
        await upload(p.getByRole('button',{name:'Importar pacote .lumen'}), packet, 'pagamento.lumen', 'application/octet-stream');
        await p.getByRole('button',{name:'Ver pagamento recebido'}).click();
      }

      const record = p.locator('.transaction-record');
      await record.waitFor();
      assert.equal(await record.getAttribute('data-txid'), txidHex);
      const status = await record.getAttribute('data-receipt-status');
      if (channel === 'Rádio') assert.equal(status, 'waiting');
      else assert.ok(['received', 'included'].includes(status));
      assert.equal(await record.locator('.record-value').innerText(), channel === 'Rádio' ? '1,00000001 LMN' : '+1,00000001 LMN');
      assert.equal(await record.locator('.transaction-record-state').isVisible(), false);
      assert.equal(await p.locator('.top .net').isVisible(), false);
      assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await record.getByText('Detalhes da transação',{exact:true}).click();
      assert.equal(await record.locator('code').innerText(), txidHex);
      if (channel === 'QR') await p.waitForFunction(() => window.qaCamera?.readyState === 'ended');
      await p.getByRole('button',{name:'Voltar ao saldo'}).click();
      await p.locator('.universe-live').waitFor();
      if (channel === 'Texto') {
        await p.waitForTimeout(4500);
        assert.equal(await p.evaluate(() => window.qaWorkers), 0, 'um pagamento recebido jamais inicia mineração automática');
      }
      assert.deepEqual(errors, []);
      console.log(`✓ ${channel} chegou ao mesmo comprovante com valor exato e detalhes sob demanda.`);
    } finally { await ctx.close(); }
  }
  await internetPayment();
} finally { await browser.close(); server.close(); }
