import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { Chain } from '../src/core/chain.js';
import { KeyWallet, memoryKeyStore } from '../src/core/keys.js';
import { COIN, NET } from '../src/core/params.js';
import { encodeBlock, encodeHeader, hashMeetsTarget } from '../src/core/block.js';
import { encodeTxPacket } from '../src/core/packets.js';
import { packetToFrames, packetToText } from '../src/transport/optical.js';
import { packetArchive } from '../src/transport/archive.js';

const sender = new KeyWallet(memoryKeyStore());
const receiver = new KeyWallet(memoryKeyStore());
await sender.createNew();
await receiver.createNew();
await receiver.setPin('123456');
const chain = await new Chain(undefined, { clock: () => NET.genesisTime + 3600 }).init();
const coinbaseAddress = await sender.minerAddress();
for (let i = 1; i <= NET.coinbaseMaturity + 1; i++) {
  const tpl = await chain.template(coinbaseAddress);
  const header = { ...tpl.header, time: NET.genesisTime + i * NET.blockTime };
  for (let nonce = 0; ; nonce++) {
    new DataView(header.nonce.buffer).setUint32(0, nonce);
    if (hashMeetsTarget(createHash('sha256').update(encodeHeader(header)).digest(), tpl.target)) break;
  }
  assert.equal((await chain.addBlock(encodeBlock(header, tpl.txs))).status, 'aceito');
}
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
} finally { await browser.close(); server.close(); }
