// ─────────────────────────────────────────────────────────────
// ASTRA RUSH — bootstrap, input, game-flow glue
// ─────────────────────────────────────────────────────────────
import { App } from "@capacitor/app";
import { Capacitor } from "@capacitor/core";
import { rewardedAds } from "./ads";
import * as sfx from "./audio";
import { AstraRushEngine } from "./engine";
import { setHapticsMuted } from "./haptics";
import { Renderer } from "./renderer";
import { prepareScoreCard, shareScoreCard, type ShareStats } from "./share";
import { loadMeta, saveMeta, selectSkin, tryPurchaseSkin, tryPurchaseUpgrade, unlockSkin } from "./storage";
import { BOSS_NAMES, getSkin, type GamePhase, type SkinId, type UpgradeKind } from "./types";
import { GameUI } from "./ui";

const canvasEl = document.getElementById("game");
if (!(canvasEl instanceof HTMLCanvasElement)) throw new Error("ASTRA RUSH: #game canvas missing");
const canvas: HTMLCanvasElement = canvasEl;
const host: HTMLElement = canvas.parentElement ?? document.body;

const meta = loadMeta();
sfx.setMuted(meta.muted);
setHapticsMuted(meta.muted);
void rewardedAds.init();

const engine = new AstraRushEngine(meta);
const renderer = new Renderer(canvas);

let adBusy = false;
let bankedThisRun = 0;
let victoryBase = 0;
let victoryTripled = false;
let lastPhase: GamePhase = engine.phase;
let shareBusy = false;
/** true from victory/defeat until the player leaves the result screen */
let runEndPending = false;
let appPaused = false;

// ── Flow helpers ────────────────────────────────────────────

async function runAd(label: string): Promise<boolean> {
  if (adBusy) return false;
  adBusy = true;
  ui.setAdButtonsBusy(true);
  try {
    return await rewardedAds.showRewardedAd(label);
  } finally {
    adBusy = false;
    ui.setAdButtonsBusy(false);
  }
}

function bankRunCoins(): void {
  const d = engine.runCoins - bankedThisRun;
  if (d > 0) {
    meta.coins += d;
    bankedThisRun = engine.runCoins;
  }
  meta.bestSena = Math.max(meta.bestSena, Math.min(999, Math.round(engine.peakSena)));
  saveMeta(meta);
}

async function startRun(doubleSena: boolean): Promise<void> {
  if (adBusy) return;
  sfx.unlockAudio();
  if (doubleSena) {
    const ok = await runAd("×2 START SENA");
    if (!ok) return;
  }
  bankedThisRun = 0;
  engine.setMeta(meta);
  engine.startRun(doubleSena);
  lastPhase = engine.phase;
  ui.hideOverlays();
}

/** Leaving a result screen: count the run, maybe show a paced interstitial, then continue. */
async function afterRunEnd(next: () => void): Promise<void> {
  if (adBusy) return;
  if (runEndPending) {
    runEndPending = false;
    rewardedAds.recordRunEnd();
  }
  adBusy = true;
  try {
    await rewardedAds.maybeShowInterstitial();
  } finally {
    adBusy = false;
  }
  next();
}

function goToMenu(): void {
  bankRunCoins();
  engine.toMenu();
  lastPhase = engine.phase;
  ui.showMenu(meta);
}

function bossNameFor(stage: number): string {
  return BOSS_NAMES[(Math.max(1, stage) - 1) % BOSS_NAMES.length] ?? "Asura King";
}

function shareStats(victory: boolean): ShareStats {
  const skin = getSkin(meta.selectedSkin);
  return {
    stage: engine.stage,
    bossName: bossNameFor(engine.stage),
    peakSena: Math.round(engine.peakSena),
    maxCombo: engine.maxCombo,
    skinName: skin.name,
    skinColor: skin.primaryColor,
    victory,
  };
}

