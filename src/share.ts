// ─────────────────────────────────────────────────────────────
// ASTRA RUSH — 9:16 Reels / Shorts brag-card generator (zero deps)
// ─────────────────────────────────────────────────────────────
import { Capacitor } from "@capacitor/core";
import { Directory, Filesystem } from "@capacitor/filesystem";
import { Share } from "@capacitor/share";
import { BUILD_TARGET, isPortalBuild } from "./target";

export interface ShareStats {
  stage: number;
  bossName: string;
  peakSena: number;
  maxCombo: number;
  skinName: string;
  skinColor: string;
  victory: boolean;
  /** Boss HP % remaining at defeat (undefined when no boss was on the field). */
  bossHpPct?: number;
}

export type ShareResult = "shared" | "downloaded";

const W = 1080;
const H = 1920;
const TAU = Math.PI * 2;
const FONT = `system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`;
const FILE_NAME = "astra-rush-score.png";
const PLAY_URL = "https://ishan-2006.itch.io/astra-rush";
const HANDLE_LINE = "@dharmaverse.astra • #AstraRush";
const NEAR_MISS_PCT = 15;

/** Portals (CrazyGames / Poki) forbid external links — never leak the itch.io URL there. */
function allowExternalLink(): boolean {
  return !isPortalBuild();
}

function isAndroidBuild(): boolean {
  return BUILD_TARGET === "android" || Capacitor.isNativePlatform();
}

function isNearMiss(stats: ShareStats): stats is ShareStats & { bossHpPct: number } {
  return !stats.victory && stats.bossHpPct !== undefined && stats.bossHpPct <= NEAR_MISS_PCT;
}

function shareText(stats: ShareStats): string {
  const base = isNearMiss(stats)
    ? `SO CLOSE! ${stats.bossName} had only ${stats.bossHpPct}% HP left in Astra Rush 😤 Finish him for me!`
    : stats.victory
      ? `I cleared Stage ${stats.stage} and slew ${stats.bossName} with a ${stats.peakSena}-strong Dharma Sena! Can you beat my Sena? ⚔ #AstraRush`
      : `My Dharma Sena peaked at ${stats.peakSena} on Stage ${stats.stage}. Can you beat my Sena? ⚔ #AstraRush`;
  return allowExternalLink() ? `${base}\nPlay free: ${PLAY_URL}` : base;
}

// Cache the last rendered card so the click handler can call navigator.share()
// without a long async gap (keeps the browser's user-activation window intact).
let cacheKey = "";
let cacheBlob: Promise<Blob> | null = null;

/** Optionally pre-render the card when the result overlay opens. */
export function prepareScoreCard(stats: ShareStats): void {
  void getCardBlob(stats).catch(() => undefined);
}

export async function shareScoreCard(stats: ShareStats): Promise<ShareResult> {
  const blob = await getCardBlob(stats);
  const title = "ASTRA RUSH";
  const text = shareText(stats);
  const url = allowExternalLink() ? PLAY_URL : undefined;

  if (Capacitor.isNativePlatform()) {
    await shareNative(blob, title, text, url);
    return "shared";
  }

  if (typeof File === "function" && typeof navigator.share === "function") {
    const file = new File([blob], FILE_NAME, { type: "image/png" });
    const data: ShareData = { files: [file], title, text };
    if (url) data.url = url;
    const canShare = typeof navigator.canShare === "function" ? navigator.canShare(data) : false;
    if (canShare) {
      try {
        await navigator.share(data);
        return "shared";
      } catch (err) {
        // user dismissed the share sheet — don't force a download on them
        if (err instanceof DOMException && err.name === "AbortError") throw err;
        // otherwise (NotAllowedError, unsupported target, …) fall back to download
      }
    }
  }
  downloadBlob(blob);
  return "downloaded";
}

// ── Internals ───────────────────────────────────────────────

function getCardBlob(stats: ShareStats): Promise<Blob> {
  const key = JSON.stringify(stats);
  if (cacheBlob && key === cacheKey) return cacheBlob;
  cacheKey = key;
  const p = renderCard(stats);
  cacheBlob = p;
  p.catch(() => {
    if (cacheBlob === p) {
      cacheBlob = null;
      cacheKey = "";
    }
  });
  return p;
}

