// Rewarded-ad service:
// - On native Android/iOS (Capacitor): uses @capacitor-community/admob with official Google Test Ad Unit IDs.
// - On CrazyGames (web portal): uses CrazyGames SDK v3 midgame / rewarded video ads.
// - On Poki (VITE_TARGET=poki): uses PokiSDK rewardedBreak / commercialBreak.
// - On dev / itch.io only: shows a clean 1.2s simulated rewarded-ad modal; itch also gets the
//   "Remove Ads — support on itch.io" intermission. Portal builds NEVER show either: if the
//   portal SDK is missing/adblocked, ads simply resolve false.
import { Capacitor } from "@capacitor/core";
import { AdMob, AdmobConsentStatus, RewardAdPluginEvents, type AdOptions } from "@capacitor-community/admob";
import { cgRequestAd, initCrazyGames, isCrazyGamesEnv } from "./crazygames";
import { initPoki, isPokiEnv, pokiRequestAd } from "./poki";
import { BUILD_TARGET, allowItchUpsell, allowWebMockAds } from "./target";

/** CrazyGames SDK is only consulted on crazygames builds (and dev for local testing). */
const USE_CRAZYGAMES = BUILD_TARGET === "crazygames" || BUILD_TARGET === "dev";
const USE_POKI = BUILD_TARGET === "poki";

/** Called around web-portal video ads so the game can mute audio and pause its loop. */
export interface AdAudioHooks {
  onAdStart?: () => void;
  onAdEnd?: () => void;
}

// Production IDs come from .env (VITE_ADMOB_*). Fallbacks are Google's official Android test units.
const REWARDED_ID: string = import.meta.env.VITE_ADMOB_REWARDED_ID || "ca-app-pub-3940256099942544/5224354917";
const INTERSTITIAL_ID: string = import.meta.env.VITE_ADMOB_INTERSTITIAL_ID || "ca-app-pub-3940256099942544/1033173712";
const IS_TESTING = import.meta.env.VITE_ADMOB_TESTING !== "false";

/** Interstitial pacing rules (every 2nd run, 45s cooldown, 20s after rewarded). */
const INTERSTITIAL_EVERY_N_RUNS = 2;
const INTERSTITIAL_MIN_GAP_MS = 45_000;
const REWARDED_TO_INTERSTITIAL_GAP_MS = 20_000;
const WEB_INTERMISSION_MS = 4000;
const ITCH_SUPPORT_URL = "https://ishan-2006.itch.io/astra-rush/purchase";

const AD_DURATION_MS = 1200;
const STYLE_ID = "ar-ad-style";

const CSS = `
.ar-ad-backdrop{position:fixed;inset:0;z-index:9999;display:flex;align-items:center;justify-content:center;
  background:rgba(4,4,14,.84);backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px);
  animation:arAdFade .18s ease-out;font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
.ar-ad-card{width:min(86vw,340px);border-radius:22px;padding:22px 20px 18px;text-align:center;color:#fff7e6;
  background:linear-gradient(160deg,#2a1458 0%,#12082a 60%,#1b0d10 100%);
  border:1.5px solid rgba(255,206,90,.5);box-shadow:0 0 40px rgba(255,170,40,.25),inset 0 0 30px rgba(255,200,90,.08);
  animation:arAdPop .26s cubic-bezier(.2,1.6,.4,1)}
.ar-ad-tag{display:inline-block;font-size:11px;font-weight:900;letter-spacing:.14em;padding:3px 9px;border-radius:99px;
  background:#ffcc33;color:#2a1300}
.ar-ad-icon{font-size:54px;margin:14px 0 6px;filter:drop-shadow(0 0 14px rgba(255,200,80,.7));animation:arAdSpin 1.2s linear infinite}
.ar-ad-title{font-size:20px;font-weight:900;letter-spacing:.02em;text-shadow:0 2px 0 #000}
.ar-ad-sub{font-size:12px;opacity:.72;margin-top:4px}
.ar-ad-bar{height:10px;border-radius:99px;margin:16px 4px 8px;background:rgba(255,255,255,.12);overflow:hidden}
.ar-ad-fill{height:100%;width:0%;border-radius:99px;background:linear-gradient(90deg,#ff9a1a,#ffe066,#fff);
  box-shadow:0 0 12px #ffcc33}
.ar-ad-count{font-size:12px;font-weight:800;opacity:.85}
.ar-ad-done{color:#4dff9a;font-weight:900;font-size:16px}
.ar-ad-cta{display:block;width:100%;margin-top:14px;padding:12px 14px;border-radius:14px;border:2px solid #fff;
  background:linear-gradient(180deg,#fff6c2 0%,#ffd34d 45%,#ff9a1a 100%);color:#3a1800;font-weight:900;font-size:14px;
  text-decoration:none;box-shadow:0 4px 0 #8a4a00;cursor:pointer}
.ar-ad-skip{margin-top:10px;padding:8px 16px;border-radius:99px;border:1px solid rgba(255,255,255,.25);
  background:rgba(255,255,255,.08);color:#fff7e6;font-weight:800;font-size:12px;cursor:pointer}
.ar-ad-skip:disabled{opacity:.45;cursor:default}
.ar-ad-qr{display:block;width:168px;max-width:65%;margin:10px auto 6px;border-radius:14px;border:2px solid rgba(255,206,90,.6);box-shadow:0 6px 20px rgba(0,0,0,.5)}
@keyframes arAdFade{from{opacity:0}to{opacity:1}}
@keyframes arAdPop{from{transform:scale(.7);opacity:0}to{transform:scale(1);opacity:1}}
@keyframes arAdSpin{from{transform:rotate(0)}to{transform:rotate(360deg)}}
`;

