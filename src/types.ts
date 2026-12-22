// ─────────────────────────────────────────────────────────────
// ASTRA RUSH — shared types & static data
// World space: x ∈ [-1, 1] across the Setu bridge (player clamp ±0.82),
// z ∈ [0, 1] where 0 = horizon and 1 = Dharma Sena player line.
// ─────────────────────────────────────────────────────────────

export type WeaponId = "bow" | "agneyastra" | "chakra" | "vajra" | "brahmastra";
export type GateOp = "add" | "sub" | "mul" | "div";
export type GateSide = "left" | "right";
export type GamePhase = "menu" | "playing" | "victory" | "defeat";
export type RewardType = "weapon" | "sena" | "coins";
export type UpgradeKind = "startSena" | "fireRate" | "damage";

export interface Gate {
  id: number;
  side: GateSide;
  /** 0 = horizon, 1 = player line */
  z: number;
  op: GateOp;
  value: number;
  /** projectile hits required per +1 step */
  hitsToUpgrade: number;
  /** hits accumulated toward the next step */
  hitCounter: number;
  /** total upgrade steps (drives SFX pitch climb) */
  ticks: number;
  flashTimer: number;
  /** text pop scale after an upgrade */
  pulse: number;
  consumed: boolean;
  /** the gate the Sena ran through */
  chosen: boolean;
}

export interface Barrel {
  id: number;
  x: number;
  z: number;
  hp: number;
  maxHp: number;
  rewardType: RewardType;
  weaponReward?: WeaponId;
  amount?: number;
  flashTimer: number;
  radius: number;
}

export interface Enemy {
  id: number;
  x: number;
  z: number;
  hp: number;
  maxHp: number;
  isBoss: boolean;
  bossName?: string;
  /** z units per second */
  speed: number;
  /** x-units radius */
  radius: number;
  flashTimer: number;
  /** Sena lost on contact */
  contactCost: number;
  /** animation phase offset */
  anim: number;
  brute: boolean;
}

export interface Projectile {
  x: number;
  z: number;
  vx: number;
  vz: number;
  damage: number;
  weapon: WeaponId;
  pierce: number;
  hitIds: Set<number>;
  life: number;
  spin: number;
}

export type ParticleKind = "spark" | "ring" | "glow" | "debris";

export interface Particle {
  x: number;
  z: number;
  /** height above bridge (x-units) */
  y: number;
  vx: number;
  vz: number;
  vy: number;
  gravity: number;
  life: number;
  maxLife: number;
  size: number;
  color: string;
  kind: ParticleKind;
}

export interface FloatingText {
  x: number;
  z: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
  size: number;
}

export type SkinId = "vanara" | "hanuman" | "arjuna" | "shiva";

export interface SkinDef {
  id: SkinId;
  name: string;
  icon: string;
  /** tunic / main body colour */
  primaryColor: string;
  /** chest plate, crown, weapon trim */
  accentColor: string;
  /** halo / aura ring */
  haloColor: string;
  /** projectile glow trail */
  trailColor: string;
  /** warrior skin tone */
  skinTone: string;
  /** 0 = free starter skin */
  unlockCoins: number;
  /** can be unlocked by watching a rewarded ad */
  adUnlockable: boolean;
}

