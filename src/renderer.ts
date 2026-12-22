// ─────────────────────────────────────────────────────────────
// ASTRA RUSH — juicy 3D-perspective Canvas2D renderer
// ─────────────────────────────────────────────────────────────
import { COMBO_DECAY, FEVER_DURATION, PLAYER_LINE_Z, type AstraRushEngine } from "./engine";
import {
  getSkin,
  WEAPON_LABELS,
  type Barrel,
  type Enemy,
  type Gate,
  type Projectile,
  type SkinDef,
  type SkinId,
  type WeaponId,
} from "./types";

const DEPTH = 10; // world depth units spanned by z 0..1
const FOCAL = 3;
const FONT = `system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`;
const TAU = Math.PI * 2;
const MAX_CROWD = 48;

interface Star {
  x: number;
  y: number;
  r: number;
  tw: number;
}

interface Slot {
  ox: number;
  oz: number;
  phase: number;
}

/** Per-asura colour palette (bosses keyed off the bossName prefix). */
interface AsuraPal {
  skin: string;
  dark: string;
  horn: string;
  iron: string;
  trim: string;
  metal: string;
  eye: string;
  eyeGlow: string;
  flash: boolean;
}

const ASURA_PAL: AsuraPal = {
  skin: "#d8213a",
  dark: "#2a0710",
  horn: "#fff1cc",
  iron: "#2b2733",
  trim: "#ffcf5a",
  metal: "#c9cfdf",
  eye: "#ffe94d",
  eyeGlow: "rgba(255,233,77,0.35)",
  flash: false,
};
const BRUTE_PAL: AsuraPal = { ...ASURA_PAL, skin: "#9e1030", dark: "#1e040a", iron: "#1c1a22" };
const FLASH_PAL: AsuraPal = {
  skin: "#ffffff",
  dark: "#ffd6d6",
  horn: "#ffffff",
  iron: "#ffecec",
  trim: "#ffffff",
  metal: "#ffffff",
  eye: "#ffffff",
  eyeGlow: "rgba(255,255,255,0.3)",
  flash: true,
};
const DEFAULT_BOSS_PAL: AsuraPal = { ...ASURA_PAL, skin: "#c0163f", dark: "#5c0619" };
const BOSS_PALS: Record<string, AsuraPal> = {
  Tataka: { ...ASURA_PAL, skin: "#8e2fa8", dark: "#2a0a35", horn: "#ffe9c2", iron: "#2a1030", trim: "#c9a03a" },
  Mahishasura: { ...ASURA_PAL, skin: "#4a2f2a", dark: "#1e1210", iron: "#2a2a32", eye: "#ff5a2a", eyeGlow: "rgba(255,90,42,0.4)" },
  Kumbhakarna: { ...ASURA_PAL, skin: "#7a4a22", dark: "#2e1808", horn: "#ffe2a8", iron: "#34303a" },
  Indrajit: { ...ASURA_PAL, skin: "#2f4fb0", dark: "#0f1a48", horn: "#d9f2ff", iron: "#3b1466", eye: "#7dffb8", eyeGlow: "rgba(125,255,184,0.4)" },
  Dashanana: { ...ASURA_PAL, skin: "#c0163f", dark: "#4a0414", iron: "#e0a828", trim: "#ffd34d" },
};

// ── Stage biomes (one per boss, cycling every 5 stages) ─────

interface Biome {
  name: string;
  /** 5 stops: zenith → horizon */
  sky: readonly [string, string, string, string, string];
  /** 4 stops: horizon → foreground */
  sea: readonly [string, string, string, string];
  /** 3 stops: far → near */
  deck: readonly [string, string, string];
  starAlpha: number;
  sunGlow: string;
  sunRays: string;
  sunPetals: string;
  sunDisk: readonly [string, string, string];
  /** dark moon disk over the sun (Indrajit eclipse) */
  eclipse: boolean;
  skyline: string;
  /** "r,g,b" of the sea reflection column */
  refl: string;
  shimmer: string;
  /** "r,g,b" of the dharma-path glow */
  path: string;
  wall: string;
  rail: string;
  railShade: string;
  pillar: string;
  torch: string;
  torchCore: string;
  /** random lightning strobes (Lanka storm) */
  storm: boolean;
}

const BIOMES: readonly Biome[] = [
  {
    name: "Golden Ram Setu Sunrise",
    sky: ["#140a38", "#3a1a6a", "#b0487a", "#ff8a3a", "#ffd27a"],
    sea: ["#ffb060", "#8a3a6a", "#203a7a", "#08183e"],
    deck: ["#5a3a3a", "#b07c42", "#f0c070"],
    starAlpha: 0.7,
    sunGlow: "#ffa62a",
    sunRays: "rgba(255,224,130,0.18)",
    sunPetals: "rgba(255,236,160,0.6)",
    sunDisk: ["#fffcec", "#ffe58a", "#ff9a1a"],
    eclipse: false,
    skyline: "rgba(44,14,54,0.85)",
    refl: "255,200,100",
    shimmer: "rgba(170,205,255,0.5)",
    path: "255,205,90",
    wall: "#3a2216",
    rail: "#ffcf5a",
    railShade: "#b57a1f",
    pillar: "#6b3f1e",
    torch: "#ff8a1a",
    torchCore: "#ffe27a",
    storm: false,
  },
  {
    name: "Crimson Mahisha Volcano Dusk",
    sky: ["#0e0208", "#34060f", "#7a0e1c", "#e0301a", "#ff8a2a"],
    sea: ["#ff6a2a", "#7a1410", "#2e0a10", "#0c0306"],
    deck: ["#2e1a1a", "#6a3426", "#b0603a"],
    starAlpha: 0.35,
    sunGlow: "#ff3a1a",
    sunRays: "rgba(255,120,60,0.16)",
    sunPetals: "rgba(255,150,90,0.5)",
    sunDisk: ["#fff0d0", "#ff8a3a", "#c8200a"],
    eclipse: false,
    skyline: "rgba(22,2,6,0.92)",
    refl: "255,90,40",
    shimmer: "rgba(255,140,80,0.45)",
    path: "255,110,50",
    wall: "#1e0c08",
    rail: "#ff8a3a",
    railShade: "#8a2a10",
    pillar: "#3a1a12",
    torch: "#ff4a12",
    torchCore: "#ffb36b",
    storm: false,
  },
  {
    name: "Emerald Ashoka Forest Night",
    sky: ["#020810", "#05222a", "#0a3e36", "#1e7a52", "#7ae6a0"],
    sea: ["#58d89a", "#0e4a48", "#06283a", "#020a14"],
    deck: ["#26342a", "#566a3c", "#a6ac6c"],
    starAlpha: 1,
    sunGlow: "#3dffa8",
    sunRays: "rgba(160,255,200,0.12)",
    sunPetals: "rgba(190,255,215,0.5)",
    sunDisk: ["#f4fff6", "#b6ffd2", "#3ac88a"],
    eclipse: false,
    skyline: "rgba(0,22,14,0.92)",
    refl: "120,255,190",
    shimmer: "rgba(150,255,210,0.4)",
    path: "120,255,170",
    wall: "#14201a",
    rail: "#9affc8",
    railShade: "#2a7a52",
    pillar: "#2a3a24",
    torch: "#2dff9a",
    torchCore: "#d6ffe6",
    storm: false,
  },
  {
    name: "Violet Indrajit Eclipse",
    sky: ["#04010e", "#170636", "#40168a", "#8a34f0", "#ff82f0"],
    sea: ["#c070ff", "#3a1a6e", "#140a3a", "#04020f"],
    deck: ["#2a2240", "#544478", "#9a88c4"],
    starAlpha: 1,
    sunGlow: "#b06aff",
    sunRays: "rgba(210,150,255,0.16)",
    sunPetals: "rgba(230,190,255,0.55)",
    sunDisk: ["#ffffff", "#f0c8ff", "#a04aff"],
    eclipse: true,
    skyline: "rgba(14,4,32,0.92)",
    refl: "200,120,255",
    shimmer: "rgba(200,160,255,0.45)",
    path: "200,130,255",
    wall: "#140c24",
    rail: "#e0b0ff",
    railShade: "#5a2a9a",
    pillar: "#2a1a44",
    torch: "#c050ff",
    torchCore: "#f4d8ff",
    storm: false,
  },
  {
    name: "Blazing Golden Lanka Storm",
    sky: ["#120a02", "#3a2206", "#8a5410", "#f0a020", "#fff0a0"],
    sea: ["#ffd060", "#7a5010", "#2e2210", "#0e0802"],
    deck: ["#5a3e16", "#c08a2c", "#ffd780"],
    starAlpha: 0.25,
    sunGlow: "#ffcc33",
    sunRays: "rgba(255,230,120,0.22)",
    sunPetals: "rgba(255,240,170,0.65)",
    sunDisk: ["#ffffff", "#fff08a", "#ffb020"],
    eclipse: false,
    skyline: "rgba(40,22,4,0.92)",
    refl: "255,215,90",
    shimmer: "rgba(255,230,150,0.45)",
    path: "255,225,100",
    wall: "#2e1c08",
    rail: "#ffe066",
    railShade: "#a8741a",
    pillar: "#5a3a10",
    torch: "#ffb020",
    torchCore: "#fff6c0",
    storm: true,
  },
];

function biomeFor(stage: number): Biome {
  const b = BIOMES[(Math.max(1, Math.floor(stage)) - 1) % BIOMES.length] ?? BIOMES[0];
  if (!b) throw new Error("BIOMES is empty");
  return b;
}

/** easeOutBack: 0 → 1 with a small overshoot */
function easeOutBack(p: number): number {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  const q = p - 1;
  return 1 + c3 * q * q * q + c1 * q * q;
}

const SIDES: readonly number[] = [-1, 1];
const PRISM: readonly string[] = ["rgba(255,92,240,0.55)", "rgba(255,226,110,0.6)", "rgba(95,230,255,0.5)"];
const SHIVA_TONE = "#7CC8FF";
const WAIST: Record<SkinId, string> = { vanara: "#ffb02e", hanuman: "#ffcc33", arjuna: "#1a3a6a", shiva: "#e8952a" };

function toneOf(skin: SkinDef): string {
  return skin.id === "shiva" ? SHIVA_TONE : skin.skinTone;
}

function hash01(i: number, seed: number): number {
  const v = Math.sin(i * 12.9898 + seed * 78.233) * 43758.5453;
  return v - Math.floor(v);
}

function bossKey(name: string | undefined): string {
  return (name ?? "").split(" ")[0] ?? "";
}