function injectStyle(): void {
  if (document.getElementById(STYLE_ID)) return;
  const s = document.createElement("style");
  s.id = STYLE_ID;
  s.textContent = CSS;
  document.head.appendChild(s);
}

export class RewardedAdService {
  private busy = false;
  private nativeInitPromise: Promise<void> | null = null;
  private runsFinished = 0;
  private lastInterstitialRun = 0;
  private lastInterstitialAt = 0;
  private lastRewardedAt = 0;
  private noAds = false;
  private audioHooks: AdAudioHooks = {};

  get isShowing(): boolean {
    return this.busy;
  }

  /** Remove Ads + PRO: zero interstitials, rewarded placements resolve instantly. */
  setNoAds(enabled: boolean): void {
    this.noAds = enabled;
  }

  get isNoAds(): boolean {
    return this.noAds;
  }

  /** Mute/pause hooks fired around CrazyGames video ads (mandatory for CrazyGames QA). */
  setAdAudioHooks(hooks: AdAudioHooks): void {
    this.audioHooks = hooks;
  }

  /** Warm up consent + SDK at app start. Native: AdMob UMP + init. Web: CrazyGames SDK. Never throws. */
  async init(): Promise<void> {
    if (!Capacitor.isNativePlatform()) {
      // Always init the portal SDK (even with noAds) — gameplayStart/Stop & happytime still need it.
      if (USE_POKI) await initPoki();
      else if (USE_CRAZYGAMES) await initCrazyGames();
      return;
    }
    if (this.noAds) return;
    await this.ensureNativeInit().catch((err: unknown) => {
      console.warn("AdMob init failed:", err);
    });
  }

  private showCrazyGamesAd(type: "midgame" | "rewarded"): Promise<boolean> {
    return cgRequestAd(type, {
      onStart: () => this.audioHooks.onAdStart?.(),
      onEnd: () => this.audioHooks.onAdEnd?.(),
    });
  }

  private showPokiAd(type: "commercial" | "rewarded"): Promise<boolean> {
    return pokiRequestAd(type, {
      onStart: () => this.audioHooks.onAdStart?.(),
      onEnd: () => this.audioHooks.onAdEnd?.(),
    });
  }

  /** Real web-portal ad (Poki / CrazyGames) if available; null when no portal SDK is active. */
  private async showPortalAd(kind: "interstitial" | "rewarded"): Promise<boolean | null> {
    if (USE_POKI) {
      await initPoki();
      if (isPokiEnv()) return this.showPokiAd(kind === "rewarded" ? "rewarded" : "commercial");
      return null;
    }
    if (USE_CRAZYGAMES) {
      // Make sure the async CrazyGames script had its chance before deciding.
      await initCrazyGames();
      if (isCrazyGamesEnv()) return this.showCrazyGamesAd(kind === "rewarded" ? "rewarded" : "midgame");
    }
    return null;
  }