export const SKINS: readonly SkinDef[] = [
  {
    id: "vanara",
    name: "VANARA",
    icon: "🐒",
    primaryColor: "#ff8f1f",
    accentColor: "#ffd34d",
    haloColor: "#ffe178",
    trailColor: "#ffd34d",
    skinTone: "#f1c27d",
    unlockCoins: 0,
    adUnlockable: false,
  },
  {
    id: "hanuman",
    name: "HANUMAN",
    icon: "🔱",
    primaryColor: "#ff3d1a",
    accentColor: "#ffcc33",
    haloColor: "#ffb02e",
    trailColor: "#ff5a1f",
    skinTone: "#f08a4b",
    unlockCoins: 150,
    adUnlockable: true,
  },
  {
    id: "arjuna",
    name: "ARJUNA",
    icon: "🏹",
    primaryColor: "#1fb8ff",
    accentColor: "#dfe8f2",
    haloColor: "#7fe8ff",
    trailColor: "#5ff2ff",
    skinTone: "#f1c27d",
    unlockCoins: 300,
    adUnlockable: false,
  },
  {
    id: "shiva",
    name: "SHIVA",
    icon: "🌙",
    primaryColor: "#7b2cff",
    accentColor: "#c9a8ff",
    haloColor: "#d9c2ff",
    trailColor: "#c77dff",
    skinTone: "#8fb4e6",
    unlockCoins: 600,
    adUnlockable: false,
  },
];

export const SKIN_IDS: readonly SkinId[] = SKINS.map((s) => s.id);

export function isSkinId(v: unknown): v is SkinId {
  return typeof v === "string" && (SKIN_IDS as readonly string[]).includes(v);
}

export function getSkin(id: SkinId): SkinDef {
  const s = SKINS.find((k) => k.id === id) ?? SKINS[0];
  if (!s) throw new Error("SKINS is empty");
  return s;
}

// ── In-App Purchases (Google Play Billing) ─────────────────

export type ProductId = "astra_rush_no_ads" | "astra_rush_starter_pack" | "astra_rush_trishul_bundle" | "astra_rush_coins_1500";

export interface ShopProductDef {
  id: ProductId;
  title: string;
  icon: string;
  description: string;
  benefits: readonly string[];
  /** INR price shown on web / when the store is unreachable */
  fallbackPrice: string;
  /** consumables can be bought repeatedly (Play consumes the token) */
  consumable: boolean;
  badge?: string;
}

export const SHOP_PRODUCTS: readonly ShopProductDef[] = [
  {
    id: "astra_rush_no_ads",
    title: "REMOVE ADS + PRO",
    icon: "👑",
    description: "Zero interstitials forever + instant ad-free rewards and a golden PRO crown!",
    benefits: [
      "Permanently disables all interstitial ads",
      "Instant rewards: ×2 Sena, Chakra Storm, Revive, ×3 Coins",
      "Golden 👑 PRO crown badge",
    ],
    fallbackPrice: "₹149",
    consumable: false,
  },
  {
    id: "astra_rush_starter_pack",
    title: "DIVINE STARTER PACK",
    icon: "🔱",
    description: "Hanuman & Arjuna skins + 1,000 Gold Coins + permanent +2 Starting Sena!",
    benefits: ["Unlocks HANUMAN 🔱 & ARJUNA 🏹 skins", "+1,000 Gold Coins", "Permanent +2 Starting Sena"],
    fallbackPrice: "₹99",
    consumable: false,
    badge: "BEST VALUE",
  },
  {
    id: "astra_rush_trishul_bundle",
    title: "SHIVA RUDRA BUNDLE",
    icon: "🌙",
    description: "Unlocks the Shiva Rudra skin + 2,500 Gold Coins!",
    benefits: ["Unlocks SHIVA RUDRA 🌙 skin", "+2,500 Gold Coins"],
    fallbackPrice: "₹199",
    consumable: false,
  },
  {
    id: "astra_rush_coins_1500",
    title: "1,500 GOLD COINS",
    icon: "🪙",
    description: "Instant +1,500 Gold Coins (repeatable)!",
    benefits: ["+1,500 Gold Coins instantly", "Buy as many times as you like"],
    fallbackPrice: "₹79",
    consumable: true,
  },
];

export const PRODUCT_IDS: readonly ProductId[] = SHOP_PRODUCTS.map((p) => p.id);

export function isProductId(v: unknown): v is ProductId {
  return typeof v === "string" && (PRODUCT_IDS as readonly string[]).includes(v);
}

