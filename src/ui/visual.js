import {blockTexture} from './block-material.js';
import {CORE_ART} from './core-art.js';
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
    // O fundo é decorativo: 30 FPS reduzem trabalho contínuo em celulares sem
    // comprometer a animação. Em segundo plano, não redesenhamos o canvas.
    this.lastFrame = 0;
    const loop = (now) => {
      if (!document.hidden && !document.body.classList.contains('universe-open') && now - this.lastFrame >= 1000 / 30) {
        this._draw();
        this.lastFrame = now;
      }
      this.raf = requestAnimationFrame(loop);
    };
    this.raf = requestAnimationFrame(loop);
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
      g.strokeStyle = `rgba(${b.color},${(1 - p) * 0.28})`;
      g.lineWidth = 0.8;
      g.beginPath(); g.arc(b.x, b.y, p * Math.max(w, h) * 0.45, 0, 6.283); g.stroke();
      return p < 1;
    });
  }
}

// =====================================================================
// CONSTELAÇÃO — cada moeda sua é uma estrela: um ponto de luz, como no céu. Posição = ID.
// =====================================================================
export class Constellation {
  constructor(canvas, notes, onPick) {
    this.c = canvas; this.notes = notes; this.onPick = onPick; this.sel = null; this.t = 0;
    this.stars = notes.map((n) => {
      const rnd = seeded(fromHex(n.id.slice(0, 8)));
      const lmn = n.lmn ?? n.value / 1e8;
      // Estrela de verdade: um ponto. 1 LMN ≈ 0,6 px · 50 LMN ≈ 1,1 px · 1000 LMN ≈ 1,6 px.
      return { n, a: rnd() * Math.PI * 2, d: Math.sqrt(0.04 + rnd() * 0.96), r: 0.5 + 0.36 * Math.log10(1 + lmn), ph: rnd() * 6.28, tw: 0.4 + rnd() * 0.8 };
    });
    canvas.addEventListener('click', (e) => this._click(e));
    this._raf = requestAnimationFrame(() => this._draw());
  }

  _pos(s, w, h) {
    const R = Math.min(w, h) * 0.48;
    const a = s.a + this.t * 0.00015; // deriva quase imperceptível, como o céu
    return [w / 2 + Math.cos(a) * R * s.d * (w > h ? w / h : 1) * 0.9, h / 2 + Math.sin(a) * R * s.d * 0.9];
  }

  _click(e) {
    const r = this.c.getBoundingClientRect();
    const x = e.clientX - r.left, y = e.clientY - r.top;
    let best = null, bd = 22;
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
    for (const s of this.stars) {
      const [x, y] = this._pos(s, w, h);
      // cintilar: só o brilho oscila, de leve; o tamanho não muda
      const tw = 0.72 + 0.28 * Math.sin(this.t * 0.02 * s.tw + s.ph);
      const alpha = (s.n.dim ? 0.35 : 1) * tw;
      const gr = g.createRadialGradient(x, y, 0, x, y, s.r * 3.2);
      gr.addColorStop(0, `rgba(255,236,205,${0.22 * alpha})`); gr.addColorStop(1, 'rgba(255,236,205,0)');
      g.fillStyle = gr; g.beginPath(); g.arc(x, y, s.r * 3.2, 0, 6.283); g.fill();
      g.fillStyle = `rgba(255,250,240,${alpha})`; g.beginPath(); g.arc(x, y, s.r, 0, 6.283); g.fill();
      if (this.sel === s) { g.strokeStyle = 'rgba(126,240,255,0.55)'; g.lineWidth = 0.6; g.beginPath(); g.arc(x, y, 7, 0, 6.283); g.stroke(); }
    }
    this._raf = requestAnimationFrame(() => this._draw());
  }

  destroy() { cancelAnimationFrame(this._raf); }
}