export class Renderer {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private w = 0;
  private h = 0;
  private dpr = 1;
  private cx = 0;
  private horizonY = 0;
  private baseY = 0;
  private u = 1; // px per x-unit at scale 1
  private stars: Star[] = [];
  private skyGrad: CanvasGradient | null = null;
  private seaGrad: CanvasGradient | null = null;
  private deckGrad: CanvasGradient | null = null;
  private skyline: number[] = [];
  private sprites = new Map<string, HTMLCanvasElement>();
  private formations = new Map<number, Slot[]>();
  private biome: Biome = biomeFor(1);
  private biomeStage = -1;
  /** Lanka-storm lightning strobe (1 → 0) and countdown to the next strike */
  private lightning = 0;
  private nextStrike = 2.5;
  private lastT = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const ctx = canvas.getContext("2d", { alpha: false });
    if (!ctx) throw new Error("Canvas2D not supported");
    this.ctx = ctx;
    for (let i = 0; i < 90; i++) {
      this.stars.push({ x: Math.random(), y: Math.random(), r: Math.random() * 1.3 + 0.3, tw: Math.random() * TAU });
    }
    for (let i = 0; i < 40; i++) {
      const spire = i % 7 === 3 || i % 11 === 5;
      this.skyline.push(spire ? 0.5 + Math.random() * 0.5 : 0.12 + Math.random() * 0.22);
    }
  }

  // ── Sizing & projection ───────────────────────────────────

  private ensureSize(): void {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const cw = Math.max(1, Math.round(this.canvas.clientWidth));
    const ch = Math.max(1, Math.round(this.canvas.clientHeight));
    if (cw !== this.w || ch !== this.h || dpr !== this.dpr) {
      this.w = cw;
      this.h = ch;
      this.dpr = dpr;
      this.canvas.width = Math.round(cw * dpr);
      this.canvas.height = Math.round(ch * dpr);
      this.cx = cw / 2;
      this.horizonY = ch * 0.3;
      this.baseY = ch * 0.85;
      this.u = Math.min(cw * 0.46, ch * 0.3);
      this.buildGradients();
    }
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  private buildGradients(): void {
    const c = this.ctx;
    const b = this.biome;
    const sky = c.createLinearGradient(0, 0, 0, this.horizonY);
    sky.addColorStop(0, b.sky[0]);
    sky.addColorStop(0.35, b.sky[1]);
    sky.addColorStop(0.68, b.sky[2]);
    sky.addColorStop(0.88, b.sky[3]);
    sky.addColorStop(1, b.sky[4]);
    this.skyGrad = sky;
    const sea = c.createLinearGradient(0, this.horizonY, 0, this.h);
    sea.addColorStop(0, b.sea[0]);
    sea.addColorStop(0.06, b.sea[1]);
    sea.addColorStop(0.3, b.sea[2]);
    sea.addColorStop(1, b.sea[3]);
    this.seaGrad = sea;
    const deck = c.createLinearGradient(0, this.horizonY, 0, this.h);
    deck.addColorStop(0, b.deck[0]);
    deck.addColorStop(0.25, b.deck[1]);
    deck.addColorStop(1, b.deck[2]);
    this.deckGrad = deck;
  }

  /** Swap the 5-biome palette when the stage changes (menu previews the next stage). */
  private syncBiome(stage: number): void {
    if (stage === this.biomeStage) return;
    this.biomeStage = stage;
    const next = biomeFor(stage);
    if (next !== this.biome) {
      this.biome = next;
      this.buildGradients();
    }
  }

  private scaleAt(z: number): number {
    const d = Math.max((1 - z) * DEPTH, -FOCAL * 0.6);
    return FOCAL / (FOCAL + d);
  }

  private sx(x: number, z: number): number {
    return this.cx + x * this.u * this.scaleAt(z);
  }

  private sy(z: number, y = 0): number {
    const s = this.scaleAt(z);
    return this.horizonY + (this.baseY - this.horizonY) * s - y * this.u * s;
  }

  // ── Sprite cache (pre-rendered glows) ─────────────────────

  private glow(color: string): HTMLCanvasElement {
    const hit = this.sprites.get(color);
    if (hit) return hit;
    const size = 64;
    const cv = document.createElement("canvas");
    cv.width = size;
    cv.height = size;
    const g = cv.getContext("2d");
    if (g) {
      const rg = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
      rg.addColorStop(0, "rgba(255,255,255,1)");
      rg.addColorStop(0.18, color);
      rg.addColorStop(0.5, hexA(color, 0.35));
      rg.addColorStop(1, hexA(color, 0));
      g.fillStyle = rg;
      g.fillRect(0, 0, size, size);
    }
    this.sprites.set(color, cv);
    return cv;
  }

  private drawGlow(color: string, x: number, y: number, r: number, alpha = 1): void {
    if (r < 0.5) return;
    const c = this.ctx;
    c.globalAlpha = alpha;
    c.drawImage(this.glow(color), x - r, y - r, r * 2, r * 2);
    c.globalAlpha = 1;
  }

  /** Cached glow usable inside scaled (unit-space) transforms; preserves the caller's alpha. */
  private glowRaw(color: string, x: number, y: number, r: number, alpha: number): void {
    const c = this.ctx;
    const prev = c.globalAlpha;
    c.globalAlpha = prev * alpha;
    c.drawImage(this.glow(color), x - r, y - r, r * 2, r * 2);
    c.globalAlpha = prev;
  }

  /** Additive glow, restoring source-over afterwards. */
  private addGlow(color: string, x: number, y: number, r: number, alpha: number): void {
    const c = this.ctx;
    c.globalCompositeOperation = "lighter";
    this.glowRaw(color, x, y, r, alpha);
    c.globalCompositeOperation = "source-over";
  }

  // ── Frame ─────────────────────────────────────────────────

  render(e: AstraRushEngine): void {
    this.ensureSize();
    this.syncBiome(e.stage);
    const c = this.ctx;
    const t = e.time;
    const rdt = Math.min(0.1, Math.max(0, t - this.lastT));
    this.lastT = t;
    if (this.biome.storm) {
      this.lightning = Math.max(0, this.lightning - rdt * 4);
      this.nextStrike -= rdt;
      if (this.nextStrike <= 0) {
        this.lightning = 1;
        this.nextStrike = 2.2 + Math.random() * 3.5;
      }
    } else {
      this.lightning = 0;
    }

    c.save();
    if (e.screenShake > 0) {
      const m = e.screenShake * e.screenShake * 12;
      c.translate((Math.random() - 0.5) * m, (Math.random() - 0.5) * m);
    }

    this.drawSky(t);
    this.drawSun(t);
    this.drawSkyline();
    this.drawSea(e, t);
    this.drawBridge(e);
    this.drawPillars(e, t);

    if (e.overdriveTimer > 0) this.drawOverdriveAura(e, t);

    // depth-sorted world objects
    type Item = { z: number; draw: () => void };
    const items: Item[] = [];
    for (const g of e.gates) items.push({ z: g.z, draw: () => this.drawGate(g) });
    for (const b of e.barrels) items.push({ z: b.z, draw: () => this.drawBarrel(b, t) });
    for (const en of e.enemies) items.push({ z: en.z, draw: () => this.drawEnemy(en) });
    items.sort((a, b) => a.z - b.z);
    for (const it of items) it.draw();

    const skin = getSkin(e.meta.selectedSkin);
    this.drawProjectiles(e.projectiles, skin, e.feverTimer > 0, t);
    this.drawCrowd(e, t, skin);
    this.drawParticles(e);
    this.drawTexts(e);
    if (e.phase === "playing") this.drawSenaBadge(e);
    this.drawBanner(e);

    c.restore();
    if (e.feverTimer > 0 && e.phase === "playing") this.drawFeverLines(e, t);
    this.drawVignettes(e, t);
    if (e.phase === "playing") this.drawComboPill(e, t);
    this.drawMissionToast(e);
  }

  // ── Quick Mission toast ───────────────────────────────────

  private drawMissionToast(e: AstraRushEngine): void {
    const m = e.missionToast;
    if (!m) return;
    const c = this.ctx;
    const age = m.maxTimer - m.timer;
    const inP = Math.min(1, age / 0.35);
    const a = Math.max(0, Math.min(1, age / 0.12, m.timer / 0.35));
    if (a <= 0.01) return;
    const scale = 0.6 + 0.4 * easeOutBack(inP);
    const fs = Math.max(13, Math.min(22, this.u * 0.068));
    const y = Math.max(176, this.h * 0.235) - (1 - inP) * 24;
    c.save();
    c.font = `900 ${Math.round(fs)}px ${FONT}`;
    const tw1 = c.measureText(m.text).width;
    c.font = `800 ${Math.round(fs * 0.62)}px ${FONT}`;
    const tw2 = c.measureText(m.sub).width;
    const pw = Math.min(this.w - 16, Math.max(tw1, tw2) + fs * 1.8);
    const ph = fs * 2.35;
    c.globalAlpha = a;
    c.translate(this.cx, y);
    c.scale(scale, scale);
    c.globalCompositeOperation = "lighter";
    this.glowRaw("#4dff9a", 0, 0, pw * 0.62, 0.35);
    c.globalCompositeOperation = "source-over";
    c.fillStyle = "rgba(4,20,12,0.9)";
    roundRectPath(c, -pw / 2 - 2, -ph / 2 - 2, pw + 4, ph + 4, ph / 2 + 2);
    c.fill();
    const g = c.createLinearGradient(0, -ph / 2, 0, ph / 2);
    g.addColorStop(0, "#1a7a4a");
    g.addColorStop(1, "#0a3a22");
    c.fillStyle = g;
    roundRectPath(c, -pw / 2, -ph / 2, pw, ph, ph / 2);
    c.fill();
    c.strokeStyle = "#4dff9a";
    c.lineWidth = 2;
    c.stroke();
    // gleam sweep
    c.save();
    roundRectPath(c, -pw / 2, -ph / 2, pw, ph, ph / 2);
    c.clip();
    const gx = -pw / 2 + ((age * 1.4) % 1.4) * pw;
    c.fillStyle = "rgba(255,255,255,0.18)";
    c.beginPath();
    c.moveTo(gx, -ph / 2);
    c.lineTo(gx + fs, -ph / 2);
    c.lineTo(gx, ph / 2);
    c.lineTo(gx - fs, ph / 2);
    c.fill();
    c.restore();
    strokedText(c, m.text, 0, -fs * 0.38, fs, "#ffe066", "rgba(0,20,8,0.9)");
    strokedText(c, m.sub, 0, fs * 0.55, fs * 0.62, "#e6fff0", "rgba(0,20,8,0.9)");
    c.restore();
  }

  // ── Combo Fever FX ────────────────────────────────────────

  /** Anime / mobile-ad style radial speed lines hugging the screen edges. */
  private drawFeverLines(e: AstraRushEngine, t: number): void {
    const c = this.ctx;
    const age = FEVER_DURATION - e.feverTimer;
    const a = Math.max(0, Math.min(1, age / 0.25, e.feverTimer / 0.5));
    if (a <= 0.01) return;
    const ocx = this.cx;
    const ocy = this.h * 0.52;
    const hw = this.w * 0.5;
    const hh = this.h * 0.5;
    const seed = Math.floor(t * 24);
    const N = 60;
    c.save();
    c.globalCompositeOperation = "lighter";
    for (let i = 0; i < N; i++) {
      const r1 = hash01(i, seed);
      const r2 = hash01(i + 101, seed);
      if (r2 < 0.18) continue; // flicker gaps
      const ang = (i / N) * TAU + (r1 - 0.5) * 0.09;
      const ca = Math.cos(ang);
      const sa = Math.sin(ang);
      const kIn = 0.74 + r1 * 0.2;
      const kOut = 1.35;
      const ix = ocx + ca * hw * kIn;
      const iy = ocy + sa * hh * kIn;
      const ox = ocx + ca * hw * kOut;
      const oy = ocy + sa * hh * kOut;
      const wide = 2 + r2 * 9;
      const px = -sa * wide;
      const py = ca * wide;
      c.globalAlpha = a * (0.22 + r2 * 0.4);
      c.fillStyle = i % 3 === 0 ? "#ffcf5a" : "#ffffff";
      c.beginPath();
      c.moveTo(ix, iy);
      c.lineTo(ox + px, oy + py);
      c.lineTo(ox - px, oy - py);
      c.closePath();
      c.fill();
    }
    c.restore();
  }

  /** Live combo / Fever pill under the DOM HUD. */
  private drawComboPill(e: AstraRushEngine, t: number): void {
    const fever = e.feverTimer > 0;
    if (!fever && e.combo < 2) return;
    const c = this.ctx;
    const x = this.cx;
    const y = Math.max(132, this.h * 0.165);
    const pop = 1 + e.comboPop * 0.22 + (fever ? Math.sin(t * 14) * 0.03 : 0);
    const fs = Math.round(Math.max(14, Math.min(26, this.u * 0.075)) * pop);
    const text = fever ? "🔥 FEVER ×2" : `🔥 ×${e.combo}`;
    c.font = `900 ${fs}px ${FONT}`;
    const tw = c.measureText(text).width;
    const pw = tw + fs * 1.3;
    const ph = fs * 1.55;
    const left = x - pw / 2;
    const top = y - ph / 2;
    const ratio = fever ? e.feverTimer / FEVER_DURATION : Math.max(0, e.comboTimer / COMBO_DECAY);

    if (fever) {
      c.save();
      c.globalCompositeOperation = "lighter";
      this.drawGlow("#ff7a1a", x, y, pw * 0.85, 0.45 + Math.sin(t * 10) * 0.12);
      c.restore();
    }
    c.fillStyle = "rgba(30,6,0,0.85)";
    roundRectPath(c, left - 2, top - 2, pw + 4, ph + 4, ph / 2 + 2);
    c.fill();
    if (fever) {
      const g = c.createLinearGradient(left, 0, left + pw, 0);
      const sh = (t * 1.6) % 1;
      g.addColorStop(0, "#ff3d1a");
      g.addColorStop(Math.min(0.98, 0.15 + sh * 0.7), "#ffe066");
      g.addColorStop(1, "#ff7a1a");
      c.fillStyle = g;
    } else {
      c.fillStyle = "rgba(24,8,40,0.9)";
    }
    roundRectPath(c, left, top, pw, ph, ph / 2);
    c.fill();
    c.strokeStyle = fever ? "#ffffff" : "#ff9a2a";
    c.lineWidth = 2;
    c.stroke();
    // decay / fever-remaining bar
    const bw = pw - ph * 0.9;
    const bh = Math.max(2, fs * 0.12);
    const bx = x - bw / 2;
    const by = top + ph - bh - fs * 0.14;
    c.fillStyle = "rgba(0,0,0,0.35)";
    c.fillRect(bx, by, bw, bh);
    c.fillStyle = fever ? "#ffffff" : "#ffb02e";
    c.fillRect(bx, by, bw * Math.min(1, ratio), bh);
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.fillStyle = fever ? "#3a0a00" : "#ffe7b8";
    c.fillText(text, x, y - fs * 0.06);
  }

  // ── Environment ───────────────────────────────────────────

  private drawSky(t: number): void {
    const c = this.ctx;
    const b = this.biome;
    c.fillStyle = this.skyGrad ?? "#120a3a";
    c.fillRect(-20, -20, this.w + 40, this.horizonY + 22);
    c.fillStyle = "#fff";
    for (const s of this.stars) {
      const a = 0.35 + 0.65 * Math.abs(Math.sin(t * 1.3 + s.tw));
      c.globalAlpha = a * (1 - s.y * 0.9) * b.starAlpha;
      c.fillRect(s.x * this.w, s.y * this.horizonY * 0.8, s.r, s.r);
    }
    c.globalAlpha = 1;
    // horizon glow band in the biome's warm/cool accent
    c.save();
    c.globalCompositeOperation = "lighter";
    const hg = c.createLinearGradient(0, this.horizonY - this.h * 0.09, 0, this.horizonY + 2);
    hg.addColorStop(0, hexA(b.sunGlow, 0));
    hg.addColorStop(1, hexA(b.sunGlow, 0.32));
    c.fillStyle = hg;
    c.fillRect(-20, this.horizonY - this.h * 0.09, this.w + 40, this.h * 0.09 + 2);
    c.restore();
    if (b.storm && this.lightning > 0) this.drawLightning(t);
  }

  /** Lanka storm: forked bolt + sky strobe. */
  private drawLightning(t: number): void {
    const c = this.ctx;
    const a = this.lightning;
    c.save();
    c.globalCompositeOperation = "lighter";
    c.fillStyle = `rgba(255,240,190,${(a * 0.35).toFixed(3)})`;
    c.fillRect(-20, -20, this.w + 40, this.horizonY + 22);
    const seed = Math.floor(this.nextStrike * 1000);
    let x = this.w * (0.15 + hash01(seed, 1) * 0.7);
    let y = 0;
    c.strokeStyle = `rgba(255,250,220,${a.toFixed(3)})`;
    c.lineWidth = 1.5 + a * 2;
    c.beginPath();
    c.moveTo(x, y);
    for (let i = 1; i <= 7; i++) {
      x += (hash01(seed + i, 2) - 0.5) * this.w * 0.08 * (1 + Math.sin(t * 40) * 0.05);
      y = (this.horizonY * 0.92 * i) / 7;
      c.lineTo(x, y);
    }
    c.stroke();
    c.restore();
  }

  private drawSun(t: number): void {
    const c = this.ctx;
    const x = this.cx;
    const y = this.horizonY - this.h * 0.012;
    const R = Math.min(this.w, this.h) * 0.2;
    const b = this.biome;
    c.save();
    c.globalCompositeOperation = "lighter";
    this.drawGlow(b.sunGlow, x, y, R * 2.6, 0.55);
    // rotating rays
    c.translate(x, y);
    c.rotate(t * 0.12);
    c.fillStyle = b.sunRays;
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * TAU;
      const len = R * (i % 2 ? 1.25 : 1.75);
      c.beginPath();
      c.moveTo(Math.cos(a - 0.05) * R * 0.45, Math.sin(a - 0.05) * R * 0.45);
      c.lineTo(Math.cos(a) * len, Math.sin(a) * len);
      c.lineTo(Math.cos(a + 0.05) * R * 0.45, Math.sin(a + 0.05) * R * 0.45);
      c.fill();
    }
    // mandala petals (counter-rotating)
    c.rotate(-t * 0.3);
    c.strokeStyle = b.sunPetals;
    c.lineWidth = 1.5;
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * TAU;
      c.save();
      c.rotate(a);
      c.beginPath();
      c.ellipse(R * 0.62, 0, R * 0.2, R * 0.08, 0, 0, TAU);
      c.stroke();
      c.restore();
    }
    c.beginPath();
    c.arc(0, 0, R * 0.84, 0, TAU);
    c.stroke();
    c.restore();

    // solar disk
    const g = c.createRadialGradient(x, y, 0, x, y, R * 0.46);
    g.addColorStop(0, b.sunDisk[0]);
    g.addColorStop(0.45, b.sunDisk[1]);
    g.addColorStop(1, b.sunDisk[2]);
    c.fillStyle = g;
    c.beginPath();
    c.arc(x, y, R * 0.46, 0, TAU);
    c.fill();
    if (b.eclipse) {
      // Indrajit eclipse: dark moon with a pulsing violet corona rim
      const mx = x + Math.sin(t * 0.25) * R * 0.04;
      fillDisc(c, mx, y, R * 0.41, "#0a0218");
      c.strokeStyle = `rgba(240,200,255,${(0.65 + Math.sin(t * 2) * 0.2).toFixed(3)})`;
      c.lineWidth = 2;
      c.beginPath();
      c.arc(mx, y, R * 0.42, 0, TAU);
      c.stroke();
      return;
    }
    c.strokeStyle = "rgba(255,255,255,0.6)";
    c.lineWidth = 2;
    c.beginPath();
    c.arc(x, y, R * 0.34, 0, TAU);
    c.stroke();
  }

  private drawSkyline(): void {
    // distant Lanka silhouette on the horizon
    const c = this.ctx;
    const n = this.skyline.length;
    const step = this.w / (n - 1);
    const hy = this.horizonY;
    c.fillStyle = this.biome.skyline;
    c.beginPath();
    c.moveTo(0, hy);
    for (let i = 0; i < n; i++) {
      const hgt = (this.skyline[i] ?? 0.2) * this.h * 0.035;
      const x = i * step;
      if (Math.abs(x - this.cx) < this.w * 0.12) {
        c.lineTo(x, hy - hgt * 0.2);
        continue;
      }
      c.lineTo(x - step * 0.3, hy - hgt * 0.6);
      c.lineTo(x, hy - hgt);
      c.lineTo(x + step * 0.3, hy - hgt * 0.6);
    }
    c.lineTo(this.w, hy);
    c.closePath();
    c.fill();
  }

  private drawSea(e: AstraRushEngine, t: number): void {
    const c = this.ctx;
    c.fillStyle = this.seaGrad ?? "#0d2a5a";
    c.fillRect(-20, this.horizonY, this.w + 40, this.h - this.horizonY + 20);
    // sun reflection column
    c.save();
    c.globalCompositeOperation = "lighter";
    const refl = c.createLinearGradient(0, this.horizonY, 0, this.h);
    const rgb = this.biome.refl;
    refl.addColorStop(0, `rgba(${rgb},${(0.55 + this.lightning * 0.3).toFixed(3)})`);
    refl.addColorStop(0.5, `rgba(${rgb},0.08)`);
    refl.addColorStop(1, `rgba(${rgb},0)`);
    c.fillStyle = refl;
    c.beginPath();
    c.moveTo(this.cx - this.w * 0.06, this.horizonY);
    c.lineTo(this.cx + this.w * 0.06, this.horizonY);
    c.lineTo(this.cx + this.w * 0.5, this.h);
    c.lineTo(this.cx - this.w * 0.5, this.h);
    c.fill();
    // wave shimmer lines
    const sp = 1.1;
    const off = (e.scroll * DEPTH) % sp;
    c.strokeStyle = this.biome.shimmer;
    for (let k = 0; k < 34; k++) {
      const d = k * sp - off - 0.6;
      const z = 1 - d / DEPTH;
      const s = this.scaleAt(z);
      const y = this.sy(z);
      c.globalAlpha = Math.min(0.5, s * 0.6);
      c.lineWidth = Math.max(0.5, s * 2);
      const wob = Math.sin(t * 2 + k) * 0.3;
      for (const side of [-1, 1]) {
        const x0 = this.sx(side * (1.6 + wob), z);
        const x1 = this.sx(side * (3.2 + wob), z);
        c.beginPath();
        c.moveTo(x0, y);
        c.lineTo(x1, y);
        c.stroke();
      }
    }
    c.globalAlpha = 1;
    c.restore();
  }

  private quad(x0: number, x1: number, z0: number, z1: number, y0 = 0, y1 = 0): void {
    const c = this.ctx;
    c.beginPath();
    c.moveTo(this.sx(x0, z0), this.sy(z0, y0));
    c.lineTo(this.sx(x1, z0), this.sy(z0, y0));
    c.lineTo(this.sx(x1, z1), this.sy(z1, y1));
    c.lineTo(this.sx(x0, z1), this.sy(z1, y1));
    c.closePath();
  }

  private drawBridge(e: AstraRushEngine): void {
    const c = this.ctx;
    const zFar = -3.5;
    const zNear = 1.08;
    const bio = this.biome;
    // side walls (thickness into the sea)
    c.fillStyle = bio.wall;
    for (const side of [-1, 1]) {
      c.beginPath();
      c.moveTo(this.sx(side * 1.06, zFar), this.sy(zFar));
      c.lineTo(this.sx(side * 1.06, zNear), this.sy(zNear));
      c.lineTo(this.sx(side * 1.06, zNear), this.sy(zNear, -0.22));
      c.lineTo(this.sx(side * 1.06, zFar), this.sy(zFar, -0.22));
      c.closePath();
      c.fill();
    }
    // deck
    c.fillStyle = this.deckGrad ?? "#b0804a";
    this.quad(-1.06, 1.06, zFar, zNear);
    c.fill();

    // stone bands
    const sp = 0.8;
    const off = (e.scroll * DEPTH) % sp;
    c.fillStyle = "rgba(60,30,10,0.16)";
    for (let k = 0; k < 56; k++) {
      const d0 = k * sp - off - 0.8;
      const za = 1 - d0 / DEPTH;
      const zb = 1 - (d0 + sp * 0.5) / DEPTH;
      if (zb < zFar) break;
      this.quad(-1.06, 1.06, zb, za);
      c.fill();
    }
    // longitudinal seams
    c.strokeStyle = "rgba(60,30,10,0.22)";
    c.lineWidth = 1;
    for (const x of [-0.7, -0.35, 0.35, 0.7]) {
      c.beginPath();
      c.moveTo(this.sx(x, zFar), this.sy(zFar));
      c.lineTo(this.sx(x, zNear), this.sy(zNear));
      c.stroke();
    }
    // glowing golden dharma path
    c.save();
    c.globalCompositeOperation = "lighter";
    c.fillStyle = `rgba(${bio.path},${(0.14 + this.lightning * 0.12).toFixed(3)})`;
    this.quad(-0.18, 0.18, zFar, zNear);
    c.fill();
    c.fillStyle = `rgba(${bio.path},0.38)`;
    const dsp = 1.0;
    const doff = (e.scroll * DEPTH) % dsp;
    for (let k = 0; k < 40; k++) {
      const d0 = k * dsp - doff - 0.8;
      const za = 1 - d0 / DEPTH;
      const zb = 1 - (d0 + dsp * 0.45) / DEPTH;
      if (zb < zFar) break;
      this.quad(-0.025, 0.025, zb, za);
      c.fill();
    }
    c.restore();
    // golden rails
    for (const side of [-1, 1]) {
      c.fillStyle = bio.rail;
      this.quad(side * 1.0, side * 1.07, zFar, zNear, 0.04, 0.04);
      c.fill();
      c.fillStyle = bio.railShade;
      this.quad(side * 1.0, side * 1.07, zFar, zNear, 0, 0);
      c.globalAlpha = 0.6;
      c.fill();
      c.globalAlpha = 1;
    }
  }

  private drawPillars(e: AstraRushEngine, t: number): void {
    const c = this.ctx;
    const sp = 2.6;
    const off = (e.scroll * DEPTH) % sp;
    for (let k = 15; k >= 0; k--) {
      const d = k * sp - off - 0.4;
      const z = 1 - d / DEPTH;
      const s = this.scaleAt(z);
      const y = this.sy(z);
      for (const side of [-1, 1]) {
        const x = this.sx(side * 1.1, z);
        const pw = 0.07 * this.u * s;
        const ph = 0.34 * this.u * s;
        // pillar
        const bio = this.biome;
        c.fillStyle = bio.pillar;
        c.fillRect(x - pw / 2, y - ph, pw, ph);
        c.fillStyle = bio.rail;
        c.fillRect(x - pw * 0.7, y - ph - pw * 0.35, pw * 1.4, pw * 0.4);
        c.fillRect(x - pw * 0.6, y - ph * 0.45, pw * 1.2, pw * 0.22);
        // torch flame
        const fy = y - ph - pw * 0.6;
        const flick = 0.85 + Math.sin(t * 17 + k * 3 + side) * 0.1 + Math.random() * 0.05;
        c.save();
        c.globalCompositeOperation = "lighter";
        this.drawGlow(bio.torch, x, fy - pw * 0.4, pw * 3.2 * flick, 0.8);
        c.fillStyle = bio.torchCore;
        c.beginPath();
        c.moveTo(x - pw * 0.45, fy);
        c.quadraticCurveTo(x, fy - pw * 2.2 * flick, x + pw * 0.45, fy);
        c.closePath();
        c.fill();
        c.restore();
      }
    }
  }

  private drawOverdriveAura(e: AstraRushEngine, t: number): void {
    const c = this.ctx;
    const x = this.sx(e.playerX, PLAYER_LINE_Z);
    const y = this.sy(PLAYER_LINE_Z);
    const R = this.u * 0.42;
    c.save();
    c.globalCompositeOperation = "lighter";
    this.drawGlow("#ffcc33", x, y, R * 1.5, 0.45);
    c.translate(x, y);
    c.scale(1, 0.32);
    c.rotate(t * 6);
    c.strokeStyle = "rgba(255,225,110,0.8)";
    c.lineWidth = 4;
    c.beginPath();
    c.arc(0, 0, R, 0, TAU);
    c.stroke();
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * TAU;
      c.beginPath();
      c.moveTo(Math.cos(a) * R, Math.sin(a) * R);
      c.lineTo(Math.cos(a + 0.18) * R * 1.18, Math.sin(a + 0.18) * R * 1.18);
      c.lineTo(Math.cos(a + 0.3) * R, Math.sin(a + 0.3) * R);
      c.stroke();
      c.beginPath();
      c.moveTo(0, 0);
      c.lineTo(Math.cos(a) * R * 0.95, Math.sin(a) * R * 0.95);
      c.stroke();
    }
    c.restore();
  }

  // ── Gates ─────────────────────────────────────────────────

  private drawGate(g: Gate): void {
    if (g.consumed && g.chosen) return;
    const c = this.ctx;
    const z = g.z;
    const s = this.scaleAt(z);
    const xa = this.sx(g.side === "left" ? -0.96 : 0.04, z);
    const xb = this.sx(g.side === "left" ? -0.04 : 0.96, z);
    const yb = this.sy(z);
    const yt = this.sy(z, 0.62);
    const good = g.op === "add" || g.op === "mul";
    const rgb = good ? (g.op === "mul" ? "34,230,255" : "46,245,138") : g.op === "div" ? "255,110,30" : "255,40,80";
    const w = xb - xa;
    const hgt = yb - yt;

    c.save();
    c.globalAlpha = g.consumed ? 0.25 : 1;
    // translucent panel
    const grad = c.createLinearGradient(0, yt, 0, yb);
    grad.addColorStop(0, `rgba(${rgb},0.62)`);
    grad.addColorStop(0.55, `rgba(${rgb},0.3)`);
    grad.addColorStop(1, `rgba(${rgb},0.12)`);
    c.fillStyle = grad;
    roundRectPath(c, xa, yt, w, hgt, 10 * s);
    c.fill();
    // diagonal sheen
    c.save();
    roundRectPath(c, xa, yt, w, hgt, 10 * s);
    c.clip();
    c.fillStyle = "rgba(255,255,255,0.12)";
    c.beginPath();
    c.moveTo(xa + w * 0.1, yt);
    c.lineTo(xa + w * 0.32, yt);
    c.lineTo(xa + w * 0.12, yb);
    c.lineTo(xa - w * 0.1, yb);
    c.fill();
    if (g.flashTimer > 0) {
      c.fillStyle = `rgba(255,255,255,${Math.min(0.7, g.flashTimer * 7)})`;
      c.fillRect(xa, yt, w, hgt);
    }
    c.restore();
    // neon border
    c.globalCompositeOperation = "lighter";
    c.strokeStyle = `rgba(${rgb},0.45)`;
    c.lineWidth = Math.max(2, 12 * s);
    roundRectPath(c, xa, yt, w, hgt, 10 * s);
    c.stroke();
    c.globalCompositeOperation = "source-over";
    c.strokeStyle = `rgb(${rgb})`;
    c.lineWidth = Math.max(1.5, 4 * s);
    c.stroke();
    c.strokeStyle = "rgba(255,255,255,0.85)";
    c.lineWidth = Math.max(0.8, 1.5 * s);
    c.stroke();

    // label
    const label = g.op === "add" ? `+${g.value}` : g.op === "sub" ? `-${g.value}` : g.op === "mul" ? `×${g.value}` : `÷${g.value}`;
    const fs = 0.3 * this.u * s * (1 + g.pulse * 0.3);
    strokedText(c, label, xa + w / 2, yt + hgt * 0.48, fs, "#ffffff", "rgba(10,0,20,0.75)");

    // upgrade progress pip bar
    if (!g.consumed && g.hitCounter > 0) {
      const bw = w * 0.5;
      const bh = Math.max(2, 5 * s);
      const bx = xa + (w - bw) / 2;
      const by = yt + hgt * 0.8;
      c.fillStyle = "rgba(0,0,0,0.45)";
      c.fillRect(bx, by, bw, bh);
      c.fillStyle = "#ffffff";
      c.fillRect(bx, by, (bw * g.hitCounter) / g.hitsToUpgrade, bh);
    }
    c.restore();
  }

  // ── Barrels ───────────────────────────────────────────────

  private drawBarrel(b: Barrel, t: number): void {
    if (b.hp <= 0) return;
    const c = this.ctx;
    const s = this.scaleAt(b.z);
    const x = this.sx(b.x, b.z);
    const gy = this.sy(b.z);
    const r = b.radius * this.u * s;
    const hgt = r * 1.7;
    const top = gy - hgt;
    const ell = r * 0.32;
    const rewardColor =
      b.rewardType === "weapon" ? WEAPON_LABELS[b.weaponReward ?? "agneyastra"].color : b.rewardType === "sena" ? "#4dff9a" : "#ffd34d";

    // shadow + aura
    c.fillStyle = "rgba(0,0,0,0.35)";
    c.beginPath();
    c.ellipse(x, gy, r * 1.15, ell * 1.1, 0, 0, TAU);
    c.fill();
    c.save();
    c.globalCompositeOperation = "lighter";
    this.drawGlow(rewardColor, x, top + hgt * 0.4, r * 2.4, 0.35 + Math.sin(t * 5) * 0.1);
    c.restore();

    // body
    const flash = b.flashTimer > 0;
    const bodyG = c.createLinearGradient(x - r, 0, x + r, 0);
    bodyG.addColorStop(0, "#4a1f08");
    bodyG.addColorStop(0.3, "#b8641f");
    bodyG.addColorStop(0.5, "#f2b562");
    bodyG.addColorStop(0.7, "#b8641f");
    bodyG.addColorStop(1, "#4a1f08");
    c.fillStyle = flash ? "#ffffff" : bodyG;
    c.beginPath();
    c.moveTo(x - r, top);
    c.lineTo(x - r, gy);
    c.ellipse(x, gy, r, ell, 0, Math.PI, 0, true);
    c.lineTo(x + r, top);
    c.closePath();
    c.fill();
    // gold bands
    if (!flash) {
      c.strokeStyle = "#ffd34d";
      c.lineWidth = Math.max(1.2, r * 0.14);
      for (const f of [0.22, 0.78]) {
        c.beginPath();
        c.ellipse(x, top + hgt * f, r, ell, 0, 0, Math.PI);
        c.stroke();
      }
    }
    // lid
    c.fillStyle = flash ? "#ffffff" : "#ffcf6b";
    c.beginPath();
    c.ellipse(x, top, r, ell, 0, 0, TAU);
    c.fill();
    c.strokeStyle = "#7a3a10";
    c.lineWidth = Math.max(1, r * 0.08);
    c.stroke();

    // HP number
    strokedText(c, `${Math.ceil(b.hp)}`, x, top + hgt * 0.52, Math.max(9, r * 0.75), "#ffffff", "rgba(40,10,0,0.9)");

    // reward badge
    const by = top - r * 0.95;
    const br = Math.max(7, r * 0.62);
    c.fillStyle = "rgba(20,8,30,0.85)";
    c.beginPath();
    c.arc(x, by, br, 0, TAU);
    c.fill();
    c.strokeStyle = rewardColor;
    c.lineWidth = Math.max(1.5, br * 0.16);
    c.stroke();
    let icon = "🪙";
    if (b.rewardType === "weapon") icon = WEAPON_LABELS[b.weaponReward ?? "agneyastra"].icon;
    else if (b.rewardType === "sena") icon = `+${b.amount ?? 0}`;
    c.font = `900 ${Math.round(br * (b.rewardType === "sena" ? 0.85 : 1.1))}px ${FONT}`;
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.fillStyle = b.rewardType === "sena" ? "#4dff9a" : "#ffffff";
    c.fillText(icon, x, by + br * 0.06);
  }

  // ── Enemies & bosses ──────────────────────────────────────

  private drawEnemy(e: Enemy): void {
    const c = this.ctx;
    const s = this.scaleAt(e.z);
    const x = this.sx(e.x, e.z);
    const gy = this.sy(e.z);
    if (gy < this.horizonY - 4) return;
    const kind = e.isBoss ? bossKey(e.bossName) : "";
    const flash = e.flashTimer > 0;
    const p = flash ? FLASH_PAL : e.isBoss ? (BOSS_PALS[kind] ?? DEFAULT_BOSS_PAL) : e.brute ? BRUTE_PAL : ASURA_PAL;
    let r = e.radius * this.u * s * (e.isBoss ? 1.9 : 1.6);
    if (kind === "Kumbhakarna") r *= 1.12;
    const bob = Math.abs(Math.sin(e.anim)) * r * 0.14;
    const step = Math.sin(e.anim) * r * 0.26;

    c.save();
    c.lineCap = "round";
    c.lineJoin = "round";

    // shadow
    c.fillStyle = "rgba(0,0,0,0.38)";
    c.beginPath();
    c.ellipse(x, gy, r * (kind === "Kumbhakarna" ? 1.45 : 1.1), r * 0.32, 0, 0, TAU);
    c.fill();

    if (e.isBoss) {
      const pulse = 0.35 + Math.sin(e.anim * 2) * 0.1;
      const aura = kind === "Indrajit" ? "#2dffa0" : kind === "Tataka" ? "#c04dff" : kind === "Dashanana" ? "#ff2626" : "#ff2d55";
      c.globalCompositeOperation = "lighter";
      this.drawGlow(aura, x, gy - r * 1.6, r * 3.2, pulse);
      if (kind === "Dashanana") this.drawGlow("#ffc93a", x, gy - r * 2.5, r * 2.8, pulse * 0.85);
      if (kind === "Indrajit") this.drawGlow("#9b4dff", x, gy - r * 2.0, r * 2.2, pulse * 0.7);
      c.globalCompositeOperation = "source-over";
    }

    let top: number;
    if (!e.isBoss && r < 7) {
      top = this.drawAsuraTiny(x, gy, r, bob, step, p);
    } else {
      switch (kind) {
        case "Tataka":
          top = this.drawTataka(x, gy, r, bob, step, p, e.anim);
          break;
        case "Mahishasura":
          top = this.drawMahishasura(x, gy, r, bob, step, p, e.anim);
          break;
        case "Kumbhakarna":
          top = this.drawKumbhakarna(x, gy, r, bob, step, p, e.anim);
          break;
        case "Indrajit":
          top = this.drawIndrajit(x, gy, r, bob, step, p, e.anim);
          break;
        case "Dashanana":
          top = this.drawDashanana(x, gy, r, bob, step, p, e.anim);
          break;
        default:
          top = this.drawAsura(x, gy, r, bob, step, p, e.brute || e.isBoss, e.anim, e.isBoss);
      }
    }
    c.restore();

    // HP bar
    if (e.hp < e.maxHp || e.isBoss) {
      const bw = e.isBoss ? r * 3 : r * 1.8;
      const bh = Math.max(2.5, e.isBoss ? r * 0.16 : r * 0.14);
      const bx = x - bw / 2;
      const bY = top - bh - r * 0.06;
      c.fillStyle = "rgba(0,0,0,0.6)";
      c.fillRect(bx - 1, bY - 1, bw + 2, bh + 2);
      c.fillStyle = e.isBoss ? "#ff2d55" : "#ff5c6c";
      c.fillRect(bx, bY, bw * Math.max(0, e.hp / e.maxHp), bh);
      if (e.isBoss) {
        strokedText(c, (e.bossName ?? "ASURA").toUpperCase(), x, bY - bh * 1.6, Math.max(11, r * 0.36), "#ffe066", "rgba(30,0,10,0.9)");
      }
    }
  }

  // ── Asura building blocks ─────────────────────────────────

  /** Distant regular asura: cheap silhouette (horns, body, glowing eyes). */
  private drawAsuraTiny(x: number, gy: number, r: number, bob: number, step: number, p: AsuraPal): number {
    const c = this.ctx;
    const by = gy - r * 1.35 - bob;
    c.fillStyle = p.dark;
    c.fillRect(x - r * 0.5, by + r * 0.3 + step * 0.2, r * 0.34, gy - by - r * 0.3 - step * 0.2);
    c.fillRect(x + r * 0.16, by + r * 0.3 - step * 0.2, r * 0.34, gy - by - r * 0.3 + step * 0.2);
    ell(c, x, by, r * 0.82, r * 0.66, p.skin);
    c.fillStyle = p.iron;
    c.fillRect(x - r * 0.98, by - r * 0.62, r * 0.44, r * 0.3);
    c.fillRect(x + r * 0.54, by - r * 0.62, r * 0.44, r * 0.3);
    const hy = by - r * 0.92;
    const hr = r * 0.5;
    this.curvedHorns(x, hy, hr, p, 1);
    fillDisc(c, x, hy, hr, p.skin);
    c.fillStyle = p.eye;
    c.fillRect(x - hr * 0.58, hy - hr * 0.1, hr * 0.42, hr * 0.24);
    c.fillRect(x + hr * 0.16, hy - hr * 0.1, hr * 0.42, hr * 0.24);
    return hy - hr * 1.9;
  }

  private asuraLegs(x: number, gy: number, by: number, r: number, w: number, step: number, p: AsuraPal): void {
    const c = this.ctx;
    const hipY = by + r * 0.38;
    for (const d of SIDES) {
      const lift = Math.max(0, d * step) * 0.4;
      const lx = x + d * r * 0.32 * w;
      const fx = lx + d * r * 0.08 * w;
      const fy = gy - r * 0.08 - lift;
      const kx = lx + d * r * 0.12 * w;
      const ky = hipY + (fy - hipY) * 0.48 - lift * 0.3;
      strokeLimb(c, lx, hipY, kx, ky, fx, fy, r * 0.3 * w, p.skin);
      // obsidian greave
      c.strokeStyle = p.iron;
      c.lineWidth = r * 0.33 * w;
      c.beginPath();
      c.moveTo(kx + (fx - kx) * 0.3, ky + (fy - ky) * 0.3);
      c.lineTo(fx, fy);
      c.stroke();
      fillDisc(c, kx, ky, r * 0.13 * w, p.trim);
      ell(c, fx + d * r * 0.06, fy + r * 0.04, r * 0.21 * w, r * 0.09, p.dark);
    }
  }

  private asuraTorso(x: number, by: number, r: number, w: number, p: AsuraPal, plate: boolean): void {
    const c = this.ctx;
    // armoured war-skirt / tassets
    c.fillStyle = p.dark;
    c.beginPath();
    c.moveTo(x - r * 0.5 * w, by + r * 0.3);
    c.lineTo(x + r * 0.5 * w, by + r * 0.3);
    c.lineTo(x + r * 0.62 * w, by + r * 0.78);
    c.lineTo(x + r * 0.2 * w, by + r * 0.68);
    c.lineTo(x, by + r * 0.82);
    c.lineTo(x - r * 0.2 * w, by + r * 0.68);
    c.lineTo(x - r * 0.62 * w, by + r * 0.78);
    c.closePath();
    c.fill();
    // muscular V torso
    c.fillStyle = p.skin;
    c.beginPath();
    c.moveTo(x - r * 0.8 * w, by - r * 0.52);
    c.quadraticCurveTo(x, by - r * 0.8, x + r * 0.8 * w, by - r * 0.52);
    c.quadraticCurveTo(x + r * 0.74 * w, by + r * 0.05, x + r * 0.5 * w, by + r * 0.4);
    c.lineTo(x - r * 0.5 * w, by + r * 0.4);
    c.quadraticCurveTo(x - r * 0.74 * w, by + r * 0.05, x - r * 0.8 * w, by - r * 0.52);
    c.fill();
    if (!p.flash) {
      if (plate) {
        // obsidian / gold chestplate with trim
        c.fillStyle = p.iron;
        c.beginPath();
        c.moveTo(x - r * 0.6 * w, by - r * 0.42);
        c.quadraticCurveTo(x, by - r * 0.6, x + r * 0.6 * w, by - r * 0.42);
        c.lineTo(x + r * 0.46 * w, by + r * 0.3);
        c.lineTo(x - r * 0.46 * w, by + r * 0.3);
        c.closePath();
        c.fill();
        c.strokeStyle = p.trim;
        c.lineWidth = Math.max(1, r * 0.06);
        c.stroke();
        c.beginPath();
        c.moveTo(x, by - r * 0.5);
        c.lineTo(x, by + r * 0.28);
        c.stroke();
        fillDisc(c, x, by - r * 0.12, r * 0.11, p.trim);
      } else {
        // pecs + abs
        c.strokeStyle = p.dark;
        c.globalAlpha = 0.55;
        c.lineWidth = Math.max(1, r * 0.05);
        c.beginPath();
        c.moveTo(x - r * 0.55 * w, by - r * 0.28);
        c.quadraticCurveTo(x - r * 0.25 * w, by - r * 0.05, x, by - r * 0.3);
        c.quadraticCurveTo(x + r * 0.25 * w, by - r * 0.05, x + r * 0.55 * w, by - r * 0.28);
        c.moveTo(x, by - r * 0.3);
        c.lineTo(x, by + r * 0.3);
        c.moveTo(x - r * 0.2, by + r * 0.06);
        c.lineTo(x + r * 0.2, by + r * 0.06);
        c.moveTo(x - r * 0.18, by + r * 0.18);
        c.lineTo(x + r * 0.18, by + r * 0.18);
        c.stroke();
        c.globalAlpha = 1;
        // obsidian baldric strap + gold stud
        c.strokeStyle = p.iron;
        c.lineWidth = r * 0.14;
        c.beginPath();
        c.moveTo(x - r * 0.62 * w, by - r * 0.5);
        c.lineTo(x + r * 0.45 * w, by + r * 0.32);
        c.stroke();
        fillDisc(c, x - r * 0.08 * w, by - r * 0.09, r * 0.07, p.trim);
      }
    }
    // belt
    c.fillStyle = p.trim;
    c.fillRect(x - r * 0.54 * w, by + r * 0.26, r * 1.08 * w, r * 0.14);
    if (!p.flash) fillDisc(c, x, by + r * 0.33, r * 0.1, p.iron);
  }

  /** Spiked shoulder pauldron (side = -1 left, 1 right). */
  private pauldron(x: number, y: number, r: number, side: number, p: AsuraPal): void {
    const c = this.ctx;
    const pr = r * 0.3;
    c.fillStyle = p.metal;
    c.beginPath();
    for (let k = 0; k < 3; k++) {
      const a = -Math.PI / 2 + side * (0.25 + k * 0.45);
      c.moveTo(x + Math.cos(a - 0.25) * pr * 0.85, y + Math.sin(a - 0.25) * pr * 0.85);
      c.lineTo(x + Math.cos(a) * pr * 1.75, y + Math.sin(a) * pr * 1.75);
      c.lineTo(x + Math.cos(a + 0.25) * pr * 0.85, y + Math.sin(a + 0.25) * pr * 0.85);
    }
    c.fill();
    c.fillStyle = p.iron;
    c.beginPath();
    c.ellipse(x, y, pr, pr * 0.8, side * 0.25, Math.PI, TAU);
    c.closePath();
    c.fill();
    c.strokeStyle = p.trim;
    c.lineWidth = Math.max(1, r * 0.05);
    c.stroke();
  }

  private curvedHorns(x: number, y: number, hr: number, p: AsuraPal, size: number): void {
    const c = this.ctx;
    c.fillStyle = p.horn;
    c.beginPath();
    for (const d of SIDES) {
      c.moveTo(x + d * hr * 0.4, y - hr * 0.6);
      c.quadraticCurveTo(x + d * hr * 1.4 * size, y - hr * 0.8, x + d * hr * 1.15 * size, y - hr * (1.0 + 0.85 * size));
      c.quadraticCurveTo(x + d * hr * 0.95 * size, y - hr * 1.0, x + d * hr * 0.1, y - hr * 0.82);
      c.closePath();
    }
    c.fill();
  }

  private buffaloHorns(x: number, y: number, hr: number, p: AsuraPal): void {
    const c = this.ctx;
    if (p.flash) {
      c.fillStyle = "#ffffff";
    } else {
      const g = c.createLinearGradient(0, y - hr * 1.9, 0, y);
      g.addColorStop(0, "#ffffff");
      g.addColorStop(0.35, "#c7ccdc");
      g.addColorStop(0.7, "#7d8296");
      g.addColorStop(1, "#3e3430");
      c.fillStyle = g;
    }
    c.beginPath();
    for (const d of SIDES) {
      c.moveTo(x + d * hr * 0.55, y - hr * 0.5);
      c.bezierCurveTo(x + d * hr * 1.7, y - hr * 1.0, x + d * hr * 2.7, y - hr * 0.35, x + d * hr * 2.35, y - hr * 1.85);
      c.bezierCurveTo(x + d * hr * 2.2, y - hr * 0.85, x + d * hr * 1.55, y - hr * 0.35, x + d * hr * 0.5, y - hr * 0.05);
      c.closePath();
    }
    c.fill();
    if (p.flash) return;
    c.strokeStyle = "rgba(255,255,255,0.6)";
    c.lineWidth = Math.max(1, hr * 0.06);
    c.beginPath();
    for (const d of SIDES) {
      c.moveTo(x + d * hr * 0.9, y - hr * 0.72);
      c.quadraticCurveTo(x + d * hr * 2.0, y - hr * 0.9, x + d * hr * 2.3, y - hr * 1.6);
    }
    c.stroke();
  }

  private wildMane(x: number, y: number, hr: number, p: AsuraPal, anim: number): void {
    const c = this.ctx;
    c.fillStyle = p.flash ? "#ffffff" : "#1a0822";
    c.beginPath();
    const N = 18;
    for (let i = 0; i <= N; i++) {
      const a = Math.PI * 0.62 + (i / N) * Math.PI * 1.76 + Math.sin(anim * 1.5 + i * 0.9) * 0.05;
      const lower = Math.max(0, Math.sin(a));
      const R = (i % 2 === 0 ? hr * (1.7 + hash01(i, 7) * 0.5) : hr * 1.15) * (1 + lower * 1.1);
      const px = x + Math.cos(a) * R;
      const py = y + Math.sin(a) * R;
      if (i === 0) c.moveTo(px, py);
      else c.lineTo(px, py);
    }
    c.lineTo(x, y + hr * 0.8);
    c.closePath();
    c.fill();
  }

  /** Snarling asura face: angry brow, glowing slanted eyes, fanged mouth, tusks. */
  private asuraHead(x: number, y: number, hr: number, p: AsuraPal, roar: number, tusks: boolean): void {
    const c = this.ctx;
    ell(c, x, y + hr * 0.05, hr, hr * 1.04, p.skin);
    if (p.flash) return;
    // brow ridge
    c.fillStyle = p.dark;
    c.beginPath();
    c.moveTo(x - hr * 0.8, y - hr * 0.42);
    c.lineTo(x + hr * 0.8, y - hr * 0.42);
    c.lineTo(x + hr * 0.75, y - hr * 0.22);
    c.lineTo(x, y - hr * 0.02);
    c.lineTo(x - hr * 0.75, y - hr * 0.22);
    c.closePath();
    c.fill();
    // eye glow + angry slanted eyes
    c.fillStyle = p.eyeGlow;
    c.beginPath();
    c.ellipse(x - hr * 0.36, y + hr * 0.04, hr * 0.3, hr * 0.2, 0, 0, TAU);
    c.ellipse(x + hr * 0.36, y + hr * 0.04, hr * 0.3, hr * 0.2, 0, 0, TAU);
    c.fill();
    c.fillStyle = p.eye;
    c.beginPath();
    for (const d of SIDES) {
      c.moveTo(x + d * hr * 0.12, y);
      c.lineTo(x + d * hr * 0.58, y - hr * 0.1);
      c.lineTo(x + d * hr * 0.5, y + hr * 0.14);
      c.lineTo(x + d * hr * 0.16, y + hr * 0.14);
      c.closePath();
    }
    c.fill();
    // mouth
    const mh = hr * (0.16 + roar * 0.3);
    c.fillStyle = "#2a0006";
    c.beginPath();
    c.moveTo(x - hr * 0.42, y + hr * 0.42);
    c.quadraticCurveTo(x, y + hr * 0.34, x + hr * 0.42, y + hr * 0.42);
    c.quadraticCurveTo(x, y + hr * 0.42 + mh * 2, x - hr * 0.42, y + hr * 0.42);
    c.fill();
    // fangs
    c.fillStyle = "#ffffff";
    c.beginPath();
    for (const d of SIDES) {
      c.moveTo(x + d * hr * 0.3, y + hr * 0.4);
      c.lineTo(x + d * hr * 0.22, y + hr * (0.6 + roar * 0.1));
      c.lineTo(x + d * hr * 0.12, y + hr * 0.38);
    }
    c.fill();
    // upturned tusks
    if (tusks) {
      c.fillStyle = p.horn;
      c.beginPath();
      for (const d of SIDES) {
        c.moveTo(x + d * hr * 0.28, y + hr * 0.62);
        c.quadraticCurveTo(x + d * hr * 0.64, y + hr * 0.6, x + d * hr * 0.62, y + hr * 0.24);
        c.quadraticCurveTo(x + d * hr * 0.5, y + hr * 0.48, x + d * hr * 0.38, y + hr * 0.5);
        c.closePath();
      }
      c.fill();
    }
  }

  private goldCrown(x: number, y: number, hr: number, p: AsuraPal, k: number): void {
    const c = this.ctx;
    c.fillStyle = p.flash ? "#ffffff" : "#ffcf2e";
    c.beginPath();
    c.moveTo(x - hr * 0.8 * k, y - hr * 0.5);
    c.lineTo(x - hr * 0.88 * k, y - hr * (0.5 + 0.7 * k));
    c.lineTo(x - hr * 0.44 * k, y - hr * (0.5 + 0.38 * k));
    c.lineTo(x, y - hr * (0.5 + 1.0 * k));
    c.lineTo(x + hr * 0.44 * k, y - hr * (0.5 + 0.38 * k));
    c.lineTo(x + hr * 0.88 * k, y - hr * (0.5 + 0.7 * k));
    c.lineTo(x + hr * 0.8 * k, y - hr * 0.5);
    c.closePath();
    c.fill();
    if (p.flash) return;
    c.strokeStyle = "#b8741a";
    c.lineWidth = Math.max(1, hr * 0.05);
    c.stroke();
    fillDisc(c, x, y - hr * (0.5 + 0.3 * k), hr * 0.13 * k, "#ff2d55");
    fillDisc(c, x - hr * 0.5 * k, y - hr * (0.5 + 0.2 * k), hr * 0.08 * k, "#38e8ff");
    fillDisc(c, x + hr * 0.5 * k, y - hr * (0.5 + 0.2 * k), hr * 0.08 * k, "#38e8ff");
  }

  private crownedMiniHead(x: number, y: number, hr: number, p: AsuraPal, anim: number): void {
    const c = this.ctx;
    ell(c, x, y, hr, hr * 1.05, p.skin);
    if (p.flash) return;
    c.fillStyle = "#ffcf2e";
    c.beginPath();
    c.moveTo(x - hr * 0.78, y - hr * 0.45);
    c.lineTo(x - hr * 0.82, y - hr * 1.05);
    c.lineTo(x - hr * 0.4, y - hr * 0.8);
    c.lineTo(x, y - hr * 1.35);
    c.lineTo(x + hr * 0.4, y - hr * 0.8);
    c.lineTo(x + hr * 0.82, y - hr * 1.05);
    c.lineTo(x + hr * 0.78, y - hr * 0.45);
    c.closePath();
    c.fill();
    fillDisc(c, x, y - hr * 0.7, hr * 0.12, "#ff2d55");
    c.fillStyle = p.dark;
    c.fillRect(x - hr * 0.62, y - hr * 0.3, hr * 1.24, hr * 0.13);
    c.fillStyle = p.eye;
    c.beginPath();
    for (const d of SIDES) {
      c.moveTo(x + d * hr * 0.55, y - hr * 0.12);
      c.lineTo(x + d * hr * 0.12, y + hr * 0.02);
      c.lineTo(x + d * hr * 0.5, y + hr * 0.14);
      c.closePath();
    }
    c.fill();
    const m = 0.12 + Math.max(0, Math.sin(anim * 2.5)) * 0.12;
    c.fillStyle = "#2a0006";
    c.fillRect(x - hr * 0.3, y + hr * 0.42, hr * 0.6, hr * m * 2);
  }

  // ── Asura weapons (local frame: weapon points along -y, rotated by ang) ──

  private scimitar(hx: number, hy: number, L: number, ang: number, p: AsuraPal): void {
    const c = this.ctx;
    c.save();
    c.translate(hx, hy);
    c.rotate(ang);
    c.strokeStyle = p.flash ? "#ffffff" : "#3a1a0a";
    c.lineWidth = L * 0.08;
    c.beginPath();
    c.moveTo(0, L * 0.14);
    c.lineTo(0, -L * 0.08);
    c.stroke();
    c.fillStyle = p.flash ? "#ffffff" : "#2c2c38";
    c.beginPath();
    c.moveTo(-L * 0.05, -L * 0.1);
    c.quadraticCurveTo(-L * 0.12, -L * 0.62, L * 0.26, -L);
    c.quadraticCurveTo(L * 0.18, -L * 0.52, L * 0.07, -L * 0.1);
    c.closePath();
    c.fill();
    if (!p.flash) {
      c.strokeStyle = "#c9d0e6";
      c.lineWidth = Math.max(0.8, L * 0.03);
      c.beginPath();
      c.moveTo(-L * 0.06, -L * 0.14);
      c.quadraticCurveTo(-L * 0.12, -L * 0.62, L * 0.26, -L);
      c.stroke();
    }
    c.fillStyle = p.trim;
    c.fillRect(-L * 0.14, -L * 0.12, L * 0.28, L * 0.06);
    c.restore();
  }

  private spikedClub(hx: number, hy: number, L: number, ang: number, p: AsuraPal): void {
    const c = this.ctx;
    c.save();
    c.translate(hx, hy);
    c.rotate(ang);
    c.strokeStyle = p.flash ? "#ffffff" : "#4a2a12";
    c.lineWidth = L * 0.09;
    c.beginPath();
    c.moveTo(0, L * 0.12);
    c.lineTo(0, -L * 0.5);
    c.stroke();
    c.fillStyle = p.iron;
    c.beginPath();
    c.moveTo(-L * 0.07, -L * 0.42);
    c.lineTo(-L * 0.17, -L * 0.95);
    c.quadraticCurveTo(0, -L * 1.08, L * 0.17, -L * 0.95);
    c.lineTo(L * 0.07, -L * 0.42);
    c.closePath();
    c.fill();
    c.fillStyle = p.metal;
    c.beginPath();
    for (let k = 0; k < 4; k++) {
      const yy = -L * (0.52 + k * 0.13);
      const ww = L * (0.09 + k * 0.025);
      for (const d of SIDES) {
        c.moveTo(d * ww, yy - L * 0.04);
        c.lineTo(d * (ww + L * 0.1), yy);
        c.lineTo(d * ww, yy + L * 0.04);
      }
    }
    c.moveTo(-L * 0.05, -L * 1.0);
    c.lineTo(0, -L * 1.16);
    c.lineTo(L * 0.05, -L * 1.0);
    c.fill();
    c.fillStyle = p.trim;
    c.fillRect(-L * 0.09, -L * 0.46, L * 0.18, L * 0.05);
    c.restore();
  }

  private bigMace(hx: number, hy: number, L: number, ang: number, hr: number, p: AsuraPal, spiked: boolean): void {
    const c = this.ctx;
    c.save();
    c.translate(hx, hy);
    c.rotate(ang);
    c.strokeStyle = p.flash ? "#ffffff" : spiked ? "#3a3640" : "#5a3414";
    c.lineWidth = L * 0.08;
    c.beginPath();
    c.moveTo(0, L * 0.16);
    c.lineTo(0, -L * 0.8);
    c.stroke();
    fillDisc(c, 0, L * 0.18, L * 0.06, p.trim);
    const cy = -L * 0.8 - hr * 0.7;
    c.fillStyle = spiked ? p.metal : p.trim;
    c.beginPath();
    const n = spiked ? 10 : 8;
    const sp = spiked ? 1.55 : 1.3;
    const half = spiked ? 0.22 : 0.3;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU;
      c.moveTo(Math.cos(a - half) * hr * 0.9, cy + Math.sin(a - half) * hr * 0.9);
      c.lineTo(Math.cos(a) * hr * sp, cy + Math.sin(a) * hr * sp);
      c.lineTo(Math.cos(a + half) * hr * 0.9, cy + Math.sin(a + half) * hr * 0.9);
    }
    c.fill();
    fillDisc(c, 0, cy, hr, spiked ? p.iron : p.trim);
    if (!p.flash) {
      c.strokeStyle = spiked ? "#6a6474" : "#b8741a";
      c.lineWidth = Math.max(1, hr * 0.12);
      c.beginPath();
      c.arc(0, cy, hr * 0.62, 0, TAU);
      c.stroke();
      fillDisc(c, -hr * 0.35, cy - hr * 0.35, hr * 0.18, "rgba(255,255,255,0.45)");
    }
    c.restore();
  }

  private sword(hx: number, hy: number, L: number, ang: number, p: AsuraPal): void {
    const c = this.ctx;
    c.save();
    c.translate(hx, hy);
    c.rotate(ang);
    c.strokeStyle = p.flash ? "#ffffff" : "#3a1a0a";
    c.lineWidth = L * 0.07;
    c.beginPath();
    c.moveTo(0, L * 0.14);
    c.lineTo(0, -L * 0.06);
    c.stroke();
    c.fillStyle = p.flash ? "#ffffff" : "#e4ebf7";
    c.beginPath();
    c.moveTo(-L * 0.055, -L * 0.08);
    c.lineTo(-L * 0.055, -L * 0.86);
    c.lineTo(0, -L);
    c.lineTo(L * 0.055, -L * 0.86);
    c.lineTo(L * 0.055, -L * 0.08);
    c.closePath();
    c.fill();
    if (!p.flash) {
      c.strokeStyle = "#8a93a8";
      c.lineWidth = Math.max(0.8, L * 0.015);
      c.beginPath();
      c.moveTo(0, -L * 0.1);
      c.lineTo(0, -L * 0.88);
      c.stroke();
    }
    c.fillStyle = p.trim;
    c.fillRect(-L * 0.16, -L * 0.1, L * 0.32, L * 0.06);
    fillDisc(c, 0, L * 0.16, L * 0.045, p.trim);
    c.restore();
  }

  private shield(x: number, y: number, R: number, p: AsuraPal): void {
    const c = this.ctx;
    fillDisc(c, x, y, R, p.flash ? "#ffffff" : "#ffcf2e");
    if (p.flash) return;
    fillDisc(c, x, y, R * 0.8, "#a0102e");
    c.strokeStyle = "#ffcf2e";
    c.lineWidth = Math.max(1, R * 0.08);
    c.beginPath();
    c.arc(x, y, R * 0.52, 0, TAU);
    c.stroke();
    c.fillStyle = "#ffe27a";
    c.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU;
      const sx = x + Math.cos(a) * R * 0.66;
      const sy = y + Math.sin(a) * R * 0.66;
      c.moveTo(sx + R * 0.07, sy);
      c.arc(sx, sy, R * 0.07, 0, TAU);
    }
    c.fill();
    fillDisc(c, x, y, R * 0.22, "#ffe27a");
    fillDisc(c, x - R * 0.06, y - R * 0.06, R * 0.08, "#ffffff");
  }

  private bracer(ex: number, ey: number, hx: number, hy: number, w: number, p: AsuraPal): void {
    const c = this.ctx;
    c.strokeStyle = p.trim;
    c.lineWidth = w * 1.15;
    c.beginPath();
    c.moveTo(ex + (hx - ex) * 0.55, ey + (hy - ey) * 0.55);
    c.lineTo(ex + (hx - ex) * 0.85, ey + (hy - ey) * 0.85);
    c.stroke();
  }

  private serpentBow(bx: number, by: number, r: number, px: number, py: number, p: AsuraPal, anim: number): void {
    const c = this.ctx;
    const H = r * 1.0;
    const tipX = bx + r * 0.22;
    // string + nocked arrow
    c.strokeStyle = p.flash ? "#ffffff" : "#bfffe0";
    c.lineWidth = Math.max(1, r * 0.03);
    c.beginPath();
    c.moveTo(tipX, by - H);
    c.lineTo(px, py);
    c.lineTo(tipX, by + H);
    c.stroke();
    c.strokeStyle = p.flash ? "#ffffff" : "#ffcf5a";
    c.lineWidth = Math.max(1, r * 0.04);
    c.beginPath();
    c.moveTo(px, py);
    c.lineTo(bx - r * 0.35, py);
    c.stroke();
    c.fillStyle = p.flash ? "#ffffff" : "#e8fff4";
    c.beginPath();
    c.moveTo(bx - r * 0.52, py);
    c.lineTo(bx - r * 0.33, py - r * 0.08);
    c.lineTo(bx - r * 0.33, py + r * 0.08);
    c.closePath();
    c.fill();
    // recurved limbs
    c.strokeStyle = p.flash ? "#ffffff" : "#0e5a3a";
    c.lineWidth = r * 0.1;
    c.beginPath();
    c.moveTo(tipX, by - H);
    c.bezierCurveTo(bx - r * 0.35, by - H * 0.7, bx - r * 0.05, by - H * 0.2, bx, by);
    c.bezierCurveTo(bx - r * 0.05, by + H * 0.2, bx - r * 0.35, by + H * 0.7, tipX, by + H);
    c.stroke();
    if (p.flash) return;
    c.strokeStyle = "#ffcf5a";
    c.lineWidth = r * 0.035;
    c.stroke();
    // serpent aura coiling along the bow
    c.globalCompositeOperation = "lighter";
    this.drawGlow("#1fe08a", bx - r * 0.15, by, r * 1.1, 0.45);
    c.strokeStyle = "rgba(60,255,160,0.75)";
    c.lineWidth = Math.max(1, r * 0.05);
    c.beginPath();
    for (let i = 0; i <= 14; i++) {
      const k = i / 14;
      const yy = by - H + k * 2 * H;
      const q = (yy - by) / H;
      const bend = 1 - q * q;
      const xx = tipX + (bx - r * 0.2 - tipX) * bend + Math.sin(k * 12 + anim * 5) * r * 0.1;
      if (i === 0) c.moveTo(xx, yy);
      else c.lineTo(xx, yy);
    }
    c.stroke();
    c.fillStyle = "#3dffa8";
    c.beginPath();
    c.moveTo(tipX, by - H - r * 0.02);
    c.quadraticCurveTo(tipX - r * 0.2, by - H - r * 0.12, tipX - r * 0.3, by - H + r * 0.04);
    c.quadraticCurveTo(tipX - r * 0.12, by - H + r * 0.06, tipX, by - H - r * 0.02);
    c.fill();
    this.drawGlow("#ff3355", tipX - r * 0.17, by - H - r * 0.03, r * 0.1, 0.95);
    c.globalCompositeOperation = "source-over";
  }

  private warHelm(x: number, hy: number, hr: number, p: AsuraPal): void {
    const c = this.ctx;
    c.fillStyle = p.iron;
    c.beginPath();
    c.arc(x, hy - hr * 0.3, hr * 1.08, Math.PI, TAU);
    c.lineTo(x + hr * 1.08, hy + hr * 0.4);
    c.lineTo(x + hr * 0.74, hy + hr * 0.32);
    c.lineTo(x + hr * 0.74, hy - hr * 0.3);
    c.lineTo(x - hr * 0.74, hy - hr * 0.3);
    c.lineTo(x - hr * 0.74, hy + hr * 0.32);
    c.lineTo(x - hr * 1.08, hy + hr * 0.4);
    c.closePath();
    c.fill();
    if (p.flash) return;
    c.strokeStyle = "#ffcf5a";
    c.lineWidth = Math.max(1, hr * 0.06);
    c.stroke();
    c.fillStyle = "#1fe08a";
    c.fillRect(x - hr * 1.06, hy - hr * 0.46, hr * 2.12, hr * 0.15);
    c.fillStyle = "#ffcf5a";
    c.fillRect(x - hr * 0.06, hy - hr * 0.44, hr * 0.12, hr * 0.55);
    // emerald crest ridge + golden crescent crest
    c.strokeStyle = "#1fe08a";
    c.lineWidth = hr * 0.1;
    c.beginPath();
    c.moveTo(x, hy - hr * 1.36);
    c.lineTo(x, hy - hr * 0.5);
    c.stroke();
    const cy = hy - hr * 1.85;
    c.fillStyle = "#ffcf2e";
    c.beginPath();
    c.arc(x, cy, hr * 0.62, Math.PI * 0.08, Math.PI * 0.92, false);
    c.arc(x, cy - hr * 0.28, hr * 0.5, Math.PI * 0.86, Math.PI * 0.14, true);
    c.closePath();
    c.fill();
    fillDisc(c, x, hy - hr * 0.62, hr * 0.13, "#3dffa8");
  }

  // ── Asura bodies ──────────────────────────────────────────

  /** Regular / brute asura (also the fallback boss). Returns silhouette top y. */
  private drawAsura(
    x: number,
    gy: number,
    r: number,
    bob: number,
    step: number,
    p: AsuraPal,
    brute: boolean,
    anim: number,
    crowned: boolean,
  ): number {
    const c = this.ctx;
    const w = brute ? 1.15 : 1;
    const by = gy - r * 1.35 - bob;
    const shY = by - r * 0.5;
    const swing = Math.sin(anim * 1.3) * 0.18;
    this.asuraLegs(x, gy, by, r, w, step, p);
    this.asuraTorso(x, by, r, w, p, brute);
    const lhx = x - r * 1.0 * w;
    const lhy = by + r * 0.36 - step * 0.4;
    strokeLimb(c, x - r * 0.7 * w, shY, x - r * 1.06 * w, by - r * 0.04, lhx, lhy, r * 0.27 * w, p.skin);
    const rhx = x + r * 1.1 * w;
    const rhy = by - r * 0.86 + step * 0.25;
    strokeLimb(c, x + r * 0.7 * w, shY, x + r * 1.2 * w, by - r * 0.3, rhx, rhy, r * 0.27 * w, p.skin);
    if (brute) this.spikedClub(rhx, rhy, r * 1.1, 0.3 + swing, p);
    else this.scimitar(rhx, rhy, r * 1.05, 0.4 + swing, p);
    fillDisc(c, lhx, lhy, r * 0.17 * w, p.skin);
    fillDisc(c, rhx, rhy, r * 0.17 * w, p.skin);
    this.pauldron(x - r * 0.72 * w, shY + r * 0.04, r * w, -1, p);
    this.pauldron(x + r * 0.72 * w, shY + r * 0.04, r * w, 1, p);
    const hy = by - r * 0.95;
    const hr = r * 0.5;
    this.curvedHorns(x, hy, hr, p, brute ? 1.2 : 1);
    this.asuraHead(x, hy, hr, p, 0.25 + Math.max(0, Math.sin(anim * 2)) * 0.3, true);
    if (crowned) this.goldCrown(x, hy, hr, p, 1);
    return hy - hr * 1.95;
  }

  /** Tataka: wild dark mane, fanged jaw, skull circlet, twin spiked clubs. */
  private drawTataka(x: number, gy: number, r: number, bob: number, step: number, p: AsuraPal, anim: number): number {
    const c = this.ctx;
    const by = gy - r * 1.35 - bob;
    const shY = by - r * 0.5;
    const hy = by - r * 0.95;
    const hr = r * 0.52;
    this.wildMane(x, hy, hr, p, anim);
    this.asuraLegs(x, gy, by, r, 1, step, p);
    this.asuraTorso(x, by, r, 1, p, false);
    for (const d of SIDES) {
      const hx = x + d * r * 1.12;
      const hyy = by - r * 0.82 + d * step * 0.25;
      strokeLimb(c, x + d * r * 0.7, shY, x + d * r * 1.22, by - r * 0.25, hx, hyy, r * 0.27, p.skin);
      this.spikedClub(hx, hyy, r * 1.05, d * (0.38 + Math.sin(anim * 1.4 + d) * 0.2), p);
      fillDisc(c, hx, hyy, r * 0.17, p.skin);
      this.pauldron(x + d * r * 0.72, shY + r * 0.04, r, d, p);
    }
    this.asuraHead(x, hy, hr, p, 0.55 + Math.max(0, Math.sin(anim * 2.3)) * 0.35, false);
    if (!p.flash) {
      c.fillStyle = "#ffffff";
      c.beginPath();
      for (const d of SIDES) {
        c.moveTo(x + d * hr * 0.34, hy + hr * 0.42);
        c.lineTo(x + d * hr * 0.24, hy + hr * 0.95);
        c.lineTo(x + d * hr * 0.14, hy + hr * 0.42);
      }
      c.fill();
      // dark-gold skull circlet
      c.strokeStyle = "#9a6a14";
      c.lineWidth = hr * 0.16;
      c.beginPath();
      c.arc(x, hy + hr * 0.15, hr * 0.98, Math.PI * 1.15, Math.PI * 1.85);
      c.stroke();
      for (let k = -1; k <= 1; k++) {
        const kx = x + k * hr * 0.5;
        const ky = hy - hr * 0.74 + Math.abs(k) * hr * 0.16;
        fillDisc(c, kx, ky, hr * 0.16, "#f2ead6");
        c.fillStyle = "#1a0a10";
        c.fillRect(kx - hr * 0.09, ky - hr * 0.03, hr * 0.06, hr * 0.06);
        c.fillRect(kx + hr * 0.03, ky - hr * 0.03, hr * 0.06, hr * 0.06);
      }
    }
    return hy - hr * 2.3;
  }

  /** Mahishasura: sweeping metallic buffalo horns, nose ring, heavy plate, battle mace. */
  private drawMahishasura(x: number, gy: number, r: number, bob: number, step: number, p: AsuraPal, anim: number): number {
    const c = this.ctx;
    const w = 1.18;
    const by = gy - r * 1.35 - bob;
    const shY = by - r * 0.5;
    const swing = Math.sin(anim * 1.2) * 0.15;
    this.asuraLegs(x, gy, by, r, w, step, p);
    this.asuraTorso(x, by, r, w, p, true);
    if (!p.flash) {
      c.fillStyle = "#ffcf5a";
      c.beginPath();
      for (let k = 0; k < 4; k++) {
        for (const d of SIDES) {
          const rx = x + d * r * 0.32 * w;
          const ry = by - r * 0.32 + k * r * 0.15;
          c.moveTo(rx + r * 0.04, ry);
          c.arc(rx, ry, r * 0.04, 0, TAU);
        }
      }
      c.fill();
    }
    const lhx = x - r * 1.05 * w;
    const lhy = by + r * 0.3 - step * 0.35;
    strokeLimb(c, x - r * 0.72 * w, shY, x - r * 1.1 * w, by - r * 0.06, lhx, lhy, r * 0.3 * w, p.skin);
    const rhx = x + r * 1.12 * w;
    const rhy = by - r * 0.92 + step * 0.2;
    strokeLimb(c, x + r * 0.72 * w, shY, x + r * 1.25 * w, by - r * 0.32, rhx, rhy, r * 0.3 * w, p.skin);
    this.bigMace(rhx, rhy, r * 1.3, 0.28 + swing, r * 0.36, p, false);
    fillDisc(c, lhx, lhy, r * 0.19 * w, p.skin);
    fillDisc(c, rhx, rhy, r * 0.19 * w, p.skin);
    this.pauldron(x - r * 0.72 * w, shY + r * 0.04, r * w, -1, p);
    this.pauldron(x + r * 0.72 * w, shY + r * 0.04, r * w, 1, p);
    const hy = by - r * 0.95;
    const hr = r * 0.52;
    this.buffaloHorns(x, hy, hr, p);
    c.fillStyle = p.skin;
    for (const d of SIDES) {
      c.beginPath();
      c.ellipse(x + d * hr * 1.05, hy - hr * 0.05, hr * 0.32, hr * 0.14, d * 0.35, 0, TAU);
      c.fill();
    }
    this.asuraHead(x, hy, hr, p, 0.1, false);
    if (!p.flash) {
      ell(c, x, hy + hr * 0.55, hr * 0.52, hr * 0.34, "#7a5848");
      c.fillStyle = "#1a0a08";
      for (const d of SIDES) {
        c.beginPath();
        c.ellipse(x + d * hr * 0.2, hy + hr * 0.52, hr * 0.08, hr * 0.12, d * 0.3, 0, TAU);
        c.fill();
      }
      c.strokeStyle = "#ffd34d";
      c.lineWidth = Math.max(1, hr * 0.08);
      c.beginPath();
      c.arc(x, hy + hr * 0.8, hr * 0.17, 0, TAU);
      c.stroke();
    }
    return hy - hr * 2.0;
  }

  /** Kumbhakarna: colossal broad giant, roaring tusked mouth, huge spiked iron gada. */
  private drawKumbhakarna(x: number, gy: number, r: number, bob: number, step: number, p: AsuraPal, anim: number): number {
    const c = this.ctx;
    const w = 1.42;
    const by = gy - r * 1.35 - bob * 0.6;
    const shY = by - r * 0.5;
    this.asuraLegs(x, gy, by, r, w, step * 0.7, p);
    this.asuraTorso(x, by, r, w, p, false);
    if (!p.flash) {
      ell(c, x, by + r * 0.02, r * 0.5 * w, r * 0.32, "#9a6234");
      fillDisc(c, x, by + r * 0.08, r * 0.035, "#3a200c");
      c.fillStyle = p.trim;
      c.fillRect(x - r * 0.54 * w, by + r * 0.28, r * 1.08 * w, r * 0.14);
    }
    const lhx = x - r * 1.15 * w;
    const lhy = by + r * 0.3 - step * 0.3;
    strokeLimb(c, x - r * 0.72 * w, shY, x - r * 1.18 * w, by - r * 0.1, lhx, lhy, r * 0.36, p.skin);
    const rhx = x + r * 1.05 * w;
    const rhy = by - r * 0.62 + step * 0.15;
    strokeLimb(c, x + r * 0.72 * w, shY, x + r * 1.2 * w, by - r * 0.1, rhx, rhy, r * 0.36, p.skin);
    this.bigMace(rhx, rhy, r * 1.55, -0.32 + Math.sin(anim * 1.1) * 0.08, r * 0.46, p, true);
    this.bracer(x - r * 1.18 * w, by - r * 0.1, lhx, lhy, r * 0.36, p);
    this.bracer(x + r * 1.2 * w, by - r * 0.1, rhx, rhy, r * 0.36, p);
    fillDisc(c, lhx, lhy, r * 0.22, p.skin);
    fillDisc(c, rhx, rhy, r * 0.22, p.skin);
    const hr = r * 0.56;
    const hy = by - r * 1.0;
    // messy hair topknot
    c.fillStyle = p.flash ? "#ffffff" : "#1e120a";
    c.beginPath();
    for (let i = 0; i <= 10; i++) {
      const a = Math.PI * (1.05 + i * 0.09);
      const R = hr * (i % 2 ? 1.05 : 1.45 + hash01(i, 3) * 0.25);
      const px = x + Math.cos(a) * R;
      const py = hy - hr * 0.1 + Math.sin(a) * R;
      if (i === 0) c.moveTo(px, py);
      else c.lineTo(px, py);
    }
    c.closePath();
    c.fill();
    this.curvedHorns(x, hy, hr, p, 0.6);
    fillDisc(c, x - hr * 0.98, hy + hr * 0.1, hr * 0.2, p.skin);
    fillDisc(c, x + hr * 0.98, hy + hr * 0.1, hr * 0.2, p.skin);
    if (!p.flash) {
      c.strokeStyle = "#ffcf2e";
      c.lineWidth = Math.max(1, hr * 0.08);
      c.beginPath();
      for (const d of SIDES) {
        c.moveTo(x + d * hr * 0.98 + hr * 0.18, hy + hr * 0.45);
        c.arc(x + d * hr * 0.98, hy + hr * 0.45, hr * 0.18, 0, TAU);
      }
      c.stroke();
    }
    this.asuraHead(x, hy, hr, p, 0.75 + Math.sin(anim * 2.2) * 0.25, true);
    return hy - hr * 1.75;
  }

  /** Indrajit: violet & emerald-gold war-helm with crescent crest, serpent-aura bow. */
  private drawIndrajit(x: number, gy: number, r: number, bob: number, step: number, p: AsuraPal, anim: number): number {
    const c = this.ctx;
    const by = gy - r * 1.35 - bob;
    const shY = by - r * 0.5;
    this.asuraLegs(x, gy, by, r, 1, step, p);
    this.asuraTorso(x, by, r, 1, p, true);
    if (!p.flash) {
      c.strokeStyle = "#1fe08a";
      c.lineWidth = Math.max(1, r * 0.06);
      c.beginPath();
      c.moveTo(x - r * 0.4, by - r * 0.3);
      c.lineTo(x, by - r * 0.05);
      c.lineTo(x + r * 0.4, by - r * 0.3);
      c.moveTo(x - r * 0.36, by - r * 0.1);
      c.lineTo(x, by + r * 0.15);
      c.lineTo(x + r * 0.36, by - r * 0.1);
      c.stroke();
      fillDisc(c, x, by - r * 0.12, r * 0.1, "#3dffa8");
    }
    const bx = x - r * 1.3;
    const bY = by - r * 0.55;
    strokeLimb(c, x - r * 0.7, shY, x - r * 1.02, by - r * 0.58, bx, bY, r * 0.26, p.skin);
    const pullX = x - r * 0.42;
    this.serpentBow(bx, bY, r, pullX, bY, p, anim);
    strokeLimb(c, x + r * 0.7, shY, x + r * 0.2, by - r * 0.62, pullX, bY, r * 0.26, p.skin);
    fillDisc(c, bx, bY, r * 0.16, p.skin);
    fillDisc(c, pullX, bY, r * 0.16, p.skin);
    this.pauldron(x - r * 0.72, shY + r * 0.04, r, -1, p);
    this.pauldron(x + r * 0.72, shY + r * 0.04, r, 1, p);
    const hy = by - r * 0.95;
    const hr = r * 0.5;
    this.asuraHead(x, hy, hr, p, 0.15, false);
    this.warHelm(x, hy, hr, p);
    return hy - hr * 2.5;
  }

  /** Dashanana: ten crowned heads on a golden arc, Lankan gold armour, six armed hands. */
  private drawDashanana(x: number, gy: number, r: number, bob: number, step: number, p: AsuraPal, anim: number): number {
    const c = this.ctx;
    const w = 1.2;
    const by = gy - r * 1.35 - bob;
    const shY = by - r * 0.5;
    const hy = by - r * 1.0;
    const hr = r * 0.46;
    const acy = hy + hr * 0.5;
    const AR = hr * 2.7;
    if (!p.flash) {
      c.strokeStyle = "#ffcf2e";
      c.lineWidth = hr * 0.32;
      c.beginPath();
      c.ellipse(x, acy, AR, AR * 0.9, 0, Math.PI * 1.02, Math.PI * 1.98);
      c.stroke();
      c.strokeStyle = "#fff1a8";
      c.lineWidth = hr * 0.08;
      c.stroke();
    }
    // nine flanking crowned heads (outer first so inner ones overlap)
    for (let j = 0; j < 9; j++) {
      const i = j % 2 === 0 ? j / 2 : 8 - (j - 1) / 2;
      const a = Math.PI * (1.06 + (i / 8) * 0.88);
      this.crownedMiniHead(x + Math.cos(a) * AR, acy + Math.sin(a) * AR * 0.9, hr * 0.62, p, anim + i * 0.7);
    }
    this.asuraLegs(x, gy, by, r, w, step, p);
    // rear arms (behind the torso): low fists, mid arms with scimitar & club
    for (const d of SIDES) {
      for (let k = 0; k < 2; k++) {
        const hx = x + d * r * (k === 0 ? 1.35 : 1.62) * w;
        const hyy = k === 0 ? by + r * 0.32 : by - r * 0.3;
        const ex = x + d * r * (k === 0 ? 1.15 : 1.32) * w;
        const ey = k === 0 ? by - r * 0.05 : by - r * 0.52;
        strokeLimb(c, x + d * r * 0.66 * w, shY + r * 0.1, ex, ey, hx, hyy, r * 0.22, p.skin);
        this.bracer(ex, ey, hx, hyy, r * 0.22, p);
        if (k === 1) {
          if (d > 0) this.scimitar(hx, hyy, r * 0.8, 0.9, p);
          else this.spikedClub(hx, hyy, r * 0.8, -0.9, p);
        }
        fillDisc(c, hx, hyy, r * 0.14, p.skin);
      }
    }
    this.asuraTorso(x, by, r, w, p, true);
    if (!p.flash) {
      c.fillStyle = "rgba(255,255,255,0.35)";
      c.beginPath();
      c.moveTo(x - r * 0.45 * w, by - r * 0.4);
      c.lineTo(x - r * 0.22 * w, by - r * 0.46);
      c.lineTo(x - r * 0.36 * w, by + r * 0.25);
      c.lineTo(x - r * 0.5 * w, by + r * 0.2);
      c.closePath();
      c.fill();
      fillDisc(c, x, by - r * 0.12, r * 0.13, "#ff1a3c");
      fillDisc(c, x - r * 0.03, by - r * 0.15, r * 0.04, "#ffd0d8");
    }
    // front arms: sword (right) & shield (left)
    for (const d of SIDES) {
      const hx = x + d * r * 1.28 * w;
      const hyy = by - r * 1.0 + d * step * 0.2;
      const ex = x + d * r * 1.3 * w;
      const ey = by - r * 0.55;
      strokeLimb(c, x + d * r * 0.72 * w, shY, ex, ey, hx, hyy, r * 0.27, p.skin);
      this.bracer(ex, ey, hx, hyy, r * 0.27, p);
      if (d > 0) this.sword(hx, hyy, r * 1.25, 0.35 + Math.sin(anim * 1.3) * 0.15, p);
      fillDisc(c, hx, hyy, r * 0.17, p.skin);
      if (d < 0) this.shield(hx - r * 0.05, hyy + r * 0.05, r * 0.48, p);
      this.pauldron(x + d * r * 0.72 * w, shY + r * 0.04, r * w, d, p);
    }
    this.asuraHead(x, hy, hr * 1.12, p, 0.3 + Math.max(0, Math.sin(anim * 2)) * 0.3, true);
    this.goldCrown(x, hy, hr * 1.12, p, 1.25);
    return acy - AR * 0.9 - hr * 0.62 * 1.6;
  }

  // ── Projectiles ───────────────────────────────────────────

  private pX = 0;
  private pY = 0;
  private pA = 0;
  private pS = 0;

  /** Screen pose of a projectile: position, heading angle and px-per-unit scale. */
  private projPose(p: Projectile): void {
    const tz = p.z - p.vz * 0.03;
    this.pX = this.sx(p.x, p.z);
    this.pY = this.sy(p.z, 0.09);
    const dx = this.pX - this.sx(p.x - p.vx * 0.03, tz);
    const dy = this.pY - this.sy(tz, 0.09);
    this.pA = dx * dx + dy * dy > 0.04 ? Math.atan2(dy, dx) : -Math.PI / 2;
    this.pS = this.u * this.scaleAt(p.z);
  }

  private drawProjectiles(list: readonly Projectile[], skin: SkinDef, fever: boolean, t: number): void {
    const c = this.ctx;
    c.save();
    c.globalCompositeOperation = "lighter";
    // pass 1: skin-tinted glow trails (single style setup for the whole batch)
    const trailLen = fever ? 0.12 : 0.075;
    c.strokeStyle = skin.trailColor;
    c.lineCap = "round";
    c.globalAlpha = fever ? 0.6 : 0.42;
    for (const p of list) {
      const s = this.scaleAt(p.z);
      const tz = p.z + trailLen;
      c.lineWidth = Math.max(1.5, this.u * s * 0.026);
      c.beginPath();
      c.moveTo(this.sx(p.x - p.vx * trailLen * 0.4, tz), this.sy(tz, 0.09));
      c.lineTo(this.sx(p.x, p.z), this.sy(p.z, 0.09));
      c.stroke();
    }
    c.globalAlpha = 1;
    c.lineJoin = "round";
    // pass 2: iconic weapon heads (one transform per projectile, reset via cached base matrix)
    const base = c.getTransform();
    const fv = fever ? 1.15 : 1;
    for (const p of list) {
      this.projPose(p);
      const x = this.pX;
      const y = this.pY;
      const sz = this.pS;
      switch (p.weapon) {
        case "bow": {
          // golden divya arrow: metallic head, shaft, glowing V-fletching + comet trail
          const L = sz * 0.085 * fv;
          const W = sz * 0.018 * fv;
          c.globalCompositeOperation = "lighter";
          this.drawGlow("#ffd34d", x, y, sz * 0.045 * fv, 0.85);
          c.translate(x, y);
          c.rotate(this.pA);
          c.fillStyle = "rgba(255,206,80,0.5)";
          c.beginPath();
          c.moveTo(-L * 0.6, -W * 0.7);
          c.lineTo(-L * 2.6, 0);
          c.lineTo(-L * 0.6, W * 0.7);
          c.closePath();
          c.fill();
          c.globalCompositeOperation = "source-over";
          arrowShape(c, L, W);
          c.globalCompositeOperation = "lighter";
          fletching(c, L, W);
          c.setTransform(base);
          break;
        }
        case "agneyastra": {
          // layered blazing fireball with flickering trailing tongues
          const R = sz * 0.042 * fv;
          c.globalCompositeOperation = "lighter";
          this.drawGlow("#ff4a12", x, y, R * 3.4, 0.55);
          c.translate(x, y);
          c.rotate(this.pA);
          flameTongues(c, R, t, p.spin);
          c.globalCompositeOperation = "source-over";
          fillDisc(c, 0, 0, R, "#ff5a14");
          c.globalCompositeOperation = "lighter";
          fillDisc(c, R * 0.1, 0, R * 0.72, "#ffc23a");
          fillDisc(c, R * 0.18, 0, R * 0.4, "#ffffff");
          c.setTransform(base);
          break;
        }
        case "chakra": {
          // 12-tooth serrated Sudarshana with ring, lotus hub and spin-blur
          const r = sz * 0.044 * fv;
          const spin = p.spin * 1.6;
          c.globalCompositeOperation = "lighter";
          this.drawGlow("#ffd34d", x, y, r * 2.8, 0.7);
          c.translate(x, y);
          c.scale(1, 0.62);
          c.strokeStyle = "rgba(255,214,90,0.55)";
          c.lineWidth = r * 0.3;
          c.beginPath();
          c.arc(0, 0, r * 1.62, spin, spin + 1.9);
          c.moveTo(Math.cos(spin + Math.PI) * r * 1.62, Math.sin(spin + Math.PI) * r * 1.62);
          c.arc(0, 0, r * 1.62, spin + Math.PI, spin + Math.PI + 1.9);
          c.stroke();
          c.rotate(spin);
          c.globalCompositeOperation = "source-over";
          chakraShape(c, r, 0.6);
          c.setTransform(base);
          c.globalCompositeOperation = "lighter";
          this.drawGlow("#ff4d6d", x, y, r * 0.8, 0.7);
          break;
        }
        case "vajra": {
          // double-ended diamond thunderbolt with crackling arcs
          const L = sz * 0.075 * fv;
          const W = L * 0.2;
          c.globalCompositeOperation = "lighter";
          this.drawGlow("#5fe3ff", x, y, L * 1.5, 0.85);
          c.translate(x, y);
          c.rotate(this.pA);
          c.globalCompositeOperation = "source-over";
          vajraShape(c, L, W, 0.6);
          c.globalCompositeOperation = "lighter";
          c.strokeStyle = "#e8fdff";
          lightningArcs(c, L, L * 0.9, 3, Math.max(1, sz * 0.006));
          c.setTransform(base);
          break;
        }
        case "brahmastra": {
          // cosmic lotus-tip lance, orbiting ring, prismatic plasma wake
          const L = sz * 0.11 * fv;
          const W = L * 0.13;
          c.globalCompositeOperation = "lighter";
          this.drawGlow("#ff5cf0", x, y, L * 0.95, 0.7);
          c.translate(x, y);
          c.rotate(this.pA);
          for (let k = 0; k < 3; k++) {
            const off = (k - 1) * W * 0.9;
            const len = L * (1.9 + Math.sin(t * 20 + p.spin + k * 2) * 0.25);
            c.fillStyle = PRISM[k] ?? "#ffffff";
            c.beginPath();
            c.moveTo(-L * 0.25, off - W * 0.55);
            c.lineTo(-len, off * 2.4);
            c.lineTo(-L * 0.25, off + W * 0.55);
            c.closePath();
            c.fill();
          }
          this.drawGlow("#fff2a8", L * 0.8, 0, L * 0.45, 0.9);
          c.globalCompositeOperation = "source-over";
          lanceShape(c, L, W, 0.8);
          c.globalCompositeOperation = "lighter";
          lanceRing(c, L, W, p.spin * 1.5, 0.6);
          c.setTransform(base);
          break;
        }
      }
    }
    c.restore();
  }

  // ── Dharma Sena crowd ─────────────────────────────────────

  private formation(n: number): Slot[] {
    const hit = this.formations.get(n);
    if (hit) return hit;
    const slots: Slot[] = [];
    for (let i = 0; i < n; i++) {
      const r = n === 1 ? 0 : Math.sqrt((i + 0.5) / n);
      const a = i * 2.399963;
      slots.push({ ox: Math.cos(a) * r, oz: Math.sin(a) * r, phase: (i * 1.7) % TAU });
    }
    slots.sort((a, b) => a.oz - b.oz);
    this.formations.set(n, slots);
    return slots;
  }

  private drawCrowd(e: AstraRushEngine, t: number, skin: SkinDef): void {
    const n = Math.min(MAX_CROWD, Math.max(0, Math.round(e.sena)));
    if (n <= 0) return;
    const half = e.crowdHalfWidth;
    const slots = this.formation(n);
    const inv = e.invulnTimer > 0 && Math.floor(t * 14) % 2 === 0;
    const running = e.phase === "playing";
    // the slot closest to front-centre is taken over by the Hero Commander
    let cmd = 0;
    let best = Infinity;
    for (let i = 0; i < slots.length; i++) {
      const sl = slots[i];
      if (!sl) continue;
      const d = sl.ox * sl.ox * 1.6 + (1 - sl.oz) * (1 - sl.oz);
      if (d < best) {
        best = d;
        cmd = i;
      }
    }
    for (let i = 0; i < slots.length; i++) {
      const sl = slots[i];
      if (!sl || i === cmd) continue;
      const wx = e.playerX + sl.ox * half;
      const wz = PLAYER_LINE_Z + sl.oz * 0.03;
      const s = this.scaleAt(wz);
      const x = this.sx(wx, wz);
      const y = this.sy(wz);
      const size = 0.075 * this.u * s;
      const bounce = running ? Math.abs(Math.sin(t * 11 + sl.phase)) * size * 0.35 : Math.abs(Math.sin(t * 3 + sl.phase)) * size * 0.12;
      this.drawWarrior(x, y, size, bounce, inv, t + sl.phase, skin, running);
    }
    // Hero Commander: front-centre, 1.45x, holding the active astra
    const wz = PLAYER_LINE_Z + 0.032;
    const s = this.scaleAt(wz);
    const size = 0.075 * this.u * s * 1.45;
    const bounce = running ? Math.abs(Math.sin(t * 11)) * size * 0.22 : Math.abs(Math.sin(t * 3)) * size * 0.08;
    this.drawCommander(this.sx(e.playerX, wz), this.sy(wz), size, bounce, inv, t, skin, e.effectiveWeapon, running);
  }

  /** Squad warrior — drawn in unit space (1 unit = s px, feet at origin). */
  private drawWarrior(x: number, gy: number, s: number, bounce: number, ghost: boolean, t: number, skin: SkinDef, running: boolean): void {
    const c = this.ctx;
    // shadow
    c.fillStyle = "rgba(0,0,0,0.3)";
    c.beginPath();
    c.ellipse(x, gy, s * 0.45, s * 0.14, 0, 0, TAU);
    c.fill();
    const id = skin.id;
    const tone = toneOf(skin);
    const run = running ? 1 : 0.25;
    const sw = Math.sin(t * 11) * run;
    const hy = -1.24;
    c.save();
    c.translate(x, gy - bounce);
    c.scale(s, s);
    c.lineCap = "round";
    c.lineJoin = "round";
    if (ghost) c.globalAlpha = 0.55;

    // halo
    if (id === "hanuman") {
      c.fillStyle = skin.haloColor;
      const spin = t * 2;
      c.beginPath();
      for (let i = 0; i < 8; i++) {
        const a = spin + (i / 8) * TAU;
        c.moveTo(Math.cos(a - 0.16) * 0.34, hy - 0.08 + Math.sin(a - 0.16) * 0.34);
        c.lineTo(Math.cos(a) * 0.5, hy - 0.08 + Math.sin(a) * 0.5);
        c.lineTo(Math.cos(a + 0.16) * 0.34, hy - 0.08 + Math.sin(a + 0.16) * 0.34);
      }
      c.fill();
      c.strokeStyle = "#ffd34d";
      c.lineWidth = 0.08;
      c.beginPath();
      c.arc(0, hy - 0.08, 0.34, 0, TAU);
      c.stroke();
    } else {
      c.strokeStyle = id === "shiva" ? "rgba(217,194,255,0.7)" : skin.haloColor;
      c.lineWidth = 0.07;
      c.beginPath();
      c.arc(0, hy - 0.08, 0.34, 0, TAU);
      c.stroke();
    }

    // fluttering cape / angavastram + Hanuman tail
    this.heroCape(id, t, run);
    if (id === "hanuman") this.heroTail(t, 1.1, false);

    // running legs
    c.strokeStyle = id === "arjuna" ? "#1c2f4f" : tone;
    c.lineWidth = 0.15;
    c.beginPath();
    c.moveTo(-0.11, -0.5);
    c.lineTo(-0.12 + sw * 0.1, -0.03 - Math.max(0, sw) * 0.1);
    c.moveTo(0.11, -0.5);
    c.lineTo(0.12 - sw * 0.1, -0.03 - Math.max(0, -sw) * 0.1);
    c.stroke();

    // waist wrap
    c.fillStyle = WAIST[id];
    c.beginPath();
    c.moveTo(-0.22, -0.64);
    c.lineTo(0.22, -0.64);
    c.lineTo(0.28, -0.36);
    c.lineTo(-0.28, -0.36);
    c.closePath();
    c.fill();
    if (id === "shiva") {
      c.strokeStyle = "#1a0e08";
      c.lineWidth = 0.04;
      c.beginPath();
      c.moveTo(-0.12, -0.62);
      c.lineTo(-0.15, -0.42);
      c.moveTo(0.1, -0.62);
      c.lineTo(0.13, -0.42);
      c.stroke();
    }

    // torso
    c.fillStyle = id === "hanuman" ? "#ff4a1a" : id === "arjuna" ? "#1fb8ff" : tone;
    c.beginPath();
    c.moveTo(-0.2, -0.62);
    c.lineTo(-0.31, -1.02);
    c.lineTo(0.31, -1.02);
    c.lineTo(0.2, -0.62);
    c.closePath();
    c.fill();
    switch (id) {
      case "vanara":
        c.strokeStyle = "#ff8f1f";
        c.lineWidth = 0.08;
        c.beginPath();
        c.moveTo(-0.27, -0.98);
        c.lineTo(0.2, -0.66);
        c.stroke();
        break;
      case "hanuman":
        c.strokeStyle = "#ffffff";
        c.lineWidth = 0.035;
        c.beginPath();
        c.moveTo(-0.27, -0.98);
        c.lineTo(0.2, -0.66);
        c.stroke();
        break;
      case "arjuna":
        c.fillStyle = "#dfe8f2";
        c.fillRect(-0.16, -0.98, 0.32, 0.16);
        break;
      case "shiva":
        c.strokeStyle = "#6b3a1a";
        c.lineWidth = 0.05;
        c.beginPath();
        c.arc(0, -1.04, 0.17, 0.2 * Math.PI, 0.8 * Math.PI);
        c.stroke();
        break;
    }
    c.fillStyle = "#ffcf2e";
    c.fillRect(-0.23, -0.67, 0.46, 0.06);

    // arms
    c.strokeStyle = tone;
    c.lineWidth = 0.1;
    c.beginPath();
    c.moveTo(-0.28, -0.98);
    c.lineTo(-0.38, -0.62 + sw * 0.05);
    c.moveTo(0.28, -0.98);
    c.lineTo(0.38, -1.0);
    c.stroke();

    // head
    if (id === "hanuman" || id === "vanara") {
      fillDisc(c, -0.18, hy + 0.01, 0.065, tone);
      fillDisc(c, 0.18, hy + 0.01, 0.065, tone);
    }
    fillDisc(c, 0, hy, 0.2, tone);
    if (id === "hanuman") ell(c, 0, hy + 0.08, 0.12, 0.08, "#f7c08a");

    // headgear
    switch (id) {
      case "vanara":
        c.fillStyle = "#ffcf2e";
        c.beginPath();
        c.moveTo(-0.2, hy - 0.08);
        c.lineTo(0.2, hy - 0.08);
        c.lineTo(0.15, hy - 0.24);
        c.lineTo(0.09, hy - 0.24);
        c.lineTo(0, hy - 0.46);
        c.lineTo(-0.09, hy - 0.24);
        c.lineTo(-0.15, hy - 0.24);
        c.closePath();
        c.fill();
        fillDisc(c, 0, hy - 0.15, 0.04, "#ff2d1a");
        break;
      case "hanuman":
        c.fillStyle = skin.accentColor;
        c.beginPath();
        c.moveTo(-0.22, -1.3);
        c.lineTo(-0.17, -1.52);
        c.lineTo(-0.08, -1.44);
        c.lineTo(0, -1.74);
        c.lineTo(0.08, -1.44);
        c.lineTo(0.17, -1.52);
        c.lineTo(0.22, -1.3);
        c.closePath();
        c.fill();
        fillDisc(c, 0, -1.4, 0.045, "#ff2d1a");
        break;
      case "arjuna": {
        const f = Math.sin(t * 8) * 0.04;
        c.strokeStyle = "#ffffff";
        c.lineWidth = 0.06;
        c.beginPath();
        c.moveTo(0.04, -1.6);
        c.quadraticCurveTo(0.26 + f, -1.72, 0.3 + f, -1.92);
        c.stroke();
        c.fillStyle = "#dfe8f2";
        c.beginPath();
        c.moveTo(-0.2, -1.32);
        c.lineTo(-0.16, -1.5);
        c.lineTo(-0.06, -1.46);
        c.lineTo(0, -1.66);
        c.lineTo(0.06, -1.46);
        c.lineTo(0.16, -1.5);
        c.lineTo(0.2, -1.32);
        c.closePath();
        c.fill();
        fillDisc(c, 0, -1.42, 0.035, "#5ff2ff");
        break;
      }
      case "shiva":
        ell(c, 0, -1.5, 0.13, 0.17, "#1a0e2e");
        c.strokeStyle = "#ffffff";
        c.lineWidth = 0.05;
        c.beginPath();
        c.arc(-0.07, -1.54, 0.09, Math.PI * 0.55, Math.PI * 1.45);
        c.stroke();
        fillDisc(c, 0, hy - 0.09, 0.03, "#ff4d8a");
        break;
    }

    // signature weapon
    switch (id) {
      case "vanara":
      case "arjuna":
        c.strokeStyle = id === "arjuna" ? "#e6eef8" : "#ffcf2e";
        c.lineWidth = 0.07;
        c.beginPath();
        c.arc(0.34, -0.95, 0.34, -Math.PI * 0.55, Math.PI * 0.55);
        c.stroke();
        c.strokeStyle = id === "arjuna" ? "rgba(127,232,255,0.95)" : "rgba(255,241,194,0.85)";
        c.lineWidth = 0.025;
        c.beginPath();
        c.moveTo(0.28, -1.27);
        c.lineTo(0.28, -0.63);
        c.stroke();
        break;
      case "hanuman":
        this.heroGada(0.38, -1.0, 0.25, 0.55);
        break;
      case "shiva":
        this.heroTrishul(0.4, -0.95, 0.6, t, false);
        break;
    }
    fillDisc(c, 0.38, -1.0, 0.055, tone);
    c.restore();
  }

  // ── Hero Commander ────────────────────────────────────────

  /** Front-centre Hero Commander — unit space, crisp mythological detail + active astra. */
  private drawCommander(
    x: number,
    gy: number,
    S: number,
    bounce: number,
    ghost: boolean,
    t: number,
    skin: SkinDef,
    weapon: WeaponId,
    running: boolean,
  ): void {
    const c = this.ctx;
    const id = skin.id;
    const tone = toneOf(skin);
    const run = running ? 1 : 0.25;
    const ph = t * 11;
    const sw = Math.sin(ph) * run;
    const fx = !ghost;
    const hy = -1.27;

    // ground shadow + golden command ring
    c.fillStyle = "rgba(0,0,0,0.38)";
    c.beginPath();
    c.ellipse(x, gy, S * 0.6, S * 0.18, 0, 0, TAU);
    c.fill();
    c.strokeStyle = "rgba(255,207,90,0.6)";
    c.lineWidth = Math.max(1, S * 0.035);
    c.beginPath();
    c.ellipse(x, gy, S * 0.74, S * 0.22, 0, 0, TAU);
    c.stroke();

    c.save();
    c.translate(x, gy - bounce);
    c.scale(S, S);
    c.lineCap = "round";
    c.lineJoin = "round";
    if (ghost) c.globalAlpha = 0.55;

    if (fx) this.addGlow(skin.haloColor, 0, -0.95, 1.15, 0.22);
    this.heroHalo(skin, hy, t, fx);
    this.heroCape(id, t, run);
    if (id === "hanuman") this.heroTail(t, 1.25, fx);
    this.heroLegs(id, tone, ph, run);
    this.heroWaist(id, sw);
    this.heroTorso(id, tone, fx);

    // left arm + signature weapon
    const lhx = -0.45;
    const lhy = -0.74 + sw * 0.02;
    strokeLimb(c, -0.3, -0.97, -0.47, -0.86, lhx, lhy, 0.11, tone);
    fillDisc(c, -0.39, -0.92, 0.055, "#ffcf2e");
    if (id === "hanuman") this.heroGada(lhx, lhy, -0.3, 1);
    else if (id === "shiva") this.heroTrishul(lhx, lhy, 1, t, fx);
    else if (id === "arjuna" && weapon !== "bow") this.heroBow(lhx - 0.02, lhy, Math.PI, 0.9, true, false, fx);
    fillDisc(c, lhx, lhy, 0.065, tone);

    this.heroHead(skin, tone, hy, t, fx);

    // right arm + active astra held out front
    const rhx = 0.58;
    const rhy = -1.15 + sw * 0.015;
    strokeLimb(c, 0.3, -0.97, 0.52, -0.95, rhx, rhy, 0.11, tone);
    fillDisc(c, 0.42, -0.96, 0.055, "#ffcf2e");
    this.heroAstra(weapon, skin, rhx, rhy, t, fx);
    fillDisc(c, rhx, rhy, 0.065, tone);
    c.restore();
  }

  private heroHalo(skin: SkinDef, hy: number, t: number, fx: boolean): void {
    const c = this.ctx;
    switch (skin.id) {
      case "vanara":
        if (fx) this.addGlow("#ffe178", 0, hy, 0.55, 0.35);
        c.fillStyle = "rgba(255,225,120,0.18)";
        c.beginPath();
        c.arc(0, hy, 0.36, 0, TAU);
        c.fill();
        c.strokeStyle = "#ffe178";
        c.lineWidth = 0.035;
        c.stroke();
        break;
      case "hanuman": {
        // blazing radiant sun-halo
        if (fx) this.addGlow("#ff8a1a", 0, hy, 0.9, 0.55 + Math.sin(t * 9) * 0.12);
        const spin = t * 1.6;
        c.fillStyle = "#ffb02e";
        c.beginPath();
        for (let i = 0; i < 14; i++) {
          const a = spin + (i / 14) * TAU;
          const len = i % 2 ? 0.5 : 0.62 + Math.sin(t * 12 + i) * 0.04;
          c.moveTo(Math.cos(a - 0.16) * 0.36, hy + Math.sin(a - 0.16) * 0.36);
          c.lineTo(Math.cos(a) * len, hy + Math.sin(a) * len);
          c.lineTo(Math.cos(a + 0.16) * 0.36, hy + Math.sin(a + 0.16) * 0.36);
        }
        c.fill();
        fillDisc(c, 0, hy, 0.37, "#ffd34d");
        fillDisc(c, 0, hy, 0.31, "#ff8a1a");
        break;
      }
      case "arjuna":
        if (fx) this.addGlow("#5ff2ff", 0, hy, 0.6, 0.45);
        c.strokeStyle = "#7fe8ff";
        c.lineWidth = 0.03;
        c.beginPath();
        c.arc(0, hy, 0.36, 0, TAU);
        c.stroke();
        c.strokeStyle = "rgba(255,255,255,0.7)";
        c.lineWidth = 0.012;
        c.beginPath();
        c.arc(0, hy, 0.41, 0, TAU);
        c.stroke();
        break;
      case "shiva":
        if (fx) this.addGlow("#9b7dff", 0, hy, 0.8, 0.5);
        c.strokeStyle = "#d9c2ff";
        c.lineWidth = 0.025;
        c.beginPath();
        c.arc(0, hy, 0.4, 0, TAU);
        c.stroke();
        break;
    }
  }

  private heroCape(id: SkinId, t: number, run: number): void {
    const c = this.ctx;
    const amp = 0.035 + run * 0.035;
    const f1 = Math.sin(t * 9) * amp;
    const f2 = Math.sin(t * 9 + 1.9) * amp;
    if (id === "vanara") {
      // fluttering saffron angavastram streamers
      c.fillStyle = "#ff8f1f";
      c.beginPath();
      for (const d of SIDES) {
        const f = d < 0 ? f1 : f2;
        c.moveTo(d * 0.26, -1.0);
        c.quadraticCurveTo(d * (0.6 + f), -0.86, d * (0.7 + f * 2), -0.46 + f);
        c.lineTo(d * (0.58 + f * 2), -0.4 + f);
        c.quadraticCurveTo(d * (0.48 + f), -0.74, d * 0.2, -0.88);
        c.closePath();
      }
      c.fill();
      return;
    }
    const bottom = id === "arjuna" ? -0.22 : -0.34;
    c.fillStyle = id === "hanuman" ? "#ffa024" : id === "arjuna" ? "#0f6fb8" : "#3a1f7a";
    c.beginPath();
    c.moveTo(-0.28, -1.0);
    c.quadraticCurveTo(-0.56 - f1, -0.7, -0.5 - f1 * 1.8, bottom);
    c.lineTo(-0.25, bottom - 0.06 + f2);
    c.lineTo(0, bottom + 0.02 - f1 * 0.5);
    c.lineTo(0.25, bottom - 0.06 - f2);
    c.lineTo(0.5 + f2 * 1.8, bottom);
    c.quadraticCurveTo(0.56 + f2, -0.7, 0.28, -1.0);
    c.closePath();
    c.fill();
    c.strokeStyle = id === "arjuna" ? "#7fe8ff" : "#ffd34d";
    c.lineWidth = 0.025;
    c.stroke();
  }

  /** Hanuman's expressive curling tail with fiery tip. */
  private heroTail(t: number, k: number, fx: boolean): void {
    const c = this.ctx;
    const sw = Math.sin(t * 6) * 0.08;
    c.strokeStyle = "#e0571a";
    c.lineWidth = 0.085 * k;
    c.beginPath();
    c.moveTo(-0.14, -0.55);
    c.bezierCurveTo(-0.72, -0.5 + sw, -0.86, -1.05 + sw, -0.62, -1.3 + sw);
    c.quadraticCurveTo(-0.48, -1.44 + sw, -0.44, -1.3 + sw);
    c.stroke();
    if (fx) this.addGlow("#ff7a1a", -0.44, -1.3 + sw, 0.2, 0.9);
    fillDisc(c, -0.44, -1.3 + sw, 0.05 * k, "#ffd34d");
  }

  private heroLegs(id: SkinId, tone: string, ph: number, run: number): void {
    const c = this.ctx;
    const legCol = id === "arjuna" ? "#1c2f4f" : tone;
    for (const d of SIDES) {
      const sp = Math.sin(ph + (d > 0 ? Math.PI : 0)) * run;
      const lift = Math.max(0, sp);
      const kx = d * 0.12 + sp * 0.05;
      const ky = -0.28 - lift * 0.08;
      const fx = d * 0.13 + sp * 0.12;
      const fy = -0.03 - lift * 0.1;
      strokeLimb(c, d * 0.11, -0.52, kx, ky, fx, fy, 0.12, legCol);
      c.fillStyle = id === "arjuna" ? "#dfe8f2" : "#ffcf2e";
      c.fillRect(fx - 0.06, fy - 0.08, 0.12, 0.035);
      ell(c, fx + d * 0.02, fy + 0.01, 0.075, 0.035, id === "arjuna" ? "#6b4a2a" : "#5a2a10");
    }
  }

  private heroWaist(id: SkinId, sw: number): void {
    const c = this.ctx;
    c.fillStyle = WAIST[id];
    c.beginPath();
    c.moveTo(-0.22, -0.66);
    c.lineTo(0.22, -0.66);
    c.lineTo(0.3 + sw * 0.03, -0.34);
    c.quadraticCurveTo(0, -0.3, -0.3 + sw * 0.03, -0.34);
    c.closePath();
    c.fill();
    c.beginPath();
    if (id === "shiva") {
      // tiger-skin stripes
      c.strokeStyle = "#1a0e08";
      c.lineWidth = 0.035;
      for (let k = 0; k < 4; k++) {
        const sx = -0.18 + k * 0.125;
        c.moveTo(sx, -0.62);
        c.quadraticCurveTo(sx + 0.05, -0.52, sx - 0.01, -0.4);
      }
    } else {
      c.strokeStyle = id === "arjuna" ? "#ffd34d" : "#c2410c";
      c.lineWidth = 0.03;
      c.moveTo(-0.29, -0.36);
      c.quadraticCurveTo(0, -0.32, 0.29, -0.36);
      c.moveTo(0, -0.64);
      c.lineTo(0.02, -0.33);
    }
    c.stroke();
    c.fillStyle = "#ffcf2e";
    c.fillRect(-0.23, -0.69, 0.46, 0.06);
    fillDisc(c, 0, -0.66, 0.045, id === "shiva" ? "#9b6bff" : "#ff2d55");
  }

  private heroTorso(id: SkinId, tone: string, fx: boolean): void {
    const c = this.ctx;
    c.fillStyle = tone;
    c.fillRect(-0.06, -1.13, 0.12, 0.12);
    c.fillStyle = id === "hanuman" ? "#ff4a1a" : id === "arjuna" ? "#1fb8ff" : tone;
    c.beginPath();
    c.moveTo(-0.19, -0.66);
    c.lineTo(-0.34, -0.98);
    c.quadraticCurveTo(0, -1.1, 0.34, -0.98);
    c.lineTo(0.19, -0.66);
    c.closePath();
    c.fill();
    if (id === "arjuna") {
      // electric-cyan royal chestplate with silver trim
      c.fillStyle = "#0b7fc4";
      c.beginPath();
      c.moveTo(-0.2, -0.95);
      c.lineTo(0.2, -0.95);
      c.lineTo(0.14, -0.7);
      c.lineTo(0, -0.66);
      c.lineTo(-0.14, -0.7);
      c.closePath();
      c.fill();
      c.strokeStyle = "#dfe8f2";
      c.lineWidth = 0.025;
      c.stroke();
      c.beginPath();
      c.moveTo(-0.17, -0.84);
      c.lineTo(0.17, -0.84);
      c.stroke();
      c.strokeStyle = "#ffd34d";
      c.lineWidth = 0.035;
      c.beginPath();
      c.arc(0, -1.06, 0.15, 0.2 * Math.PI, 0.8 * Math.PI);
      c.stroke();
      if (fx) this.addGlow("#5ff2ff", 0, -0.88, 0.13, 0.9);
      fillDisc(c, 0, -0.88, 0.04, "#ffffff");
      c.fillStyle = "#dfe8f2";
      for (const d of SIDES) {
        c.beginPath();
        c.ellipse(d * 0.3, -0.97, 0.1, 0.07, d * 0.4, Math.PI, TAU);
        c.closePath();
        c.fill();
      }
      return;
    }
    // musculature
    c.strokeStyle = id === "hanuman" ? "rgba(130,20,0,0.6)" : "rgba(0,0,0,0.2)";
    c.lineWidth = 0.022;
    c.beginPath();
    c.moveTo(-0.24, -0.92);
    c.quadraticCurveTo(-0.12, -0.81, 0, -0.89);
    c.quadraticCurveTo(0.12, -0.81, 0.24, -0.92);
    c.moveTo(0, -0.87);
    c.lineTo(0, -0.69);
    c.moveTo(-0.08, -0.78);
    c.lineTo(0.08, -0.78);
    c.moveTo(-0.07, -0.72);
    c.lineTo(0.07, -0.72);
    c.stroke();
    switch (id) {
      case "vanara":
        // saffron angavastram sash + gold hara
        c.strokeStyle = "#ff8f1f";
        c.lineWidth = 0.08;
        c.beginPath();
        c.moveTo(-0.28, -0.98);
        c.lineTo(0.2, -0.67);
        c.stroke();
        c.strokeStyle = "#ffcf2e";
        c.lineWidth = 0.03;
        c.beginPath();
        c.arc(0, -1.05, 0.16, 0.2 * Math.PI, 0.8 * Math.PI);
        c.stroke();
        fillDisc(c, 0, -0.89, 0.035, "#ff2d55");
        break;
      case "hanuman":
        // blazing chest + white janeu + gold necklace
        if (fx) this.addGlow("#ffcc33", 0, -0.86, 0.32, 0.35);
        c.strokeStyle = "#ffffff";
        c.lineWidth = 0.022;
        c.beginPath();
        c.moveTo(-0.27, -0.98);
        c.quadraticCurveTo(-0.02, -0.8, 0.19, -0.67);
        c.stroke();
        c.strokeStyle = "#ffcf2e";
        c.lineWidth = 0.035;
        c.beginPath();
        c.arc(0, -1.05, 0.16, 0.2 * Math.PI, 0.8 * Math.PI);
        c.stroke();
        break;
      case "shiva": {
        // serpent around the neck + rudraksha mala
        c.strokeStyle = "#3fae6a";
        c.lineWidth = 0.035;
        c.beginPath();
        c.arc(0, -1.07, 0.14, 0.15 * Math.PI, 0.85 * Math.PI);
        c.stroke();
        c.fillStyle = "#6b3a1a";
        c.beginPath();
        for (let i = 0; i <= 8; i++) {
          const a = Math.PI * (0.18 + (i / 8) * 0.64);
          const bx = Math.cos(a) * 0.21;
          const bY = -1.05 + Math.sin(a) * 0.21;
          c.moveTo(bx + 0.026, bY);
          c.arc(bx, bY, 0.026, 0, TAU);
        }
        c.fill();
        break;
      }
    }
  }

  private heroHead(skin: SkinDef, tone: string, hy: number, t: number, fx: boolean): void {
    const c = this.ctx;
    const id = skin.id;
    const fl = Math.sin(t * 8) * 0.04;
    // back hair / matted locks
    if (id === "arjuna") ell(c, 0, hy + 0.1, 0.23, 0.27, "#1a1208");
    else if (id === "shiva") {
      c.fillStyle = "#1a0e2e";
      c.beginPath();
      c.moveTo(-0.2, hy - 0.08);
      c.quadraticCurveTo(-0.34, hy + 0.2, -0.26 + fl, hy + 0.42);
      c.lineTo(0.26 - fl, hy + 0.42);
      c.quadraticCurveTo(0.34, hy + 0.2, 0.2, hy - 0.08);
      c.closePath();
      c.fill();
    }
    if (id === "vanara" || id === "hanuman") {
      fillDisc(c, -0.19, hy + 0.01, 0.065, tone);
      fillDisc(c, 0.19, hy + 0.01, 0.065, tone);
    }
    fillDisc(c, 0, hy, 0.19, tone);
    if (id === "vanara" || id === "hanuman") ell(c, 0, hy + 0.085, 0.12, 0.08, id === "hanuman" ? "#f7c08a" : "#f8dcb0");
    // eyes, brows, smile
    c.fillStyle = "#1a0a05";
    c.beginPath();
    c.arc(-0.068, hy - 0.01, 0.026, 0, TAU);
    c.moveTo(0.094, hy - 0.01);
    c.arc(0.068, hy - 0.01, 0.026, 0, TAU);
    c.fill();
    c.strokeStyle = "#2a1408";
    c.lineWidth = 0.018;
    c.beginPath();
    c.moveTo(-0.11, hy - 0.06);
    c.lineTo(-0.035, hy - 0.045);
    c.moveTo(0.11, hy - 0.06);
    c.lineTo(0.035, hy - 0.045);
    c.stroke();
    c.strokeStyle = "#7a2a10";
    c.lineWidth = 0.016;
    c.beginPath();
    c.arc(0, hy + 0.06, 0.05, 0.25 * Math.PI, 0.75 * Math.PI);
    c.stroke();

    switch (id) {
      case "vanara": {
        // glowing sun-tilak
        if (fx) this.addGlow("#ff9a2a", 0, hy - 0.11, 0.1, 0.9);
        fillDisc(c, 0, hy - 0.11, 0.026, "#ff3d1a");
        // tall tiered golden mukut
        c.fillStyle = "#ffcf2e";
        c.beginPath();
        c.moveTo(-0.2, hy - 0.13);
        c.lineTo(0.2, hy - 0.13);
        c.lineTo(0.17, hy - 0.27);
        c.lineTo(-0.17, hy - 0.27);
        c.closePath();
        c.moveTo(-0.145, hy - 0.27);
        c.lineTo(0.145, hy - 0.27);
        c.lineTo(0.11, hy - 0.41);
        c.lineTo(-0.11, hy - 0.41);
        c.closePath();
        c.moveTo(-0.09, hy - 0.41);
        c.lineTo(0.09, hy - 0.41);
        c.lineTo(0, hy - 0.64);
        c.closePath();
        for (const d of SIDES) {
          c.moveTo(d * 0.19, hy - 0.13);
          c.lineTo(d * 0.3, hy - 0.25);
          c.lineTo(d * 0.17, hy - 0.22);
          c.closePath();
        }
        c.fill();
        c.strokeStyle = "#b8741a";
        c.lineWidth = 0.018;
        c.stroke();
        fillDisc(c, 0, hy - 0.2, 0.035, "#ff2d55");
        fillDisc(c, 0, hy - 0.34, 0.025, "#38e8ff");
        if (fx) this.addGlow("#fff1a8", 0, hy - 0.64, 0.09, 0.9);
        break;
      }
      case "hanuman": {
        // white-U vermilion tilak
        c.strokeStyle = "#ffffff";
        c.lineWidth = 0.016;
        c.beginPath();
        c.moveTo(-0.04, hy - 0.15);
        c.quadraticCurveTo(0, hy - 0.05, 0.04, hy - 0.15);
        c.stroke();
        c.strokeStyle = "#ff1a1a";
        c.lineWidth = 0.02;
        c.beginPath();
        c.moveTo(0, hy - 0.15);
        c.lineTo(0, hy - 0.09);
        c.stroke();
        // golden mukut
        c.fillStyle = skin.accentColor;
        c.beginPath();
        c.moveTo(-0.21, hy - 0.11);
        c.lineTo(-0.25, hy - 0.3);
        c.lineTo(-0.13, hy - 0.25);
        c.lineTo(-0.09, hy - 0.47);
        c.lineTo(0, hy - 0.72);
        c.lineTo(0.09, hy - 0.47);
        c.lineTo(0.13, hy - 0.25);
        c.lineTo(0.25, hy - 0.3);
        c.lineTo(0.21, hy - 0.11);
        c.closePath();
        c.fill();
        c.strokeStyle = "#b8741a";
        c.lineWidth = 0.018;
        c.stroke();
        c.fillStyle = "#c2410c";
        c.fillRect(-0.2, hy - 0.16, 0.4, 0.035);
        fillDisc(c, 0, hy - 0.27, 0.04, "#ff2d1a");
        fillDisc(c, 0, hy - 0.72, 0.03, "#ffffff");
        break;
      }
      case "arjuna": {
        c.strokeStyle = "#ff2d55";
        c.lineWidth = 0.02;
        c.beginPath();
        c.moveTo(0, hy - 0.14);
        c.lineTo(0, hy - 0.08);
        c.stroke();
        // white / cyan feather plume
        c.fillStyle = "#ffffff";
        c.beginPath();
        c.moveTo(0.03, hy - 0.6);
        c.quadraticCurveTo(0.3 + fl, hy - 0.76, 0.4 + fl * 1.6, hy - 1.02);
        c.quadraticCurveTo(0.22 + fl, hy - 0.72, 0.07, hy - 0.52);
        c.closePath();
        c.fill();
        c.strokeStyle = "#7fe8ff";
        c.lineWidth = 0.02;
        c.beginPath();
        c.moveTo(0.05, hy - 0.57);
        c.quadraticCurveTo(0.26 + fl, hy - 0.74, 0.4 + fl * 1.6, hy - 1.02);
        c.stroke();
        // tall silver-gold Kiriti
        c.fillStyle = "#e6eef8";
        c.beginPath();
        c.moveTo(-0.2, hy - 0.11);
        c.lineTo(-0.23, hy - 0.33);
        c.quadraticCurveTo(-0.1, hy - 0.35, -0.075, hy - 0.5);
        c.lineTo(0, hy - 0.7);
        c.lineTo(0.075, hy - 0.5);
        c.quadraticCurveTo(0.1, hy - 0.35, 0.23, hy - 0.33);
        c.lineTo(0.2, hy - 0.11);
        c.closePath();
        c.fill();
        c.strokeStyle = "#ffd34d";
        c.lineWidth = 0.022;
        c.stroke();
        c.fillStyle = "#ffd34d";
        c.fillRect(-0.2, hy - 0.17, 0.4, 0.05);
        if (fx) this.addGlow("#5ff2ff", 0, hy - 0.3, 0.1, 0.9);
        fillDisc(c, 0, hy - 0.3, 0.038, "#5ff2ff");
        break;
      }
      case "shiva": {
        // jata topknot
        ell(c, 0, hy - 0.28, 0.16, 0.17, "#1a0e2e");
        ell(c, 0, hy - 0.5, 0.1, 0.13, "#1a0e2e");
        c.strokeStyle = "#3a2a5e";
        c.lineWidth = 0.018;
        c.beginPath();
        c.moveTo(-0.08, hy - 0.18);
        c.quadraticCurveTo(-0.12, hy - 0.35, -0.03, hy - 0.55);
        c.moveTo(0.08, hy - 0.18);
        c.quadraticCurveTo(0.12, hy - 0.35, 0.03, hy - 0.55);
        c.stroke();
        c.fillStyle = "#8a4a1a";
        c.fillRect(-0.15, hy - 0.2, 0.3, 0.035);
        // glowing white crescent moon
        const mx = -0.13;
        const my = hy - 0.42;
        if (fx) this.addGlow("#e8f4ff", mx, my, 0.22, 0.9);
        c.fillStyle = "#ffffff";
        c.beginPath();
        c.arc(mx, my, 0.1, Math.PI * 0.3, Math.PI * 1.3, false);
        c.arc(mx + 0.04, my - 0.035, 0.085, Math.PI * 1.25, Math.PI * 0.35, true);
        c.closePath();
        c.fill();
        // tripundra
        c.strokeStyle = "#ffffff";
        c.lineWidth = 0.014;
        c.beginPath();
        for (let k = 0; k < 3; k++) {
          const yy = hy - 0.14 + k * 0.03;
          c.moveTo(-0.11, yy);
          c.lineTo(0.11, yy);
        }
        c.stroke();
        // glowing third eye
        if (fx) this.addGlow("#c77dff", 0, hy - 0.11, 0.12, 0.75 + Math.sin(t * 6) * 0.2);
        c.fillStyle = "#ff4d8a";
        c.beginPath();
        c.ellipse(0, hy - 0.11, 0.016, 0.038, 0, 0, TAU);
        c.fill();
        fillDisc(c, 0, hy - 0.11, 0.008, "#ffffff");
        break;
      }
    }
  }

  /** Bow in local frame: arrow axis +x, limbs along y, grip at origin. */
  private heroBow(hx: number, hy: number, ang: number, k: number, gandiva: boolean, nocked: boolean, fx: boolean): void {
    const c = this.ctx;
    const H = 0.46 * k;
    const tipX = -0.13 * k;
    const pull = nocked ? -0.3 * k : tipX;
    const gold = gandiva ? "#e6eef8" : "#ffcf2e";
    c.save();
    c.translate(hx, hy);
    c.rotate(ang);
    // bowstring (Gandiva's glows cyan)
    c.beginPath();
    c.moveTo(tipX, -H);
    c.lineTo(pull, 0);
    c.lineTo(tipX, H);
    if (gandiva && fx) {
      c.globalCompositeOperation = "lighter";
      c.strokeStyle = "rgba(95,242,255,0.55)";
      c.lineWidth = 0.07 * k;
      c.stroke();
      c.globalCompositeOperation = "source-over";
    }
    c.strokeStyle = gandiva ? "#bff6ff" : "#fff1c2";
    c.lineWidth = 0.018 * k;
    c.stroke();
    // limbs (Gandiva double-curved)
    c.beginPath();
    c.moveTo(tipX, -H);
    if (gandiva) {
      c.bezierCurveTo(0.1 * k, -H * 0.9, -0.08 * k, -H * 0.3, 0, 0);
      c.bezierCurveTo(-0.08 * k, H * 0.3, 0.1 * k, H * 0.9, tipX, H);
    } else {
      c.quadraticCurveTo(0.08 * k, -H * 0.55, 0, 0);
      c.quadraticCurveTo(0.08 * k, H * 0.55, tipX, H);
    }
    c.strokeStyle = gold;
    c.lineWidth = 0.06 * k;
    c.stroke();
    c.strokeStyle = gandiva ? "#1fb8ff" : "#b8741a";
    c.lineWidth = 0.02 * k;
    c.stroke();
    // recurved tips
    c.strokeStyle = gandiva ? "#ffd34d" : gold;
    c.lineWidth = 0.035 * k;
    c.beginPath();
    c.moveTo(tipX, -H);
    c.quadraticCurveTo(tipX - 0.06 * k, -H * 1.04, tipX - 0.05 * k, -H * 1.14);
    c.moveTo(tipX, H);
    c.quadraticCurveTo(tipX - 0.06 * k, H * 1.04, tipX - 0.05 * k, H * 1.14);
    c.stroke();
    if (gandiva) {
      fillDisc(c, 0.03 * k, -H * 0.5, 0.025 * k, "#ffd34d");
      fillDisc(c, 0.03 * k, H * 0.5, 0.025 * k, "#ffd34d");
    }
    fillDisc(c, 0, 0, 0.05 * k, gandiva ? "#1fb8ff" : "#a8660a");
    if (nocked) {
      c.strokeStyle = "#ffcf4a";
      c.lineWidth = 0.022 * k;
      c.beginPath();
      c.moveTo(pull, 0);
      c.lineTo(0.5 * k, 0);
      c.stroke();
      c.fillStyle = "#ffffff";
      c.beginPath();
      c.moveTo(0.63 * k, 0);
      c.lineTo(0.48 * k, -0.045 * k);
      c.lineTo(0.48 * k, 0.045 * k);
      c.closePath();
      c.fill();
      c.fillStyle = gandiva ? "#7fe8ff" : "#ffe27a";
      c.beginPath();
      c.moveTo(pull + 0.1 * k, 0);
      c.lineTo(pull - 0.02 * k, -0.05 * k);
      c.lineTo(pull + 0.03 * k, 0);
      c.lineTo(pull - 0.02 * k, 0.05 * k);
      c.closePath();
      c.fill();
      if (fx) this.addGlow(gandiva ? "#5ff2ff" : "#ffd34d", 0.58 * k, 0, 0.16 * k, 0.9);
    }
    c.restore();
  }

  /** Hanuman's golden fluted Gada with lotus pommel (head along -y). */
  private heroGada(hx: number, hy: number, ang: number, k: number): void {
    const c = this.ctx;
    c.save();
    c.translate(hx, hy);
    c.rotate(ang);
    c.scale(k, k);
    c.strokeStyle = "#a8660a";
    c.lineWidth = 0.06;
    c.beginPath();
    c.moveTo(0, 0.2);
    c.lineTo(0, -0.62);
    c.stroke();
    c.strokeStyle = "#ffcf2e";
    c.lineWidth = 0.075;
    c.beginPath();
    c.moveTo(0, -0.18);
    c.lineTo(0, -0.22);
    c.moveTo(0, -0.42);
    c.lineTo(0, -0.46);
    c.stroke();
    // lotus pommel
    c.fillStyle = "#ffcc33";
    for (const d of SIDES) {
      c.beginPath();
      c.ellipse(d * 0.045, 0.24, 0.04, 0.07, d * 0.6, 0, TAU);
      c.fill();
    }
    fillDisc(c, 0, 0.29, 0.035, "#ffe27a");
    // collar + fluted head
    c.fillStyle = "#b8741a";
    c.fillRect(-0.07, -0.67, 0.14, 0.05);
    ell(c, 0, -0.82, 0.18, 0.2, "#ffcc33");
    c.strokeStyle = "#b8741a";
    c.lineWidth = 0.02;
    c.beginPath();
    c.moveTo(0, -1.01);
    c.lineTo(0, -0.63);
    c.moveTo(-0.08, -0.99);
    c.quadraticCurveTo(-0.16, -0.82, -0.08, -0.64);
    c.moveTo(0.08, -0.99);
    c.quadraticCurveTo(0.16, -0.82, 0.08, -0.64);
    c.moveTo(-0.17, -0.82);
    c.lineTo(0.17, -0.82);
    c.stroke();
    c.fillStyle = "rgba(255,255,255,0.6)";
    c.beginPath();
    c.ellipse(-0.07, -0.9, 0.035, 0.06, 0.3, 0, TAU);
    c.fill();
    c.fillStyle = "#ffe27a";
    c.beginPath();
    c.moveTo(-0.04, -1.0);
    c.lineTo(0, -1.12);
    c.lineTo(0.04, -1.0);
    c.closePath();
    c.fill();
    c.restore();
  }

  /** Shiva's golden Trishul with violet-white energy arcs. */
  private heroTrishul(hx: number, hy: number, k: number, t: number, fx: boolean): void {
    const c = this.ctx;
    c.save();
    c.translate(hx, hy);
    c.rotate(-0.08);
    c.scale(k, k);
    c.strokeStyle = "#e8b730";
    c.lineWidth = 0.045;
    c.beginPath();
    c.moveTo(0, 0.62);
    c.lineTo(0, -0.95);
    c.stroke();
    c.strokeStyle = "#ffd34d";
    c.beginPath();
    c.moveTo(-0.2, -1.16);
    c.quadraticCurveTo(-0.21, -0.92, 0, -0.9);
    c.quadraticCurveTo(0.21, -0.92, 0.2, -1.16);
    c.stroke();
    c.fillStyle = "#ffe27a";
    c.beginPath();
    c.moveTo(-0.04, -0.92);
    c.lineTo(0, -1.3);
    c.lineTo(0.04, -0.92);
    c.closePath();
    for (const d of SIDES) {
      c.moveTo(d * 0.165, -1.12);
      c.lineTo(d * 0.215, -1.3);
      c.lineTo(d * 0.24, -1.12);
      c.closePath();
    }
    c.fill();
    c.strokeStyle = "rgba(255,255,255,0.8)";
    c.lineWidth = 0.012;
    c.beginPath();
    c.moveTo(0, -0.3);
    c.lineTo(0, -0.9);
    c.stroke();
    fillDisc(c, 0, -0.86, 0.04, "#ff2d55");
    if (fx) {
      c.globalCompositeOperation = "lighter";
      this.glowRaw("#b07dff", 0, -1.15, 0.42, 0.6 + Math.sin(t * 13) * 0.15);
      c.strokeStyle = "#f4e8ff";
      c.lineWidth = 0.018;
      c.beginPath();
      c.moveTo(-0.215, -1.3);
      for (let j = 1; j <= 6; j++) c.lineTo(-0.215 + j * 0.0717, -1.3 - Math.random() * 0.09);
      c.stroke();
      c.strokeStyle = "#b07dff";
      c.beginPath();
      c.moveTo(0, -1.3);
      for (let j = 1; j <= 3; j++) c.lineTo((Math.random() - 0.5) * 0.16, -1.3 - j * 0.07);
      c.stroke();
      c.globalCompositeOperation = "source-over";
    }
    c.restore();
  }

  /** The currently active astra, held in the Commander's raised right hand. */
  private heroAstra(w: WeaponId, skin: SkinDef, hx: number, hy: number, t: number, fx: boolean): void {
    const c = this.ctx;
    switch (w) {
      case "bow":
        this.heroBow(hx, hy, -Math.PI / 2 + 0.35, 1, skin.id === "arjuna", true, fx);
        break;
      case "agneyastra": {
        c.save();
        c.translate(hx, hy - 0.22);
        if (fx) this.addGlow("#ff6a1a", 0, 0, 0.5, 0.75);
        c.rotate(Math.PI / 2);
        c.globalCompositeOperation = "lighter";
        flameTongues(c, 0.1, t, 1.3);
        c.globalCompositeOperation = "source-over";
        fillDisc(c, 0, 0, 0.1, "#ff5a14");
        c.globalCompositeOperation = "lighter";
        fillDisc(c, 0, 0, 0.07, "#ffc23a");
        fillDisc(c, 0, 0, 0.04, "#ffffff");
        c.restore();
        break;
      }
      case "chakra": {
        // spinning on the raised index finger
        c.strokeStyle = toneOf(skin);
        c.lineWidth = 0.04;
        c.beginPath();
        c.moveTo(hx, hy);
        c.lineTo(hx + 0.01, hy - 0.12);
        c.stroke();
        c.save();
        c.translate(hx + 0.01, hy - 0.27);
        if (fx) {
          c.globalCompositeOperation = "lighter";
          this.glowRaw("#ffd34d", 0, 0, 0.42, 0.7);
          c.strokeStyle = "rgba(255,214,90,0.6)";
          c.lineWidth = 0.035;
          const a0 = t * 16;
          c.beginPath();
          c.arc(0, 0, 0.19, a0, a0 + 1.8);
          c.stroke();
          c.globalCompositeOperation = "source-over";
        }
        c.scale(1, 0.82);
        c.rotate(t * 16);
        chakraShape(c, 0.11, 0);
        c.restore();
        break;
      }
      case "vajra": {
        c.save();
        c.translate(hx, hy - 0.04);
        c.rotate(-Math.PI / 2 + 0.3);
        if (fx) this.addGlow("#5fe3ff", 0, 0, 0.45, 0.75);
        vajraShape(c, 0.26, 0.055, 0);
        if (fx) {
          c.globalCompositeOperation = "lighter";
          c.strokeStyle = "#e8fdff";
          lightningArcs(c, 0.26, 0.3, 2, 0.02);
          c.globalCompositeOperation = "source-over";
        }
        c.restore();
        break;
      }
      case "brahmastra": {
        c.save();
        c.translate(hx, hy);
        c.rotate(-Math.PI / 2 + 0.4);
        if (fx) {
          this.addGlow("#ff5cf0", 0.3, 0, 0.5, 0.6);
          this.addGlow("#fff2a8", 0.48, 0, 0.25, 0.9);
        }
        lanceShape(c, 0.55, 0.07, 0);
        if (fx) {
          c.globalCompositeOperation = "lighter";
          lanceRing(c, 0.55, 0.07, t * 6, 0);
          c.globalCompositeOperation = "source-over";
        }
        c.restore();
        break;
      }
    }
  }

  private drawSenaBadge(e: AstraRushEngine): void {
    const c = this.ctx;
    const gain = e.senaGain;
    const loss = e.senaLoss;
    // punch: snap to 1.4× then ease-back (slight undershoot) to 1× as senaPop decays 1 → 0
    const pop = e.senaPop > 0 ? 1.4 - 0.4 * easeOutBack(1 - e.senaPop) : 1;
    // crimson loss shake
    const shake = loss > 0 ? Math.sin(e.time * 90) * loss * this.u * 0.012 : 0;
    const x = this.sx(e.playerX, PLAYER_LINE_Z) + shake;
    const y = this.sy(PLAYER_LINE_Z) - this.u * 0.27;
    const fs = Math.round(this.u * 0.11);
    const text = `⚔ ${Math.round(e.sena)}`;
    c.font = `900 ${fs}px ${FONT}`;
    const tw = c.measureText(text).width;
    const pw = tw + fs * 1.1;
    const ph = fs * 1.45;

    c.save();
    c.translate(x, y);
    c.scale(pop, pop);
    // glows: gold idle, emerald on gain, crimson on loss
    c.globalCompositeOperation = "lighter";
    this.glowRaw("#ffcc33", 0, 0, pw * 0.75, 0.3 + e.senaPop * 0.25);
    if (gain > 0) {
      this.glowRaw("#2ef58a", 0, 0, pw * (0.85 + (1 - gain) * 0.5), gain * 0.9);
    }
    if (loss > 0) this.glowRaw("#ff2d55", 0, 0, pw * 0.95, loss * 0.85);
    c.globalCompositeOperation = "source-over";

    c.fillStyle = "rgba(40,15,0,0.85)";
    roundRectPath(c, -pw / 2 - 2, -ph / 2 - 2, pw + 4, ph + 4, ph / 2 + 2);
    c.fill();
    const g = c.createLinearGradient(0, -ph / 2, 0, ph / 2);
    g.addColorStop(0, "#fff1a8");
    g.addColorStop(0.5, "#ffcc33");
    g.addColorStop(1, "#e08a10");
    c.fillStyle = g;
    roundRectPath(c, -pw / 2, -ph / 2, pw, ph, ph / 2);
    c.fill();
    // tint overlay: emerald / crimson flash fading back to gold
    if (gain > 0 || loss > 0) {
      const tg = c.createLinearGradient(0, -ph / 2, 0, ph / 2);
      if (loss >= gain) {
        tg.addColorStop(0, "#ff8aa0");
        tg.addColorStop(1, "#c0102e");
      } else {
        tg.addColorStop(0, "#b6ffd6");
        tg.addColorStop(1, "#0fa860");
      }
      c.globalAlpha = Math.max(gain, loss) * 0.85;
      c.fillStyle = tg;
      c.fill();
      c.globalAlpha = 1;
      c.strokeStyle = loss >= gain ? "#ffd0d8" : "#e6fff0";
      c.lineWidth = 2;
      c.stroke();
    }
    c.fillStyle = loss > 0.35 && loss >= gain ? "#ffffff" : "#3a1800";
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.fillText(text, 0, fs * 0.05);
    // pointer tail
    c.fillStyle = loss > 0.35 && loss >= gain ? "#c0102e" : gain > 0.35 ? "#0fa860" : "#e08a10";
    c.beginPath();
    c.moveTo(-fs * 0.25, ph / 2 - 1);
    c.lineTo(fs * 0.25, ph / 2 - 1);
    c.lineTo(0, ph / 2 + fs * 0.3);
    c.fill();
    c.restore();
  }

  // ── FX ────────────────────────────────────────────────────

  private drawParticles(e: AstraRushEngine): void {
    const c = this.ctx;
    c.save();
    for (const p of e.particles) {
      const s = this.scaleAt(p.z);
      const x = this.sx(p.x, p.z);
      const y = this.sy(p.z, p.y);
      const a = Math.max(0, p.life / p.maxLife);
      switch (p.kind) {
        case "spark":
        case "glow":
          c.globalCompositeOperation = "lighter";
          this.drawGlow(p.color, x, y, p.size * this.u * s * (p.kind === "glow" ? 1.6 : 1) * (0.5 + a * 0.5), a);
          break;
        case "debris": {
          c.globalCompositeOperation = "source-over";
          c.globalAlpha = a;
          c.fillStyle = p.color;
          const d = p.size * this.u * s;
          c.fillRect(x - d / 2, y - d / 2, d, d);
          c.globalAlpha = 1;
          break;
        }
        case "ring": {
          c.globalCompositeOperation = "lighter";
          const prog = 1 - a;
          const rr = p.size * this.u * s * (0.15 + prog * 0.85);
          c.globalAlpha = a;
          c.strokeStyle = p.color;
          c.lineWidth = Math.max(1, 6 * a * s);
          c.beginPath();
          c.ellipse(x, y, rr, rr * 0.36, 0, 0, TAU);
          c.stroke();
          c.globalAlpha = 1;
          break;
        }
      }
    }
    c.restore();
  }

  private drawTexts(e: AstraRushEngine): void {
    const c = this.ctx;
    for (const t of e.floatingTexts) {
      const s = Math.max(0.35, this.scaleAt(t.z));
      const age = t.maxLife - t.life;
      const pop = age < 0.12 ? 0.6 + (age / 0.12) * 0.6 : age < 0.22 ? 1.2 - ((age - 0.12) / 0.1) * 0.2 : 1;
      const fs = Math.max(6, Math.round(this.u * 0.1 * t.size * s * pop));
      const halfEst = Math.min(this.w * 0.42, (t.text.length * fs * 0.34) + 14);
      const rawX = this.sx(t.x, t.z);
      const x = Math.max(halfEst, Math.min(this.w - halfEst, rawX));
      const y = this.sy(t.z, t.y) - (t.z > 0.85 ? 24 : 0);
      const a = Math.min(1, t.life / 0.3);
      c.globalAlpha = a;
      strokedText(c, t.text, x, y, fs, t.color, "rgba(20,0,20,0.9)");
      c.globalAlpha = 1;
    }
  }

  private drawBanner(e: AstraRushEngine): void {
    const b = e.banner;
    if (!b) return;
    const c = this.ctx;
    const age = b.maxTimer - b.timer;
    const a = Math.min(1, age / 0.15, b.timer / 0.3);
    const pop = age < 0.2 ? 0.7 + (age / 0.2) * 0.3 : 1;
    const y = this.h * 0.4;
    c.save();
    c.globalAlpha = Math.max(0, a);
    c.fillStyle = "rgba(10,0,25,0.55)";
    c.fillRect(0, y - this.u * 0.16, this.w, this.u * 0.3);
    c.fillStyle = b.color;
    c.fillRect(0, y - this.u * 0.16, this.w, 2);
    c.fillRect(0, y + this.u * 0.14 - 2, this.w, 2);
    const fs = Math.min(this.w * 0.09, this.u * 0.15) * pop;
    strokedText(c, b.text, this.cx, y - this.u * 0.02, fs, b.color, "rgba(20,0,10,0.95)");
    strokedText(c, b.sub, this.cx, y + this.u * 0.085, fs * 0.42, "#ffffff", "rgba(20,0,10,0.9)");
    c.restore();
  }

  private drawVignettes(e: AstraRushEngine, t: number): void {
    const c = this.ctx;
    const edge = (rgb: string, alpha: number): void => {
      if (alpha <= 0.01) return;
      const g = c.createRadialGradient(this.cx, this.h / 2, Math.min(this.w, this.h) * 0.3, this.cx, this.h / 2, Math.max(this.w, this.h) * 0.75);
      g.addColorStop(0, `rgba(${rgb},0)`);
      g.addColorStop(1, `rgba(${rgb},${alpha.toFixed(3)})`);
      c.fillStyle = g;
      c.fillRect(0, 0, this.w, this.h);
    };
    edge("255,30,60", e.hitFlash * 0.7);
    edge("255,200,60", e.goldFlash * 0.5);
    if (e.overdriveTimer > 0) edge("255,190,40", 0.35 + Math.sin(t * 10) * 0.1);
    if (e.invulnTimer > 0) edge("90,255,160", 0.35);
    if (e.feverTimer > 0 && e.phase === "playing") edge("255,110,20", 0.26 + Math.sin(t * 12) * 0.08);
  }
}

