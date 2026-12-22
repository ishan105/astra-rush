// Pure Web Audio API SFX synthesizer — zero assets.
import type { WeaponId } from "./types";

type WebkitWindow = Window & { webkitAudioContext?: typeof AudioContext };

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let noiseBuf: AudioBuffer | null = null;
let muted = false;
const MASTER_VOL = 0.5;
const lastPlayed: Record<string, number> = {};

export function setMuted(m: boolean): void {
  muted = m;
  if (ctx && master) master.gain.setTargetAtTime(m ? 0 : MASTER_VOL, ctx.currentTime, 0.02);
}

export function isMuted(): boolean {
  return muted;
}

function ensureCtx(): AudioContext | null {
  if (!ctx) {
    const w = window as WebkitWindow;
    const AC = window.AudioContext ?? w.webkitAudioContext;
    if (!AC) return null;
    try {
      ctx = new AC();
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -14;
      comp.knee.value = 10;
      comp.ratio.value = 6;
      master = ctx.createGain();
      master.gain.value = muted ? 0 : MASTER_VOL;
      master.connect(comp);
      comp.connect(ctx.destination);
    } catch {
      ctx = null;
      master = null;
      return null;
    }
  }
  return ctx;
}

/** Call from a user gesture to unlock audio on mobile. */
export function unlockAudio(): void {
  const c = ensureCtx();
  if (c && c.state === "suspended") {
    c.resume().catch(() => undefined);
  }
}

/** Returns a running context or null (muted / suspended / unsupported). */
function live(key?: string, minGap = 0): AudioContext | null {
  if (muted) return null;
  const c = ensureCtx();
  if (!c || !master) return null;
  if (c.state === "suspended") {
    c.resume().catch(() => undefined);
    return null;
  }
  if (c.state !== "running") return null;
  if (key) {
    const last = lastPlayed[key] ?? -1;
    if (c.currentTime - last < minGap) return null;
    lastPlayed[key] = c.currentTime;
  }
  return c;
}

function getNoise(c: AudioContext): AudioBuffer {
  if (!noiseBuf) {
    const len = Math.floor(c.sampleRate * 1.0);
    noiseBuf = c.createBuffer(1, len, c.sampleRate);
    const data = noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  }
  return noiseBuf;
}

interface ToneOpts {
  freq: number;
  freqEnd?: number;
  dur: number;
  type?: OscillatorType;
  vol?: number;
  delay?: number;
  attack?: number;
}

function tone(c: AudioContext, o: ToneOpts): void {
  if (!master) return;
  const t0 = c.currentTime + (o.delay ?? 0);
  const osc = c.createOscillator();
  const g = c.createGain();
  osc.type = o.type ?? "sine";
  osc.frequency.setValueAtTime(o.freq, t0);
  if (o.freqEnd !== undefined) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, o.freqEnd), t0 + o.dur);
  }
  const vol = o.vol ?? 0.2;
  const atk = o.attack ?? 0.004;
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(vol, t0 + atk);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + o.dur);
  osc.connect(g);
  g.connect(master);
  osc.start(t0);
  osc.stop(t0 + o.dur + 0.02);
}

interface NoiseOpts {
  dur: number;
  vol?: number;
  filter?: BiquadFilterType;
  freq?: number;
  freqEnd?: number;
  q?: number;
  delay?: number;
}

function noise(c: AudioContext, o: NoiseOpts): void {
  if (!master) return;
  const t0 = c.currentTime + (o.delay ?? 0);
  const src = c.createBufferSource();
  src.buffer = getNoise(c);
  const f = c.createBiquadFilter();
  f.type = o.filter ?? "bandpass";
  f.frequency.setValueAtTime(o.freq ?? 1500, t0);
  if (o.freqEnd !== undefined) f.frequency.exponentialRampToValueAtTime(Math.max(30, o.freqEnd), t0 + o.dur);
  f.Q.value = o.q ?? 1;
  const g = c.createGain();
  const vol = o.vol ?? 0.2;
  g.gain.setValueAtTime(vol, t0);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + o.dur);
  src.connect(f);
  f.connect(g);
  g.connect(master);
  src.start(t0, Math.random() * 0.5);
  src.stop(t0 + o.dur + 0.02);
}

