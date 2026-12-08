#!/usr/bin/env node
// LUMEN — gera dist/lumen.html: UM arquivo HTML único, autocontido, que roda offline para sempre.
// Sem bundler externo, sem dependências: um mini-empacotador de módulos ES (~80 linhas).
//
//   node scripts/build-standalone.mjs
//
// Como funciona: cada módulo vira uma função registrada num mapa; `import { a } from './x.js'`
// vira `const { a } = __require('src/x.js')`; `export function a` vira `function a` + retorno.
// CSS e bibliotecas vendorizadas são embutidos inline. O resultado pode ir para pen drive,
// cartão SD, e-mail, IPFS… e abre com duplo clique (file://).

import { readFileSync, writeFileSync, mkdirSync, statSync } from 'node:fs';
import { dirname, join, posix, relative, resolve } from 'node:path';
import { createHash } from 'node:crypto';

const ROOT = resolve(dirname(new URL(import.meta.url).pathname), '..');
const ENTRY = 'src/main.js';
const OUT = join(ROOT, 'dist', 'lumen.html');

const modules = new Map(); // caminho → código transformado

const IMPORT_RE = /import\s*\{([\s\S]*?)\}\s*from\s*['"](.+?)['"];?/g;
const EXPORT_DECL_RE = /^export\s+(async\s+function|function|class|const|let)\s+([A-Za-z_$][\w$]*)/gm;
const EXPORT_LIST_RE = /^export\s*\{([^}]*)\};?\s*$/gm;

function load(path) {
  if (modules.has(path)) return;
  modules.set(path, null); // marca para evitar ciclos
  let code = readFileSync(join(ROOT, path), 'utf8');
  const exportsList = [];

  code = code.replace(IMPORT_RE, (_, names, spec) => {
    const target = posix.normalize(posix.join(posix.dirname(path), spec));
    load(target);
    const binds = names.split(',').map((s) => s.trim()).filter(Boolean).map((s) => s.replace(/\s+as\s+/, ': '));
    return `const { ${binds.join(', ')} } = __require(${JSON.stringify(target)});`;
  });
  code = code.replace(EXPORT_DECL_RE, (_, kind, name) => { exportsList.push(name); return `${kind} ${name}`; });
  code = code.replace(EXPORT_LIST_RE, (_, names) => {
    for (const n of names.split(',').map((s) => s.trim()).filter(Boolean)) exportsList.push(n.split(/\s+as\s+/).pop());
    return '';
  });
  if (/^\s*(import|export)\s/m.test(code)) throw new Error(`Sintaxe de import/export não suportada em ${path}`);
  const unique = [...new Set(exportsList)];
  modules.set(path, `__define(${JSON.stringify(path)}, function () {\n${code}\nreturn { ${unique.join(', ')} };\n});`);
}

load(ENTRY);
const BENCH='src/ui/audio-bench.js';load(BENCH);

const runtime = `(function () {
'use strict';
const __defs = new Map(), __cache = new Map();
function __define(p, f) { __defs.set(p, f); }
function __require(p) {
  if (!__cache.has(p)) { if (!__defs.has(p)) throw new Error('Módulo ausente: ' + p); __cache.set(p, __defs.get(p)()); }
  return __cache.get(p);
}
${[...modules.values()].join('\n\n')}
if(new URLSearchParams(location.search).get('lab')==='audio'){void __require(${JSON.stringify(BENCH)}).audioBench();}else{__require(${JSON.stringify(ENTRY)});}
})();`;