// ── Canvas helpers ──────────────────────────────────────────

function roundRectPath(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  const rr = Math.max(0, Math.min(r, w / 2, h / 2));
  c.beginPath();
  c.moveTo(x + rr, y);
  c.lineTo(x + w - rr, y);
  c.arcTo(x + w, y, x + w, y + rr, rr);
  c.lineTo(x + w, y + h - rr);
  c.arcTo(x + w, y + h, x + w - rr, y + h, rr);
  c.lineTo(x + rr, y + h);
  c.arcTo(x, y + h, x, y + h - rr, rr);
  c.lineTo(x, y + rr);
  c.arcTo(x, y, x + rr, y, rr);
  c.closePath();
}

function strokedText(c: CanvasRenderingContext2D, text: string, x: number, y: number, size: number, fill: string, stroke: string): void {
  const fs = Math.max(6, Math.round(size));
  c.font = `900 ${fs}px ${FONT}`;
  c.textAlign = "center";
  c.textBaseline = "middle";
  c.lineJoin = "round";
  c.strokeStyle = stroke;
  c.lineWidth = Math.max(2, fs * 0.18);
  c.strokeText(text, x, y);
  c.fillStyle = fill;
  c.fillText(text, x, y);
}

function fillDisc(c: CanvasRenderingContext2D, x: number, y: number, r: number, col: string): void {
  c.fillStyle = col;
  c.beginPath();
  c.arc(x, y, r, 0, TAU);
  c.fill();
}

