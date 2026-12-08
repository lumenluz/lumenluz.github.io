import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { chromium, firefox, webkit, devices } from 'playwright';
import { Chain } from '../src/core/chain.js';
import { KeyWallet, memoryKeyStore } from '../src/core/keys.js';

const served = new Map([
  ['/', ['index.html', 'text/html']],
  ['/index.html', ['index.html', 'text/html']],
  ['/sw.js', ['sw.js', 'text/javascript']],
  ['/manifest.webmanifest', ['manifest.webmanifest', 'application/manifest+json']],
  ['/icon.svg', ['icon.svg', 'image/svg+xml']],
]);
let serverUnavailable = false;
const server = createServer(async (req, res) => {
  if (serverUnavailable) { req.socket.destroy(); return; }
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname === '/fixture' || url.searchParams.has('variant')) {
    res.setHeader('Content-Type', 'text/html');
    res.end('<title>Variante de teste</title>');
    return;
  }
  const entry = served.get(url.pathname);
  if (!entry) { res.writeHead(404).end(); return; }
  try {
    const [file, type] = entry;
    res.setHeader('Content-Type', type);
    res.end(await readFile(new URL(`../dist/${file}`, import.meta.url)));
  } catch { res.writeHead(500).end(); }
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const url = `http://127.0.0.1:${server.address().port}/`;
const wallet = new KeyWallet(memoryKeyStore());
await wallet.createNew();
await wallet.setPin('123456');
const walletRecord = JSON.stringify(wallet.state);
const walletKey = 'lumen.keys.teste-1';
const diagnosticKey = 'lumen.diagnostic.v1';
const genesis = await new Chain().init();
const initialBlock = { hex: genesis.genesisHex, bytes: [...genesis.tip.bytes], height: 0 };
const pinScreen = page => page.getByText('digite sua senha', { exact: true });
const enter = page => page.getByRole('button', { name: 'acender', exact: true });

async function openPin(page) {
  await enter(page).waitFor();
  assert.equal(await pinScreen(page).count(), 0, 'todo navegador começa na apresentação');
  await enter(page).click();
  await pinScreen(page).waitFor();
}

async function migrate(browser, version) {
  const ctx = await browser.newContext();
  try {
    const legacy = await ctx.newPage();
    await legacy.goto(`${url}fixture`);
    await legacy.evaluate(({ version, initialBlock, walletRecord, walletKey }) => new Promise((resolve, reject) => {
      localStorage.setItem(walletKey, walletRecord);
      const req = indexedDB.open('lumen-teste-1', version);
      req.onupgradeneeded = () => {
        req.result.createObjectStore('blocks', { keyPath: 'hex' }).put(initialBlock);
        if (version === 2) req.result.createObjectStore('pending', { keyPath: 'hex' });
      };
      req.onerror = () => reject(req.error);
      req.onsuccess = () => {
        window.legacy = req.result;
        window.legacy.onversionchange = () => { window.qaUpgradeStarted = true; };
        resolve();
      };
    }), { version, initialBlock, walletRecord, walletKey });

    const page = await ctx.newPage();
    await page.goto(url);
    await openPin(page);
    assert.ok(await page.getByRole('button', { name: 'Voltar ao universo' }).isDisabled());
    for (const digit of '12345') await page.getByRole('button', { name: digit, exact: true }).click();
    assert.equal(await page.locator('.pin-dots .on').count(), 5);
    assert.equal(await legacy.evaluate(() => !!window.qaUpgradeStarted), false);
    await page.getByRole('button', { name: '6', exact: true }).click();
    await page.getByRole('status').filter({ hasText: 'Feche as outras abas ou janelas do LUMEN' }).waitFor();
    assert.equal(await page.locator('.universe-live').count(), 0, 'a senha não pula a verificação local');
    await legacy.close();
    assert.equal(await page.evaluate(key => localStorage.getItem(key), walletKey), walletRecord);
    const records = await page.evaluate(() => new Promise((resolve, reject) => {
      const open = indexedDB.open('lumen-teste-1');
      open.onerror = () => reject(open.error);
      open.onsuccess = () => {
        const db = open.result;
        const rows = db.transaction('blocks').objectStore('blocks').getAll();
        rows.onsuccess = () => { resolve({ version: db.version, tables: [...db.objectStoreNames], blocks: rows.result }); db.close(); };
        rows.onerror = () => reject(rows.error);
      };
    }));
    assert.deepEqual(records, { version: 3, tables: ['blocks', 'payments'], blocks: [initialBlock] });
    await page.locator('.universe-live').waitFor();
    await page.evaluate(key => {
      localStorage.setItem(key, 'diagnóstico antigo');
      dispatchEvent(new CustomEvent('lumen:go', { detail: 'radio' }));
    }, diagnosticKey);
    await page.locator('.radio-station').waitFor();
    await page.evaluate(() => dispatchEvent(new CustomEvent('lumen:go', { detail: 'trancar' })));
    await pinScreen(page).waitFor();
    assert.equal(new URL(page.url()).hash, '');
    assert.equal(await page.evaluate(key => localStorage.getItem(key), diagnosticKey), null);
    assert.equal(await page.locator('.radio-station').count(), 0);
    await page.reload();
    await openPin(page);
    for (const digit of '123456') await page.getByRole('button', { name: digit, exact: true }).click();
    await page.locator('.universe-live').waitFor();
    await page.goto(`${url}fixture`);
    await page.goBack();
    await openPin(page);
  } finally { await ctx.close(); }
}

async function retryStorage(browser) {
  const ctx = await browser.newContext();
  try {
    await ctx.addInitScript(() => {
      if (!sessionStorage.getItem('qa-startup-retry')) {
        sessionStorage.setItem('qa-startup-retry', 'once');
        indexedDB.open = () => { throw new DOMException('QA storage denied', 'SecurityError'); };
      }
    });
    const page = await ctx.newPage();
    await page.goto(url);
    await enter(page).click();
    await page.getByText('Não foi possível abrir os dados locais do LUMEN.', { exact: true }).waitFor();
    await page.getByRole('button', { name: 'Tentar novamente' }).click();
    await page.getByRole('button', { name: 'acender', exact: true }).waitFor();
  } finally { await ctx.close(); }
}

async function cachedPublicFiles(browser, engine) {
  const ctx = await browser.newContext();
  try {
    const page = await ctx.newPage();
    await page.goto(`${url}fixture`);
    await page.evaluate(async ({ walletKey, walletRecord }) => {
      localStorage.setItem(walletKey, walletRecord);
      await caches.open('another-app');
      await caches.open('lumen-000000000000');
    }, { walletKey, walletRecord });
    await page.goto(url);
    await openPin(page);
    await page.waitForFunction(() => !!navigator.serviceWorker.controller);
    const build = await page.locator('meta[name=lumen-build]').getAttribute('content');
    await page.goto(`${url}?variant=uncached`);
    assert.equal(await page.title(), 'Variante de teste');
    const stored = await page.evaluate(async () => {
      const names = (await caches.keys()).sort();
      const cache = await caches.open(names.find(name => name.startsWith('lumen-')));
      const requests = (await cache.keys()).map(req => req.url).sort();
      const html = await (await cache.match('index.html')).text();
      return { names, requests, html };
    });
    assert.equal(stored.names.length, 2);
    assert.equal(stored.names[0], 'another-app');
    assert.match(stored.names[1], /^lumen-(?!0{12})[a-f0-9]{12}$/);
    assert.deepEqual(stored.requests, ['icon.svg', 'index.html', 'manifest.webmanifest'].map(file => url + file));
    assert.ok(stored.html.includes(`content="${build}"`));
    const verifyCached = async offline => {
      await offline.goto(`${url}#radio`);
      await openPin(offline);
      assert.equal(await offline.locator('meta[name=lumen-build]').getAttribute('content'), build);
      assert.equal(await offline.locator('.radio-station').count(), 0);
      const download = await offline.evaluate(async () => (await fetch('./index.html')).text());
      assert.equal(download, stored.html);
    };
    serverUnavailable = true;
    try {
      await verifyCached(await ctx.newPage());
      console.log('✓ PWA reabriu com o servidor fora do ar.');
    } finally { serverUnavailable = false; }
    // WebKit's Playwright offline switch produced an internal navigation error. The
    // socket shutdown above exercises its real service worker without that emulation.
    if (engine !== 'webkit') {
      await ctx.setOffline(true);
      await verifyCached(await ctx.newPage());
    }
  } finally { await ctx.close(); }
}

async function stalledStorage(browser) {
  const ctx = await browser.newContext();
  try {
    const page = await ctx.newPage();
    await page.clock.install();
    await page.addInitScript(() => {
      if (sessionStorage.getItem('qa.stalled')) return;
      sessionStorage.setItem('qa.stalled', '1');
      const open = indexedDB.open.bind(indexedDB);
      indexedDB.open = (name, ...args) => name === 'lumen-teste-1' ? {} : open(name, ...args);
    });
    await page.goto(url);
    await enter(page).click();
    await page.getByText('Lendo dados deste aparelho…', { exact: true }).waitFor();
    assert.ok(await page.getByRole('button', { name: 'Voltar', exact: true }).isVisible());
    await page.clock.fastForward(13_000);
    await page.getByText('A abertura dos dados locais está demorando.', { exact: true }).waitFor();
    assert.equal(await page.locator('.universe-live').count(), 0);
    await page.getByRole('button', { name: 'Voltar', exact: true }).click();
    await page.getByRole('button', { name: 'acender', exact: true }).waitFor();
  } finally { await ctx.close(); }
}

async function stalledLockedStorage(browser) {
  const ctx = await browser.newContext({ viewport: { width: 1087, height: 772 } });
  try {
    await ctx.addInitScript(({ walletKey, walletRecord }) => {
      if (sessionStorage.getItem('qa.stalled-lock')) return;
      sessionStorage.setItem('qa.stalled-lock', '1');
      localStorage.setItem(walletKey, walletRecord);
      const open = indexedDB.open.bind(indexedDB);
      window.qaChainOpens = 0;
      indexedDB.open = (name, ...args) => {
        if (name !== 'lumen-teste-1') return open(name, ...args);
        window.qaChainOpens++;
        return {};
      };
    }, { walletKey, walletRecord });
    const page = await ctx.newPage();
    await page.clock.install();
    await page.goto(url);
    await openPin(page);
    const retry = page.getByRole('button', { name: 'Tentar novamente' });
    assert.equal(await retry.isVisible(), false, 'retry must stay hidden before a slow or failed startup');
    await page.getByRole('button', { name: '1', exact: true }).click();
    assert.equal(await page.locator('.pin-dots .on').count(), 1);
    await page.keyboard.press('Backspace');
    assert.equal(await page.locator('.pin-dots .on').count(), 0);
    await page.clock.fastForward(4 * 60_000);
    assert.equal(await page.evaluate(() => window.qaChainOpens), 0, 'o PIN não espera pelos dados locais');
    await page.getByRole('button', { name: '1', exact: true }).click();
    assert.equal(await page.locator('.pin-dots .on').count(), 1);
    for (const digit of '23456') await page.getByRole('button', { name: digit, exact: true }).click();
    try { await page.locator('.startup').waitFor({ timeout: 15_000 }); }
    catch (error) { console.error('PIN startup state:', await page.locator('main.view').innerText()); throw error; }
    assert.equal(await page.evaluate(() => window.qaChainOpens), 1);
    assert.ok(await page.getByRole('button', { name: 'Voltar', exact: true }).isVisible());
    await page.clock.fastForward(13_000);
    await page.getByText('A abertura dos dados locais está demorando.', { exact: true }).waitFor();
    await retry.click();
    await openPin(page);
    assert.equal(await page.evaluate(key => localStorage.getItem(key), walletKey), walletRecord);
    for (const digit of '123456') await page.keyboard.press(digit);
    await page.locator('.universe-live').waitFor();
  } finally { await ctx.close(); }
}

async function pinRecovery(browser) {
  const ctx = await browser.newContext();
  try {
    const failuresKey = 'lumen.pin.fails';
    await ctx.addInitScript(({ walletKey, walletRecord, failuresKey }) => {
      localStorage.setItem(walletKey, walletRecord);
      localStorage.setItem(failuresKey, 'null');
      const deriveKey = crypto.subtle.deriveKey.bind(crypto.subtle);
      crypto.subtle.deriveKey = (...args) => new Promise(resolve => {
        window.resumePinVerification = () => resolve(deriveKey(...args));
        crypto.subtle.deriveKey = deriveKey;
      });
    }, { walletKey, walletRecord, failuresKey });
    const page = await ctx.newPage();
    await page.clock.install();
    await page.goto(url);
    await openPin(page);
    const pin = async digits => {
      for (const digit of digits) await page.getByRole('button', { name: digit, exact: true }).click();
    };
    await pin('123456');
    await page.waitForFunction(() => typeof window.resumePinVerification === 'function', null, { timeout: 2500 });
    await page.clock.fastForward(13_000);
    await page.getByText('A verificação da senha demorou. Tente de novo.', { exact: true }).waitFor();
    assert.equal(await page.locator('.pin-dots .on').count(), 0);
    assert.equal(await page.evaluate(key => localStorage.getItem(key), failuresKey), 'null');
    await page.evaluate(() => window.resumePinVerification());
    await pin('000000');
    await page.getByText('senha errada', { exact: true }).waitFor();
    assert.equal(await page.evaluate(key => JSON.parse(localStorage.getItem(key)).n, failuresKey), 1);
    assert.equal(await page.locator('.universe-live').count(), 0);
    await pin('123456');
    await page.locator('.universe-live').waitFor();
    assert.equal(await page.evaluate(key => localStorage.getItem(key), walletKey), walletRecord);
  } finally { await ctx.close(); }
}

async function pagedHistory(browser) {
  const ctx = await browser.newContext();
  try {
    const page = await ctx.newPage();
    await page.goto(`${url}fixture`);
    await page.evaluate(({ walletKey, walletRecord, initialBlock }) => new Promise((resolve, reject) => {
      localStorage.setItem(walletKey, walletRecord);
      const open = indexedDB.open('lumen-teste-1', 3);
      open.onupgradeneeded = () => {
        const blocks = open.result.createObjectStore('blocks', { keyPath: 'hex' });
        open.result.createObjectStore('payments', { keyPath: 'hex' });
        blocks.put(initialBlock);
        // Redundant archived records make the read cross page boundaries without changing the verified tip.
        for (let i = 1; i <= 130; i++) blocks.put({ ...initialBlock, hex: `archived-${i}`, height: 131 - i });
      };
      open.onerror = () => reject(open.error);
      open.onsuccess = () => { open.result.close(); resolve(); };
    }), { walletKey, walletRecord, initialBlock });
    await page.addInitScript(() => {
      window.qaBlockPages = [];
      const read = IDBObjectStore.prototype.getAll;
      IDBObjectStore.prototype.getAll = function (...args) {
        const request = read.apply(this, args);
        if (this.name === 'blocks') request.addEventListener('success', () => window.qaBlockPages.push(request.result.length));
        return request;
      };
    });
    await page.goto(url);
    await openPin(page);
    for (const digit of '123456') await page.getByRole('button', { name: digit, exact: true }).click();
    await page.locator('.universe-live').waitFor();
    assert.deepEqual(await page.evaluate(() => window.qaBlockPages), [64, 64, 3]);
    const painted = page.locator('.universe-canvas[data-chain-height]');
    await painted.waitFor();
    assert.equal(await painted.getAttribute('data-chain-height'), '0');
  } finally { await ctx.close(); }
}

async function sameJourney(browser, profile) {
  const { defaultBrowserType, ...device } = devices[profile];
  const reference = await readFile(new URL('../dist/index.html', import.meta.url), 'utf8');
  const build = /<meta name="lumen-build" content="([a-f0-9]+)"/.exec(reference)[1];
  const ctx = await browser.newContext(device);
  try {
    const page = await ctx.newPage();
    await page.goto(url);
    assert.equal(await page.locator('meta[name=lumen-build]').getAttribute('content'), build);
    await page.getByRole('button', { name: 'acender', exact: true }).click();
    for (const label of ['crie uma senha de 6 números', 'repita a senha']) {
      await page.getByText(label, { exact: true }).waitFor();
      for (const digit of '123456') await page.getByRole('button', { name: digit, exact: true }).click();
    }
    const rail = page.getByRole('navigation', { name: 'Controles do Universo' });
    await rail.waitFor();
    assert.deepEqual(await rail.locator('.material-command').evaluateAll(items => items.map(el => el.getAttribute('aria-label'))),
      ['Carteira', 'Internet do LUMEN', 'Operações', 'Estação de rádio', 'Mineração']);
    for (const [label, selector] of [['Transferir', '.product-send'], ['Receber', '.product-receive']]) {
      await page.getByRole('button', { name: label, exact: true }).click();
      const choices = page.locator(`${selector} .channel-choice button`);
      await choices.first().waitFor();
      assert.equal(await page.locator(selector).evaluate(el => getComputedStyle(el, '::before').content), 'none');
      assert.deepEqual(await choices.evaluateAll(items => items.map(el => el.getAttribute('aria-label'))), ['Som', 'QR', 'Gravação', 'Texto', 'Rádio']);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
      await page.getByRole('button', { name: 'Voltar ao universo', exact: true }).click();
    }
    if (profile === 'Pixel 7') {
      const devtools = await ctx.newCDPSession(page);
      await devtools.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    }
    await page.reload();
    await openPin(page);
    for (const digit of '123456') {
      const key = page.getByRole('button', { name: digit, exact: true });
      if (device.hasTouch) await key.tap();
      else await key.click();
    }
    await rail.waitFor();
    console.log(`✓ Mesma versão ${build} e mesma navegação em ${profile}.`);
  } finally { await ctx.close(); }
}

try {
  const engines = { chromium, firefox, webkit };
  for (const name of (process.env.LUMEN_STARTUP_BROWSERS || 'chromium').split(',')) {
    const browser = await engines[name].launch();
    try {
      for (const version of [1, 2]) await migrate(browser, version);
      await retryStorage(browser);
      await cachedPublicFiles(browser, name);
      await stalledStorage(browser);
      // The delayed-request injection covers the affected Chrome and Firefox paths.
      // WebKit exercises a real blocked IndexedDB upgrade in migrate above.
      if (name !== 'webkit') await stalledLockedStorage(browser);
      await pinRecovery(browser);
      if (name === 'chromium') await pagedHistory(browser);
      const profiles = { chromium: ['Desktop Chrome', 'Pixel 7'], firefox: ['Desktop Firefox'], webkit: ['iPhone 13'] };
      for (const profile of profiles[name]) await sameJourney(browser, profile);
      console.log(`✓ ${name} abriu carteiras antigas, recuperou falha de armazenamento e exigiu PIN na PWA offline.`);
    } finally { await browser.close(); }
  }
} finally { server.close(); }
