// ─────────────────────────────────────────────────────────────
// ASTRA RUSH — juicy 3D-perspective Canvas2D renderer
// ─────────────────────────────────────────────────────────────
import { COMBO_DECAY, FEVER_DURATION, PLAYER_LINE_Z, type AstraRushEngine } from "./engine";
import { getSkin, WEAPON_LABELS, type Barrel, type Enemy, type Gate, type Projectile, type SkinDef, type SkinId } from "./types";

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

interface BossLook {
  skin: string;
  dark: string;
  horn: string;
  heads: number;
}

const BOSS_LOOKS: Record<string, BossLook> = {
  Tataka: { skin: "#8e2fa8", dark: "#4a0f5c", horn: "#ffe9c2", heads: 1 },
  Mahishasura: { skin: "#4a2f2a", dark: "#1e1210", horn: "#fff1cc", heads: 1 },
  Kumbhakarna: { skin: "#7a4a22", dark: "#3a200c", horn: "#ffe2a8", heads: 1 },
  Indrajit: { skin: "#2856b8", dark: "#0f2458", horn: "#d9f2ff", heads: 1 },
  Dashanana: { skin: "#c0163f", dark: "#5c0619", horn: "#fff1cc", heads: 10 },
};

/** Renderer-only extras per skin (legs / hair / weapon tint). */
interface SkinExtras {
  leg: string;
  hair: string;
  weapon: string;
}

const SKIN_EXTRAS: Record<SkinId, SkinExtras> = {
  vanara: { leg: "#5a2a10", hair: "#3a1a08", weapon: "#ffe8a3" },
  hanuman: { leg: "#7a1a08", hair: "#5a1a05", weapon: "#ffcc33" },
  arjuna: { leg: "#1c2f4f", hair: "#1a1208", weapon: "#bff6ff" },
  shiva: { leg: "#2a1450", hair: "#1a0e2e", weapon: "#e8dcff" },
};

function hash01(i: number, seed: number): number {
  const v = Math.sin(i * 12.9898 + seed * 78.233) * 43758.5453;
  return v - Math.floor(v);
}