function ell(c: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, col: string): void {
  c.fillStyle = col;
  c.beginPath();
  c.ellipse(x, y, rx, ry, 0, 0, TAU);
  c.fill();
}

/** Thick two-segment limb (a → b → c) with the caller's round caps/joins. */
function strokeLimb(
  c: CanvasRenderingContext2D,
  ax: number,
  ay: number,
  bx: number,
  by: number,
  cx: number,
  cy: number,
  w: number,
  col: string,
): void {
  c.strokeStyle = col;
  c.lineWidth = w;
  c.beginPath();
  c.moveTo(ax, ay);
  c.lineTo(bx, by);
  c.lineTo(cx, cy);
  c.stroke();
}

// ── Astra shapes (local frame: +x = direction of travel). `m` = min line width (px space). ──

function arrowShape(c: CanvasRenderingContext2D, L: number, W: number): void {
  c.strokeStyle = "#d9a531";
  c.lineWidth = Math.max(1, W * 0.5);
  c.beginPath();
  c.moveTo(-L * 0.92, 0);
  c.lineTo(L * 0.58, 0);
  c.stroke();
  // metallic arrowhead: lit upper facet, shaded lower facet
  c.fillStyle = "#ffffff";
  c.beginPath();
  c.moveTo(L, 0);
  c.lineTo(L * 0.5, -W);
  c.lineTo(L * 0.6, 0);
  c.closePath();
  c.fill();
  c.fillStyle = "#9eabc2";
  c.beginPath();
  c.moveTo(L, 0);
  c.lineTo(L * 0.6, 0);
  c.lineTo(L * 0.5, W);
  c.closePath();
  c.fill();
}

