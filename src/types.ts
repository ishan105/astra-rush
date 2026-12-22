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

export interface MetaProgress {
  coins: number;
  stage: number;
  bestSena: number;
  startSenaLvl: number;
  fireRateLvl: number;
  damageLvl: number;
  muted: boolean;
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