  private ensureNativeInit(): Promise<void> {
    if (!this.nativeInitPromise) {
      this.nativeInitPromise = (async (): Promise<void> => {
        try {
          const consentInfo = await AdMob.requestConsentInfo();
          if (consentInfo.isConsentFormAvailable && consentInfo.status === AdmobConsentStatus.REQUIRED) {
            await AdMob.showConsentForm();
          }
        } catch (err) {
          console.warn("AdMob consent flow failed:", err);
        }
        await AdMob.initialize({ initializeForTesting: IS_TESTING });
      })().catch((err: unknown) => {
        this.nativeInitPromise = null;
        throw err;
      });
    }
    return this.nativeInitPromise;
  }

  async showRewardedAd(label: string): Promise<boolean> {
    if (this.noAds) return true;
    if (this.busy) return false;
    this.busy = true;
    try {
      if (Capacitor.isNativePlatform()) {
        return await this.showNativeRewarded();
      }
      const portal = await this.showPortalAd("rewarded");
      if (portal !== null) return portal;
      // Portal builds: SDK missing / adblocked → no reward, never a mock.
      if (!allowWebMockAds()) return false;
      return await this.showWebMock(label);
    } finally {
      this.lastRewardedAt = Date.now();
      this.busy = false;
    }
  }

  /** Call once per completed or failed run. */
  recordRunEnd(): void {
    this.runsFinished++;
  }

  /** True when an interstitial source exists right now on this platform/target. */
  private hasInterstitialSource(): boolean {
    if (Capacitor.isNativePlatform()) return true;
    if (USE_POKI) return isPokiEnv();
    if (USE_CRAZYGAMES && isCrazyGamesEnv()) return true;
    return allowItchUpsell();
  }

  /**
   * Synchronous pacing check: true only if maybeShowInterstitial() would actually try to show one.
   * Lets callers continue instantly (no await) when no ad is due.
   */
  isInterstitialDue(): boolean {
    if (this.noAds || this.busy) return false;
    const n = this.runsFinished;
    if (n < INTERSTITIAL_EVERY_N_RUNS || n % INTERSTITIAL_EVERY_N_RUNS !== 0) return false;
    if (n === this.lastInterstitialRun) return false;
    const now = Date.now();
    if (now - this.lastInterstitialAt < INTERSTITIAL_MIN_GAP_MS) return false;
    if (now - this.lastRewardedAt < REWARDED_TO_INTERSTITIAL_GAP_MS) return false;
    return this.hasInterstitialSource();
  }

  /** Shows a paced interstitial if eligible. Resolves true only if one was shown. */
  async maybeShowInterstitial(): Promise<boolean> {
    if (!this.isInterstitialDue()) return false;
    const native = Capacitor.isNativePlatform();
    const n = this.runsFinished;

    this.busy = true;
    this.lastInterstitialRun = n;
    try {
      if (!native) {
        const portal = await this.showPortalAd("interstitial");
        if (portal !== null) {
          if (portal) this.lastInterstitialAt = Date.now();
          return portal;
        }
        // itch.io only. Portal builds with SDK missing / adblocked → silently no ad.
        if (!allowItchUpsell()) return false;
        await this.showWebProIntermission();
        this.lastInterstitialAt = Date.now();
        return true;
      }
      await this.ensureNativeInit();
      await AdMob.prepareInterstitial({ adId: INTERSTITIAL_ID, isTesting: IS_TESTING });
      await AdMob.showInterstitial();
      this.lastInterstitialAt = Date.now();
      return true;
    } catch (err) {
      console.warn("Interstitial unavailable:", err);
      return false;
    } finally {
      this.busy = false;
    }
  }

  private async showNativeRewarded(): Promise<boolean> {
    await this.ensureNativeInit();
    let earned = false;
    const rewardHandle = await AdMob.addListener(RewardAdPluginEvents.Rewarded, () => {
      earned = true;
    });
    try {
      const options: AdOptions = {
        adId: REWARDED_ID,
        isTesting: IS_TESTING,
      };
      await AdMob.prepareRewardVideoAd(options);
      await AdMob.showRewardVideoAd();
      return earned;
    } catch (err) {
      console.warn("AdMob rewarded video unavailable:", err);
      return false;
    } finally {
      await rewardHandle.remove();
    }
  }