function fletching(c: CanvasRenderingContext2D, L: number, W: number): void {
  c.fillStyle = "#ffe27a";
  c.beginPath();
  c.moveTo(-L * 0.6, 0);
  c.lineTo(-L * 1.02, -W * 1.25);
  c.lineTo(-L * 0.88, 0);
  c.lineTo(-L * 1.02, W * 1.25);
  c.closePath();
  c.fill();
}

function flameTongues(c: CanvasRenderingContext2D, R: number, t: number, seed: number): void {
  for (let k = 0; k < 3; k++) {
    const off = (k - 1) * R * 0.5;
    const len = R * (2.4 + (k === 1 ? 1.1 : 0) + Math.sin(t * 31 + seed * 3 + k * 2.1) * 0.55);
    const wob = Math.sin(t * 23 + seed + k) * R * 0.35;
    c.fillStyle = k === 1 ? "rgba(255,150,40,0.9)" : "rgba(255,70,20,0.8)";
    c.beginPath();
    c.moveTo(R * 0.3, off - R * 0.6);
    c.quadraticCurveTo(-len * 0.45, off - R * 0.55, -len, off * 1.4 + wob);
    c.quadraticCurveTo(-len * 0.45, off + R * 0.55, R * 0.3, off + R * 0.6);
    c.closePath();
    c.fill();
  }
}

