// ─────────────────────────────────────────────────────────────
// ASTRA RUSH — bootstrap, input, game-flow glue
// ─────────────────────────────────────────────────────────────
import { App } from "@capacitor/app";
import { Capacitor } from "@capacitor/core";
import { rewardedAds } from "./ads";
import * as sfx from "./audio";
import { billing } from "./billing";
import { cgGameplayStart, cgGameplayStop, cgHappytime, isCrazyGamesHosted } from "./crazygames";
import { AstraRushEngine, type BossStatus } from "./engine";
import { setHapticsMuted } from "./haptics";
import { pokiGameplayStart, pokiGameplayStop } from "./poki";
import { Renderer } from "./renderer";
import { prepareScoreCard, shareScoreCard, type ShareStats } from "./share";
import {
  applyProductEntitlement,
  isProductOwned,
  loadMeta,
  rotateMissions,
  saveMeta,
  selectSkin,
  tryPurchaseSkin,
  tryPurchaseUpgrade,
  unlockSkin,
} from "./storage";
import { BOSS_NAMES, getShopProduct, getSkin, type GamePhase, type ProductId, type SkinId, type UpgradeKind } from "./types";
import { BUILD_TARGET, allowExternalShop } from "./target";
import { GameUI } from "./ui";

/** Portal gameplay events (CrazyGames + Poki). Each wrapper is a safe no-op off its portal. */
function gameplayStart(): void {
  cgGameplayStart();
  if (BUILD_TARGET === "poki") pokiGameplayStart();
}

function gameplayStop(): void {
  cgGameplayStop();
  if (BUILD_TARGET === "poki") pokiGameplayStop();
}

const canvasEl = document.getElementById("game");
if (!(canvasEl instanceof HTMLCanvasElement)) throw new Error("ASTRA RUSH: #game canvas missing");
const canvas: HTMLCanvasElement = canvasEl;
const host: HTMLElement = canvas.parentElement ?? document.body;

const meta = loadMeta();
sfx.setMuted(meta.muted);
setHapticsMuted(meta.muted);
rewardedAds.setNoAds(meta.noAds);

const engine = new AstraRushEngine(meta);
const renderer = new Renderer(canvas);

/** true while a CrazyGames video ad is on screen: audio muted + main loop frozen. */
let webAdActive = false;

// CrazyGames QA: mute all game audio and pause the loop during web video ads.
rewardedAds.setAdAudioHooks({
  onAdStart: () => {
    webAdActive = true;
    sfx.setMuted(true);
    releaseInput();
    gameplayStop();
  },
  onAdEnd: () => {
    webAdActive = false;
    sfx.setMuted(meta.muted);
    lastT = performance.now();
    if (engine.phase === "playing") gameplayStart();
  },
});

let adBusy = false;
let bankedThisRun = 0;
let victoryBase = 0;
let victoryTripled = false;
let lastPhase: GamePhase = engine.phase;
let shareBusy = false;
/** Boss still standing at the last defeat (drives the near-miss share card). */
let defeatBoss: BossStatus | null = null;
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
  // completed Quick Missions rotate out for fresh ones at the start of every run
  rotateMissions(meta);
  engine.setMeta(meta);
  engine.startRun(doubleSena);
  lastPhase = engine.phase;
  ui.hideOverlays();
  gameplayStart();
}

/**
 * Leaving a result screen: count the run, maybe show a paced interstitial, then continue.
 * When no interstitial is due, `next()` runs synchronously — instant retry, zero await.
 */
