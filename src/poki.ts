// ─────────────────────────────────────────────────────────────
// ASTRA RUSH — lightweight Poki SDK wrapper (VITE_TARGET=poki only)
// Never throws; every call is a no-op on other targets or when the SDK is blocked.
// ─────────────────────────────────────────────────────────────
import { BUILD_TARGET } from "./target";

export interface PokiAdHooks {
  onStart?: () => void;
  onEnd?: () => void;
}

interface PokiSDKApi {
  init(): Promise<void>;
  gameLoadingFinished?(): void;
  gameplayStart(): void;
  gameplayStop(): void;
  commercialBreak(onStart?: () => void): Promise<void>;
  rewardedBreak(onStart?: () => void): Promise<boolean>;
}

declare global {
  interface Window {
    PokiSDK?: PokiSDKApi;
  }
}

const POKI_SDK_URL = "https://game-cdn.poki.com/scripts/v2/poki-sdk.js";
const SDK_LOAD_TIMEOUT_MS = 5000;

let initPromise: Promise<boolean> | null = null;
let ready = false;
let gameplayActive = false;

function loadScript(): Promise<void> {
  if (window.PokiSDK) return Promise.resolve();
  return new Promise<void>((resolve) => {
    const tag = document.createElement("script");
    tag.src = POKI_SDK_URL;
    tag.async = true;
    const timeout = window.setTimeout(resolve, SDK_LOAD_TIMEOUT_MS);
    const done = (): void => {
      window.clearTimeout(timeout);
      resolve();
    };
    tag.addEventListener("load", done);
    tag.addEventListener("error", done);
    document.head.appendChild(tag);
  });
}

/** True once the Poki SDK loaded and initialised on a poki build. */
export function isPokiEnv(): boolean {
  return BUILD_TARGET === "poki" && ready && !!window.PokiSDK;
}

/** Load + init the Poki SDK once. Resolves true when usable. Never throws. */
export function initPoki(): Promise<boolean> {
  if (BUILD_TARGET !== "poki") return Promise.resolve(false);
  if (!initPromise) {
    initPromise = (async (): Promise<boolean> => {
      try {
        await loadScript();
        const sdk = window.PokiSDK;
        if (!sdk) return false;
        await sdk.init();
        ready = true;
        try {
          sdk.gameLoadingFinished?.();
        } catch {
          /* optional */
        }
        return true;
      } catch (err) {
        console.warn("Poki SDK init failed:", err);
        return false;
      }
    })();
  }
  return initPromise;
}

export function pokiGameplayStart(): void {
  if (gameplayActive || !isPokiEnv()) return;
  try {
    window.PokiSDK?.gameplayStart();
    gameplayActive = true;
  } catch (err) {
    console.warn("Poki gameplayStart failed:", err);
  }
}

export function pokiGameplayStop(): void {
  if (!gameplayActive || !isPokiEnv()) return;
  try {
    window.PokiSDK?.gameplayStop();
  } catch (err) {
    console.warn("Poki gameplayStop failed:", err);
  }
  gameplayActive = false;
}

function safeHook(fn: (() => void) | undefined): void {
  try {
    fn?.();
  } catch (err) {
    console.warn("Poki ad hook failed:", err);
  }
}

/**
 * Runs a Poki ad break. "rewarded" resolves true only when the reward was earned;
 * "commercial" resolves true when the break completed (an ad may or may not have played).
 * hooks.onEnd always fires if onStart fired.
 */
export async function pokiRequestAd(type: "commercial" | "rewarded", hooks: PokiAdHooks = {}): Promise<boolean> {
  const sdk = window.PokiSDK;
  if (!sdk || !isPokiEnv()) return false;
  // Poki requires gameplayStop() before any ad break.
  pokiGameplayStop();
  let started = false;
  const onStart = (): void => {
    started = true;
    safeHook(hooks.onStart);
  };
  try {
    if (type === "rewarded") return (await sdk.rewardedBreak(onStart)) === true;
    await sdk.commercialBreak(onStart);
    return started;
  } catch (err) {
    console.warn(`Poki ${type} break failed:`, err);
    return false;
  } finally {
    if (started) safeHook(hooks.onEnd);
  }
}