export function getShopProduct(id: ProductId): ShopProductDef {
  const p = SHOP_PRODUCTS.find((k) => k.id === id);
  if (!p) throw new Error(`Unknown product ${id}`);
  return p;
}

export interface MetaProgress {
  coins: number;
  stage: number;
  bestSena: number;
  startSenaLvl: number;
  fireRateLvl: number;
  damageLvl: number;
  muted: boolean;
  selectedSkin: SkinId;
  unlockedSkins: SkinId[];
  /** Remove Ads + PRO entitlement */
  noAds: boolean;
  /** owned non-consumable IAPs */
  ownedProducts: ProductId[];
  /** permanent starting-Sena bonus from IAPs (+2 from Starter Pack) */
  bonusStartSena: number;
  /** 3 rotating Quick Missions (completed ones rotate out on the next run) */
  missions: Mission[];
  /** monotonically increasing mission id source */
  missionSeq: number;
  /** lifetime completed missions (drives target scaling) */
  missionsDone: number;
}

// ── Quick Missions ──────────────────────────────────────────

export type MissionKind = "flipGates" | "peakSena" | "kills" | "barrels" | "fever" | "clearStage" | "combo";

export interface Mission {
  id: number;
  kind: MissionKind;
  target: number;
  progress: number;
  reward: number;
  done: boolean;
}

export const MISSION_KINDS: readonly MissionKind[] = ["flipGates", "peakSena", "kills", "barrels", "fever", "clearStage", "combo"];

export function isMissionKind(v: unknown): v is MissionKind {
  return typeof v === "string" && (MISSION_KINDS as readonly string[]).includes(v);
}

/** cumulative missions add up across runs; "best" missions track the best single-run value */
export const MISSION_CUMULATIVE: Record<MissionKind, boolean> = {
  flipGates: true,
  peakSena: false,
  kills: true,
  barrels: true,
  fever: true,
  clearStage: false,
  combo: false,
};

export const MISSION_ICONS: Record<MissionKind, string> = {
  flipGates: "🔄",
  peakSena: "⚔",
  kills: "👹",
  barrels: "🛢",
  fever: "🔥",
  clearStage: "🏆",
  combo: "💥",
};

export function describeMission(m: Mission): string {
  switch (m.kind) {
    case "flipGates":
      return `Flip ${m.target} red gate${m.target === 1 ? "" : "s"} green`;
    case "peakSena":
      return `Reach ${m.target} Sena in a run`;
    case "kills":
      return `Defeat ${m.target} Asuras`;
    case "barrels":
      return `Smash ${m.target} Astra barrels`;
    case "fever":
      return m.target === 1 ? "Trigger Combo Fever" : `Trigger Combo Fever ×${m.target}`;
    case "clearStage":
      return `Clear Stage ${m.target}`;
    case "combo":
      return `Hit a ×${m.target} combo`;
  }
}

export function missionProgressText(m: Mission): string {
  if (m.done) return "✓";
  if (m.kind === "clearStage") return "0/1";
  return `${Math.min(m.progress, m.target)}/${m.target}`;
}

export interface WeaponLabel {
  name: string;
  icon: string;
  color: string;
}

export const WEAPON_LABELS: Record<WeaponId, WeaponLabel> = {
  bow: { name: "DIVYA BOW", icon: "🏹", color: "#ffd34d" },
  agneyastra: { name: "AGNEYASTRA", icon: "🔥", color: "#ff7a1a" },
  chakra: { name: "SUDARSHANA", icon: "☸", color: "#ffe066" },
  vajra: { name: "VAJRA", icon: "⚡", color: "#7fe8ff" },
  brahmastra: { name: "BRAHMASTRA", icon: "✴", color: "#ff7bff" },
};

export const WEAPON_ORDER: readonly WeaponId[] = ["bow", "agneyastra", "chakra", "vajra", "brahmastra"];

export const BOSS_NAMES: readonly string[] = ["Tataka", "Mahishasura", "Kumbhakarna", "Indrajit", "Dashanana"];
