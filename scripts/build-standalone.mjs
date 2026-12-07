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
const FILES = ['./', './index.html', './manifest.webmanifest', './icon.svg'];
// cache: 'reload' — buscar do servidor, nunca do cache HTTP do navegador (o GitHub Pages manda
// guardar por 10 min; sem isso a versão nova guardava a página VELHA).
self.addEventListener('install', (e) => { self.skipWaiting(); e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' }))))); });
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())));
// A página: com internet, sempre a mais nova (e guarda); sem internet (ou rede lenta), a guardada.
// O resto: guardado primeiro.
self.addEventListener('fetch', (e) => {
  const req = e.request;
  const path = new URL(req.url).pathname;
  if (req.mode === 'navigate' || path.endsWith('/') || path.endsWith('/index.html')) {
    e.respondWith((async () => {
      const cached = await caches.match('./index.html');
      try {
        const net = await Promise.race([fetch(req.url, { cache: 'no-store' }), new Promise((_, no) => setTimeout(() => no(new Error('lento')), cached ? 3500 : 15000))]);
        if (net.ok) { const c = await caches.open(CACHE); await c.put('./index.html', net.clone()); return net; }
      } catch { /* offline: usa a guardada */ }
      return cached || fetch(req);
    })());
    return;
  }
  e.respondWith(caches.match(req, { ignoreSearch: true }).then((r) => r || fetch(req)));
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