async function afterRunEnd(next: () => void): Promise<void> {
  if (adBusy) return;
  if (runEndPending) {
    runEndPending = false;
    rewardedAds.recordRunEnd();
  }
  if (!rewardedAds.isInterstitialDue()) {
    next();
    return;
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
  gameplayStop();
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
  const boss = victory ? null : defeatBoss;
  const stats: ShareStats = {
    stage: engine.stage,
    bossName: boss?.name ?? bossNameFor(engine.stage),
    peakSena: Math.round(engine.peakSena),
    maxCombo: engine.maxCombo,
    skinName: skin.name,
    skinColor: skin.primaryColor,
    victory,
  };
  if (boss) stats.bossHpPct = boss.hpPct;
  return stats;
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

// ── In-App Purchases ────────────────────────────────────────

let shopBusy = false;

/** Re-syncs every system that depends on entitlements. */
function syncEntitlements(): void {
  rewardedAds.setNoAds(meta.noAds);
  ui.setPro(meta.noAds);
  engine.setMeta(meta);
  if (engine.phase === "menu") ui.refreshMenu(meta);
  if (ui.isShopOpen) ui.refreshShop(meta, billing.getPrices());
}

function grantProduct(id: ProductId): boolean {
  const granted = applyProductEntitlement(meta, id);
  syncEntitlements();
  return granted;
}

function successMessage(id: ProductId): string {
  switch (id) {
    case "astra_rush_no_ads":
      return "👑 PRO unlocked! Ads removed forever.";
    case "astra_rush_starter_pack":
      return "🔱 Hanuman & Arjuna unlocked • +1,000 🪙 • +2 Sena!";
    case "astra_rush_trishul_bundle":
      return "🌙 Shiva Rudra unlocked • +2,500 🪙!";
    case "astra_rush_coins_1500":
      return "🪙 +1,500 Gold Coins added!";
  }
}

/** Late grants from the store (pending → approved, recovered consumables). */
billing.setEntitlementHandler((id) => {
  if (grantProduct(id)) {
    sfx.playUpgrade();
    if (ui.isShopOpen) ui.setShopStatus(successMessage(id), "ok");
  }
});

function setShopBusy(busy: boolean): void {
  shopBusy = busy;
  ui.setShopBusy(busy, meta, billing.getPrices());
}

function openShop(): void {
  if (adBusy || engine.phase !== "menu" || !allowExternalShop() || isCrazyGamesHosted()) return;
  sfx.unlockAudio();
  ui.showShop(meta, billing.getPrices());
  void billing.fetchLocalizedPrices().then((prices) => {
    if (ui.isShopOpen) ui.refreshShop(meta, prices);
  });
}

function closeShop(): void {
  if (shopBusy) return;
  ui.hideShop();
  if (engine.phase === "menu") ui.refreshMenu(meta);
}

async function buyProduct(id: ProductId): Promise<void> {
  if (shopBusy) return;
  const product = getShopProduct(id);
  if (!product.consumable && isProductOwned(meta, id)) {
    ui.setShopStatus("Already owned ✓", "info");
    return;
  }
  sfx.unlockAudio();
  setShopBusy(true);
  ui.setShopStatus(billing.isNative ? "Connecting to Google Play…" : "Opening checkout…", "info");
  try {
    const result = await billing.purchase(id);
    switch (result) {
      case "purchased":
        grantProduct(id);
        sfx.playCoin();
        sfx.playUpgrade();
        ui.setShopStatus(successMessage(id), "ok");
        break;
      case "cancelled":
        ui.setShopStatus("Purchase cancelled.", "info");
        break;
      case "pending":
        ui.setShopStatus("⏳ Payment pending — your reward unlocks automatically once confirmed.", "warn");
        break;
      case "failed":
        ui.setShopStatus("⚠ Purchase failed. Please try again.", "error");
        sfx.playGateBad();
        break;
    }
  } finally {
    setShopBusy(false);
  }
}

async function restoreAll(silent: boolean): Promise<void> {
  if (!silent) {
    if (shopBusy) return;
    setShopBusy(true);
    ui.setShopStatus("Restoring purchases…", "info");
  }
  try {
    const owned = await billing.restorePurchases();
    let restored = 0;
    for (const id of owned) if (applyProductEntitlement(meta, id)) restored++;
    syncEntitlements();
    if (!silent) {
      ui.setShopStatus(
        restored > 0
          ? `✓ Restored ${restored} purchase${restored === 1 ? "" : "s"}!`
          : owned.length > 0
            ? "✓ All purchases already active."
            : "No previous purchases found.",
        restored > 0 || owned.length > 0 ? "ok" : "info",
      );
      if (restored > 0) sfx.playUpgrade();
    }
  } catch {
    if (!silent) ui.setShopStatus("⚠ Couldn't reach the store. Check your connection.", "error");
  } finally {
    if (!silent) setShopBusy(false);
  }
}

function onVictory(): void {
  gameplayStop();
  cgHappytime();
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
  ui.showRunMissions(meta, engine.completedMissions);
  prepareScoreCard(shareStats(true));
}

function onDefeat(): void {
  gameplayStop();
  bankRunCoins();
  runEndPending = true;
  defeatBoss = engine.getActiveBossStatus();
  ui.showDefeat(engine.stage, engine.progress, !engine.reviveUsed, defeatBoss);
  ui.showRunMissions(meta, engine.completedMissions);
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
      gameplayStart();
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
  onOpenShop: () => {
    openShop();
  },
  onCloseShop: () => {
    closeShop();
  },
  onBuy: (id: ProductId) => {
    void buyProduct(id);
  },
  onRestore: () => {
    void restoreAll(false);
  },
});
ui.setMuted(meta.muted);
ui.setPro(meta.noAds);
ui.showMenu(meta);

// Native: AdMob UMP + init. Web: portal SDK init (CrazyGames / Poki per VITE_TARGET).
// 🛒 SHOP visibility is decided at build time (allowExternalShop) — portal builds never
// render it, so there is no delay or flicker. Safety net: a dev build that ends up on
// crazygames.com still hides it once the SDK reports the hosted environment.
ui.setShopAvailable(allowExternalShop());
void rewardedAds.init().then(() => {
  if (!Capacitor.isNativePlatform() && isCrazyGamesHosted()) ui.setShopAvailable(false);
});

// Keep entitlements in sync with Google Play on every native launch (silent).
if (billing.isNative) {
  void billing
    .init()
    .then(() => restoreAll(true))
    .then(() => billing.fetchLocalizedPrices());
}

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
  if (ui.isShopOpen) {
    if (ev.code === "Escape") closeShop();
    return;
  }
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
    if (ui.isShopOpen) {
      closeShop();
      return;
    }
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
  if (appPaused || webAdActive) {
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
