import {
  getShopProduct,
  getSkin,
  isMissionKind,
  isProductId,
  isSkinId,
  MISSION_KINDS,
  type MetaProgress,
  type Mission,
  type MissionKind,
  type ProductId,
  type SkinId,
  type UpgradeKind,
} from "./types";

const STORAGE_KEY = "astra_rush_meta_v1";

export const MAX_UPGRADE_LVL = 40;

export function defaultMeta(): MetaProgress {
  return {
    coins: 0,
    stage: 1,
    bestSena: 0,
    startSenaLvl: 0,
    fireRateLvl: 0,
    damageLvl: 0,
    muted: false,
    selectedSkin: "vanara",
    unlockedSkins: ["vanara"],
    noAds: false,
    ownedProducts: [],
    bonusStartSena: 0,
    missions: [],
    missionSeq: 0,
    missionsDone: 0,
  };
}

// ── Quick Missions ──────────────────────────────────────────

export const ACTIVE_MISSIONS = 3;
/** first-ever missions: quick, guaranteed early wins */
const STARTER_MISSIONS: readonly MissionKind[] = ["flipGates", "kills", "barrels"];

function missionSpec(meta: MetaProgress, kind: MissionKind): { target: number; reward: number } {
  const s = Math.max(1, meta.stage);
  const d = meta.missionsDone;
  const bump = Math.min(4, Math.floor(d / 4));
  switch (kind) {
    case "flipGates":
      return { target: 2 + Math.floor(s / 3) + bump, reward: 60 };
    case "peakSena":
      return { target: Math.min(400, 15 + (s - 1) * 6 + bump * 3), reward: 50 };
    case "kills":
      return { target: Math.min(500, 30 + (s - 1) * 8 + bump * 10), reward: 45 };
    case "barrels":
      return { target: 3 + Math.floor(s / 3) + Math.floor(bump / 2), reward: 50 };
    case "fever":
      return { target: d >= 8 ? 2 : 1, reward: 90 };
    case "clearStage":
      return { target: s, reward: 120 };
    case "combo":
      return { target: Math.min(40, 8 + s * 2), reward: 70 };
  }
}

function makeMission(meta: MetaProgress, kind: MissionKind): Mission {
  const spec = missionSpec(meta, kind);
  meta.missionSeq++;
  // gentle reward growth, kept inside the +40…+120 band
  const reward = Math.max(40, Math.min(120, spec.reward + Math.min(20, (meta.stage - 1) * 2)));
  return { id: meta.missionSeq, kind, target: Math.max(1, spec.target), progress: 0, reward, done: false };
}

/** Fills up to 3 active missions with distinct kinds (never mutates existing ones). */
export function ensureMissions(meta: MetaProgress): boolean {
  let changed = false;
  const fresh = meta.missionSeq === 0 && meta.missions.length === 0;
  while (meta.missions.length < ACTIVE_MISSIONS) {
    const used = new Set(meta.missions.map((m) => m.kind));
    let kind: MissionKind | undefined;
    if (fresh) kind = STARTER_MISSIONS.find((k) => !used.has(k));
    if (!kind) {
      const pool = MISSION_KINDS.filter((k) => !used.has(k) && !(k === "fever" && meta.stage < 2 && meta.missionsDone < 3));
      kind = pool[Math.floor(Math.random() * pool.length)];
    }
    if (!kind) break;
    meta.missions.push(makeMission(meta, kind));
    changed = true;
  }
  return changed;
}

/** Called at the start of every run: completed missions rotate out for fresh ones. */
export function rotateMissions(meta: MetaProgress): void {
  const before = meta.missions.length;
  meta.missions = meta.missions.filter((m) => !m.done);
  const changed = ensureMissions(meta) || meta.missions.length !== before;
  if (changed) saveMeta(meta);
}

function parseMissions(v: unknown): Mission[] {
  const out: Mission[] = [];
  if (!Array.isArray(v)) return out;
  for (const item of v) {
    if (out.length >= ACTIVE_MISSIONS) break;
    if (typeof item !== "object" || item === null) continue;
    const o = item as Record<string, unknown>;
    const kind = o["kind"];
    if (!isMissionKind(kind) || out.some((m) => m.kind === kind)) continue;
    const target = num(o["target"], 1, 1, 1e6);
    out.push({
      id: num(o["id"], 0, 0, 1e9),
      kind,
      target,
      progress: num(o["progress"], 0, 0, 1e6),
      reward: num(o["reward"], 50, 0, 1000),
      done: o["done"] === true,
    });
  }
  return out;
}

