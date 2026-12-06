// Acoustic discovery hints are NOT authorization or identity proofs.
// Bind the pause hint to the exact advertised code. Never use it to accept a payment.
import { concatBytes, bytesEqual } from '../core/bytes.js';
import { sha256 } from '../core/hash.js';
const HEAD = Uint8Array.of(76, 67, 1, 1);
export async function pairingHint(hello) { return concatBytes(HEAD, (await sha256(hello)).slice(0, 16)); }
export function isPairingHint(bytes) { return bytes instanceof Uint8Array && bytes.length === 20 && bytesEqual(bytes.subarray(0,4),HEAD); }
export function matchesPairingHint(bytes, expected) { return isPairingHint(bytes) && bytesEqual(bytes, expected); }

// Non-overlapping discovery, bounded attempts, cancellation even during async playback.
export class Discovery {
  constructor({ emit, busy = () => false, status = () => {}, schedule = setTimeout, cancel = clearTimeout, max = 4, gap = 12000 } = {}) {
    this.emit=emit; this.busy=busy; this.status=status; this.schedule=schedule; this.cancel=cancel;
    this.max=max; this.gap=gap; this.attempts=0; this.epoch=0; this.timer=null; this.running=false;
  }
  start() { this.stop(); this.attempts=0; this.running=true; void this.step(this.epoch); }
  async step(epoch) {
    if (!this.running || epoch!==this.epoch) return;
    if (this.busy()) { this.timer=this.schedule(()=>void this.step(epoch),1000); return; }
    if (this.attempts>=this.max) { this.stop(); this.status('exhausted'); return; }
    this.attempts++; this.status('broadcast');
    let ok=false;
    try { ok=await this.emit(); } catch {}
    if (!this.running || epoch!==this.epoch) return;
    if (!ok) { this.stop(); this.status('blocked'); return; }
    this.status('listening');
    this.timer=this.schedule(()=>void this.step(epoch),this.gap);
  }
  stop() { this.running=false; this.epoch++; if(this.timer!==null) this.cancel(this.timer); this.timer=null; }
}