function lookFor(name: string | undefined): BossLook {
  const base = (name ?? "").split(" ")[0] ?? "";
  return BOSS_LOOKS[base] ?? { skin: "#c0163f", dark: "#5c0619", horn: "#fff1cc", heads: 1 };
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
    const sky = c.createLinearGradient(0, 0, 0, this.horizonY);
    sky.addColorStop(0, "#0b0628");
    sky.addColorStop(0.35, "#2a0f55");
    sky.addColorStop(0.68, "#8a1f6a");
    sky.addColorStop(0.88, "#ff5e3a");
    sky.addColorStop(1, "#ffb347");
    this.skyGrad = sky;
    const sea = c.createLinearGradient(0, this.horizonY, 0, this.h);
    sea.addColorStop(0, "#ff9a4a");
    sea.addColorStop(0.06, "#7a2a6a");
    sea.addColorStop(0.3, "#1c2a6e");
    sea.addColorStop(1, "#06143a");
    this.seaGrad = sea;
    const deck = c.createLinearGradient(0, this.horizonY, 0, this.h);
    deck.addColorStop(0, "#5a3a3a");
    deck.addColorStop(0.25, "#a8743e");
    deck.addColorStop(1, "#e7b56a");
    this.deckGrad = deck;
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

  // ── Frame ─────────────────────────────────────────────────

  render(e: AstraRushEngine): void {
    this.ensureSize();
    const c = this.ctx;
    const t = e.time;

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
    this.drawProjectiles(e.projectiles, skin, e.feverTimer > 0);
    this.drawCrowd(e, t, skin);
    this.drawParticles(e);
    this.drawTexts(e);
    if (e.phase === "playing") this.drawSenaBadge(e);
    this.drawBanner(e);

    c.restore();
    if (e.feverTimer > 0 && e.phase === "playing") this.drawFeverLines(e, t);
    this.drawVignettes(e, t);
    if (e.phase === "playing") this.drawComboPill(e, t);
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
    c.fillStyle = this.skyGrad ?? "#120a3a";
    c.fillRect(-20, -20, this.w + 40, this.horizonY + 22);
    c.fillStyle = "#fff";
    for (const s of this.stars) {
      const a = 0.35 + 0.65 * Math.abs(Math.sin(t * 1.3 + s.tw));
      c.globalAlpha = a * (1 - s.y * 0.9);
      c.fillRect(s.x * this.w, s.y * this.horizonY * 0.8, s.r, s.r);
    }
    c.globalAlpha = 1;
  }

  private drawSun(t: number): void {
    const c = this.ctx;
    const x = this.cx;
    const y = this.horizonY - this.h * 0.012;
    const R = Math.min(this.w, this.h) * 0.2;
    c.save();
    c.globalCompositeOperation = "lighter";
    this.drawGlow("#ff9a2a", x, y, R * 2.6, 0.55);
    // rotating rays
    c.translate(x, y);
    c.rotate(t * 0.12);
    c.fillStyle = "rgba(255,214,120,0.16)";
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
    c.strokeStyle = "rgba(255,230,150,0.55)";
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
    g.addColorStop(0, "#fffbe8");
    g.addColorStop(0.45, "#ffe07a");
    g.addColorStop(1, "#ff8a1a");
    c.fillStyle = g;
    c.beginPath();
    c.arc(x, y, R * 0.46, 0, TAU);
    c.fill();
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
    c.fillStyle = "rgba(40,10,50,0.85)";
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
    refl.addColorStop(0, "rgba(255,190,90,0.55)");
    refl.addColorStop(0.5, "rgba(255,140,60,0.08)");
    refl.addColorStop(1, "rgba(255,140,60,0)");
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
    c.strokeStyle = "rgba(160,200,255,0.5)";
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
    // side walls (thickness into the sea)
    c.fillStyle = "#3a2216";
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
    c.fillStyle = "rgba(255,200,80,0.14)";
    this.quad(-0.18, 0.18, zFar, zNear);
    c.fill();
    c.fillStyle = "rgba(255,230,140,0.35)";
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
      c.fillStyle = "#ffcf5a";
      this.quad(side * 1.0, side * 1.07, zFar, zNear, 0.04, 0.04);
      c.fill();
      c.fillStyle = "#b57a1f";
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
        c.fillStyle = "#6b3f1e";
        c.fillRect(x - pw / 2, y - ph, pw, ph);
        c.fillStyle = "#ffcf5a";
        c.fillRect(x - pw * 0.7, y - ph - pw * 0.35, pw * 1.4, pw * 0.4);
        c.fillRect(x - pw * 0.6, y - ph * 0.45, pw * 1.2, pw * 0.22);
        // torch flame
        const fy = y - ph - pw * 0.6;
        const flick = 0.85 + Math.sin(t * 17 + k * 3 + side) * 0.1 + Math.random() * 0.05;
        c.save();
        c.globalCompositeOperation = "lighter";
        this.drawGlow("#ff8a1a", x, fy - pw * 0.4, pw * 3.2 * flick, 0.8);
        c.fillStyle = "#ffe27a";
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
    const look = e.isBoss ? lookFor(e.bossName) : null;
    const r = e.radius * this.u * s * (e.isBoss ? 1.9 : 1.6);
    const flash = e.flashTimer > 0;
    const skin = flash ? "#ffffff" : look ? look.skin : e.brute ? "#a3122f" : "#e3263f";
    const dark = flash ? "#ffe0e0" : look ? look.dark : "#6a0a1e";
    const horn = look ? look.horn : "#fff1cc";
    const bob = Math.abs(Math.sin(e.anim)) * r * 0.18;
    const step = Math.sin(e.anim) * r * 0.28;

    // shadow
    c.fillStyle = "rgba(0,0,0,0.38)";
    c.beginPath();
    c.ellipse(x, gy, r * 1.1, r * 0.32, 0, 0, TAU);
    c.fill();

    if (e.isBoss) {
      c.save();
      c.globalCompositeOperation = "lighter";
      this.drawGlow("#ff2d55", x, gy - r * 1.6, r * 3.2, 0.35 + Math.sin(e.anim * 2) * 0.1);
      c.restore();
    }

    // legs
    c.fillStyle = dark;
    c.fillRect(x - r * 0.5 - r * 0.14, gy - r * 0.9 + step * 0.3, r * 0.32, r * 0.9 - step * 0.3);
    c.fillRect(x + r * 0.5 - r * 0.18, gy - r * 0.9 - step * 0.3, r * 0.32, r * 0.9 + step * 0.3);

    // body
    const by = gy - r * 1.35 - bob;
    c.fillStyle = skin;
    c.beginPath();
    c.ellipse(x, by, r * 0.82, r * 0.68, 0, 0, TAU);
    c.fill();
    // arms
    c.strokeStyle = skin;
    c.lineCap = "round";
    c.lineWidth = r * 0.28;
    c.beginPath();
    c.moveTo(x - r * 0.7, by - r * 0.2);
    c.lineTo(x - r * 1.05, by + r * 0.25 - step * 0.5);
    c.moveTo(x + r * 0.7, by - r * 0.2);
    c.lineTo(x + r * 1.05, by + r * 0.25 + step * 0.5);
    c.stroke();
    // club/weapon for brutes & bosses
    if ((e.brute || e.isBoss) && !flash) {
      c.strokeStyle = "#4a2a12";
      c.lineWidth = r * 0.18;
      c.beginPath();
      c.moveTo(x + r * 1.05, by + r * 0.3 + step * 0.5);
      c.lineTo(x + r * 1.35, by - r * 0.9 + step * 0.5);
      c.stroke();
      c.fillStyle = "#ffcf5a";
      c.beginPath();
      c.arc(x + r * 1.38, by - r * 0.95 + step * 0.5, r * 0.22, 0, TAU);
      c.fill();
    }
    c.lineCap = "butt";
    // belt
    c.fillStyle = flash ? "#ffffff" : "#ffcf5a";
    c.fillRect(x - r * 0.75, by + r * 0.22, r * 1.5, r * 0.16);

    // heads
    const hy = by - r * 0.92;
    const hr = r * 0.5;
    if (look && look.heads > 1) {
      for (let i = 4; i >= 1; i--) {
        for (const side of [-1, 1]) {
          this.drawHead(x + side * i * hr * 0.9, hy + i * hr * 0.12, hr * (1 - i * 0.08), skin, dark, horn, flash, false);
        }
      }
      if (look.heads >= 10) this.drawHead(x, hy - hr * 1.2, hr * 0.7, skin, dark, horn, flash, false);
    }
    this.drawHead(x, hy, hr, skin, dark, horn, flash, e.isBoss);

    // HP bar
    if (e.hp < e.maxHp || e.isBoss) {
      const bw = e.isBoss ? r * 3 : r * 1.8;
      const bh = Math.max(2.5, e.isBoss ? r * 0.16 : r * 0.14);
      const bx = x - bw / 2;
      const bY = hy - hr * (e.isBoss ? 2.9 : 1.9);
      c.fillStyle = "rgba(0,0,0,0.6)";
      c.fillRect(bx - 1, bY - 1, bw + 2, bh + 2);
      c.fillStyle = e.isBoss ? "#ff2d55" : "#ff5c6c";
      c.fillRect(bx, bY, bw * Math.max(0, e.hp / e.maxHp), bh);
      if (e.isBoss) {
        strokedText(c, (e.bossName ?? "ASURA").toUpperCase(), x, bY - bh * 1.6, Math.max(11, r * 0.36), "#ffe066", "rgba(30,0,10,0.9)");
      }
    }
  }

  private drawHead(
    x: number,
    y: number,
    r: number,
    skin: string,
    dark: string,
    horn: string,
    flash: boolean,
    crowned: boolean,
  ): void {
    const c = this.ctx;
    // horns
    c.fillStyle = flash ? "#ffffff" : horn;
    for (const side of [-1, 1]) {
      c.beginPath();
      c.moveTo(x + side * r * 0.45, y - r * 0.6);
      c.quadraticCurveTo(x + side * r * 1.25, y - r * 1.0, x + side * r * 1.05, y - r * 1.75);
      c.quadraticCurveTo(x + side * r * 0.95, y - r * 1.05, x + side * r * 0.15, y - r * 0.75);
      c.closePath();
      c.fill();
    }
    c.fillStyle = skin;
    c.beginPath();
    c.arc(x, y, r, 0, TAU);
    c.fill();
    if (crowned && !flash) {
      c.fillStyle = "#ffcf2e";
      c.beginPath();
      c.moveTo(x - r * 0.8, y - r * 0.55);
      c.lineTo(x - r * 0.85, y - r * 1.25);
      c.lineTo(x - r * 0.42, y - r * 0.9);
      c.lineTo(x, y - r * 1.55);
      c.lineTo(x + r * 0.42, y - r * 0.9);
      c.lineTo(x + r * 0.85, y - r * 1.25);
      c.lineTo(x + r * 0.8, y - r * 0.55);
      c.closePath();
      c.fill();
      c.fillStyle = "#ff2d55";
      c.beginPath();
      c.arc(x, y - r * 0.85, r * 0.14, 0, TAU);
      c.fill();
      c.fillStyle = "#38e8ff";
      c.beginPath();
      c.arc(x - r * 0.5, y - r * 0.75, r * 0.09, 0, TAU);
      c.arc(x + r * 0.5, y - r * 0.75, r * 0.09, 0, TAU);
      c.fill();
    }
    if (flash) return;
    // brow
    c.fillStyle = dark;
    c.beginPath();
    c.moveTo(x - r * 0.7, y - r * 0.28);
    c.lineTo(x, y - r * 0.05);
    c.lineTo(x + r * 0.7, y - r * 0.28);
    c.lineTo(x + r * 0.7, y - r * 0.42);
    c.lineTo(x - r * 0.7, y - r * 0.42);
    c.closePath();
    c.fill();
    // glowing eyes
    c.fillStyle = "#ffe94d";
    c.beginPath();
    c.arc(x - r * 0.33, y + r * 0.02, r * 0.16, 0, TAU);
    c.arc(x + r * 0.33, y + r * 0.02, r * 0.16, 0, TAU);
    c.fill();
    // mouth + fangs
    c.fillStyle = dark;
    c.fillRect(x - r * 0.38, y + r * 0.38, r * 0.76, r * 0.18);
    c.fillStyle = "#ffffff";
    c.beginPath();
    c.moveTo(x - r * 0.3, y + r * 0.38);
    c.lineTo(x - r * 0.2, y + r * 0.66);
    c.lineTo(x - r * 0.1, y + r * 0.38);
    c.moveTo(x + r * 0.1, y + r * 0.38);
    c.lineTo(x + r * 0.2, y + r * 0.66);
    c.lineTo(x + r * 0.3, y + r * 0.38);
    c.fill();
  }

  // ── Projectiles ───────────────────────────────────────────

  private drawProjectiles(list: readonly Projectile[], skin: SkinDef, fever: boolean): void {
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
    c.lineCap = "butt";
    // pass 2: weapon heads
    for (const p of list) {
      const s = this.scaleAt(p.z);
      const x = this.sx(p.x, p.z);
      const y = this.sy(p.z, 0.09);
      const sz = this.u * s;
      switch (p.weapon) {
        case "bow": {
          const tz = p.z + 0.05;
          const tx = this.sx(p.x - p.vx * 0.02, tz);
          const ty = this.sy(tz, 0.09);
          c.strokeStyle = "#ffcf4a";
          c.lineWidth = Math.max(1.2, sz * 0.012);
          c.beginPath();
          c.moveTo(tx, ty);
          c.lineTo(x, y);
          c.stroke();
          this.drawGlow("#ffd34d", x, y, sz * 0.035);
          break;
        }
        case "agneyastra": {
          this.drawGlow("#ff6a1a", x, y + sz * 0.02, sz * 0.07, 0.6);
          this.drawGlow("#ffcc33", x, y, sz * 0.045);
          break;
        }
        case "chakra": {
          const r = sz * 0.04;
          this.drawGlow("#ffd34d", x, y, r * 2.2, 0.7);
          c.save();
          c.translate(x, y);
          c.scale(1, 0.55);
          c.rotate(p.spin);
          c.fillStyle = "#ffe066";
          c.beginPath();
          for (let i = 0; i < 16; i++) {
            const a = (i / 16) * TAU;
            const rr = i % 2 ? r : r * 1.35;
            c.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
          }
          c.closePath();
          c.fill();
          c.fillStyle = "#ff9a1a";
          c.beginPath();
          c.arc(0, 0, r * 0.45, 0, TAU);
          c.fill();
          c.restore();
          break;
        }
        case "vajra": {
          const tz = p.z + 0.08;
          c.strokeStyle = "#bff6ff";
          c.lineWidth = Math.max(1.5, sz * 0.014);
          c.beginPath();
          c.moveTo(x, y);
          for (let i = 1; i <= 4; i++) {
            const zz = p.z + (0.08 * i) / 4;
            c.lineTo(this.sx(p.x + (Math.random() - 0.5) * 0.04, zz), this.sy(zz, 0.09));
          }
          c.lineTo(this.sx(p.x, tz), this.sy(tz, 0.09));
          c.stroke();
          this.drawGlow("#5fe3ff", x, y, sz * 0.07, 0.9);
          break;
        }
        case "brahmastra": {
          this.drawGlow("#ff5cf0", x, y, sz * 0.08, 0.7);
          c.save();
          c.translate(x, y);
          c.rotate(p.spin * 0.5);
          c.fillStyle = "#fff2a8";
          const r = sz * 0.04;
          c.beginPath();
          for (let i = 0; i < 8; i++) {
            const a = (i / 8) * TAU;
            const rr = i % 2 ? r * 0.35 : r;
            c.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
          }
          c.closePath();
          c.fill();
          c.restore();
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
    for (const sl of slots) {
      const wx = e.playerX + sl.ox * half;
      const wz = PLAYER_LINE_Z + sl.oz * 0.03;
      const s = this.scaleAt(wz);
      const x = this.sx(wx, wz);
      const y = this.sy(wz);
      const size = 0.075 * this.u * s;
      const bounce = running ? Math.abs(Math.sin(t * 11 + sl.phase)) * size * 0.35 : Math.abs(Math.sin(t * 3 + sl.phase)) * size * 0.12;
      this.drawWarrior(x, y, size, bounce, inv, t + sl.phase, skin);
    }
  }

  private drawWarrior(x: number, gy: number, s: number, bounce: number, ghost: boolean, t: number, skin: SkinDef): void {
    const c = this.ctx;
    // shadow
    c.fillStyle = "rgba(0,0,0,0.3)";
    c.beginPath();
    c.ellipse(x, gy, s * 0.45, s * 0.14, 0, 0, TAU);
    c.fill();
    if (ghost) c.globalAlpha = 0.55;
    const y = gy - bounce;
    const ex = SKIN_EXTRAS[skin.id];
    const lw = Math.max(1, s * 0.07);
    const headY = y - s * 1.24;
    const haloY = y - s * 1.32;

    // divine aura behind premium skins
    if (skin.id !== "vanara" && !ghost) {
      c.save();
      c.globalCompositeOperation = "lighter";
      const flick = skin.id === "hanuman" ? 0.85 + Math.sin(t * 9) * 0.15 : 1;
      this.drawGlow(skin.haloColor, x, haloY, s * 0.75 * flick, 0.32);
      c.restore();
    }

    // Hanuman's curled tail (behind body)
    if (skin.id === "hanuman") {
      const sw = Math.sin(t * 6) * s * 0.08;
      c.strokeStyle = skin.primaryColor;
      c.lineWidth = Math.max(1, s * 0.09);
      c.lineCap = "round";
      c.beginPath();
      c.moveTo(x - s * 0.2, y - s * 0.55);
      c.quadraticCurveTo(x - s * 0.75, y - s * 0.6 + sw, x - s * 0.62, y - s * 1.15 + sw);
      c.quadraticCurveTo(x - s * 0.55, y - s * 1.35, x - s * 0.4, y - s * 1.2);
      c.stroke();
      c.lineCap = "butt";
    }

    // legs
    c.fillStyle = ex.leg;
    const leg = Math.sin(t * 11) * s * 0.1;
    c.fillRect(x - s * 0.22, y - s * 0.5 + leg, s * 0.16, s * 0.5 - leg);
    c.fillRect(x + s * 0.06, y - s * 0.5 - leg, s * 0.16, s * 0.5 + leg);

    // halo
    c.strokeStyle = skin.haloColor;
    c.lineWidth = lw;
    if (skin.id === "shiva") {
      // crescent-moon halo cradling the head (horns up)
      c.fillStyle = skin.haloColor;
      c.beginPath();
      c.arc(x, haloY, s * 0.4, -Math.PI * 0.1, Math.PI * 1.1, false);
      c.arc(x, haloY - s * 0.12, s * 0.33, Math.PI * 1.08, -Math.PI * 0.08, true);
      c.closePath();
      c.fill();
    } else if (skin.id === "hanuman") {
      // blazing sun-ring with flame spikes
      c.lineWidth = lw * 1.3;
      c.beginPath();
      c.arc(x, haloY, s * 0.34, 0, TAU);
      c.stroke();
      c.fillStyle = skin.haloColor;
      const spin = t * 2;
      c.beginPath();
      for (let i = 0; i < 8; i++) {
        const a = spin + (i / 8) * TAU;
        c.moveTo(x + Math.cos(a - 0.14) * s * 0.36, haloY + Math.sin(a - 0.14) * s * 0.36);
        c.lineTo(x + Math.cos(a) * s * 0.5, haloY + Math.sin(a) * s * 0.5);
        c.lineTo(x + Math.cos(a + 0.14) * s * 0.36, haloY + Math.sin(a + 0.14) * s * 0.36);
      }
      c.fill();
    } else {
      c.beginPath();
      c.arc(x, haloY, s * 0.34, 0, TAU);
      c.stroke();
    }

    // tunic
    c.fillStyle = skin.primaryColor;
    c.beginPath();
    c.moveTo(x - s * 0.36, y - s * 0.45);
    c.lineTo(x - s * 0.28, y - s * 1.05);
    c.lineTo(x + s * 0.28, y - s * 1.05);
    c.lineTo(x + s * 0.36, y - s * 0.45);
    c.closePath();
    c.fill();
    // chest plate
    c.fillStyle = skin.accentColor;
    c.fillRect(x - s * 0.2, y - s * 1.0, s * 0.4, s * 0.22);

    // head
    c.fillStyle = skin.skinTone;
    c.beginPath();
    c.arc(x, headY, s * 0.2, 0, TAU);
    c.fill();

    // crown / headgear
    switch (skin.id) {
      case "vanara":
        c.fillStyle = "#ffcf2e";
        c.beginPath();
        c.moveTo(x - s * 0.2, y - s * 1.3);
        c.lineTo(x, y - s * 1.62);
        c.lineTo(x + s * 0.2, y - s * 1.3);
        c.closePath();
        c.fill();
        break;
      case "hanuman":
        // tall three-tier gold mukut with vermilion jewel
        c.fillStyle = skin.accentColor;
        c.beginPath();
        c.moveTo(x - s * 0.22, y - s * 1.3);
        c.lineTo(x - s * 0.17, y - s * 1.52);
        c.lineTo(x - s * 0.08, y - s * 1.44);
        c.lineTo(x, y - s * 1.74);
        c.lineTo(x + s * 0.08, y - s * 1.44);
        c.lineTo(x + s * 0.17, y - s * 1.52);
        c.lineTo(x + s * 0.22, y - s * 1.3);
        c.closePath();
        c.fill();
        c.fillStyle = "#ff2d1a";
        c.beginPath();
        c.arc(x, y - s * 1.4, s * 0.045, 0, TAU);
        c.fill();
        break;
      case "arjuna":
        // silver diadem band + crest feather
        c.fillStyle = skin.accentColor;
        c.fillRect(x - s * 0.21, y - s * 1.36, s * 0.42, s * 0.07);
        c.beginPath();
        c.moveTo(x - s * 0.06, y - s * 1.36);
        c.lineTo(x, y - s * 1.56);
        c.lineTo(x + s * 0.06, y - s * 1.36);
        c.closePath();
        c.fill();
        c.strokeStyle = skin.primaryColor;
        c.lineWidth = lw;
        c.beginPath();
        c.moveTo(x + s * 0.08, y - s * 1.4);
        c.quadraticCurveTo(x + s * 0.26, y - s * 1.6, x + s * 0.18, y - s * 1.75);
        c.stroke();
        break;
      case "shiva":
        // jata topknot
        c.fillStyle = ex.hair;
        c.beginPath();
        c.ellipse(x, y - s * 1.46, s * 0.12, s * 0.15, 0, 0, TAU);
        c.fill();
        c.fillStyle = skin.accentColor;
        c.fillRect(x - s * 0.1, y - s * 1.38, s * 0.2, s * 0.04);
        break;
    }

    // weapon
    c.strokeStyle = ex.weapon;
    c.lineWidth = lw;
    switch (skin.id) {
      case "vanara":
      case "arjuna":
        c.beginPath();
        c.arc(x + s * 0.34, y - s * 0.95, s * 0.34, -Math.PI * 0.55, Math.PI * 0.55);
        c.stroke();
        if (skin.id === "arjuna") {
          // Gandiva string
          c.strokeStyle = "rgba(191,246,255,0.7)";
          c.lineWidth = Math.max(0.6, lw * 0.4);
          c.beginPath();
          c.moveTo(x + s * 0.28, y - s * 1.27);
          c.lineTo(x + s * 0.28, y - s * 0.63);
          c.stroke();
        }
        break;
      case "hanuman": {
        // gada
        c.strokeStyle = "#7a3a10";
        c.beginPath();
        c.moveTo(x + s * 0.3, y - s * 0.55);
        c.lineTo(x + s * 0.42, y - s * 1.15);
        c.stroke();
        c.fillStyle = skin.accentColor;
        c.beginPath();
        c.arc(x + s * 0.44, y - s * 1.22, s * 0.14, 0, TAU);
        c.fill();
        break;
      }
      case "shiva": {
        // trishula
        const tx = x + s * 0.38;
        c.beginPath();
        c.moveTo(tx, y - s * 0.4);
        c.lineTo(tx, y - s * 1.55);
        c.moveTo(tx - s * 0.13, y - s * 1.5);
        c.quadraticCurveTo(tx - s * 0.13, y - s * 1.32, tx, y - s * 1.3);
        c.quadraticCurveTo(tx + s * 0.13, y - s * 1.32, tx + s * 0.13, y - s * 1.5);
        c.stroke();
        break;
      }
    }
    c.globalAlpha = 1;
  }

  private drawSenaBadge(e: AstraRushEngine): void {
    const c = this.ctx;
    const x = this.sx(e.playerX, PLAYER_LINE_Z);
    const y = this.sy(PLAYER_LINE_Z) - this.u * 0.27;
    const pop = 1 + e.senaPop * 0.35;
    const fs = Math.round(this.u * 0.11 * pop);
    const text = `⚔ ${Math.round(e.sena)}`;
    c.font = `900 ${fs}px ${FONT}`;
    const tw = c.measureText(text).width;
    const pw = tw + fs * 1.1;
    const ph = fs * 1.45;
    const g = c.createLinearGradient(0, y - ph / 2, 0, y + ph / 2);
    g.addColorStop(0, "#fff1a8");
    g.addColorStop(0.5, "#ffcc33");
    g.addColorStop(1, "#e08a10");
    c.save();
    c.globalCompositeOperation = "lighter";
    this.drawGlow("#ffcc33", x, y, pw * 0.75, 0.35 + e.senaPop * 0.4);
    c.restore();
    c.fillStyle = "rgba(40,15,0,0.85)";
    roundRectPath(c, x - pw / 2 - 2, y - ph / 2 - 2, pw + 4, ph + 4, ph / 2 + 2);
    c.fill();
    c.fillStyle = g;
    roundRectPath(c, x - pw / 2, y - ph / 2, pw, ph, ph / 2);
    c.fill();
    c.fillStyle = "#3a1800";
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.fillText(text, x, y + fs * 0.05);
    // pointer tail
    c.fillStyle = "#e08a10";
    c.beginPath();
    c.moveTo(x - fs * 0.25, y + ph / 2 - 1);
    c.lineTo(x + fs * 0.25, y + ph / 2 - 1);
    c.lineTo(x, y + ph / 2 + fs * 0.3);
    c.fill();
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

/** "#rrggbb" + alpha → rgba() */
function hexA(hex: string, a: number): string {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  if (!m) return `rgba(255,255,255,${a})`;
  const r = parseInt(m[1] ?? "ff", 16);
  const g = parseInt(m[2] ?? "ff", 16);
  const b = parseInt(m[3] ?? "ff", 16);
  return `rgba(${r},${g},${b},${a})`;
}
