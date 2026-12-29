// Optional sound. Loaded only after Marco turns sound on, so it costs nothing otherwise.
// No audio files: both sounds are made right here with the Web Audio API (self-made,
// nothing to license).

export class Sound {
  private ctx: AudioContext;
  private master: GainNode;
  private tone: AudioBufferSourceNode | null = null;
  private toneGain: GainNode | null = null;

  constructor() {
    this.ctx = new AudioContext();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.9;
    this.master.connect(this.ctx.destination);
  }

  async resume() { if (this.ctx.state !== 'running') await this.ctx.resume().catch(() => undefined); }
  async suspend() { if (this.ctx.state === 'running') await this.ctx.suspend().catch(() => undefined); }

  /** Soft room tone: brown noise through a low pass filter, very quiet. */
  roomTone(on: boolean) {
    if (on && !this.tone) {
      const sr = this.ctx.sampleRate;
      const buf = this.ctx.createBuffer(1, sr * 4, sr);
      const d = buf.getChannelData(0);
      let last = 0;
      for (let i = 0; i < d.length; i++) {
        last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02;
        d[i] = last * 3.2;
      }
      // fade the loop seam
      const fade = Math.floor(sr * 0.05);
      for (let i = 0; i < fade; i++) { const k = i / fade; d[i] *= k; d[d.length - 1 - i] *= k; }
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 420;
      const g = this.ctx.createGain();
      g.gain.value = 0;
      g.gain.setTargetAtTime(0.05, this.ctx.currentTime, 0.8);
      src.connect(lp).connect(g).connect(this.master);
      src.start();
      this.tone = src;
      this.toneGain = g;
    } else if (!on && this.tone) {
      const src = this.tone, g = this.toneGain!;
      g.gain.setTargetAtTime(0, this.ctx.currentTime, 0.3);
      setTimeout(() => { try { src.stop(); } catch { /* already stopped */ } }, 1500);
      this.tone = null;
      this.toneGain = null;
    }
  }

  volume = 0.8;
  /** Short generated UI blip / footstep / talk tick. Muted unless sound opted in. */
  blip(kind: 'step' | 'talk' | 'open' | 'land') {
    const t = this.ctx.currentTime + 0.01;
    const f = kind === 'step' ? 140 : kind === 'land' ? 90 : kind === 'open' ? 660 : 880;
    const o = this.ctx.createOscillator(); o.type = kind === 'step' || kind === 'land' ? 'triangle' : 'sine';
    o.frequency.setValueAtTime(f, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(60, f * 0.7), t + 0.09);
    const g = this.ctx.createGain();
    const peak = (kind === 'step' ? 0.025 : 0.04) * this.volume;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(peak, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
    o.connect(g).connect(this.master); o.start(t); o.stop(t + 0.14);
  }

  /** Quiet two-note chime for "a bot finished". */
  chime() {
    const t = this.ctx.currentTime + 0.02;
    for (const [f, delay, peak] of [[659.25, 0, 0.07], [987.77, 0.12, 0.05]] as const) {
      const o = this.ctx.createOscillator();
      o.type = 'sine';
      o.frequency.value = f;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0, t + delay);
      g.gain.linearRampToValueAtTime(peak, t + delay + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + delay + 1.4);
      o.connect(g).connect(this.master);
      o.start(t + delay);
      o.stop(t + delay + 1.5);
    }
  }
}