// ── Public SFX ──────────────────────────────────────────────

export function playShoot(weapon: WeaponId): void {
  const c = live("shoot", 0.065);
  if (!c) return;
  const j = 1 + (Math.random() - 0.5) * 0.08;
  switch (weapon) {
    case "bow":
      tone(c, { freq: 1100 * j, freqEnd: 1700 * j, dur: 0.05, type: "triangle", vol: 0.05 });
      noise(c, { dur: 0.04, vol: 0.04, freq: 5000, q: 2 });
      break;
    case "agneyastra":
      noise(c, { dur: 0.09, vol: 0.08, freq: 1400, freqEnd: 400, q: 1.5 });
      tone(c, { freq: 320 * j, freqEnd: 140, dur: 0.08, type: "sawtooth", vol: 0.04 });
      break;
    case "chakra":
      tone(c, { freq: 600 * j, freqEnd: 1400 * j, dur: 0.1, type: "sine", vol: 0.06 });
      tone(c, { freq: 900 * j, freqEnd: 2100 * j, dur: 0.08, type: "triangle", vol: 0.025, delay: 0.02 });
      break;
    case "vajra":
      tone(c, { freq: 2200 * j, freqEnd: 180, dur: 0.12, type: "square", vol: 0.04 });
      noise(c, { dur: 0.1, vol: 0.09, freq: 3000, freqEnd: 800, q: 0.7 });
      break;
    case "brahmastra":
      tone(c, { freq: 523 * j, freqEnd: 1046 * j, dur: 0.09, type: "triangle", vol: 0.05 });
      tone(c, { freq: 784 * j, freqEnd: 1568 * j, dur: 0.09, type: "sine", vol: 0.04 });
      noise(c, { dur: 0.06, vol: 0.04, freq: 6000, q: 3 });
      break;
  }
}

export function playGateTick(pitchStep: number): void {
  const c = live("tick", 0.035);
  if (!c) return;
  const step = Math.max(0, Math.min(36, pitchStep));
  const f = 520 * Math.pow(2, step / 12);
  tone(c, { freq: f, dur: 0.07, type: "square", vol: 0.045 });
  tone(c, { freq: f * 2, dur: 0.05, type: "sine", vol: 0.035 });
}

export function playGateGood(): void {
  const c = live("gate", 0.1);
  if (!c) return;
  const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5];
  notes.forEach((n, i) => {
    tone(c, { freq: n, dur: 0.16, type: "triangle", vol: 0.12, delay: i * 0.045 });
    tone(c, { freq: n * 2, dur: 0.1, type: "sine", vol: 0.04, delay: i * 0.045 });
  });
  noise(c, { dur: 0.25, vol: 0.05, freq: 8000, q: 1, delay: 0.1 });
}

export function playGateBad(): void {
  const c = live("gate", 0.1);
  if (!c) return;
  tone(c, { freq: 330, freqEnd: 90, dur: 0.35, type: "sawtooth", vol: 0.12 });
  tone(c, { freq: 311, freqEnd: 80, dur: 0.35, type: "square", vol: 0.05, delay: 0.03 });
}

export function playBarrelBreak(): void {
  const c = live("barrel", 0.05);
  if (!c) return;
  noise(c, { dur: 0.3, vol: 0.25, filter: "lowpass", freq: 2400, freqEnd: 200 });
  tone(c, { freq: 160, freqEnd: 45, dur: 0.3, type: "sine", vol: 0.3 });
  tone(c, { freq: 1568, dur: 0.25, type: "triangle", vol: 0.06, delay: 0.06 });
  tone(c, { freq: 2093, dur: 0.3, type: "sine", vol: 0.05, delay: 0.12 });
}

export function playEnemyPop(): void {
  const c = live("pop", 0.045);
  if (!c) return;
  const j = 1 + Math.random() * 0.3;
  tone(c, { freq: 380 * j, freqEnd: 950 * j, dur: 0.07, type: "sine", vol: 0.1 });
  noise(c, { dur: 0.05, vol: 0.05, freq: 2500, q: 1.2 });
}

