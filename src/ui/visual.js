// LUMEN — visuais gerados no próprio aparelho (canvas). Nenhuma imagem externa.
import { TONES, NUM_TONES } from '../transport/modem.js';
import { fromHex } from '../core/bytes.js';

const DPR = () => Math.min(2, window.devicePixelRatio || 1);
const REDUCED = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/** Gerador determinístico a partir de bytes (posições estáveis por nota). */
function seeded(bytes) {
  let s = (bytes[0] << 24 | bytes[1] << 16 | bytes[2] << 8 | bytes[3]) >>> 0 || 1;
  return () => { s ^= s << 13; s >>>= 0; s ^= s >> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
}

// =====================================================================
// COSMOS — o fundo infinito: três camadas de estrelas com paralaxe,
// nebulosas tênues em âmbar e ciano, e estrelas cadentes raras.
// =====================================================================
export class Cosmos {
  constructor(canvas) {
    this.c = canvas;
    this.g = canvas.getContext('2d');
    this.px = 0; this.py = 0; this.tx = 0; this.ty = 0;
    this.bursts = [];
    this.meteors = [];
    this.t = 0;
    this._resize();
    addEventListener('resize', () => this._resize());
    addEventListener('pointermove', (e) => { this.tx = (e.clientX / innerWidth - 0.5); this.ty = (e.clientY / innerHeight - 0.5); });
    addEventListener('deviceorientation', (e) => { if (e.gamma != null) { this.tx = e.gamma / 90; this.ty = (e.beta - 45) / 90; } });
    const loop = () => { this._draw(); requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
  }

  _resize() {
    const d = DPR();
    this.w = innerWidth; this.h = innerHeight;
    this.c.width = this.w * d; this.c.height = this.h * d;
    this.g.setTransform(d, 0, 0, d, 0, 0);
    const area = this.w * this.h;
    this.layers = [0.15, 0.4, 1].map((depth, li) => Array.from({ length: Math.round(area / [1400, 4200, 16000][li]) }, () => ({
      x: Math.random() * this.w, y: Math.random() * this.h,
      r: (0.3 + Math.random() * [0.5, 0.8, 1.3][li]),
      a: 0.25 + Math.random() * 0.75, tw: Math.random() * Math.PI * 2, sp: 0.4 + Math.random() * 1.6,
      hue: Math.random() < 0.12 ? 38 : Math.random() < 0.1 ? 190 : 0,
      depth,
    })));
    // nebulosas pré-renderizadas (barato por frame)
    const n = document.createElement('canvas');
    n.width = this.w; n.height = this.h;
    const ng = n.getContext('2d');
    const blob = (x, y, r, col) => { const gr = ng.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, col); gr.addColorStop(1, 'transparent'); ng.fillStyle = gr; ng.fillRect(0, 0, this.w, this.h); };
    blob(this.w * 0.5, -this.h * 0.15, this.h * 0.9, 'rgba(255,170,60,0.10)');
    blob(this.w * 0.95, this.h * 0.25, this.h * 0.55, 'rgba(110,220,255,0.05)');
    blob(this.w * 0.05, this.h * 0.95, this.h * 0.7, 'rgba(140,90,255,0.05)');
    this.nebula = n;
  }

  /** Explosão de luz (nota minerada / recebida). */
  burst(x = this.w / 2, y = this.h * 0.42, color = '255,200,110') { this.bursts.push({ x, y, t: 0, color }); }

  _draw() {
    const { g, w, h } = this;
    const still = REDUCED();
    this.t += still ? 0 : 1;
    this.px += (this.tx - this.px) * 0.03; this.py += (this.ty - this.py) * 0.03;
    g.fillStyle = '#020306'; g.fillRect(0, 0, w, h);
    g.drawImage(this.nebula, -this.px * 30, -this.py * 30);
    for (const layer of this.layers) {
      for (const s of layer) {
        if (!still) { s.y += 0.02 * s.depth; if (s.y > h + 2) { s.y = -2; s.x = Math.random() * w; } }
        const x = (s.x - this.px * 60 * s.depth + w) % w, y = (s.y - this.py * 60 * s.depth + h) % h;
        const a = s.a * (0.65 + 0.35 * Math.sin(this.t * 0.02 * s.sp + s.tw));
        g.fillStyle = s.hue ? `hsla(${s.hue},100%,75%,${a})` : `rgba(235,240,255,${a})`;
        if (s.r > 1.1) { g.shadowColor = g.fillStyle; g.shadowBlur = 6; }
        g.beginPath(); g.arc(x, y, s.r, 0, 6.283); g.fill();
        g.shadowBlur = 0;
      }
    }
    if (!still && Math.random() < 0.003) this.meteors.push({ x: Math.random() * w, y: Math.random() * h * 0.5, vx: 6 + Math.random() * 4, vy: 2 + Math.random() * 2, life: 1 });
    this.meteors = this.meteors.filter((m) => {
      const gr = g.createLinearGradient(m.x, m.y, m.x - m.vx * 14, m.y - m.vy * 14);
      gr.addColorStop(0, `rgba(255,240,210,${m.life})`); gr.addColorStop(1, 'transparent');
      g.strokeStyle = gr; g.lineWidth = 1.2; g.beginPath(); g.moveTo(m.x, m.y); g.lineTo(m.x - m.vx * 14, m.y - m.vy * 14); g.stroke();
      m.x += m.vx; m.y += m.vy; m.life -= 0.012;
      return m.life > 0;
    });
    this.bursts = this.bursts.filter((b) => {
      b.t += 1;
      const p = b.t / 90;
      g.strokeStyle = `rgba(${b.color},${(1 - p) * 0.8})`;
      g.lineWidth = 2 * (1 - p) + 0.3;
      for (const k of [1, 0.6]) { g.beginPath(); g.arc(b.x, b.y, p * Math.max(w, h) * 0.6 * k, 0, 6.283); g.stroke(); }
      const gr = g.createRadialGradient(b.x, b.y, 0, b.x, b.y, 220 * (1 - p) + 1);
      gr.addColorStop(0, `rgba(${b.color},${0.5 * (1 - p)})`); gr.addColorStop(1, 'transparent');
      g.fillStyle = gr; g.fillRect(0, 0, w, h);
      return p < 1;
    });
  }
}

// =====================================================================
// CONSTELAÇÃO — cada nota sua é uma estrela. Brilho = valor. Posição = ID.
// =====================================================================
export class Constellation {
  constructor(canvas, notes, onPick) {
    this.c = canvas; this.notes = notes; this.onPick = onPick; this.sel = null; this.t = 0;
    this.stars = notes.map((n) => {
      const rnd = seeded(fromHex(n.id.slice(0, 8)));
      // estrelas pendentes (a confirmar) aparecem apagadas
      return { n, a: rnd() * Math.PI * 2, d: 0.3 + rnd() * 0.7, size: 3 + Math.log2(n.value + 1) * 2, ph: rnd() * 6.28 };
    }).sort((x, y) => x.a - y.a);
    canvas.addEventListener('click', (e) => this._click(e));
    this._raf = requestAnimationFrame(() => this._draw());
  }

  _pos(s, w, h) {
    const R = Math.min(w, h) * 0.46;
    const a = s.a + this.t * 0.0004;
    return [w / 2 + Math.cos(a) * R * s.d, h / 2 + Math.sin(a) * R * s.d * 0.62];
  }

  _click(e) {
    const r = this.c.getBoundingClientRect();
    const x = e.clientX - r.left, y = e.clientY - r.top;
    let best = null, bd = 28;
    for (const s of this.stars) { const [sx, sy] = this._pos(s, r.width, r.height); const d = Math.hypot(sx - x, sy - y); if (d < bd) { bd = d; best = s; } }
    this.sel = best; this.onPick?.(best?.n || null);
  }

  _draw() {
    const c = this.c, d = DPR();
    const w = c.clientWidth, h = c.clientHeight;
    if (c.width !== w * d) { c.width = w * d; c.height = h * d; }
    const g = c.getContext('2d');
    g.setTransform(d, 0, 0, d, 0, 0);
    g.clearRect(0, 0, w, h);
    if (!REDUCED()) this.t++;
    const pts = this.stars.map((s) => this._pos(s, w, h));
    // elos de luz entre as estrelas
    if (pts.length > 1) {
      g.strokeStyle = 'rgba(255,190,110,0.14)'; g.lineWidth = 0.7;
      g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
      if (pts.length > 2) g.closePath();
      g.stroke();
    }
    this.stars.forEach((s, i) => {
      const [x, y] = pts[i];
      const pulse = 1 + 0.18 * Math.sin(this.t * 0.03 + s.ph);
      const R = s.size * pulse;
      g.globalAlpha = s.n.dim ? 0.4 : 1;
      const gr = g.createRadialGradient(x, y, 0, x, y, R * 7);
      gr.addColorStop(0, 'rgba(255,214,150,0.55)'); gr.addColorStop(1, 'transparent');
      g.fillStyle = gr; g.beginPath(); g.arc(x, y, R * 7, 0, 6.283); g.fill();
      g.fillStyle = '#fff6e2'; g.beginPath(); g.arc(x, y, R * 0.7, 0, 6.283); g.fill();
      g.strokeStyle = 'rgba(255,230,190,0.35)'; g.lineWidth = 0.6;
      g.beginPath(); g.moveTo(x - R * 3.2, y); g.lineTo(x + R * 3.2, y); g.moveTo(x, y - R * 3.2); g.lineTo(x, y + R * 3.2); g.stroke();
      if (this.sel === s) { g.strokeStyle = 'rgba(126,240,255,0.9)'; g.lineWidth = 1; g.beginPath(); g.arc(x, y, R * 4 + 4, 0, 6.283); g.stroke(); }
      g.globalAlpha = 1;
    });
    this._raf = requestAnimationFrame(() => this._draw());
  }

  destroy() { cancelAnimationFrame(this._raf); }
}

// =====================================================================
// ORBE — o núcleo da mineração. Gira mais rápido quanto mais hashes.
// =====================================================================
export class MinerOrb {
  constructor(canvas) {
    this.c = canvas; this.energy = 0; this.target = 0; this.t = 0; this.flash = 0;
    this.parts = Array.from({ length: 90 }, () => ({ a: Math.random() * 6.283, r: 0.55 + Math.random() * 0.5, s: 0.4 + Math.random(), z: Math.random() }));
    this.sats = [];   // cada bloco achado nesta sessão vira uma estrela orbitando o núcleo
    this.sparks = []; // fagulhas da explosão de um bloco novo
    this._raf = requestAnimationFrame(() => this._draw());
  }

  set running(v) { this.target = v ? 1 : 0; }
  /** Bloco achado: explosão de fagulhas e uma estrela nova que passa a orbitar o núcleo. */
  found(seedHex = '') {
    this.flash = 1;
    const b = seedHex ? fromHex(seedHex.slice(0, 8).padEnd(8, '0')) : Uint8Array.of(Math.random() * 255, 9, 9, 9);
    const n = this.sats.length;
    this.sats.push({ a: (b[0] / 255) * 6.283, r: 1.12 + (n % 4) * 0.13 + (b[1] / 255) * 0.06, tilt: 0.38 + (b[2] / 255) * 0.3, s: 0.5 + (b[3] / 255) * 0.7, born: this.t });
    this.sparks = Array.from({ length: 70 }, () => ({ a: Math.random() * 6.283, v: 1.5 + Math.random() * 4.5, life: 1, hue: 35 + Math.random() * 25 }));
  }

  _draw() {
    const c = this.c, d = DPR();
    const w = c.clientWidth, h = c.clientHeight;
    if (c.width !== w * d) { c.width = w * d; c.height = h * d; }
    const g = c.getContext('2d');
    g.setTransform(d, 0, 0, d, 0, 0);
    g.clearRect(0, 0, w, h);
    this.energy += (this.target - this.energy) * 0.04;
    this.t += 1 + this.energy * 6;
    this.flash *= 0.94;
    const cx = w / 2, cy = h / 2, R = Math.min(w, h) * 0.34;
    const e = this.energy;
    // halo
    const halo = g.createRadialGradient(cx, cy, R * 0.1, cx, cy, R * 1.6);
    halo.addColorStop(0, `rgba(255,190,90,${0.18 + e * 0.25 + this.flash * 0.6})`);
    halo.addColorStop(1, 'transparent');
    g.fillStyle = halo; g.fillRect(0, 0, w, h);
    // anéis orbitais (como um átomo de luz)
    for (let i = 0; i < 3; i++) {
      g.save(); g.translate(cx, cy); g.rotate(this.t * 0.002 * (i + 1) * (i % 2 ? -1 : 1) + i);
      g.scale(1, 0.32 + i * 0.12);
      g.strokeStyle = `rgba(255,200,130,${0.18 + e * 0.35})`; g.lineWidth = 0.8;
      g.setLineDash(e > 0.1 ? [2, 6 + i * 3] : []);
      g.beginPath(); g.arc(0, 0, R * (1 + i * 0.16), 0, 6.283); g.stroke();
      g.restore();
    }
    g.setLineDash([]);
    // partículas (hashes em voo)
    for (const p of this.parts) {
      p.a += 0.002 * p.s * (1 + e * 8);
      const rr = R * p.r * (1 - e * 0.25 * Math.sin(this.t * 0.01 + p.z * 6));
      const x = cx + Math.cos(p.a) * rr, y = cy + Math.sin(p.a) * rr * 0.62;
      g.fillStyle = `rgba(255,${200 + p.z * 55},${150 + p.z * 100},${0.15 + e * 0.7 * p.z})`;
      g.fillRect(x, y, 1.4, 1.4);
    }
    // estrelas conquistadas, orbitando o núcleo
    for (const st of this.sats) {
      const age = Math.min(1, (this.t - st.born) / 60);
      const a = st.a + this.t * 0.0016 * st.s;
      const x = cx + Math.cos(a) * R * st.r, y = cy + Math.sin(a) * R * st.r * st.tilt;
      const rr = 3.2 * age;
      const gl = g.createRadialGradient(x, y, 0, x, y, 18 * age + 1);
      gl.addColorStop(0, 'rgba(255,225,170,0.9)'); gl.addColorStop(1, 'transparent');
      g.fillStyle = gl; g.beginPath(); g.arc(x, y, 18 * age + 1, 0, 6.283); g.fill();
      g.fillStyle = '#fffaf0'; g.beginPath(); g.arc(x, y, rr, 0, 6.283); g.fill();
      g.strokeStyle = 'rgba(255,235,200,0.35)'; g.lineWidth = 0.6;
      g.beginPath(); g.moveTo(x - 9 * age, y); g.lineTo(x + 9 * age, y); g.moveTo(x, y - 9 * age); g.lineTo(x, y + 9 * age); g.stroke();
    }
    // fagulhas de um bloco novo
    this.sparks = this.sparks.filter((p) => {
      p.life -= 0.018;
      const d = R * 0.4 + (1 - p.life) * R * p.v * 0.45;
      g.fillStyle = `hsla(${p.hue},100%,75%,${Math.max(0, p.life)})`;
      g.fillRect(cx + Math.cos(p.a) * d, cy + Math.sin(p.a) * d * 0.8, 2, 2);
      return p.life > 0;
    });
    // núcleo
    const core = g.createRadialGradient(cx, cy, 0, cx, cy, R * 0.42);
    core.addColorStop(0, '#fffaf0');
    core.addColorStop(0.25, `rgba(255,214,150,${0.85})`);
    core.addColorStop(0.6, `rgba(255,170,60,${0.35 + e * 0.3})`);
    core.addColorStop(1, 'transparent');
    g.fillStyle = core;
    g.beginPath(); g.arc(cx, cy, R * (0.42 + 0.03 * Math.sin(this.t * 0.05) * e + this.flash * 0.3), 0, 6.283); g.fill();
    this._raf = requestAnimationFrame(() => this._draw());
  }

  destroy() { cancelAnimationFrame(this._raf); }
}

/** Selo generativo (guilhoché) — impressão digital visual de cada nota. */
export function drawNoteSeal(canvas, idHex, size = 96) {
  const dpr = DPR();
  canvas.width = size * dpr; canvas.height = size * dpr;
  canvas.style.width = `${size}px`; canvas.style.height = `${size}px`;
  const g = canvas.getContext('2d');
  g.scale(dpr, dpr);
  const b = fromHex(idHex.slice(0, 64));
  const cx = size / 2, cy = size / 2;
  const hue = (b[4] / 255) * 28 + 24;
  const petals = 5 + (b[5] % 9);
  const turns = 2 + (b[6] % 5);
  const inner = 0.18 + (b[7] / 255) * 0.25;
  g.lineWidth = 0.55;
  for (let ring = 0; ring < 4; ring++) {
    g.strokeStyle = `hsla(${hue + ring * 10}, 95%, ${66 - ring * 6}%, ${0.85 - ring * 0.15})`;
    g.beginPath();
    const R = size * (0.46 - ring * 0.07);
    const phase = (b[8 + ring] / 255) * Math.PI * 2;
    for (let i = 0; i <= 720; i++) {
      const t = (i / 720) * Math.PI * 2 * turns;
      const r = R * (1 - inner + inner * Math.cos(petals * t / turns + phase) * Math.sin(t * (1 + ring * 0.5)));
      const x = cx + r * Math.cos(t), y = cy + r * Math.sin(t);
      i ? g.lineTo(x, y) : g.moveTo(x, y);
    }
    g.stroke();
  }
  g.fillStyle = `hsl(${hue}, 100%, 80%)`;
  g.beginPath(); g.arc(cx, cy, 1.8, 0, Math.PI * 2); g.fill();
}

/** Escada de 17 tons + cascata do que o microfone ouve. */
export class Spectrum {
  constructor(canvas) {
    this.canvas = canvas;
    this.levels = new Float32Array(NUM_TONES);
    this.best = -1;
    this.history = [];
    this.sr = 48000;
    this._raf = requestAnimationFrame(() => this._draw());
  }

  feed(mag, rms, frac, best) {
    const nfft = mag.length * 2;
    const ref = (nfft * 0.7 / 4) ** 2;
    for (let k = 0; k < NUM_TONES; k++) {
      const bin = Math.round((TONES[k] * nfft) / this.sr);
      let m = 0;
      for (let j = bin - 1; j <= bin + 1; j++) if (mag[j] > m) m = mag[j];
      const db = 10 * Math.log10(m / ref + 1e-12);
      this.levels[k] = Math.max(this.levels[k] * 0.82, Math.max(0, Math.min(1, (db + 75) / 70)));
    }
    this.best = best;
  }

  _draw() {
    const c = this.canvas, d = DPR();
    const w = (c.width = c.clientWidth * d), hgt = (c.height = c.clientHeight * d);
    const g = c.getContext('2d');
    this.history.unshift(Float32Array.from(this.levels));
    if (this.history.length > 50) this.history.pop();
    const cx = w / 2, top = hgt * 0.5;
    const barW = w / NUM_TONES;
    // cascata espelhada: o som "cai" como luz
    const rowH = (hgt - top) / 50;
    this.history.forEach((row, r) => {
      for (let k = 0; k < NUM_TONES; k++) {
        const v = row[k];
        if (v < 0.08) continue;
        g.fillStyle = `rgba(255,190,100,${v * v * (1 - r / 50) * 0.8})`;
        g.fillRect(k * barW + barW * 0.3, top + r * rowH, barW * 0.4, rowH + 0.5);
      }
    });
    for (let k = 0; k < NUM_TONES; k++) {
      const v = this.levels[k];
      const on = k === this.best;
      const x = k * barW + barW / 2;
      const bh = v * (top - 8);
      const gr = g.createLinearGradient(0, top - bh, 0, top);
      gr.addColorStop(0, on ? '#ffffff' : 'rgba(255,214,150,0.9)'); gr.addColorStop(1, 'rgba(255,170,60,0.05)');
      g.fillStyle = gr;
      if (on) { g.shadowColor = '#ffcf80'; g.shadowBlur = 24 * d; }
      g.fillRect(x - d, top - bh, 2 * d, bh);
      g.beginPath(); g.arc(x, top - bh, (on ? 4 : 2) * d, 0, 6.283); g.fill();
      g.shadowBlur = 0;
    }
    void cx;
    this._raf = requestAnimationFrame(() => this._draw());
  }

  destroy() { cancelAnimationFrame(this._raf); }
}

/** Marca LUMEN: ponto de luz + ondas (som) + raio (luz). */
export function logoSVG(size = 28) {
  return `<svg width="${size}" height="${size}" viewBox="0 0 40 40" fill="none" aria-hidden="true">
    <defs><radialGradient id="lg" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="#fff6dc"/><stop offset=".45" stop-color="#ffb547"/><stop offset="1" stop-color="#ffb547" stop-opacity="0"/></radialGradient></defs>
    <circle cx="20" cy="20" r="11" fill="url(#lg)"/><circle cx="20" cy="20" r="3.2" fill="#fff8e6"/>
    <path d="M8.5 13a14 14 0 000 14M31.5 13a14 14 0 010 14" stroke="#ffb547" stroke-width="1.4" stroke-linecap="round"/>
    <path d="M20 3v4M20 33v4" stroke="#7ef0ff" stroke-width="1.4" stroke-linecap="round"/></svg>`;
}


// =====================================================================
// CELEBRAÇÃO — o momento em que o valor chega, sai ou confirma.
// Luz que converge para o centro, explode em anéis e revela o número.
// =====================================================================
const KIND = {
  recebido: { rgb: '126,240,255', label: 'recebido', sign: '+' },
  enviado: { rgb: '255,181,71', label: 'enviado', sign: '−' },
  minerado: { rgb: '255,210,120', label: 'minerado', sign: '+' },
  confirmado: { rgb: '110,242,176', label: 'confirmado', sign: '' },
};

export function celebrate({ kind = 'recebido', amount = '', title, sub = '', duration = 3600, sound = true } = {}) {
  const k = KIND[kind] || KIND.recebido;
  const el = document.createElement('div');
  el.className = `celebrate c-${kind}`;
  el.innerHTML = `<canvas></canvas><div class="c-in"><small>${title || k.label}</small><b>${amount ? `${k.sign}${amount}` : '✓'}</b>${amount ? '<span>LMN</span>' : ''}<p>${sub}</p></div>`;
  document.body.append(el);
  const c = el.querySelector('canvas');
  const d = DPR();
  const w = innerWidth, h = innerHeight;
  c.width = w * d; c.height = h * d;
  const g = c.getContext('2d');
  g.setTransform(d, 0, 0, d, 0, 0);
  const cx = w / 2, cy = h / 2;
  const parts = Array.from({ length: 160 }, () => {
    const a = Math.random() * 6.283, r = Math.max(w, h) * (0.45 + Math.random() * 0.4);
    return { x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r, a, sp: 0.02 + Math.random() * 0.035, z: Math.random() };
  });
  let t = 0, raf = 0, closed = false;
  const draw = () => {
    t++;
    g.clearRect(0, 0, w, h);
    const p1 = Math.min(1, t / 45);              // convergência
    const p2 = Math.max(0, Math.min(1, (t - 40) / 70)); // explosão
    for (const p of parts) {
      if (t < 45) { p.x += (cx - p.x) * p.sp * 1.4; p.y += (cy - p.y) * p.sp * 1.4; }
      else { const v = 3 + p.z * 9; p.x += Math.cos(p.a) * v * (1 - p2 * 0.6); p.y += Math.sin(p.a) * v * (1 - p2 * 0.6); }
      const alpha = t < 45 ? 0.25 + p1 * 0.75 : 1 - p2;
      g.fillStyle = `rgba(${k.rgb},${alpha * (0.4 + p.z * 0.6)})`;
      g.fillRect(p.x, p.y, 1.6 + p.z * 1.6, 1.6 + p.z * 1.6);
    }
    if (t > 38) {
      for (const m of [1, 0.66, 0.4]) {
        g.strokeStyle = `rgba(${k.rgb},${(1 - p2) * 0.7 * m})`;
        g.lineWidth = 1.4 * m;
        g.beginPath(); g.arc(cx, cy, p2 * Math.max(w, h) * 0.55 * m + 10, 0, 6.283); g.stroke();
      }
      const gl = g.createRadialGradient(cx, cy, 0, cx, cy, 260);
      gl.addColorStop(0, `rgba(${k.rgb},${0.28 * (1 - p2 * 0.7)})`); gl.addColorStop(1, 'transparent');
      g.fillStyle = gl; g.fillRect(0, 0, w, h);
    }
    if (!closed) raf = requestAnimationFrame(draw);
  };
  if (!REDUCED()) raf = requestAnimationFrame(draw);
  requestAnimationFrame(() => el.classList.add('show'));
  if (sound) chime(kind);
  const close = () => {
    if (closed) return;
    closed = true; el.classList.remove('show'); el.classList.add('out');
    setTimeout(() => { cancelAnimationFrame(raf); el.remove(); }, 600);
  };
  el.addEventListener('click', close);
  setTimeout(close, duration);
  return close;
}

/** "+50" que sobe em luz sobre um elemento (recompensa de mineração sem interromper nada). */
export function floatReward(host, text) {
  const el = document.createElement('div');
  el.className = 'float-reward';
  el.textContent = text;
  host.append(el);
  setTimeout(() => el.remove(), 2600);
}

// Acorde curto sintetizado na hora (Web Audio). Volume baixo; sem arquivos de áudio.
let chimeCtx = null;
export function chime(kind = 'recebido') {
  try {
    chimeCtx = chimeCtx || new (window.AudioContext || window.webkitAudioContext)();
    const ctx = chimeCtx;
    if (ctx.state === 'suspended') ctx.resume();
    const notes = {
      recebido: [523.25, 659.25, 783.99, 1046.5],   // dó maior subindo
      enviado: [783.99, 587.33, 392.0],             // descendo, leve
      minerado: [659.25, 987.77, 1318.5],           // brilho
      confirmado: [523.25, 783.99, 1046.5, 1567.98],
    }[kind] || [659.25];
    const t0 = ctx.currentTime + 0.02;
    const master = ctx.createGain();
    master.gain.value = kind === 'minerado' ? 0.05 : 0.08;
    master.connect(ctx.destination);
    notes.forEach((f, i) => {
      const o = ctx.createOscillator(), gn = ctx.createGain();
      o.type = i % 2 ? 'triangle' : 'sine';
      o.frequency.value = f;
      const st = t0 + i * 0.09;
      gn.gain.setValueAtTime(0, st);
      gn.gain.linearRampToValueAtTime(1, st + 0.015);
      gn.gain.exponentialRampToValueAtTime(0.001, st + 1.4);
      o.connect(gn); gn.connect(master);
      o.start(st); o.stop(st + 1.5);
    });
  } catch { /* sem áudio: tudo bem */ }
}