/** Only non-consumables are ever persisted as "owned". */
function parseOwned(v: unknown): ProductId[] {
  const out: ProductId[] = [];
  if (Array.isArray(v)) {
    for (const item of v) {
      if (isProductId(item) && !getShopProduct(item).consumable && !out.includes(item)) out.push(item);
    }
  }
  return out;
}

function parseUnlocked(v: unknown): SkinId[] {
  const out: SkinId[] = ["vanara"];
  if (Array.isArray(v)) {
    for (const item of v) {
      if (isSkinId(item) && !out.includes(item)) out.push(item);
    }
  }
  return out;
}

function num(v: unknown, fallback: number, min: number, max: number): number {
  if (typeof v !== "number" || !Number.isFinite(v)) return fallback;
  return Math.min(max, Math.max(min, Math.floor(v)));
}

export function loadMeta(): MetaProgress {
  const meta = loadMetaRaw();
  // backward-compatible: old saves (no missions) get a fresh set
  if (ensureMissions(meta)) saveMeta(meta);
  return meta;
}

function loadMetaRaw(): MetaProgress {
  const d = defaultMeta();
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return d;
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null) return d;
    const o = parsed as Record<string, unknown>;
    const unlockedSkins = parseUnlocked(o["unlockedSkins"]);
    const sel = o["selectedSkin"];
    const selectedSkin: SkinId = isSkinId(sel) && unlockedSkins.includes(sel) ? sel : "vanara";
    const ownedProducts = parseOwned(o["ownedProducts"]);
    let bonusStartSena = num(o["bonusStartSena"], 0, 0, 99);
    // self-heal: an owned Starter Pack always carries its +2 bonus
    if (ownedProducts.includes("astra_rush_starter_pack")) bonusStartSena = Math.max(bonusStartSena, 2);
    return {
      noAds: o["noAds"] === true || ownedProducts.includes("astra_rush_no_ads"),
      ownedProducts,
      bonusStartSena,
      selectedSkin,
      unlockedSkins,
      coins: num(o["coins"], d.coins, 0, 1e12),
      stage: num(o["stage"], d.stage, 1, 9999),
      bestSena: num(o["bestSena"], d.bestSena, 0, 999),
      startSenaLvl: num(o["startSenaLvl"], 0, 0, MAX_UPGRADE_LVL),
      fireRateLvl: num(o["fireRateLvl"], 0, 0, MAX_UPGRADE_LVL),
      damageLvl: num(o["damageLvl"], 0, 0, MAX_UPGRADE_LVL),
      muted: o["muted"] === true,
      missions: parseMissions(o["missions"]),
      missionSeq: num(o["missionSeq"], 0, 0, 1e9),
      missionsDone: num(o["missionsDone"], 0, 0, 1e9),
    };
  } catch {
    return d;
  }
}

export function saveMeta(meta: MetaProgress): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(meta));
  } catch {
    /* storage unavailable (private mode / quota) — ignore */
  }
}

// ── Upgrade economy ─────────────────────────────────────────

const UPGRADE_BASE: Record<UpgradeKind, number> = { startSena: 30, fireRate: 45, damage: 60 };
const UPGRADE_GROWTH: Record<UpgradeKind, number> = { startSena: 1.32, fireRate: 1.38, damage: 1.42 };

export function getUpgradeLevel(meta: MetaProgress, kind: UpgradeKind): number {
  switch (kind) {
    case "startSena":
      return meta.startSenaLvl;
    case "fireRate":
      return meta.fireRateLvl;
    case "damage":
      return meta.damageLvl;
  }
}

export function getUpgradeCost(kind: UpgradeKind, lvl: number): number {
  const raw = UPGRADE_BASE[kind] * Math.pow(UPGRADE_GROWTH[kind], lvl);
  // round to "nice" numbers
  if (raw < 100) return Math.round(raw / 5) * 5;
  if (raw < 1000) return Math.round(raw / 10) * 10;
  return Math.round(raw / 50) * 50;
}