async function shareCard(victory: boolean): Promise<void> {
  if (shareBusy) return;
  shareBusy = true;
  ui.setShareState("busy");
  try {
    const result = await shareScoreCard(shareStats(victory));
    ui.setShareState(result);
  } catch (err) {
    const aborted = err instanceof DOMException && err.name === "AbortError";
    ui.setShareState(aborted ? "idle" : "error");
  } finally {
    shareBusy = false;
  }
}

function onSkinTap(id: SkinId): void {
  if (adBusy) return;
  sfx.unlockAudio();
  const skin = getSkin(id);
  if (meta.unlockedSkins.includes(id)) {
    if (selectSkin(meta, id)) sfx.playCoin();
  } else if (meta.coins >= skin.unlockCoins) {
    if (tryPurchaseSkin(meta, id)) sfx.playUpgrade();
    else sfx.playGateBad();
  } else if (skin.adUnlockable) {
    void runAd(`${skin.name} SKIN`).then((ok) => {
      if (!ok) return;
      unlockSkin(meta, id);
      selectSkin(meta, id);
      sfx.playUpgrade();
      engine.setMeta(meta);
      ui.refreshMenu(meta);
    });
    return;
  } else {
    sfx.playGateBad();
  }
  engine.setMeta(meta);
  ui.refreshMenu(meta);
}

function onVictory(): void {
  const cleared = engine.stage;
  const bossName = bossNameFor(cleared);
  bankRunCoins();
  const bonus = 40 + cleared * 20;
  meta.coins += bonus;
  victoryBase = engine.runCoins + bonus;
  victoryTripled = false;
  meta.stage = Math.max(meta.stage, cleared + 1);
  saveMeta(meta);
  runEndPending = true;
  ui.showVictory(cleared, bossName, victoryBase);
  prepareScoreCard(shareStats(true));
}

function onDefeat(): void {
  bankRunCoins();
  runEndPending = true;
  ui.showDefeat(engine.stage, engine.progress, !engine.reviveUsed, engine.getActiveBossStatus());
  prepareScoreCard(shareStats(false));
}

// ── UI ──────────────────────────────────────────────────────

const ui = new GameUI(host, canvas, {
  onPlay: (doubleSena) => {
    void startRun(doubleSena);
  },
  onSkin: (id: SkinId) => {
    onSkinTap(id);
  },
  onShare: (victory: boolean) => {
    void shareCard(victory);
  },
  onUpgrade: (kind: UpgradeKind) => {
    sfx.unlockAudio();
    if (tryPurchaseUpgrade(meta, kind)) {
      sfx.playUpgrade();
      engine.setMeta(meta);
    } else {
      sfx.playGateBad();
    }
    ui.refreshMenu(meta);
  },
  onNextStage: () => {
    void afterRunEnd(goToMenu);
  },
  onTripleCoins: () => {
    if (victoryTripled) return;
    void runAd("×3 COINS").then((ok) => {
      if (!ok || victoryTripled) return;
      victoryTripled = true;
      meta.coins += victoryBase * 2;
      saveMeta(meta);
      ui.setVictoryCoins(victoryBase * 3, true);
      sfx.playCoin();
      sfx.playUpgrade();
    });
  },
  onRevive: () => {
    if (engine.reviveUsed || engine.phase !== "defeat") return;
    void runAd("SANJEEVANI REVIVE").then((ok) => {
      if (!ok || engine.phase !== "defeat") return;
      engine.reviveWithSanjeevani();
      runEndPending = false;
      lastPhase = engine.phase;
      ui.hideOverlays();
    });
  },
  onRetry: () => {
    bankRunCoins();
    void afterRunEnd(() => {
      void startRun(false);
    });
  },
  onMenu: () => {
    void afterRunEnd(goToMenu);
  },
  onToggleSound: () => {
    meta.muted = !meta.muted;
    sfx.setMuted(meta.muted);
    setHapticsMuted(meta.muted);
    if (!meta.muted) sfx.unlockAudio();
    ui.setMuted(meta.muted);
    saveMeta(meta);
  },
  onOverdrive: () => {
    if (engine.overdriveUsed || engine.phase !== "playing") return;
    void runAd("CHAKRA STORM").then((ok) => {
      if (ok && engine.phase === "playing" && !engine.overdriveUsed) engine.activateOverdrive(8);
    });
  },
});
ui.setMuted(meta.muted);
ui.showMenu(meta);

