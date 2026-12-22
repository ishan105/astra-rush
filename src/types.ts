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