export function tryPurchaseUpgrade(meta: MetaProgress, kind: UpgradeKind): boolean {
  const lvl = getUpgradeLevel(meta, kind);
  if (lvl >= MAX_UPGRADE_LVL) return false;
  const cost = getUpgradeCost(kind, lvl);
  if (meta.coins < cost) return false;
  meta.coins -= cost;
  switch (kind) {
    case "startSena":
      meta.startSenaLvl++;
      break;
    case "fireRate":
      meta.fireRateLvl++;
      break;
    case "damage":
      meta.damageLvl++;
      break;
  }
  saveMeta(meta);
  return true;
}

// ── Skins ───────────────────────────────────────────────────

export function isSkinUnlocked(meta: MetaProgress, id: SkinId): boolean {
  return meta.unlockedSkins.includes(id);
}

/** Grants a skin (no cost check — used for ad rewards & after purchase). */
export function unlockSkin(meta: MetaProgress, id: SkinId): boolean {
  if (meta.unlockedSkins.includes(id)) return false;
  meta.unlockedSkins.push(id);
  saveMeta(meta);
  return true;
}

/** Equips an already-unlocked skin. */
export function selectSkin(meta: MetaProgress, id: SkinId): boolean {
  if (!meta.unlockedSkins.includes(id)) return false;
  meta.selectedSkin = id;
  saveMeta(meta);
  return true;
}

/** Spends coins to unlock a skin, then equips it. */
export function tryPurchaseSkin(meta: MetaProgress, id: SkinId): boolean {
  if (isSkinUnlocked(meta, id)) return selectSkin(meta, id);
  const cost = getSkin(id).unlockCoins;
  if (meta.coins < cost) return false;
  meta.coins -= cost;
  unlockSkin(meta, id);
  return selectSkin(meta, id);
}

// ── Stat calculators ────────────────────────────────────────

export function getStartingSena(meta: MetaProgress): number {
  return 5 + meta.startSenaLvl * 3 + meta.bonusStartSena;
}

// ── IAP entitlements ────────────────────────────────────────

export function isProductOwned(meta: MetaProgress, id: ProductId): boolean {
  return meta.ownedProducts.includes(id);
}

function grantSkin(meta: MetaProgress, id: SkinId): void {
  if (!meta.unlockedSkins.includes(id)) meta.unlockedSkins.push(id);
}

/**
 * Grants the content of a purchased product and persists it.
 * Non-consumables are idempotent (Restore never double-grants coins);
 * the consumable coin pack grants every time.
 * Returns true if anything new was granted.
 */
export function applyProductEntitlement(meta: MetaProgress, id: ProductId): boolean {
  const product = getShopProduct(id);
  if (product.consumable) {
    if (id === "astra_rush_coins_1500") meta.coins += 1500;
    saveMeta(meta);
    return true;
  }
  if (meta.ownedProducts.includes(id)) {
    // already granted — only re-assert flags (cheap self-heal, no coins)
    if (id === "astra_rush_no_ads" && !meta.noAds) {
      meta.noAds = true;
      saveMeta(meta);
    }
    return false;
  }
  meta.ownedProducts.push(id);
  switch (id) {
    case "astra_rush_no_ads":
      meta.noAds = true;
      break;
    case "astra_rush_starter_pack":
      grantSkin(meta, "hanuman");
      grantSkin(meta, "arjuna");
      meta.coins += 1000;
      meta.bonusStartSena += 2;
      break;
    case "astra_rush_trishul_bundle":
      grantSkin(meta, "shiva");
      meta.coins += 2500;
      break;
    case "astra_rush_coins_1500":
      break;
  }
  saveMeta(meta);
  return true;
}

export function getFireRateMultiplier(meta: MetaProgress): number {
  return 1 + meta.fireRateLvl * 0.08;
}

export function getDamageMultiplier(meta: MetaProgress): number {
  return 1 + meta.damageLvl * 0.15;
}

export function describeUpgrade(meta: MetaProgress, kind: UpgradeKind): string {
  switch (kind) {
    case "startSena":
      return `${getStartingSena(meta)} ⚔`;
    case "fireRate":
      return `×${getFireRateMultiplier(meta).toFixed(2)}`;
    case "damage":
      return `×${getDamageMultiplier(meta).toFixed(2)}`;
  }
}