/** 12-tooth serrated Sudarshana Chakra centred at the origin. */
function chakraShape(c: CanvasRenderingContext2D, r: number, m: number): void {
  const n = 12;
  const st = TAU / n;
  c.fillStyle = "#ffd34d";
  c.beginPath();
  for (let i = 0; i < n; i++) {
    const a = i * st;
    c.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    c.lineTo(Math.cos(a + st * 0.72) * r * 1.42, Math.sin(a + st * 0.72) * r * 1.42);
    c.lineTo(Math.cos(a + st * 0.86) * r, Math.sin(a + st * 0.86) * r);
  }
  c.closePath();
  c.fill();
  c.strokeStyle = "#a8660a";
  c.lineWidth = Math.max(m, r * 0.07);
  c.stroke();
  fillDisc(c, 0, 0, r * 0.84, "#ffb21e");
  c.strokeStyle = "#fff1a8";
  c.lineWidth = Math.max(m, r * 0.1);
  c.beginPath();
  c.arc(0, 0, r * 0.66, 0, TAU);
  c.stroke();
  c.strokeStyle = "#b8740f";
  c.lineWidth = Math.max(m * 0.8, r * 0.07);
  c.beginPath();
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU + st / 2;
    c.moveTo(Math.cos(a) * r * 0.3, Math.sin(a) * r * 0.3);
    c.lineTo(Math.cos(a) * r * 0.6, Math.sin(a) * r * 0.6);
  }
  c.stroke();
  // ruby lotus hub with white-hot centre
  c.fillStyle = "#ff2d55";
  c.beginPath();
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * TAU;
    const rr = i % 2 ? r * 0.2 : r * 0.34;
    c.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
  }
  c.closePath();
  c.fill();
  fillDisc(c, 0, 0, r * 0.13, "#ffffff");
}

