// LUMEN — canal óptico: QR Code animado (tela → câmera) e canal de texto.
//
// O pacote é fatiado em quadros pequenos (QR de baixa densidade = leitura fácil, mesmo
// com câmera ruim e tela suja). Os quadros passam em carrossel até o receptor juntar todos.
// Quadro: "LQ:" + base64( índice u8 | total u8 | CRC-32 do pacote (4) | fatia )
//
// Geração: qrcode-generator (MIT, vendorizado). Leitura: BarcodeDetector nativo quando
// existe (Chrome/Android), senão jsQR (Apache-2.0, vendorizado). Nenhuma rede envolvida.

import { crc32, u32be, readU32be, concatBytes, toBase64, fromBase64, bytesEqual } from '../core/bytes.js';

export const CHUNK_BYTES = 110; // v0.4.3: medido numa webcam 720p de foco fixo — quadrados maiores (≈49 módulos)

export function packetToFrames(packet) {
  if(!(packet instanceof Uint8Array)||!packet.length)throw new Error('Pacote QR vazio ou inválido');
  const total = Math.ceil(packet.length / CHUNK_BYTES);
  if (total > 255) throw new Error('Pacote grande demais para QR animado');
  const crc = u32be(crc32(packet));
  const frames = [];
  for (let i = 0; i < total; i++) {
    const chunk = packet.subarray(i * CHUNK_BYTES, (i + 1) * CHUNK_BYTES);
    frames.push('LQ:' + toBase64(concatBytes(Uint8Array.of(i, total), crc, chunk)));
  }
  return frames;
}

/** Junta quadros lidos em qualquer ordem, com repetições. */
export class FrameAssembler {
  constructor(onPacket, onProgress) { this.onPacket = onPacket; this.onProgress = onProgress; this.reset(); }

  reset() { this.crc = null; this.total = 0; this.parts = new Map(); }

  push(text) {
    if (typeof text !== 'string' || !text.startsWith('LQ:') || text.length > 3+4*Math.ceil((6+CHUNK_BYTES)/3)) return false;
    let raw;
    try { raw = fromBase64(text.slice(3)); } catch { return false; }
    if (raw.length < 7) return false;
    const idx = raw[0], total = raw[1], crc = readU32be(raw, 2);
    const size=raw.length-6;
    if(!total||idx>=total||size<1||size>CHUNK_BYTES||(idx<total-1&&size!==CHUNK_BYTES))return false;
    if (crc === this.done) return true; // já recebido: o carrossel continua girando, a tela não volta a contar
    if (crc !== this.crc) { this.reset(); this.crc = crc; this.total = total; }
    if(this.total!==total)return false;
    const part=raw.slice(6), old=this.parts.get(idx);
    if(old&&!bytesEqual(old,part))return false;
    if(!old)this.parts.set(idx,part);
    this.onProgress?.(this.parts.size, this.total);
    if (this.parts.size === this.total) {
      const packet = concatBytes(...Array.from({ length: total }, (_, i) => this.parts.get(i)));
      const ok = crc32(packet) === crc;
      this.reset();
      if (ok) { this.done = crc; this.onPacket(packet); }
      return ok;
    }
    return true;
  }
}

/** Desenha um QR num canvas com zona de silêncio branca e módulos pretos (alto contraste). */
export function drawQR(canvas, text, size = 360) {
  const qr = window.qrcode(0, 'M');
  qr.addData(text, 'Byte');
  qr.make();
  const count = qr.getModuleCount();
  const quiet = 4;
  const cell = Math.floor(size / (count + quiet * 2));
  const px = cell * (count + quiet * 2);
  canvas.width = px; canvas.height = px;
  const g = canvas.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, px, px);
  g.fillStyle = '#000';
  for (let r = 0; r < count; r++) for (let c = 0; c < count; c++) {
    if (qr.isDark(r, c)) g.fillRect((c + quiet) * cell, (r + quiet) * cell, cell, cell);
  }
}

/** Carrossel de quadros QR num canvas. Retorna stop(). */
export function animateQR(canvas, packet, { fps = 5, onFrame } = {}) {
  const frames = packetToFrames(packet);
  let i = 0;
  const show = () => { drawQR(canvas, frames[i], Math.min(520, canvas.parentElement?.clientWidth || 360)); onFrame?.(i, frames.length); i = (i + 1) % frames.length; };
  show();
  const id = setInterval(show, 1000 / fps);
  return { frames: frames.length, stop: () => clearInterval(id) };
}

/** Leitor de QR pela câmera. */
export class CameraReceiver {
  constructor({ video, onPacket, onProgress, onText }) {
    this.video = video;
    this.assembler = new FrameAssembler(onPacket, onProgress);
    this.onText = onText;
    this.running = false;
    this.generation=0;
    this.canvas = document.createElement('canvas');
  }