  private showWebProIntermission(): Promise<void> {
    injectStyle();
    return new Promise<void>((resolve) => {
      const backdrop = document.createElement("div");
      backdrop.className = "ar-ad-backdrop";
      const card = document.createElement("div");
      card.className = "ar-ad-card";

      const tag = document.createElement("div");
      tag.className = "ar-ad-tag";
      tag.textContent = "SUPPORT THE DEV";
      const title = document.createElement("div");
      title.className = "ar-ad-title";
      title.style.marginTop = "8px";
      title.textContent = "ENJOYING ASTRA RUSH?";
      const sub = document.createElement("div");
      sub.className = "ar-ad-sub";
      sub.textContent = "Scan with PhonePe / GPay / Paytm (UPI) to support indie development!";
      const qr = document.createElement("img");
      qr.className = "ar-ad-qr";
      qr.src = "./upi-support.png";
      qr.alt = "PhonePe UPI Support QR";
      const bar = document.createElement("div");
      bar.className = "ar-ad-bar";
      const fill = document.createElement("div");
      fill.className = "ar-ad-fill";
      bar.appendChild(fill);

      const cta = document.createElement("a");
      cta.className = "ar-ad-cta";
      cta.href = ITCH_SUPPORT_URL;
      cta.target = "_blank";
      cta.rel = "noopener noreferrer";
      cta.textContent = "👑 OR SUPPORT ON ITCH.IO";

      const skip = document.createElement("button");
      skip.type = "button";
      skip.className = "ar-ad-skip";
      skip.disabled = true;
      skip.textContent = "Continue in 4s";

      const finish = (): void => {
        backdrop.remove();
        resolve();
      };
      skip.addEventListener("click", finish);

      card.append(tag, title, sub, qr, bar, cta, skip);
      backdrop.appendChild(card);
      backdrop.addEventListener("pointerdown", (e) => e.stopPropagation());
      document.body.appendChild(backdrop);

      const start = performance.now();
      const step = (now: number): void => {
        const t = Math.min(1, (now - start) / WEB_INTERMISSION_MS);
        fill.style.width = `${(t * 100).toFixed(1)}%`;
        const remain = Math.max(0, Math.ceil((WEB_INTERMISSION_MS - (now - start)) / 1000));
        if (t < 1) {
          skip.textContent = `Continue in ${remain}s`;
          requestAnimationFrame(step);
          return;
        }
        skip.disabled = false;
        skip.textContent = "Continue →";
      };
      requestAnimationFrame(step);
    });
  }

  private showWebMock(label: string): Promise<boolean> {
    injectStyle();
    return new Promise<boolean>((resolve) => {
      const backdrop = document.createElement("div");
      backdrop.className = "ar-ad-backdrop";
      const card = document.createElement("div");
      card.className = "ar-ad-card";

      const tag = document.createElement("div");
      tag.className = "ar-ad-tag";
      tag.textContent = "REWARDED AD";
      const icon = document.createElement("div");
      icon.className = "ar-ad-icon";
      icon.textContent = "☸";
      const title = document.createElement("div");
      title.className = "ar-ad-title";
      title.textContent = label;
      const sub = document.createElement("div");
      sub.className = "ar-ad-sub";
      sub.textContent = "Watch to claim your divine reward";
      const bar = document.createElement("div");
      bar.className = "ar-ad-bar";
      const fill = document.createElement("div");
      fill.className = "ar-ad-fill";
      bar.appendChild(fill);
      const count = document.createElement("div");
      count.className = "ar-ad-count";

      card.append(tag, icon, title, sub, bar, count);
      backdrop.appendChild(card);
      backdrop.addEventListener("pointerdown", (e) => e.stopPropagation());
      document.body.appendChild(backdrop);

      const start = performance.now();
      const step = (now: number): void => {
        const t = Math.min(1, (now - start) / AD_DURATION_MS);
        fill.style.width = `${(t * 100).toFixed(1)}%`;
        const remain = Math.max(0, (AD_DURATION_MS - (now - start)) / 1000);
        count.textContent = `Reward in ${remain.toFixed(1)}s`;
        if (t < 1) {
          requestAnimationFrame(step);
          return;
        }
        count.className = "ar-ad-done";
        count.textContent = "✓ REWARD GRANTED";
        window.setTimeout(() => {
          backdrop.remove();
          resolve(true);
        }, 280);
      };
      requestAnimationFrame(step);
    });
  }
}

export const rewardedAds = new RewardedAdService();
