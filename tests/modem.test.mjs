// Testes do modem acústico com canal simulado — rode com: node tests/modem.test.mjs
// Simula: taxa de amostragem diferente (48k → 44.1k), variação de velocidade de fita,
// ruído branco, eco de sala, volume baixo e oscilação (wow/flutter).
import assert from 'node:assert/strict';
import { modulate, AutoDemodulator, PROFILES, estimateSeconds } from '../src/transport/modem.js';
import { randomBytes, bytesEqual } from '../src/core/bytes.js';

function gaussian() {
  let u = 0, v = 0;
  while (!u) u = Math.random();
  while (!v) v = Math.random();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

/** Canal: reamostragem com velocidade variável + eco + ganho + ruído. */
function channel(x, srIn, srOut, { speed = 1, flutter = 0, snrDb = 20, gain = 1, echo = 0 }) {
  const out = [];
  let t = 0;
  const step = (srIn / srOut) * speed;
  for (let n = 0; t < x.length - 1; n++) {
    const wow = 1 + flutter * Math.sin((2 * Math.PI * 0.7 * n) / srOut);
    const i = Math.floor(t), f = t - i;
    out.push(x[i] * (1 - f) + x[i + 1] * f);
    t += step * wow;
  }
  const y = Float32Array.from(out);
  if (echo) {
    const d = Math.round(0.03 * srOut);
    for (let i = y.length - 1; i >= d; i--) y[i] += echo * y[i - d];
  }
  let p = 0;
  for (const v of y) p += v * v;
  p /= y.length;
  const noiseStd = Math.sqrt(p / 10 ** (snrDb / 10));
  for (let i = 0; i < y.length; i++) y[i] = gain * (y[i] + noiseStd * gaussian());
  return y;
}

function run(payload, profile, opts) {
  const tx = modulate(payload, profile, 48000, { volume: 0.6 });
  const rx = channel(tx, 48000, 44100, opts);
  const got = [];
  const errors = [];
  const d = new AutoDemodulator(44100, { onPacket: (b, p) => got.push({ b, p }), onError: (e) => errors.push(e) });
  d.setSensitivity(0.0005);
  for (let i = 0; i < rx.length; i += 512) d.push(rx.subarray(i, i + 512));
  return { got, errors };
}

const payload = randomBytes(363);
const cases = [
  ["fita 3% mais rápida", { speed: 1.03, snrDb: 15 }],
  ["fita 1% lenta + wow 1%", { speed: 0.99, flutter: 0.01, snrDb: 15 }],
  ['limpo', {}],
  ['ruído SNR 10 dB', { snrDb: 10 }],
  ['ruído SNR 6 dB', { snrDb: 6 }],
  ['volume baixo (-40 dB)', { gain: 0.01, snrDb: 15 }],
  ['eco de sala', { echo: 0.5, snrDb: 15 }],
  ['fita 2% mais rápida', { speed: 1.02, snrDb: 15 }],
  ['fita 2% mais lenta + wow 0,5%', { speed: 0.98, flutter: 0.005, snrDb: 15 }],
];

console.log('LUMEN — testes do modem (pacote de 363 bytes, 48 kHz → 44,1 kHz)');
let fail = 0;
for (const profile of Object.keys(PROFILES)) {
  console.log(`\n  Perfil ${PROFILES[profile].label} — ${(4 / PROFILES[profile].sym).toFixed(0)} bit/s, ~${estimateSeconds(363, profile).toFixed(1)} s por transação`);
  for (const [name, opts] of cases) {
    if (profile === 'rapido' && (opts.echo)) continue;
    const { got } = run(payload, profile, opts);
    const ok = got.length === 1 && bytesEqual(got[0].b, payload);
    if (!ok) fail++;
    console.log(`    ${ok ? '✓' : '✗'} ${name}${got[0] ? ` (detectado pelo perfil ${got[0].p})` : ''}`);
  }
}
assert.equal(fail, 0, `${fail} caso(s) falharam`);
console.log('\nTodos os casos do modem passaram.');