async function shareNative(blob: Blob, title: string, text: string, url: string | undefined): Promise<void> {
  const data = await blobToBase64(blob);
  const { uri } = await Filesystem.writeFile({ path: FILE_NAME, data, directory: Directory.Cache });
  try {
    await Share.share(
      url
        ? { title, text, url, files: [uri], dialogTitle: "Share your ASTRA RUSH card" }
        : { title, text, files: [uri], dialogTitle: "Share your ASTRA RUSH card" },
    );
  } catch (err) {
    // Map a user-dismissed share sheet to AbortError so the UI resets quietly.
    const msg = err instanceof Error ? err.message : String(err);
    if (/cancel/i.test(msg)) throw new DOMException("Share canceled", "AbortError");
    throw err;
  }
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(reader.error ?? new Error("FileReader failed"));
    reader.onload = () => {
      const res = reader.result;
      if (typeof res !== "string") {
        reject(new Error("Unexpected FileReader result"));
        return;
      }
      const comma = res.indexOf(",");
      resolve(comma >= 0 ? res.slice(comma + 1) : res);
    };
    reader.readAsDataURL(blob);
  });
}

function downloadBlob(blob: Blob): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = FILE_NAME;
  a.rel = "noopener";
  a.style.display = "none";
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}

function renderCard(stats: ShareStats): Promise<Blob> {
  const cv = document.createElement("canvas");
  cv.width = W;
  cv.height = H;
  const c = cv.getContext("2d");
  if (!c) return Promise.reject(new Error("Canvas2D unavailable"));

  drawBackground(c, stats.victory);
  drawMandala(c, W / 2, 640, 360, stats.victory);
  drawTitle(c);
  const nearMiss = isNearMiss(stats);
  drawStamp(c, stats.victory, nearMiss);

  const boss = stats.bossName.toUpperCase();
  const bossLine = stats.victory
    ? `⚔ ${boss} SLAIN ⚔`
    : nearMiss
      ? `${boss} HAD ${stats.bossHpPct}% HP LEFT 😤`
      : `FELL BEFORE ${boss}`;
  const bossFill = stats.victory ? "#ffe9a8" : nearMiss ? "#ffc861" : "#ffb3c0";
  text(c, bossLine, W / 2, 1010, fitSize(c, bossLine, 54, W - 140), bossFill, "rgba(20,0,10,0.9)");

  // 2×2 stat grid
  const cw = 470;
  const ch = 250;
  const gx = 40;
  const x0 = (W - cw * 2 - gx) / 2;
  const y0 = 1075;
  const gy = 34;
  statCard(c, x0, y0, cw, ch, "🛕", "STAGE", String(stats.stage), "#ffd34d");
  statCard(c, x0 + cw + gx, y0, cw, ch, "⚔", "PEAK SENA", String(Math.round(stats.peakSena)), "#4dff9a");
  statCard(c, x0, y0 + ch + gy, cw, ch, "🔥", "MAX COMBO", `×${stats.maxCombo}`, "#ff9a2a");
  statCard(c, x0 + cw + gx, y0 + ch + gy, cw, ch, "🎭", "HERO SKIN", stats.skinName.toUpperCase(), stats.skinColor);

  drawCta(c, 1690, nearMiss ? "FINISH HIM FOR ME! ⚔" : "CAN YOU BEAT MY SENA? ⚔");
  const footer = allowExternalLink() ? HANDLE_LINE : "#AstraRush  •  DHARMA SENA • RAM SETU";
  text(c, footer, W / 2, 1790, 30, "rgba(255,230,170,0.8)", "rgba(0,0,0,0.6)");
  drawWatermark(c, 1840);

  return new Promise<Blob>((resolve, reject) => {
    cv.toBlob((b) => {
      if (b) resolve(b);
      else reject(new Error("PNG encoding failed"));
    }, "image/png");
  });
}