  /** Câmeras disponíveis (depois da primeira permissão os nomes aparecem). */
  static async cameras() {
    try { return (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'videoinput'); } catch { return []; }
  }

  /**
   * Padrão: câmera FRONTAL. Os dois aparelhos ficam tela com tela e cada um lê a tela do outro
   * ao mesmo tempo (é o que deixa o pagamento chegar sem segundo passo). 'trocar câmera' muda.
   */
  async start(deviceId, facing = 'user') {
    this.stop();const token=this.generation;
    const video = deviceId
      ? { deviceId: { exact: deviceId }, width: { ideal: 1280 }, height: { ideal: 720 } }
      : { facingMode: facing, width: { ideal: 1280 }, height: { ideal: 720 } };
    const stream=await navigator.mediaDevices.getUserMedia({ video });
    const check=()=>{if(token!==this.generation){stream.getTracks().forEach(t=>t.stop());throw new Error('Câmera cancelada');}};
    check();this.stream=stream;
    try {
    this.deviceId = stream.getVideoTracks()[0]?.getSettings?.().deviceId;
    // foco contínuo onde o aparelho deixar (celulares Android)
    try { await this.stream.getVideoTracks()[0].applyConstraints({ advanced: [{ focusMode: 'continuous' }] }); } catch { /* ok */ }
    check();this.video.srcObject = stream;
    this.video.setAttribute('playsinline', '');
    await this.video.play();check();
    if ('BarcodeDetector' in window) {
      try {
        const formats = await window.BarcodeDetector.getSupportedFormats();
        if (formats.includes('qr_code')) this.detector = new window.BarcodeDetector({ formats: ['qr_code'] });
      } catch { /* usa jsQR */ }
    }
    check();this.running = true;
    void this._loop(token);
    }catch(e){if(token===this.generation)this.stop();else stream.getTracks().forEach(t=>t.stop());throw e;}
  }

  async _scan() {
    const v = this.video;
    if (!v.videoWidth) return null;
    if (this.detector) {
      const codes = await this.detector.detect(v);
      return codes[0]?.rawValue || null;
    }
    // Recorta o quadrado central (onde a moldura pede o QR) em resolução alta, em vez de
    // encolher a imagem inteira: mais pixels por módulo, leitura mais rápida e mais firme.
    // Quase sempre o quadrado central em resolução cheia (é onde o guia pede o QR); a cada 4
    // leituras, a imagem inteira (QR fora do guia). Imagem inteira em 1280 px é lenta e, com o QR
    // pequeno, quase nunca lê — medido numa webcam real.
    this.k = (this.k || 0) + 1;
    this.flip = this.k % 4 !== 0;
    const g = this.canvas.getContext('2d', { willReadFrequently: true });
    let w, h;
    if (this.flip) {
      const side = Math.round(Math.min(v.videoWidth, v.videoHeight) * 0.8);
      const sx = (v.videoWidth - side) / 2, sy = (v.videoHeight - side) / 2;
      w = h = Math.min(side, 640);
      this.canvas.width = w; this.canvas.height = h;
      g.drawImage(v, sx, sy, side, side, 0, 0, w, h);
    } else {
      const k = Math.min(1, 800 / Math.max(v.videoWidth, v.videoHeight));
      w = Math.round(v.videoWidth * k); h = Math.round(v.videoHeight * k);
      this.canvas.width = w; this.canvas.height = h;
      g.drawImage(v, 0, 0, w, h);
    }
    const img = g.getImageData(0, 0, w, h);
    const res = window.jsQR(img.data, w, h, { inversionAttempts: 'dontInvert' });
    return res?.data || null;
  }

  async _loop(token) {
    while (this.running && token===this.generation) {
      try {
        const text = await this._scan();
        if (this.running && token===this.generation && text) { this.onText?.(text); this.assembler.push(text); }
      } catch (e) { console.warn(e); }
      // ~10 leituras por segundo no máximo: mais que isso só trava o aparelho (o QR muda 5×/s)
      await new Promise((r) => setTimeout(r, 70));
    }
  }

  stop() {
    this.generation++;
    this.running = false;
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    this.video.srcObject=null;
  }
}

// ---------- Canal de texto (copiar/colar, SMS, papel, ditado) ----------

export function packetToText(packet) {
  return 'lumen:' + toBase64(concatBytes(packet, u32be(crc32(packet))));
}

export function textToPacket(text) {
  if(typeof text!=='string'||text.length>1_400_000)throw new Error('Texto fora do limite');
  const t = text.trim().replace(/^lumen:/i, '');
  const raw = fromBase64(t);
  if (raw.length < 5) throw new Error('Texto curto demais');
  const packet = raw.subarray(0, raw.length - 4);
  if (crc32(packet) !== readU32be(raw, raw.length - 4)) throw new Error('Texto corrompido (CRC não confere)');
  return packet.slice();
}