// =====================================================================
// ORBE — o núcleo da mineração. Gira mais rápido quanto mais hashes.
// =====================================================================
export class MinerOrb {
  constructor(canvas) {
    this.c=canvas;this.g=canvas.getContext('2d');this.target=0;this.energy=0;this.last=0;this.t=0;this.sats=[];this.dead=false;
    this.art=new Image();this.art.src=CORE_ART;this._raf=requestAnimationFrame(t=>this._draw(t));
  }
  set running(v){this.target=v?1:0;}
  found(seedHex=''){
    // Only the actual accepted block callback creates a materialized block.
    if(!seedHex||this.sats.some(b=>b.id===seedHex))return;
    this.sats.unshift({id:seedHex,image:blockTexture(seedHex,false),born:this.t});
    this.sats.length=Math.min(7,this.sats.length);
  }
  _draw(t){
    if(this.dead)return;this._raf=requestAnimationFrame(v=>this._draw(v));
    if(document.hidden||!this.g||t-this.last<1000/30)return;
    const c=this.c,w=c.clientWidth,h=c.clientHeight;if(w<2||h<2)return;
    const delta=Math.min(.1,(t-(this.last||t))/1000);this.last=t;this.t+=delta;
    const d=Math.min(DPR(),1.5,Math.sqrt(500000/(w*h))),bw=Math.round(w*d),bh=Math.round(h*d);
    if(c.width!==bw||c.height!==bh){c.width=bw;c.height=bh;}
    const g=this.g;g.setTransform(bw/w,0,0,bh/h,0,0);g.clearRect(0,0,w,h);
    this.energy+= (this.target-this.energy)*.12;
    const R=Math.min(w,h)*.47,cx=w/2,cy=h/2;
    g.save();g.translate(cx,cy);
    const size=Math.min(w*1.08,h*1.65);
    if(this.art.complete&&this.art.naturalWidth){g.globalAlpha=.82+.18*this.energy;g.drawImage(this.art,-size/2,-size/2,size,size);}
    g.restore();
    this.sats.forEach((b,i)=>{
      const phase=i*2.399963+(REDUCED()?0:this.t*.14*this.energy);
      const age=REDUCED()?1:Math.min(1,(this.t-b.born)*2.5),r=R*(.69+.035*i),scale=Math.max(.1,age)*R*.49;
      g.globalAlpha=age;g.drawImage(b.image,cx+Math.cos(phase)*r-scale/2,cy+Math.sin(phase)*r*.65-scale/2,scale,scale);
    });g.globalAlpha=1;
  }
  destroy(){this.dead=true;cancelAnimationFrame(this._raf);this.sats=[];}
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
  constructor(canvas){
    this.canvas=canvas;this.g=canvas.getContext('2d');this.levels=new Float32Array(NUM_TONES);this.smooth=new Float32Array(NUM_TONES);
    this.sr=48000;this.last=0;this.lastSignal=0;this.dead=false;this._raf=requestAnimationFrame(t=>this._draw(t));
  }
  feed(mag,rms,frac,best){
    if(!mag?.length)return;this.lastSignal=performance.now();
    const nfft=mag.length*2,ref=(nfft*.7/4)**2;
    for(let k=0;k<NUM_TONES;k++){
      const bin=Math.round(TONES[k]*nfft/this.sr);let m=0;
      for(let j=Math.max(0,bin-1);j<=Math.min(mag.length-1,bin+1);j++)if(mag[j]>m)m=mag[j];
      const db=10*Math.log10(m/ref+1e-12);
      this.levels[k]=Math.max(0,Math.min(1,(db+75)/70));
    }
  }
  _draw(t){
    if(this.dead)return;this._raf=requestAnimationFrame(v=>this._draw(v));
    if(document.hidden||!this.g||t-this.last<1000/30)return;this.last=t;
    const c=this.canvas,w=c.clientWidth,h=c.clientHeight;if(w<2||h<2)return;
    const d=Math.min(DPR(),1.5,Math.sqrt(250000/(w*h))),bw=Math.round(w*d),bh=Math.round(h*d);
    if(c.width!==bw||c.height!==bh){c.width=bw;c.height=bh;}
    const g=this.g;g.setTransform(bw/w,0,0,bh/h,0,0);g.clearRect(0,0,w,h);
    let energy=0;for(let k=0;k<NUM_TONES;k++){const v=t-this.lastSignal>350?0:this.levels[k];this.smooth[k]+=(v-this.smooth[k])*.28;energy=Math.max(energy,this.smooth[k]);}
    if(energy<.015)return;
    const cy=h*.5,span=w*.92,left=(w-span)/2,dx=span/(NUM_TONES-1);
    for(let layer=3;layer>=0;layer--){
      const amp=h*(.12+layer*.065),gr=g.createLinearGradient(0,cy-amp,0,cy+amp);
      gr.addColorStop(0,'rgba(211,202,184,.20)');gr.addColorStop(.5,'rgba(133,129,119,.05)');gr.addColorStop(1,'rgba(211,202,184,.13)');
      g.beginPath();g.moveTo(left,cy);
      for(let k=0;k<NUM_TONES;k++){const x=left+k*dx,y=cy-this.smooth[k]*amp*Math.sin(Math.PI*k/(NUM_TONES-1));if(k===0)g.lineTo(x,y);else{const prev=cy-this.smooth[k-1]*amp*Math.sin(Math.PI*(k-1)/(NUM_TONES-1));g.bezierCurveTo(x-dx*.65,prev,x-dx*.35,y,x,y);}}
      for(let k=NUM_TONES-1;k>=0;k--){const x=left+k*dx,y=cy+this.smooth[k]*amp*Math.sin(Math.PI*k/(NUM_TONES-1));g.lineTo(x,y);}
      g.closePath();g.fillStyle=gr;g.fill();
    }
  }
  destroy(){this.dead=true;cancelAnimationFrame(this._raf);}
}