/** Indra's double-ended diamond Vajra centred on its golden grip. */
function vajraShape(c: CanvasRenderingContext2D, L: number, W: number, m: number): void {
  c.fillStyle = "#e8fbff";
  c.strokeStyle = "#3fb8e0";
  c.lineWidth = Math.max(m, W * 0.18);
  c.beginPath();
  for (const d of SIDES) {
    c.moveTo(d * L * 0.2, 0);
    c.lineTo(d * L * 0.56, -W);
    c.lineTo(d * L, 0);
    c.lineTo(d * L * 0.56, W);
    c.closePath();
  }
  c.fill();
  c.stroke();
  c.strokeStyle = "#bff6ff";
  c.lineWidth = Math.max(m, W * 0.42);
  c.beginPath();
  for (const d of SIDES) {
    c.moveTo(d * L * 0.22, -W * 0.55);
    c.quadraticCurveTo(d * L * 0.52, -W * 2.5, d * L * 0.9, -W * 0.3);
    c.moveTo(d * L * 0.22, W * 0.55);
    c.quadraticCurveTo(d * L * 0.52, W * 2.5, d * L * 0.9, W * 0.3);
  }
  c.stroke();
  ell(c, 0, 0, L * 0.2, W * 0.95, "#ffd34d");
  c.strokeStyle = "#a8660a";
  c.lineWidth = Math.max(m * 0.8, W * 0.2);
  c.beginPath();
  c.moveTo(-L * 0.08, -W * 0.85);
  c.lineTo(-L * 0.08, W * 0.85);
  c.moveTo(L * 0.08, -W * 0.85);
  c.lineTo(L * 0.08, W * 0.85);
  c.stroke();
}