const esc = (s) => s.replace(/<\/script/gi, '<\\/script');
let html = readFileSync(join(ROOT, 'index.html'), 'utf8');
const css = readFileSync(join(ROOT, 'src/styles.css'), 'utf8');
html = html.replace(/<link rel="stylesheet" href="src\/styles.css" \/>/, () => `<style>\n${css}\n</style>`);
html = html.replace(/<script src="(src\/vendor\/[^"]+)"><\/script>/g, (_, p) => `<script>\n${esc(readFileSync(join(ROOT, p), 'utf8'))}\n</script>`);
html = html.replace(/<script type="module" src="src\/main.js"><\/script>/, () => `<script>\n${esc(runtime)}\n</script>`);
if (/src="src\/|href="src\//.test(html)) throw new Error('Sobrou referência a arquivo externo no HTML');

// Deterministic source/build fingerprint; not the final self-referential file hash.
const buildId=createHash('sha256').update(html).digest('hex').slice(0,16);
html=html.replace('</head>', '<meta name="lumen-build" content="'+buildId+'" />\n</head>');
mkdirSync(dirname(OUT), { recursive: true });
writeFileSync(OUT, html);
const sha = createHash('sha256').update(html).digest('hex');
writeFileSync(OUT + '.sha256', `${sha}  lumen.html\n`);
// Versão PWA para hospedar (GitHub Pages): index.html + service worker + manifest.
writeFileSync(join(ROOT, 'dist', 'index.html'), html);
writeFileSync(join(ROOT, 'dist', 'sw.js'), `// LUMEN service worker — guarda o app no aparelho para uso offline.
const CACHE = 'lumen-${sha.slice(0, 12)}';
const BUILD = '${buildId}';
const SCOPE = self.registration.scope;
const INDEX = new URL('index.html', SCOPE).href;
const ASSETS = ['manifest.webmanifest', 'icon.svg'].map(name => new URL(name, SCOPE).href);
self.addEventListener('install', (e) => e.waitUntil((async () => {
  const files = await Promise.all([INDEX, ...ASSETS].map(async url => {
    const source = new URL(url);
    source.searchParams.set('lumen-build', BUILD);
    const response = await fetch(source, { cache: 'no-store' });
    if (!response.ok || response.url !== source.href) throw Error('Arquivo público indisponível');
    return [url, response];
  }));
  const html = await files[0][1].clone().text();
  if (!html.includes('<meta name="lumen-build" content="' + BUILD + '" />')) throw Error('Versões da PWA divergentes');
  const cache = await caches.open(CACHE);
  await Promise.all(files.map(([url, response]) => cache.put(url, response)));
  await self.skipWaiting();
})()));
self.addEventListener('activate', (e) => e.waitUntil((async () => {
  const keys = await caches.keys();
  await Promise.all(keys.filter(k => k !== CACHE && /^lumen-[a-f0-9]{12}$/.test(k)).map(k => caches.delete(k)));
  await self.clients.claim();
})()));
async function navigation(request) {
  const cache = await caches.open(CACHE);
  const cached = await cache.match(INDEX);
  if (cached && self.navigator.onLine === false) return localDocument(cached);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), cached ? 3500 : 15000);
  try {
    const response = await fetch(request, { cache: 'no-store', signal: controller.signal });
    if (response.status < 500 || !cached) return response;
  } catch (error) {
    if (!cached) throw error;
  } finally { clearTimeout(timeout); }
  return localDocument(cached);
}
function localDocument(response) {
  // A navegação é para a URL pedida. A cópia foi armazenada a partir de uma URL com versão.
  const headers = new Headers(response.headers);
  headers.delete('content-encoding');
  headers.delete('content-length');
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}
self.addEventListener('fetch', (e) => {
  const request = e.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  url.hash = '';
  if (request.mode === 'navigate' && (url.href === INDEX || url.href === SCOPE)) e.respondWith(navigation(request));
  // Sharing the installed app uses the same verified copy as the manifest and icon.
  else if (url.href === INDEX || ASSETS.includes(url.href)) e.respondWith(caches.open(CACHE).then(c => c.match(request)).then(r => r || fetch(request)));
});
`);
writeFileSync(join(ROOT, 'dist', 'icon.svg'), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" rx="112" fill="#07080a"/><circle cx="256" cy="256" r="120" fill="#ffb547" opacity=".35"/><circle cx="256" cy="256" r="70" fill="#ffb547"/><circle cx="256" cy="256" r="30" fill="#fff8e6"/><path d="M120 170a170 170 0 000 172M392 170a170 170 0 010 172" stroke="#ffb547" stroke-width="18" fill="none" stroke-linecap="round"/><path d="M256 40v50M256 422v50" stroke="#7ef0ff" stroke-width="18" stroke-linecap="round"/></svg>`);
writeFileSync(join(ROOT, 'dist', 'manifest.webmanifest'), JSON.stringify({
  name: 'LUMEN', short_name: 'LUMEN', description: 'Dinheiro P2P offline em som e luz',
  start_url: './', display: 'standalone', background_color: '#07080a', theme_color: '#07080a',
  icons: [{ src: 'icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any maskable' }],
}, null, 2));

console.log(`✓ ${relative(ROOT, OUT)} — ${(statSync(OUT).size / 1024).toFixed(0)} KB, ${modules.size} módulos`);
console.log(`  SHA-256: ${sha}`);
console.log('  Abra com duplo clique, copie para um pen drive, rode offline para sempre.');
console.log('✓ dist/index.html + sw.js + manifest — versão PWA para hospedar (GitHub Pages)');