function drawBackground(c: CanvasRenderingContext2D, victory: boolean): void {
  const g = c.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, "#07031a");
  g.addColorStop(0.3, "#1e0a46");
  g.addColorStop(0.58, victory ? "#4a1438" : "#3a0a22");
  g.addColorStop(0.82, "#2a1006");
  g.addColorStop(1, "#0c0502");
  c.fillStyle = g;
  c.fillRect(0, 0, W, H);

  // golden nebula glow behind the mandala
  const rg = c.createRadialGradient(W / 2, 640, 0, W / 2, 640, 900);
  rg.addColorStop(0, victory ? "rgba(255,200,80,0.55)" : "rgba(255,70,100,0.45)");
  rg.addColorStop(0.4, victory ? "rgba(255,120,40,0.18)" : "rgba(160,20,60,0.16)");
  rg.addColorStop(1, "rgba(0,0,0,0)");
  c.fillStyle = rg;
  c.fillRect(0, 0, W, H);

  // deterministic starfield
  let seed = 7;
  const rnd = (): number => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  for (let i = 0; i < 220; i++) {
    const x = rnd() * W;
    const y = rnd() * H;
    const r = rnd() * 2.6 + 0.6;
    c.globalAlpha = 0.25 + rnd() * 0.7;
    c.fillStyle = rnd() < 0.2 ? "#ffe9a8" : "#ffffff";
    c.beginPath();
    c.arc(x, y, r, 0, TAU);
    c.fill();
  }
  c.globalAlpha = 1;

  // gold frame
  c.strokeStyle = "rgba(255,206,90,0.75)";
  c.lineWidth = 6;
  roundRect(c, 28, 28, W - 56, H - 56, 48);
  c.stroke();
  c.strokeStyle = "rgba(255,206,90,0.3)";
  c.lineWidth = 2;
  roundRect(c, 46, 46, W - 92, H - 92, 36);
  c.stroke();
}

function drawMandala(c: CanvasRenderingContext2D, x: number, y: number, R: number, victory: boolean): void {
  const gold = victory ? "255,214,110" : "255,150,160";
  c.save();
  c.translate(x, y);
  c.shadowColor = victory ? "rgba(255,190,60,0.9)" : "rgba(255,60,100,0.8)";
  c.shadowBlur = 30;
  // sun rays
  c.fillStyle = `rgba(${gold},0.14)`;
  for (let i = 0; i < 36; i++) {
    const a = (i / 36) * TAU;
    const len = R * (i % 2 ? 1.25 : 1.55);
    c.beginPath();
    c.moveTo(Math.cos(a - 0.035) * R * 0.5, Math.sin(a - 0.035) * R * 0.5);
    c.lineTo(Math.cos(a) * len, Math.sin(a) * len);
    c.lineTo(Math.cos(a + 0.035) * R * 0.5, Math.sin(a + 0.035) * R * 0.5);
    c.fill();
  }
  // petal rings
  c.lineWidth = 4;
  const rings: readonly [number, number, number, number][] = [
    [16, 0.78, 0.22, 0.08],
    [12, 0.56, 0.18, 0.07],
    [8, 0.34, 0.14, 0.06],
  ];
  rings.forEach(([n, rr, pl, pw], k) => {
    c.strokeStyle = `rgba(${gold},${0.85 - k * 0.12})`;
    for (let i = 0; i < n; i++) {
      c.save();
      c.rotate((i / n) * TAU + k * 0.2);
      c.beginPath();
      c.ellipse(R * rr, 0, R * pl, R * pw, 0, 0, TAU);
      c.stroke();
      c.restore();
    }
  });
  for (const rr of [1.0, 0.92, 0.66, 0.44]) {
    c.strokeStyle = `rgba(${gold},0.6)`;
    c.lineWidth = rr === 1.0 ? 6 : 3;
    c.beginPath();
    c.arc(0, 0, R * rr, 0, TAU);
    c.stroke();
  }
  // chakra spokes
  c.strokeStyle = `rgba(${gold},0.35)`;
  c.lineWidth = 2;
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * TAU;
    c.beginPath();
    c.moveTo(Math.cos(a) * R * 0.2, Math.sin(a) * R * 0.2);
    c.lineTo(Math.cos(a) * R * 0.92, Math.sin(a) * R * 0.92);
    c.stroke();
  }
  c.restore();
}