// Same material waveform as reception, driven by outgoing PCM, not synthetic pulses.
// No microphone, analyser node or extra output connection is created.
export function emissionWave(){
  const canvas=document.createElement('canvas');canvas.className='spectrum emission-wave';canvas.setAttribute('aria-hidden','true');
  let spectrum=null,rate=0,coeff=null;
  const stop=()=>{if(spectrum){spectrum.destroy();spectrum=null;}canvas.getContext('2d')?.clearRect(0,0,canvas.width,canvas.height);canvas.dataset.emitting='false';};
  const feed=(pcm,sr)=>{
    if(!pcm?.length){stop();return;}
    if(!canvas.isConnected){stop();return;}
    if(!spectrum)spectrum=new Spectrum(canvas);
    if(sr!==rate){rate=sr;coeff=TONES.map(f=>2*Math.cos(2*Math.PI*f/sr));}
    let sum=0;for(const x of pcm)sum+=x*x;
    const rms=Math.sqrt(sum/pcm.length),ref=pcm.length*.7/4;
    for(let k=0;k<NUM_TONES;k++){
      let a=0,b=0;for(let i=0;i<pcm.length;i++){const v=pcm[i]+coeff[k]*a-b;b=a;a=v;}
      const mag=Math.max(0,a*a+b*b-coeff[k]*a*b),db=10*Math.log10(mag/(ref*ref)+1e-12);
      spectrum.levels[k]=rms<.0001?0:Math.max(0,Math.min(1,(db+75)/70));
    }
    spectrum.lastSignal=performance.now();canvas.dataset.emitting=String(rms>.0001);
  };
  return {canvas,feed,stop};
}

/** Marca LUMEN: ponto de luz + ondas (som) + raio (luz). */
export function logoSVG(size = 28) {
  // The same compact LUMEN signature used in the universe; brand, not celestial illustration.
  return `<svg width="${size}" height="${size}" viewBox="0 0 40 40" fill="none" aria-hidden="true"><path d="M20 2 23 11 20 8 17 11Z M38 20 29 23 32 20 29 17Z M20 38 17 29 20 32 23 29Z M2 20 11 17 8 20 11 23Z" fill="#c6b79a"/><circle cx="20" cy="20" r="13" stroke="#c6b79a" stroke-opacity=".65" stroke-width=".7"/><path d="M20 11 22 18 29 20 22 22 20 29 18 22 11 20 18 18Z" fill="#d4c7ac"/></svg>`;
}


// =====================================================================
// COMPROVANTE — confirmação sóbria, como um instrumento de precisão:
// um cartão discreto no topo, check desenhado em traço fino, o valor e uma linha de prova.
// =====================================================================
const KIND = {
  recebido: { label: 'recebido', sign: '+' },
  enviado: { label: 'assinado', sign: '−' },
  minerado: { label: 'minerado', sign: '+' },
  confirmado: { label: 'confirmado', sign: '' },
};

let noticeHost = null;
/**
 * Aviso de sucesso: uma linha só, discreta, acima do menu. Sem desfoque, sem cobrir a tela,
 * sem animação de desenho. Aparece, fica 3,5 s e some. Clique fecha.
 */
export function celebrate({ kind = 'recebido', amount = '', title, sub = '', proof = '', duration = 3500, sound = true } = {}) {
  const k = KIND[kind] || KIND.recebido;
  if (!noticeHost) { noticeHost = document.createElement('div'); noticeHost.className = 'notices'; document.body.append(noticeHost); }
  const el = document.createElement('div');
  el.className = `notice n-${kind}`;
  const dot = document.createElement('i');
  const label = document.createElement('small'); label.textContent = title || k.label;
  const val = document.createElement('b'); val.textContent = amount ? `${k.sign}${amount} LMN` : '';
  const det = document.createElement('span'); det.textContent = proof || sub;
  if (sub) el.title = sub;
  el.append(dot, label, val, det);
  noticeHost.replaceChildren(el); // nunca empilha: um aviso por vez
  requestAnimationFrame(() => el.classList.add('show'));
  if (sound && kind !== 'minerado') chime(kind);
  const close = () => { el.classList.remove('show'); setTimeout(() => el.remove(), 250); };
  el.addEventListener('click', close);
  setTimeout(close, duration);
  return close;
}

// Um único toque suave (Web Audio), volume baixo. Sem arquivos de áudio.
let chimeCtx = null;
export function chime(kind = 'recebido') {
  try {
    chimeCtx = chimeCtx || new (window.AudioContext || window.webkitAudioContext)();
    const ctx = chimeCtx;
    if (ctx.state === 'suspended') ctx.resume();
    const f = { recebido: 880, confirmado: 1174.66, enviado: 659.25 }[kind] || 880;
    const t0 = ctx.currentTime + 0.01;
    const o = ctx.createOscillator(), o2 = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'sine'; o.frequency.value = f;
    o2.type = 'sine'; o2.frequency.value = f * 2.01; // harmônico leve, timbre de cristal
    const g2 = ctx.createGain(); g2.gain.value = 0.18;
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(0.045, t0 + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0005, t0 + 0.9);
    o.connect(g); o2.connect(g2); g2.connect(g); g.connect(ctx.destination);
    o.start(t0); o2.start(t0); o.stop(t0 + 1); o2.stop(t0 + 1);
  } catch { /* sem áudio: tudo bem */ }
}