export function playBossDefeat(): void {
  const c = live("boss", 0.5);
  if (!c) return;
  noise(c, { dur: 1.2, vol: 0.35, filter: "lowpass", freq: 1800, freqEnd: 60 });
  tone(c, { freq: 110, freqEnd: 30, dur: 1.0, type: "sine", vol: 0.4 });
  const fan = [392, 523.25, 659.25, 783.99, 1046.5];
  fan.forEach((n, i) => {
    tone(c, { freq: n, dur: 0.4, type: "triangle", vol: 0.12, delay: 0.35 + i * 0.11 });
    tone(c, { freq: n * 1.5, dur: 0.3, type: "sine", vol: 0.04, delay: 0.35 + i * 0.11 });
  });
  tone(c, { freq: 1046.5, dur: 1.0, type: "triangle", vol: 0.12, delay: 0.95 });
  tone(c, { freq: 1318.5, dur: 1.0, type: "sine", vol: 0.08, delay: 0.95 });
}

export function playDefeat(): void {
  const c = live("defeat", 0.5);
  if (!c) return;
  const notes = [392, 349.23, 311.13, 261.63];
  notes.forEach((n, i) => {
    tone(c, { freq: n, freqEnd: n * 0.97, dur: 0.32, type: "triangle", vol: 0.13, delay: i * 0.16 });
  });
  tone(c, { freq: 130, freqEnd: 50, dur: 0.9, type: "sawtooth", vol: 0.06, delay: 0.5 });
}

export function playUpgrade(): void {
  const c = live("upgrade", 0.05);
  if (!c) return;
  const notes = [659.25, 880, 1174.66, 1567.98];
  notes.forEach((n, i) => {
    tone(c, { freq: n, dur: 0.14, type: "triangle", vol: 0.1, delay: i * 0.05 });
  });
  noise(c, { dur: 0.3, vol: 0.05, freq: 9000, q: 2, delay: 0.1 });
}

export function playHurt(): void {
  const c = live("hurt", 0.08);
  if (!c) return;
  tone(c, { freq: 220, freqEnd: 70, dur: 0.18, type: "square", vol: 0.07 });
  noise(c, { dur: 0.12, vol: 0.12, filter: "lowpass", freq: 900 });
}

export function playCoin(): void {
  const c = live("coin", 0.06);
  if (!c) return;
  tone(c, { freq: 1318.5, dur: 0.07, type: "square", vol: 0.04 });
  tone(c, { freq: 1975.5, dur: 0.14, type: "square", vol: 0.04, delay: 0.06 });
}

export function playFeverStart(): void {
  const c = live("fever", 0.5);
  if (!c) return;
  // taiko thump + rising whoosh + bright pentatonic run
  tone(c, { freq: 140, freqEnd: 45, dur: 0.35, type: "sine", vol: 0.35 });
  noise(c, { dur: 0.2, vol: 0.18, filter: "lowpass", freq: 900, freqEnd: 120 });
  noise(c, { dur: 0.55, vol: 0.09, freq: 500, freqEnd: 9000, q: 1.2, delay: 0.05 });
  const run = [587.33, 659.25, 880, 987.77, 1174.66, 1318.5, 1760];
  run.forEach((n, i) => {
    tone(c, { freq: n, dur: 0.12, type: "square", vol: 0.035, delay: 0.08 + i * 0.04 });
    tone(c, { freq: n * 2, dur: 0.1, type: "triangle", vol: 0.04, delay: 0.08 + i * 0.04 });
  });
  tone(c, { freq: 1760, dur: 0.45, type: "triangle", vol: 0.08, delay: 0.38 });
  tone(c, { freq: 2637, dur: 0.4, type: "sine", vol: 0.04, delay: 0.4 });
}

export function playOverdrive(): void {
  const c = live("od", 0.3);
  if (!c) return;
  tone(c, { freq: 200, freqEnd: 1600, dur: 0.6, type: "sawtooth", vol: 0.07 });
  tone(c, { freq: 300, freqEnd: 2400, dur: 0.6, type: "triangle", vol: 0.07 });
  noise(c, { dur: 0.7, vol: 0.1, freq: 600, freqEnd: 7000, q: 1.5 });
}