function drawTitle(c: CanvasRenderingContext2D): void {
  const y = 210;
  c.save();
  c.font = `900 150px ${FONT}`;
  c.textAlign = "center";
  c.textBaseline = "middle";
  c.lineJoin = "round";
  c.shadowColor = "rgba(255,170,40,0.85)";
  c.shadowBlur = 40;
  c.strokeStyle = "#3a1200";
  c.lineWidth = 22;
  c.strokeText("ASTRA RUSH", W / 2, y);
  c.shadowBlur = 0;
  const g = c.createLinearGradient(0, y - 75, 0, y + 75);
  g.addColorStop(0, "#fffbe0");
  g.addColorStop(0.4, "#ffe066");
  g.addColorStop(0.75, "#ffaa1a");
  g.addColorStop(1, "#c45a00");
  c.fillStyle = g;
  c.fillText("ASTRA RUSH", W / 2, y);
  c.restore();
  text(c, "DHARMA SENA  •  RAM SETU", W / 2, 320, 40, "#ffcf7a", "rgba(0,0,0,0.8)");
}

function drawStamp(c: CanvasRenderingContext2D, victory: boolean, nearMiss: boolean): void {
  const label = victory ? "VICTORY" : nearMiss ? "SO CLOSE!" : "DEFEAT";
  const col = victory ? "#ffe066" : nearMiss ? "#ffb020" : "#ff4d6d";
  const glow = victory ? "rgba(255,200,60,0.95)" : nearMiss ? "rgba(255,110,20,0.95)" : "rgba(255,40,80,0.9)";
  c.save();
  c.translate(W / 2, 640);
  c.rotate(-0.12);
  const fs = fitSize(c, label, 170, W - 280);
  c.font = `900 ${fs}px ${FONT}`;
  c.textAlign = "center";
  c.textBaseline = "middle";
  const tw = c.measureText(label).width;
  const bw = tw + 110;
  const bh = 240;
  c.fillStyle = victory ? "rgba(40,16,0,0.78)" : nearMiss ? "rgba(48,14,0,0.82)" : "rgba(40,0,12,0.8)";
  roundRect(c, -bw / 2, -bh / 2, bw, bh, 34);
  c.fill();
  c.shadowColor = glow;
  c.shadowBlur = 36;
  c.strokeStyle = col;
  c.lineWidth = 12;
  roundRect(c, -bw / 2, -bh / 2, bw, bh, 34);
  c.stroke();
  c.lineWidth = 3;
  roundRect(c, -bw / 2 + 20, -bh / 2 + 20, bw - 40, bh - 40, 22);
  c.stroke();
  c.fillStyle = col;
  c.fillText(label, 0, 8);
  c.shadowBlur = 0;
  c.lineWidth = 4;
  c.strokeStyle = "rgba(255,255,255,0.55)";
  c.strokeText(label, 0, 8);
  c.restore();
}

function statCard(
  c: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  icon: string,
  label: string,
  value: string,
  accent: string,
): void {
  c.save();
  const g = c.createLinearGradient(0, y, 0, y + h);
  g.addColorStop(0, "rgba(70,26,105,0.92)");
  g.addColorStop(1, "rgba(22,8,40,0.94)");
  c.shadowColor = "rgba(0,0,0,0.6)";
  c.shadowBlur = 24;
  c.shadowOffsetY = 10;
  c.fillStyle = g;
  roundRect(c, x, y, w, h, 36);
  c.fill();
  c.shadowColor = hexA(accent, 0.8);
  c.shadowBlur = 22;
  c.shadowOffsetY = 0;
  c.strokeStyle = accent;
  c.lineWidth = 5;
  roundRect(c, x, y, w, h, 36);
  c.stroke();
  c.restore();

  c.save();
  c.textAlign = "left";
  c.textBaseline = "middle";
  c.font = `900 56px ${FONT}`;
  c.fillStyle = "#ffffff";
  c.fillText(icon, x + 34, y + 60);
  c.font = `900 36px ${FONT}`;
  c.fillStyle = "rgba(255,240,210,0.85)";
  c.fillText(label, x + 108, y + 62);
  c.restore();

  // value — auto-shrink to fit
  let fs = 112;
  c.font = `900 ${fs}px ${FONT}`;
  while (fs > 44 && c.measureText(value).width > w - 60) {
    fs -= 6;
    c.font = `900 ${fs}px ${FONT}`;
  }
  text(c, value, x + w / 2, y + h * 0.62, fs, accent, "rgba(10,0,20,0.9)");
}

