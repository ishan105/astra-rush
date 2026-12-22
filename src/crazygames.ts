// ─────────────────────────────────────────────────────────────
// ASTRA RUSH — CrazyGames SDK v3 wrapper (web portal only)
// Never throws; every call is a safe no-op on Android / itch.io / offline.
// ─────────────────────────────────────────────────────────────
import { Capacitor } from "@capacitor/core";

export type CgAdType = "midgame" | "rewarded";
export type CgEnvironment = "local" | "crazygames" | "disabled";

export interface CgAdHooks {
  onStart?: () => void;
  onEnd?: () => void;
}

interface CgAdCallbacks {
  adStarted?: () => void;
  adFinished?: () => void;
  adError?: (error: unknown) => void;
}

interface CrazyGamesSDK {
  init(): Promise<void>;
  readonly environment: CgEnvironment;
  readonly game: {
    gameplayStart(): void;
    gameplayStop(): void;
    happytime(): void;
  };
  readonly ad: {
    requestAd(type: CgAdType, callbacks: CgAdCallbacks): unknown;
  };
}

declare global {
  interface Window {
    CrazyGames?: { SDK?: CrazyGamesSDK };
  }
}

/** How long to wait for the async <script> tag before giving up (offline / blocked). */
const SDK_LOAD_TIMEOUT_MS = 5000;
const SDK_POLL_MS = 100;

let initPromise: Promise<boolean> | null = null;
let ready = false;
let gameplayActive = false;

function getSdk(): CrazyGamesSDK | undefined {
  return window.CrazyGames?.SDK;
}

function readEnv(sdk: CrazyGamesSDK): CgEnvironment {
  try {
    return sdk.environment;
  } catch {
    return "disabled";
  }
}

/** True on web when the CrazyGames SDK is loaded, initialised and not "disabled". */
export function isCrazyGamesEnv(): boolean {
  if (Capacitor.isNativePlatform() || !ready) return false;
  const sdk = getSdk();
  return !!sdk && readEnv(sdk) !== "disabled";
}

/**
 * True only when actually hosted on crazygames.com (environment === "crazygames").
 * On localhost the SDK reports "local" — ads are simulated there, but we keep
 * the shop visible for testing.
 */
export function isCrazyGamesHosted(): boolean {
  if (!isCrazyGamesEnv()) return false;
  const sdk = getSdk();
  return !!sdk && readEnv(sdk) === "crazygames";
}

function waitForSdk(): Promise<CrazyGamesSDK | undefined> {
  const now = getSdk();
  if (now) return Promise.resolve(now);
  const tag = document.querySelector<HTMLScriptElement>('script[src*="crazygames-sdk"]');
  if (!tag) return Promise.resolve(undefined);
  return new Promise((resolve) => {
    let done = false;
    const finish = (sdk: CrazyGamesSDK | undefined): void => {
      if (done) return;
      done = true;
      window.clearInterval(poll);
      window.clearTimeout(timeout);
      tag.removeEventListener("error", onError);
      resolve(sdk);
    };
    const onError = (): void => finish(undefined);
    const poll = window.setInterval(() => {
      const sdk = getSdk();
      if (sdk) finish(sdk);
    }, SDK_POLL_MS);
    const timeout = window.setTimeout(() => finish(getSdk()), SDK_LOAD_TIMEOUT_MS);
    tag.addEventListener("error", onError);
  });
}

/** Initialise the SDK once. Resolves true when CrazyGames features are usable. Never throws. */
export function initCrazyGames(): Promise<boolean> {
  if (Capacitor.isNativePlatform()) return Promise.resolve(false);
  if (!initPromise) {
    initPromise = (async (): Promise<boolean> => {
      try {
        const sdk = await waitForSdk();
        if (!sdk) return false;
        await sdk.init();
        ready = true;
        return readEnv(sdk) !== "disabled";
      } catch (err) {
        console.warn("CrazyGames SDK init failed:", err);
        return false;
      }
    })();
  }
  return initPromise;
}

export function cgGameplayStart(): void {
  if (gameplayActive || !isCrazyGamesEnv()) return;
  try {
    getSdk()?.game.gameplayStart();
    gameplayActive = true;
  } catch (err) {
    console.warn("CrazyGames gameplayStart failed:", err);
  }
}

export function cgGameplayStop(): void {
  if (!gameplayActive || !isCrazyGamesEnv()) return;
  try {
    getSdk()?.game.gameplayStop();
  } catch (err) {
    console.warn("CrazyGames gameplayStop failed:", err);
  }
  gameplayActive = false;
}

export function cgHappytime(): void {
  if (!isCrazyGamesEnv()) return;
  try {
    getSdk()?.game.happytime();
  } catch (err) {
    console.warn("CrazyGames happytime failed:", err);
  }
}

/**
 * Requests a CrazyGames video ad. Resolves true ONLY when the ad finished.
 * hooks.onStart fires when the ad starts; hooks.onEnd always fires on finish or error.
 */
export function cgRequestAd(type: CgAdType, hooks: CgAdHooks = {}): Promise<boolean> {
  const sdk = getSdk();
  if (!sdk || !isCrazyGamesEnv()) return Promise.resolve(false);
  return new Promise<boolean>((resolve) => {
    let settled = false;
    const settle = (ok: boolean): void => {
      if (settled) return;
      settled = true;
      try {
        hooks.onEnd?.();
      } catch (err) {
        console.warn("CrazyGames onEnd hook failed:", err);
      }
      resolve(ok);
    };
    try {
      const ret = sdk.ad.requestAd(type, {
        adStarted: () => {
          try {
            hooks.onStart?.();
          } catch (err) {
            console.warn("CrazyGames onStart hook failed:", err);
          }
        },
        adFinished: () => settle(true),
        adError: (error: unknown) => {
          console.warn(`CrazyGames ${type} ad error:`, error);
          settle(false);
        },
      });
      // Some SDK builds return a promise; surface its rejection as an ad error.
      if (ret instanceof Promise) {
        ret.catch((err: unknown) => {
          console.warn(`CrazyGames ${type} ad rejected:`, err);
          settle(false);
        });
      }
    } catch (err) {
      console.warn(`CrazyGames ${type} ad request failed:`, err);
      settle(false);
    }
  });
}
