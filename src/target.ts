// ─────────────────────────────────────────────────────────────
// ASTRA RUSH — build-time distribution target (VITE_TARGET)
// Set by scripts/build-target.mjs; plain `vite` / `vite build` → "dev".
// ─────────────────────────────────────────────────────────────

export type BuildTarget = "dev" | "itch" | "crazygames" | "poki" | "android";

const TARGETS: readonly BuildTarget[] = ["dev", "itch", "crazygames", "poki", "android"];

function parseTarget(raw: string | undefined): BuildTarget {
  const v = (raw ?? "").trim().toLowerCase();
  return TARGETS.find((t) => t === v) ?? "dev";
}

export const BUILD_TARGET: BuildTarget = parseTarget(import.meta.env.VITE_TARGET);

/** Web game portals that forbid external links / IAP and require their own ad SDK. */
export function isPortalBuild(): boolean {
  return BUILD_TARGET === "crazygames" || BUILD_TARGET === "poki";
}

/** The itch.io "Remove Ads — support on itch.io" intermission card. */
export function allowItchUpsell(): boolean {
  return BUILD_TARGET === "itch";
}

/** Simulated rewarded-ad modal (no real ad network on these web targets). */
export function allowWebMockAds(): boolean {
  return BUILD_TARGET === "dev" || BUILD_TARGET === "itch";
}

/** 🛒 SHOP with external IAP (Google Play / itch checkout). */
export function allowExternalShop(): boolean {
  return BUILD_TARGET === "android" || BUILD_TARGET === "dev" || BUILD_TARGET === "itch";
}