function drawCta(c: CanvasRenderingContext2D, y: number, label: string): void {
  c.save();
  c.font = `900 60px ${FONT}`;
  const tw = c.measureText(label).width;
  const pw = Math.min(W - 100, tw + 110);
  const ph = 130;
  const g = c.createLinearGradient(0, y - ph / 2, 0, y + ph / 2);
  g.addColorStop(0, "#fff6c2");
  g.addColorStop(0.45, "#ffd34d");
  g.addColorStop(1, "#ff9a1a");
  c.shadowColor = "rgba(255,190,50,0.85)";
  c.shadowBlur = 40;
  c.fillStyle = g;
  roundRect(c, W / 2 - pw / 2, y - ph / 2, pw, ph, ph / 2);
  c.fill();
  c.shadowBlur = 0;
  c.strokeStyle = "#ffffff";
  c.lineWidth = 5;
  c.stroke();
  c.fillStyle = "#3a1800";
  c.textAlign = "center";
  c.textBaseline = "middle";
  c.fillText(label, W / 2, y + 4);
  c.restore();
}

function drawWatermark(c: CanvasRenderingContext2D, y: number): void {
  const label = !allowExternalLink()
    ? "ASTRA RUSH · PLAY FREE"
    : isAndroidBuild()
      ? "ASTRA RUSH · GOOGLE PLAY"
      : "ishan-2006.itch.io/astra-rush";
  const ph = 50;
  const icon = 18; // play-triangle size
  const gap = 14;
  c.save();
  c.font = `800 26px ${FONT}`;
  const tw = c.measureText(label).width;
  const pw = tw + icon + gap + 56;
  const px = W / 2 - pw / 2;
  c.fillStyle = "rgba(8,3,20,0.82)";
  roundRect(c, px, y - ph / 2, pw, ph, ph / 2);
  c.fill();
  c.strokeStyle = "rgba(255,214,110,0.85)";
  c.lineWidth = 2.5;
  c.stroke();
  // play glyph
  const ix = px + 28;
  c.fillStyle = "#ffd34d";
  c.beginPath();
  c.moveTo(ix, y - icon / 2);
  c.lineTo(ix + icon * 0.9, y);
  c.lineTo(ix, y + icon / 2);
  c.closePath();
  c.fill();
  c.fillStyle = "#fff4d6";
  c.textAlign = "left";
  c.textBaseline = "middle";
  c.fillText(label, ix + icon + gap, y + 1);
  c.restore();
}

function text(c: CanvasRenderingContext2D, s: string, x: number, y: number, size: number, fill: string, stroke: string): void {
  c.save();
  c.font = `900 ${Math.round(size)}px ${FONT}`;
  c.textAlign = "center";
  c.textBaseline = "middle";
  c.lineJoin = "round";
  c.strokeStyle = stroke;
  c.lineWidth = Math.max(4, size * 0.16);
  c.strokeText(s, x, y);
  c.fillStyle = fill;
  c.fillText(s, x, y);
  c.restore();
}

/** Largest font size (≤ base, ≥ 28) at which `s` fits within `maxW`. Restores c.font. */
function fitSize(c: CanvasRenderingContext2D, s: string, base: number, maxW: number): number {
  const prev = c.font;
  let fs = base;
  c.font = `900 ${fs}px ${FONT}`;
  while (fs > 28 && c.measureText(s).width > maxW) {
    fs -= 4;
    c.font = `900 ${fs}px ${FONT}`;
  }
  c.font = prev;
  return fs;
}

function roundRect(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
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

function hexA(hex: string, a: number): string {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  if (!m) return `rgba(255,255,255,${a})`;
  const r = parseInt(m[1] ?? "ff", 16);
  const g = parseInt(m[2] ?? "ff", 16);
  const b = parseInt(m[3] ?? "ff", 16);
  return `rgba(${r},${g},${b},${a})`;
}