// ── Input: drag anywhere + keyboard ─────────────────────────

let dragging = false;
let activePointer = -1;
let dragStartX = 0;
let dragStartTarget = 0;

canvas.addEventListener("pointerdown", (ev) => {
  ev.preventDefault();
  sfx.unlockAudio();
  if (adBusy || engine.phase !== "playing") return;
  dragging = true;
  activePointer = ev.pointerId;
  dragStartX = ev.clientX;
  dragStartTarget = engine.targetX;
  try {
    canvas.setPointerCapture(ev.pointerId);
  } catch {
    /* ignore */
  }
});

canvas.addEventListener("pointermove", (ev) => {
  if (!dragging || ev.pointerId !== activePointer) return;
  const w = Math.max(1, canvas.getBoundingClientRect().width);
  engine.setTargetX(dragStartTarget + ((ev.clientX - dragStartX) / (w * 0.5)) * 1.25);
});

const endDrag = (ev: PointerEvent): void => {
  if (ev.pointerId !== activePointer) return;
  dragging = false;
  activePointer = -1;
};
canvas.addEventListener("pointerup", endDrag);
canvas.addEventListener("pointercancel", endDrag);
canvas.addEventListener("contextmenu", (ev) => ev.preventDefault());

const keys = new Set<string>();
window.addEventListener("keydown", (ev) => {
  sfx.unlockAudio();
  if (["ArrowLeft", "ArrowRight", "Space"].includes(ev.code)) ev.preventDefault();
  keys.add(ev.code);
  if ((ev.code === "Enter" || ev.code === "Space") && engine.phase === "menu" && !adBusy) void startRun(false);
});
window.addEventListener("keyup", (ev) => {
  keys.delete(ev.code);
});
window.addEventListener("blur", () => keys.clear());

// ── Native app lifecycle (Capacitor App plugin) ─────────────

function releaseInput(): void {
  keys.clear();
  dragging = false;
  activePointer = -1;
}

void App.addListener("appStateChange", ({ isActive }) => {
  appPaused = !isActive;
  if (appPaused) releaseInput();
  else lastT = performance.now();
}).catch(() => undefined);

if (Capacitor.isNativePlatform()) {
  void App.addListener("backButton", () => {
    if (adBusy || rewardedAds.isShowing) return;
    if (engine.phase === "playing") {
      releaseInput();
      goToMenu();
    } else if (engine.phase === "menu") {
      void App.exitApp();
    } else {
      void afterRunEnd(goToMenu);
    }
  }).catch(() => undefined);
}

// ── Main loop ───────────────────────────────────────────────

let lastT = performance.now();

function frame(now: number): void {
  if (appPaused) {
    lastT = now;
    requestAnimationFrame(frame);
    return;
  }
  const dt = Math.min(0.05, Math.max(0, (now - lastT) / 1000));
  lastT = now;

  let dir = 0;
  if (keys.has("ArrowLeft") || keys.has("KeyA")) dir -= 1;
  if (keys.has("ArrowRight") || keys.has("KeyD")) dir += 1;
  if (dir !== 0 && engine.phase === "playing") engine.nudgeTargetX(dir * 2.1 * dt);

  if (!adBusy) engine.update(dt);

  if (engine.phase !== lastPhase) {
    const p = engine.phase;
    lastPhase = p;
    if (p === "victory") onVictory();
    else if (p === "defeat") onDefeat();
  }

  renderer.render(engine);
  ui.update(engine, meta.coins + Math.max(0, engine.runCoins - bankedThisRun));
  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);