/** Jagged electric arcs leaping off both Vajra tips (caller sets strokeStyle). */
function lightningArcs(c: CanvasRenderingContext2D, L: number, R: number, n: number, lw: number): void {
  c.lineWidth = lw;
  c.beginPath();
  for (let k = 0; k < n; k++) {
    const d = k % 2 === 0 ? 1 : -1;
    let px = d * L * 0.9;
    let py = 0;
    c.moveTo(px, py);
    const a = (Math.random() - 0.5) * 2.4 + (d > 0 ? 0 : Math.PI);
    for (let j = 0; j < 4; j++) {
      px += Math.cos(a) * R * 0.28 + (Math.random() - 0.5) * R * 0.3;
      py += Math.sin(a) * R * 0.28 + (Math.random() - 0.5) * R * 0.3;
      c.lineTo(px, py);
    }
  }
  c.stroke();
}

/** Brahmastra: golden shaft with a white-gold cosmic lotus spearhead. */
function lanceShape(c: CanvasRenderingContext2D, L: number, W: number, m: number): void {
  c.strokeStyle = "#ffd34d";
  c.lineWidth = Math.max(m, W * 0.45);
  c.beginPath();
  c.moveTo(-L * 0.62, 0);
  c.lineTo(L * 0.46, 0);
  c.stroke();
  fillDisc(c, -L * 0.64, 0, W * 0.45, "#ffcf2e");
  c.fillStyle = "#ffbf2e";
  c.beginPath();
  for (const d of SIDES) {
    c.moveTo(L * 0.4, 0);
    c.quadraticCurveTo(L * 0.44, d * W * 1.9, L * 0.72, d * W * 1.45);
    c.quadraticCurveTo(L * 0.56, d * W * 0.55, L * 0.4, 0);
  }
  c.fill();
  c.fillStyle = "#fffbe6";
  c.beginPath();
  c.moveTo(L * 0.38, 0);
  c.quadraticCurveTo(L * 0.62, -W * 1.25, L * 1.06, 0);
  c.quadraticCurveTo(L * 0.62, W * 1.25, L * 0.38, 0);
  c.fill();
  c.strokeStyle = "#ff9a1a";
  c.lineWidth = Math.max(m * 0.6, W * 0.15);
  c.beginPath();
  c.moveTo(L * 0.45, 0);
  c.lineTo(L * 0.95, 0);
  c.stroke();
}

/** Orbiting halo ring + satellite spark around the lance tip (use with "lighter"). */
function lanceRing(c: CanvasRenderingContext2D, L: number, W: number, spin: number, m: number): void {
  c.strokeStyle = "rgba(255,240,170,0.9)";
  c.lineWidth = Math.max(m, W * 0.22);
  c.beginPath();
  c.ellipse(L * 0.58, 0, W * 0.6, W * 2.3, 0, 0, TAU);
  c.stroke();
  fillDisc(c, L * 0.58 + Math.cos(spin) * W * 0.6, Math.sin(spin) * W * 2.3, W * 0.4, "#ffffff");
}

/** "#rrggbb" + alpha → rgba() */
function hexA(hex: string, a: number): string {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  if (!m) return `rgba(255,255,255,${a})`;
  const r = parseInt(m[1] ?? "ff", 16);
  const g = parseInt(m[2] ?? "ff", 16);
  const b = parseInt(m[3] ?? "ff", 16);
  return `rgba(${r},${g},${b},${a})`;
}
