// ─────────────────────────────────────────────────────────────
// ASTRA RUSH — core 60fps simulation
// ─────────────────────────────────────────────────────────────
import * as sfx from "./audio";
import { hapticBadGate, hapticBossHit, hapticFever, hapticGoodGate, hapticVictory } from "./haptics";
import { getDamageMultiplier, getFireRateMultiplier, getStartingSena, saveMeta } from "./storage";
import {
  BOSS_NAMES,
  describeMission,
  MISSION_CUMULATIVE,
  MISSION_ICONS,
  WEAPON_LABELS,
  WEAPON_ORDER,
  type Barrel,
  type Enemy,
  type FloatingText,
  type GamePhase,
  type Gate,
  type GateOp,
  type GateSide,
  type MetaProgress,
  type Mission,
  type MissionKind,
  type Particle,
  type ParticleKind,
  type Projectile,
  type WeaponId,
} from "./types";

export interface WeaponSpec {
  /** seconds between volleys */
  interval: number;
  damage: number;
  /** z units / second */
  speed: number;
  pierce: number;
  /** lateral velocity factors per shot in a stream */
  spread: readonly number[];
  maxStreams: number;
}

export const WEAPON_SPECS: Record<WeaponId, WeaponSpec> = {
  bow: { interval: 0.13, damage: 1, speed: 2.3, pierce: 0, spread: [0], maxStreams: 7 },
  agneyastra: { interval: 0.15, damage: 1.15, speed: 2.0, pierce: 0, spread: [-0.22, 0, 0.22], maxStreams: 4 },
  chakra: { interval: 0.2, damage: 1.7, speed: 1.6, pierce: 3, spread: [0], maxStreams: 5 },
  vajra: { interval: 0.26, damage: 4.2, speed: 3.2, pierce: 1, spread: [-0.06, 0.06], maxStreams: 4 },
  brahmastra: { interval: 0.12, damage: 2.0, speed: 2.5, pierce: 2, spread: [-0.34, -0.17, 0, 0.17, 0.34], maxStreams: 3 },
};

export const PLAYER_LINE_Z = 0.965;
export const MAX_SENA = 999;
const PLAYER_CLAMP = 0.82;
const MAX_PROJECTILES = 420;
const MAX_PARTICLES = 700;
const MAX_TEXTS = 40;
const BOSS_STOP_Z = 0.6;

export const COMBO_DECAY = 2.6;
export const FEVER_THRESHOLD = 15;
export const FEVER_DURATION = 6;
export const FEVER_COOLDOWN = 3;
const FEVER_FIRE_MULT = 1.35;
const FEVER_COIN_MULT = 2;

// Game-feel: hitstop on boss hits, slow-mo on boss kill (real-time seconds).
const HITSTOP_DURATION = 0.04;
const HITSTOP_SCALE = 0.08;
const HITSTOP_THROTTLE = 0.22;
const SLOWMO_DURATION = 0.45;
const SLOWMO_SCALE = 0.3;

export interface BossStatus {
  name: string;
  /** 1..100 */
  hpPct: number;
}

function rand(a: number, b: number): number {
  return a + Math.random() * (b - a);
}
function randInt(a: number, b: number): number {
  return Math.floor(rand(a, b + 1));
}
function clamp(v: number, a: number, b: number): number {
  return v < a ? a : v > b ? b : v;
}
function pick<T>(arr: readonly T[]): T {
  const v = arr[Math.floor(Math.random() * arr.length)];
  if (v === undefined) throw new Error("pick from empty array");
  return v;
}

export interface Banner {
  text: string;
  sub: string;
  color: string;
  timer: number;
  maxTimer: number;
}

export interface MissionToast {
  text: string;
  sub: string;
  timer: number;
  maxTimer: number;
}

const MISSION_TOAST_DURATION = 2.4;
/** seconds into a run when the guaranteed astra barrel spawns (breaks ~7-8s) */
const OPENER_BARREL_AT = 6.4;
/** z of the opener gate row: reached ~4s into the run */
const OPENER_GATE_Z = 0.17;

type SpawnKind = "gates" | "wave" | "barrel" | "mixed" | "brutes";

export class AstraRushEngine {
  phase: GamePhase = "menu";
  meta: MetaProgress;

  stage = 1;
  sena = 0;
  /** 1 → 0 badge punch timer (gain or loss) */
  senaPop = 0;
  /** 1 → 0 emerald glow after gaining warriors */
  senaGain = 0;
  /** 1 → 0 crimson flash after losing warriors */
  senaLoss = 0;
  peakSena = 0;

  /** missions completed during the current run (Victory / Defeat recap) */
  completedMissions: Mission[] = [];
  missionToast: MissionToast | null = null;
  private toastQueue: MissionToast[] = [];
  private openerBarrelPending = false;

  playerX = 0;
  targetX = 0;
  weapon: WeaponId = "bow";

  gates: Gate[] = [];
  barrels: Barrel[] = [];
  enemies: Enemy[] = [];
  projectiles: Projectile[] = [];
  particles: Particle[] = [];
  floatingTexts: FloatingText[] = [];

  boss: Enemy | null = null;
  bossSpawned = false;
  banner: Banner | null = null;

  /** 0..1 stage distance */
  progress = 0;
  stageLength = 34;
  runTime = 0;
  /** total scroll in z-units (renderer uses it for the bridge) */
  scroll = 0;
  worldSpeed = 0.2;
  time = 0;

  overdriveTimer = 0;
  overdriveDuration = 8;
  invulnTimer = 0;

  screenShake = 0;
  hitFlash = 0;
  goldFlash = 0;

  runCoins = 0;
  kills = 0;
  reviveUsed = false;
  overdriveUsed = false;

  // ── Combo Fever ──
  combo = 0;
  maxCombo = 0;
  /** seconds left before the combo decays to 0 */
  comboTimer = 0;
  /** 0..1 pop pulse when the combo increments (HUD pill) */
  comboPop = 0;
  /** seconds of Fever remaining (> 0 = Fever active) */
  feverTimer = 0;
  /** lockout after Fever ends before it can re-trigger */
  feverCooldown = 0;

  /** real-time seconds of hitstop remaining */
  hitstopTimer = 0;
  /** real-time seconds of boss-kill slow-mo remaining */
  slowMoTimer = 0;
  private hitstopCooldown = 0;

  private fireTimer = 0;
  private spawnTimer = 0;
  private spawnIndex = 0;
  private bossMinionTimer = 0;
  private critTextCooldown = 0;
  private endTimer = -1;
  private pendingPhase: GamePhase | null = null;
  private nextId = 1;

  constructor(meta: MetaProgress) {
    this.meta = meta;
    this.stage = meta.stage;
    this.sena = getStartingSena(meta);
  }

  // ── Public API ────────────────────────────────────────────

  setMeta(meta: MetaProgress): void {
    this.meta = meta;
    if (this.phase === "menu") {
      this.stage = meta.stage;
      this.sena = getStartingSena(meta);
    }
  }

  get effectiveWeapon(): WeaponId {
    return this.overdriveTimer > 0 ? "brahmastra" : this.weapon;
  }

  get isBossFight(): boolean {
    return this.boss !== null;
  }

  get bossHpRatio(): number {
    return this.boss ? clamp(this.boss.hp / this.boss.maxHp, 0, 1) : 0;
  }

  get isFever(): boolean {
    return this.feverTimer > 0;
  }

  /** Boss still standing (used for the "So close!" defeat hook). */
  getActiveBossStatus(): BossStatus | null {
    const b = this.boss;
    if (!b || b.hp <= 0 || b.maxHp <= 0) return null;
    return {
      name: b.bossName ?? "Asura King",
      hpPct: clamp(Math.ceil((b.hp / b.maxHp) * 100), 1, 100),
    };
  }

  get crowdHalfWidth(): number {
    return 0.05 + Math.sqrt(Math.min(Math.max(this.sena, 1), 48)) * 0.028;
  }

  startRun(doubleStartSena: boolean): void {
    this.stage = this.meta.stage;
    const base = getStartingSena(this.meta);
    this.sena = clamp(doubleStartSena ? base * 2 : base, 1, MAX_SENA);
    this.peakSena = this.sena;
    this.senaPop = 1;
    this.senaGain = doubleStartSena ? 1 : 0;
    this.senaLoss = 0;
    this.completedMissions = [];
    this.missionToast = null;
    this.toastQueue = [];
    this.playerX = 0;
    this.targetX = 0;
    this.weapon = "bow";
    this.gates = [];
    this.barrels = [];
    this.enemies = [];
    this.projectiles = [];
    this.particles = [];
    this.floatingTexts = [];
    this.boss = null;
    this.bossSpawned = false;
    this.banner = null;
    this.progress = 0;
    this.runTime = 0;
    this.stageLength = Math.min(58, 32 + this.stage * 1.6);
    this.worldSpeed = Math.min(0.27, 0.2 + this.stage * 0.004);
    this.overdriveTimer = 0;
    this.invulnTimer = 0;
    this.screenShake = 0;
    this.hitFlash = 0;
    this.goldFlash = 0;
    this.runCoins = 0;
    this.kills = 0;
    this.reviveUsed = false;
    this.overdriveUsed = false;
    this.resetCombo(true);
    this.resetTimeFx();
    this.fireTimer = 0;
    // First-30s dopamine curve: a guaranteed all-positive gate row is already
    // close (reached ~4s), the guaranteed astra barrel lands ~5s, and the regular
    // cycle starts after the opener (index 1 → skips the cycle's first gate row).
    this.spawnTimer = 2.4;
    this.spawnIndex = 1;
    this.openerBarrelPending = true;
    this.spawnOpenerGates();
    this.bossMinionTimer = 0;
    this.endTimer = -1;
    this.pendingPhase = null;
    this.phase = "playing";
    this.showBanner(`STAGE ${this.stage}`, doubleStartSena ? "×2 SENA BLESSING!" : "CROSS THE SETU!", "#ffd34d", 1.6);
    if (doubleStartSena) this.addText(this.playerX, PLAYER_LINE_Z, `×2 SENA!`, "#4dff9a", 1.3);
    this.trackMission("peakSena", this.peakSena);
  }

  toMenu(): void {
    this.phase = "menu";
    this.stage = this.meta.stage;
    this.sena = getStartingSena(this.meta);
    this.gates = [];
    this.barrels = [];
    this.enemies = [];
    this.projectiles = [];
    // bug fix: leftover run texts / sparks no longer float over the menu
    this.particles = [];
    this.floatingTexts = [];
    this.boss = null;
    this.banner = null;
    this.missionToast = null;
    this.toastQueue = [];
    this.senaGain = 0;
    this.senaLoss = 0;
    this.overdriveTimer = 0;
    this.resetCombo(false);
    this.resetTimeFx();
    this.endTimer = -1;
    this.pendingPhase = null;
  }

  setTargetX(x: number): void {
    this.targetX = clamp(x, -PLAYER_CLAMP, PLAYER_CLAMP);
  }

  nudgeTargetX(dx: number): void {
    this.setTargetX(this.targetX + dx);
  }

  activateOverdrive(durationSec = 8): void {
    if (this.phase !== "playing") return;
    this.overdriveUsed = true;
    this.overdriveDuration = durationSec;
    this.overdriveTimer = durationSec;
    this.goldFlash = 1;
    this.screenShake = Math.max(this.screenShake, 0.5);
    this.addText(this.playerX, PLAYER_LINE_Z - 0.05, "SUDARSHANA!", "#ffe066", 1.6);
    this.showBanner("CHAKRA STORM", "2.5× FIRE • BRAHMASTRA", "#ffe066", 1.4);
    this.ring(this.playerX, PLAYER_LINE_Z, "#ffe066", 0.9);
    sfx.playOverdrive();
  }

  reviveWithSanjeevani(): void {
    if (this.phase !== "defeat") return;
    this.reviveUsed = true;
    this.sena = clamp(Math.max(0, this.sena) + 20, 1, MAX_SENA);
    this.senaPop = 1;
    this.senaGain = 1;
    this.senaLoss = 0;
    this.invulnTimer = 2;
    this.combo = 0;
    this.comboTimer = 0;
    this.phase = "playing";
    this.endTimer = -1;
    this.pendingPhase = null;
    // nuke nearby Asuras
    for (const e of this.enemies) {
      if (!e.isBoss && e.z > 0.3) {
        e.hp = 0;
        this.burst(e.x, e.z, "#7dffb0", 14, 0.5);
      }
    }
    this.enemies = this.enemies.filter((e) => e.hp > 0);
    if (this.boss) this.boss.z = Math.min(this.boss.z, 0.35);
    this.ring(this.playerX, PLAYER_LINE_Z, "#7dffb0", 1.4);
    this.ring(this.playerX, PLAYER_LINE_Z, "#ffffff", 0.9);
    this.goldFlash = 1;
    this.screenShake = 0.6;
    this.addText(this.playerX, PLAYER_LINE_Z - 0.04, "SANJEEVANI! +20", "#7dffb0", 1.5);
    sfx.playUpgrade();
  }

  // ── Main update ───────────────────────────────────────────

  update(realDt: number): void {
    const dt = realDt * this.timeScale(realDt);
    this.time += dt;
    this.screenShake = Math.max(0, this.screenShake - dt * 2.2);
    this.hitFlash = Math.max(0, this.hitFlash - dt * 3);
    this.goldFlash = Math.max(0, this.goldFlash - dt * 2);
    this.senaPop = Math.max(0, this.senaPop - dt * 2.8);
    this.senaGain = Math.max(0, this.senaGain - dt * 2.2);
    this.senaLoss = Math.max(0, this.senaLoss - dt * 2.6);
    this.comboPop = Math.max(0, this.comboPop - dt * 5);
    this.critTextCooldown -= dt;

    if (this.banner) {
      this.banner.timer -= dt;
      if (this.banner.timer <= 0) this.banner = null;
    }
    // mission toasts use real time so boss-kill slow-mo doesn't stall them
    if (this.missionToast) {
      this.missionToast.timer -= realDt;
      if (this.missionToast.timer <= 0) this.missionToast = null;
    }
    if (!this.missionToast) this.missionToast = this.toastQueue.shift() ?? null;

    // steering (smooth follow)
    const k = 1 - Math.exp(-dt * 14);
    this.playerX += (this.targetX - this.playerX) * k;

    if (this.phase === "menu") {
      this.scroll += dt * 0.09;
      this.playerX = Math.sin(this.time * 0.7) * 0.18;
      this.updateParticles(dt);
      this.updateTexts(dt);
      return;
    }

    if (this.phase !== "playing") {
      this.updateParticles(dt);
      this.updateTexts(dt);
      return;
    }

    this.runTime += dt;
    this.scroll += this.worldSpeed * dt;
    this.overdriveTimer = Math.max(0, this.overdriveTimer - dt);
    this.invulnTimer = Math.max(0, this.invulnTimer - dt);
    this.updateCombo(dt);
    if (!this.bossSpawned) this.progress = clamp(this.runTime / this.stageLength, 0, 1);

    this.updateSpawner(dt);
    this.updateFiring(dt);
    this.updateProjectiles(dt);
    this.updateGates(dt);
    this.updateBarrels(dt);
    this.updateEnemies(dt);
    this.updateParticles(dt);
    this.updateTexts(dt);

    if (this.sena > this.peakSena) {
      this.peakSena = this.sena;
      this.trackMission("peakSena", this.peakSena);
    }

    // end-of-run transitions
    if (this.endTimer >= 0) {
      this.endTimer -= dt;
      if (this.endTimer < 0 && this.pendingPhase) {
        const p = this.pendingPhase;
        this.pendingPhase = null;
        this.phase = p;
        if (p === "defeat") sfx.playDefeat();
      }
    } else if (this.sena <= 0) {
      this.sena = 0;
      this.triggerDefeat();
    }
  }

  // ── Spawning ──────────────────────────────────────────────

  private updateSpawner(dt: number): void {
    if (this.bossSpawned) return;
    if (this.progress >= 1) {
      if (this.enemies.length === 0 || this.runTime > this.stageLength + 3) this.spawnBoss();
      return;
    }
    if (this.progress > 0.95) return;

    // guaranteed astra upgrade: centred on the Sena so a new player can't miss it
    if (this.openerBarrelPending && this.runTime >= OPENER_BARREL_AT) {
      this.openerBarrelPending = false;
      this.spawnBarrel(clamp(this.targetX, -0.4, 0.4), true);
    }

    this.spawnTimer -= dt;
    if (this.spawnTimer > 0) return;

    const cycle: readonly SpawnKind[] = ["gates", "wave", "barrel", "wave", "gates", "mixed", "wave", "brutes"];
    let kind = cycle[this.spawnIndex % cycle.length] ?? "wave";
    if (this.spawnIndex > 1 && Math.random() < 0.15) kind = pick(["wave", "mixed", "barrel"] as const);
    if (this.stage < 2 && kind === "brutes") kind = "wave";
    // the opener barrel owns the first upgrade — no random barrel competes with it
    if (this.openerBarrelPending && (kind === "barrel" || kind === "mixed")) kind = "wave";
    this.spawnIndex++;
    const ease = this.earlyEase;

    switch (kind) {
      case "gates":
        this.spawnGateRow();
        this.spawnTimer = 2.0;
        break;
      case "wave":
        this.spawnWave(this.eased(3 + Math.floor(this.stage * 0.8) + randInt(0, 3), ease), -0.04);
        this.spawnTimer = 1.9;
        break;
      case "barrel":
        this.spawnBarrel(rand(-0.6, 0.6));
        this.spawnWave(this.eased(2 + Math.floor(this.stage * 0.4), ease), -0.18);
        this.spawnTimer = 1.8;
        break;
      case "mixed": {
        const bx = Math.random() < 0.5 ? -0.5 : 0.5;
        this.spawnBarrel(bx);
        this.spawnWave(this.eased(3 + Math.floor(this.stage * 0.6), ease), -0.1, -bx);
        this.spawnTimer = 2.0;
        break;
      }
      case "brutes":
        for (let i = 0; i < 1 + Math.floor(this.stage / 4); i++) this.spawnEnemy(rand(-0.6, 0.6), -0.05 - i * 0.08, true);
        this.spawnWave(this.eased(2 + Math.floor(this.stage * 0.5), ease), -0.12);
        this.spawnTimer = 2.1;
        break;
    }
    // early-run breathing room on the first stages, then the normal stage ramp
    this.spawnTimer *= Math.max(0.72, 1 - this.stage * 0.015) * (1 + (1 - ease) * 0.35);
  }

  /**
   * 0.55..1 ramp over the first ~22s of Stage 1 (0.8..1 on Stage 2) so a new
   * player survives the opening and reaches Tataka; Stage 3+ is always 1.
   */
  private get earlyEase(): number {
    if (this.stage >= 3 || this.bossSpawned) return 1;
    const lo = this.stage === 1 ? 0.55 : 0.8;
    return clamp(lo + (this.runTime / 22) * (1 - lo), lo, 1);
  }

  private eased(count: number, ease: number): number {
    return Math.max(2, Math.round(count * ease));
  }

  /** Opening gate row: both sides positive; ×2 sits on the right, where an idle player (x = 0) runs. */
  private spawnOpenerGates(): void {
    const add = 3 + this.stage;
    const right = this.makeGate("right", "mul", 2);
    const left = this.makeGate("left", "add", add);
    right.z = OPENER_GATE_Z;
    left.z = OPENER_GATE_Z;
    // quick to tick up so the very first shots visibly "do something"
    left.hitsToUpgrade = Math.min(left.hitsToUpgrade, 3);
    this.gates.push(left, right);
  }

  private randomGood(): { op: GateOp; value: number } {
    if (Math.random() < 0.3) return { op: "mul", value: Math.random() < 0.8 ? 2 : 3 };
    return { op: "add", value: randInt(3, 8) + Math.floor(this.stage * 1.2) };
  }

  private randomBad(): { op: GateOp; value: number } {
    if (Math.random() < 0.25 && this.stage >= 2) return { op: "div", value: Math.random() < 0.75 ? 2 : 3 };
    // Stage 1: a wrong pick stings but never wipes a 5-10 Sena opening squad
    if (this.stage === 1) return { op: "sub", value: randInt(2, 5) };
    return { op: "sub", value: randInt(3, 8) + Math.floor(this.stage * 1.0) };
  }

  private spawnGateRow(): void {
    const r = Math.random();
    let a: { op: GateOp; value: number };
    let b: { op: GateOp; value: number };
    if (r < 0.55) {
      a = this.randomGood();
      b = this.randomBad();
    } else if (r < 0.8) {
      a = this.randomBad();
      b = this.randomBad();
      // one of them is a juicy flip candidate
      a = { op: "sub", value: randInt(2, 5) };
    } else {
      a = this.randomGood();
      b = this.randomGood();
    }
    const sides: GateSide[] = Math.random() < 0.5 ? ["left", "right"] : ["right", "left"];
    this.gates.push(this.makeGate(sides[0] ?? "left", a.op, a.value));
    this.gates.push(this.makeGate(sides[1] ?? "right", b.op, b.value));
  }

  private gateHitsFor(op: GateOp): number {
    const root = Math.sqrt(Math.max(1, this.sena));
    if (op === "add" || op === "sub") return 3 + Math.floor(this.stage / 3) + Math.floor(root / 2);
    return 28 + this.stage * 3 + Math.floor(root * 4);
  }

  private makeGate(side: GateSide, op: GateOp, value: number): Gate {
    return {
      id: this.nextId++,
      side,
      z: -0.05,
      op,
      value,
      hitsToUpgrade: this.gateHitsFor(op),
      hitCounter: 0,
      ticks: 0,
      flashTimer: 0,
      pulse: 0,
      consumed: false,
      chosen: false,
    };
  }

  private spawnBarrel(x: number, guaranteedWeapon = false): void {
    let hp = Math.round((14 + this.stage * 9) * Math.pow(1.1, this.stage - 1));
    // the opener barrel must pop in ~1-2s of bow fire, whatever the stage
    if (guaranteedWeapon) hp = Math.max(8, Math.round(hp * (this.stage === 1 ? 0.7 : 0.55)));
    // highest tier already promised by a barrel still on the bridge (prevents duplicate offers)
    let tier = WEAPON_ORDER.indexOf(this.weapon);
    for (const o of this.barrels) {
      if (o.hp > 0 && o.rewardType === "weapon" && o.weaponReward) tier = Math.max(tier, WEAPON_ORDER.indexOf(o.weaponReward));
    }
    const maxTier = this.stage >= 4 ? 4 : 3;
    const canWeapon = tier < maxTier;
    const r = guaranteedWeapon && canWeapon ? 0 : Math.random();
    const b: Barrel = {
      id: this.nextId++,
      x: clamp(x, -0.7, 0.7),
      z: -0.05,
      hp,
      maxHp: hp,
      rewardType: "sena",
      flashTimer: 0,
      radius: 0.12,
    };
    if (canWeapon && r < 0.5) {
      b.rewardType = "weapon";
      b.weaponReward = WEAPON_ORDER[tier + 1] ?? "agneyastra";
    } else if (r < 0.8) {
      b.rewardType = "sena";
      b.amount = 6 + this.stage * 2 + randInt(0, 4);
    } else {
      b.rewardType = "coins";
      b.amount = 15 + this.stage * 6;
    }
    this.barrels.push(b);
  }

  private spawnWave(count: number, zStart: number, biasX = 0): void {
    const n = Math.min(18, count);
    const cx = clamp(biasX * 0.5 + rand(-0.25, 0.25), -0.5, 0.5);
    for (let i = 0; i < n; i++) {
      const x = clamp(cx + rand(-0.4, 0.4), -0.85, 0.85);
      const z = zStart - rand(0, 0.12) - Math.floor(i / 6) * 0.05;
      this.spawnEnemy(x, z, false);
    }
  }

  private spawnEnemy(x: number, z: number, brute: boolean): Enemy {
    const s = this.stage;
    const ease = this.earlyEase;
    const baseHp = (2.2 + s * 1.15) * Math.pow(1.11, s - 1) * rand(0.8, 1.25) * (0.6 + 0.4 * ease);
    const hp = Math.max(1, Math.round(brute ? baseHp * 4.5 : baseHp));
    const e: Enemy = {
      id: this.nextId++,
      x,
      z,
      hp,
      maxHp: hp,
      isBoss: false,
      speed: (brute ? 0.2 : 0.27 + rand(0, 0.06)) + s * 0.003,
      radius: brute ? 0.085 : 0.05,
      flashTimer: 0,
      contactCost: brute ? 4 + Math.floor(s * 1.2) : 1 + Math.floor(s * 0.4),
      anim: Math.random() * Math.PI * 2,
      brute,
    };
    this.enemies.push(e);
    return e;
  }

  private spawnBoss(): void {
    this.bossSpawned = true;
    this.progress = 1;
    const s = this.stage;
    const name = BOSS_NAMES[(s - 1) % BOSS_NAMES.length] ?? "Dashanana";
    const cycle = Math.floor((s - 1) / BOSS_NAMES.length);
    const hp = Math.round(240 * Math.pow(s, 1.28) * (1 + s * 0.14) * (1 + cycle * 0.5));
    const boss: Enemy = {
      id: this.nextId++,
      x: 0,
      z: -0.2,
      hp,
      maxHp: hp,
      isBoss: true,
      bossName: cycle > 0 ? `${name} ${"I".repeat(Math.min(cycle + 1, 5))}` : name,
      speed: 0.09,
      radius: 0.26,
      flashTimer: 0,
      contactCost: 8 + s * 3,
      anim: 0,
      brute: false,
    };
    this.boss = boss;
    this.enemies.push(boss);
    this.bossMinionTimer = 2.5;
    this.showBanner(`⚠ ${boss.bossName?.toUpperCase() ?? "ASURA KING"} ⚠`, "BOSS APPROACHES!", "#ff4d6d", 2.0);
    this.screenShake = 0.5;
    sfx.playGateBad();
  }

  // ── Firing ────────────────────────────────────────────────

  private updateFiring(dt: number): void {
    if (this.endTimer >= 0) return;
    const w = this.effectiveWeapon;
    const spec = WEAPON_SPECS[w];
    let interval = spec.interval / getFireRateMultiplier(this.meta);
    if (this.overdriveTimer > 0) interval /= 2.5;
    if (this.feverTimer > 0) interval /= FEVER_FIRE_MULT;
    this.fireTimer -= dt;
    if (this.fireTimer > 0) return;
    this.fireTimer += interval;
    if (this.fireTimer < -interval) this.fireTimer = 0;

    const sena = Math.max(1, this.sena);
    const streams = clamp(1 + Math.floor(Math.sqrt(sena) / 2), 1, spec.maxStreams);
    const dmg = spec.damage * getDamageMultiplier(this.meta) * (1 + sena / 40);
    const half = this.crowdHalfWidth * 0.75;
    for (let i = 0; i < streams; i++) {
      const lane = streams === 1 ? 0 : -half + (2 * half * i) / (streams - 1);
      const x = this.playerX + lane + rand(-0.01, 0.01);
      for (const sp of spec.spread) {
        if (this.projectiles.length >= MAX_PROJECTILES) break;
        this.projectiles.push({
          x,
          z: PLAYER_LINE_Z - 0.03,
          vx: sp * spec.speed * 0.3,
          vz: -spec.speed,
          damage: dmg,
          weapon: w,
          pierce: spec.pierce,
          hitIds: new Set<number>(),
          life: 1.2,
          spin: Math.random() * Math.PI * 2,
        });
      }
    }
    sfx.playShoot(w);
  }

  // ── Projectiles & collisions ──────────────────────────────

  private updateProjectiles(dt: number): void {
    const out: Projectile[] = [];
    for (const p of this.projectiles) {
      const oldZ = p.z;
      p.x += p.vx * dt;
      p.z += p.vz * dt;
      p.life -= dt;
      p.spin += dt * 18;
      let alive = p.life > 0 && p.z > -0.08 && Math.abs(p.x) < 1.15;

      // gates
      if (alive) {
        for (const g of this.gates) {
          if (g.consumed || p.hitIds.has(g.id)) continue;
          if (g.z > oldZ + 0.01 || g.z < p.z - 0.01) continue;
          // bug fix: gate panels end at |x| 0.96 — spread shots flying past the
          // outer frame (over the rails) no longer tick and get eaten by a gate
          if (Math.abs(p.x) > 0.98) continue;
          const side: GateSide = p.x < 0 ? "left" : "right";
          if (side !== g.side) continue;
          p.hitIds.add(g.id);
          this.hitGate(g);
          if (p.pierce > 0) p.pierce--;
          else {
            alive = false;
            break;
          }
        }
      }
      // barrels
      if (alive) {
        for (const b of this.barrels) {
          if (b.hp <= 0 || p.hitIds.has(b.id)) continue;
          const rz = 0.035;
          if (b.z - rz > oldZ || b.z + rz < p.z) continue;
          if (Math.abs(p.x - b.x) > b.radius + 0.02) continue;
          p.hitIds.add(b.id);
          this.hitBarrel(b, p);
          if (p.pierce > 0) p.pierce--;
          else {
            alive = false;
            break;
          }
        }
      }
      // enemies
      if (alive) {
        for (const e of this.enemies) {
          if (e.hp <= 0 || p.hitIds.has(e.id)) continue;
          const rz = e.isBoss ? 0.07 : 0.03 + e.radius * 0.15;
          if (e.z - rz > oldZ || e.z + rz < p.z) continue;
          if (Math.abs(p.x - e.x) > e.radius + 0.025) continue;
          p.hitIds.add(e.id);
          this.hitEnemy(e, p);
          if (p.pierce > 0) p.pierce--;
          else {
            alive = false;
            break;
          }
        }
      }
      if (alive) out.push(p);
    }
    this.projectiles = out;
    this.enemies = this.enemies.filter((e) => e.hp > 0);
    this.barrels = this.barrels.filter((b) => b.hp > 0 || b.flashTimer > 0);
  }

  private rollCrit(p: Projectile): number {
    if (Math.random() < 0.1) {
      if (this.critTextCooldown <= 0) {
        this.critTextCooldown = 0.35;
        this.addText(p.x, p.z, "CRIT!", "#ff5cf0", 0.8);
      }
      return p.damage * 2.2;
    }
    return p.damage;
  }

  private hitGate(g: Gate): void {
    g.flashTimer = 0.09;
    g.hitCounter++;
    if (g.hitCounter < g.hitsToUpgrade) return;
    g.hitCounter = 0;
    g.ticks++;
    g.pulse = 1;
    const wasBad = g.op === "sub" || g.op === "div";
    switch (g.op) {
      case "add":
        g.value = Math.min(99, g.value + 1);
        break;
      case "sub":
        g.value -= 1;
        if (g.value <= 0) {
          g.op = "add";
          g.value = 1;
        }
        break;
      case "mul":
        g.value = Math.min(4, g.value + 1);
        break;
      case "div":
        g.value -= 1;
        if (g.value <= 1) {
          g.op = "mul";
          g.value = 2;
          g.hitsToUpgrade = this.gateHitsFor("mul");
        }
        break;
    }
    const nowGood = g.op === "add" || g.op === "mul";
    const gx = g.side === "left" ? -0.49 : 0.49;
    if (wasBad && nowGood) {
      this.addText(gx, g.z, "FLIP!", "#4dff9a", 1.1);
      this.burst(gx, g.z, "#4dff9a", 18, 0.5, 0.3);
      this.ring(gx, g.z, "#4dff9a", 0.5);
      sfx.playGateGood();
      this.bumpCombo();
      this.trackMission("flipGates", 1);
    } else {
      sfx.playGateTick(g.ticks);
    }
  }

  private hitBarrel(b: Barrel, p: Projectile): void {
    b.hp -= this.rollCrit(p);
    b.flashTimer = 0.08;
    if (b.hp > 0) return;
    b.hp = 0;
    b.flashTimer = 0;
    this.burst(b.x, b.z, "#ffcc33", 26, 0.8, 0.1);
    this.debris(b.x, b.z, "#8a4b1c", 12);
    this.ring(b.x, b.z, "#ffe066", 0.6);
    this.screenShake = Math.max(this.screenShake, 0.25);
    sfx.playBarrelBreak();
    this.bumpCombo();
    this.trackMission("barrels", 1);
    // bug fix: a stale lower-tier weapon barrel smashed after a better one used to
    // DOWNGRADE the astra — it now pays out Sena instead
    if (b.rewardType === "weapon") {
      const w = b.weaponReward ?? "agneyastra";
      if (WEAPON_ORDER.indexOf(w) <= WEAPON_ORDER.indexOf(this.weapon)) {
        b.rewardType = "sena";
        b.amount = 6 + this.stage * 2;
      }
    }
    switch (b.rewardType) {
      case "weapon": {
        const w = b.weaponReward ?? "agneyastra";
        this.weapon = w;
        this.goldFlash = 0.8;
        this.addText(b.x, b.z, `${WEAPON_LABELS[w].icon} ${WEAPON_LABELS[w].name}!`, WEAPON_LABELS[w].color, 1.4);
        this.showBanner(WEAPON_LABELS[w].name, "ASTRA UNLOCKED!", WEAPON_LABELS[w].color, 1.2);
        sfx.playUpgrade();
        break;
      }
      case "sena": {
        const a = b.amount ?? 5;
        this.changeSena(a);
        this.addText(b.x, b.z, `+${a} SENA!`, "#4dff9a", 1.2);
        sfx.playGateGood();
        break;
      }
      case "coins": {
        const a = (b.amount ?? 10) * this.coinMult;
        this.runCoins += a;
        this.addText(b.x, b.z, `+${a} 🪙`, "#ffd34d", 1.2);
        sfx.playCoin();
        break;
      }
    }
  }

  private hitEnemy(e: Enemy, p: Projectile): void {
    e.hp -= this.rollCrit(p);
    e.flashTimer = 0.07;
    if (!e.isBoss) e.z -= 0.004; // tiny knockback
    if (e.isBoss && Math.random() < 0.3) this.burst(p.x, e.z, "#ffe066", 2, 0.3, 0.3);
    if (e.isBoss && e.hp > 0 && this.hitstopCooldown <= 0) {
      this.hitstopCooldown = HITSTOP_THROTTLE;
      this.hitstopTimer = HITSTOP_DURATION;
      hapticBossHit();
    }
    if (e.hp > 0) return;
    e.hp = 0;
    if (e.isBoss) this.killBoss(e);
    else {
      this.kills++;
      this.runCoins += (e.brute ? 3 : 1) * this.coinMult;
      this.bumpCombo();
      this.trackMission("kills", 1);
      this.burst(e.x, e.z, "#ff3b5c", e.brute ? 22 : 12, e.brute ? 0.7 : 0.45, 0.06);
      this.burst(e.x, e.z, "#ffd34d", 6, 0.35, 0.06);
      if (e.brute) {
        this.ring(e.x, e.z, "#ff7a1a", 0.4);
        this.screenShake = Math.max(this.screenShake, 0.2);
      }
      sfx.playEnemyPop();
    }
  }

  private killBoss(e: Enemy): void {
    this.boss = null;
    for (let i = 0; i < 4; i++) this.burst(e.x + rand(-0.15, 0.15), e.z, i % 2 ? "#ffe066" : "#ff4d6d", 30, 1.1, 0.2 + i * 0.1);
    this.ring(e.x, e.z, "#ffffff", 1.6);
    this.ring(e.x, e.z, "#ffd34d", 2.2);
    for (const m of this.enemies) {
      if (m !== e && m.hp > 0) {
        m.hp = 0;
        this.burst(m.x, m.z, "#ff3b5c", 10, 0.4, 0.05);
      }
    }
    this.screenShake = 1;
    this.goldFlash = 1;
    this.runCoins += 20 + this.stage * 5;
    this.addText(e.x, e.z, "VIJAYA!", "#ffe066", 2);
    this.showBanner(`${(e.bossName ?? "BOSS").toUpperCase()} SLAIN!`, "DHARMA PREVAILS", "#ffe066", 2.2);
    sfx.playBossDefeat();
    hapticVictory();
    this.hitstopTimer = 0;
    this.slowMoTimer = SLOWMO_DURATION;
    this.endTimer = 1.8;
    this.pendingPhase = "victory";
    this.trackMission("clearStage", this.stage);
  }

  // ── World objects ─────────────────────────────────────────

  private updateGates(dt: number): void {
    // group rows: gates spawned in pairs share z
    for (const g of this.gates) {
      g.z += this.worldSpeed * dt;
      g.flashTimer = Math.max(0, g.flashTimer - dt);
      g.pulse = Math.max(0, g.pulse - dt * 5);
    }
    for (const g of this.gates) {
      if (g.consumed || g.z < PLAYER_LINE_Z - 0.01) continue;
      const side: GateSide = this.playerX < 0 ? "left" : "right";
      // consume the whole row
      const row = this.gates.filter((o) => !o.consumed && Math.abs(o.z - g.z) < 0.02);
      for (const o of row) o.consumed = true;
      const chosen = row.find((o) => o.side === side) ?? g;
      chosen.chosen = true;
      this.applyGate(chosen);
    }
    this.gates = this.gates.filter((g) => g.z < 1.15);
  }

  private applyGate(g: Gate): void {
    const before = this.sena;
    let after = before;
    let text = "";
    switch (g.op) {
      case "add":
        after = before + g.value;
        text = `+${g.value}!`;
        break;
      case "sub":
        after = before - g.value;
        text = `-${g.value}`;
        break;
      case "mul":
        after = before * g.value;
        text = `×${g.value} SENA!`;
        break;
      case "div":
        after = Math.floor(before / g.value);
        text = `÷${g.value}`;
        break;
    }
    after = clamp(Math.round(after), 0, MAX_SENA);
    this.sena = after;
    const good = after >= before;
    const gx = g.side === "left" ? -0.49 : 0.49;
    if (good) {
      this.senaPop = 1;
      this.senaGain = 1;
      this.senaLoss = 0;
      this.goldFlash = Math.max(this.goldFlash, 0.45);
      this.screenShake = Math.max(this.screenShake, 0.14);
      const col = g.op === "mul" ? "#5ff2ff" : "#4dff9a";
      this.addText(this.playerX, PLAYER_LINE_Z - 0.05, text, col, g.op === "mul" ? 1.75 : 1.5);
      this.burst(gx, g.z, col, 30, 0.7, 0.3);
      this.burst(this.playerX, PLAYER_LINE_Z, col, 14, 0.5, 0.15);
      this.ring(this.playerX, PLAYER_LINE_Z, "#4dff9a", 0.7);
      this.ring(this.playerX, PLAYER_LINE_Z, "#ffffff", 0.42);
      sfx.playGateGood();
      hapticGoodGate();
    } else {
      this.senaPop = 1;
      this.senaLoss = 1;
      this.senaGain = 0;
      this.hitFlash = Math.max(this.hitFlash, 0.6);
      this.screenShake = Math.max(this.screenShake, 0.35);
      this.addText(this.playerX, PLAYER_LINE_Z - 0.05, text, "#ff4d6d", 1.4);
      this.burst(gx, g.z, "#ff4d6d", 24, 0.6, 0.3);
      this.ring(this.playerX, PLAYER_LINE_Z, "#ff2d55", 0.8);
      sfx.playGateBad();
      hapticBadGate();
    }
  }

  private updateBarrels(dt: number): void {
    for (const b of this.barrels) {
      b.z += this.worldSpeed * dt;
      b.flashTimer = Math.max(0, b.flashTimer - dt);
    }
    this.barrels = this.barrels.filter((b) => b.z < 1.12);
  }

  private updateEnemies(dt: number): void {
    const half = this.crowdHalfWidth;
    for (const e of this.enemies) {
      e.flashTimer = Math.max(0, e.flashTimer - dt);
      e.anim += dt * (e.isBoss ? 4 : 10);
      if (e.isBoss) {
        this.updateBoss(e, dt);
        continue;
      }
      e.z += e.speed * dt;
      if (e.z > 0.35) {
        const pull = (e.brute ? 0.25 : 0.45) * dt;
        e.x += clamp(this.playerX - e.x, -pull, pull);
      }
      if (e.z >= PLAYER_LINE_Z - 0.02 && e.hp > 0) {
        if (Math.abs(e.x - this.playerX) < half + e.radius) {
          e.hp = 0;
          if (this.invulnTimer > 0) {
            this.burst(e.x, e.z, "#7dffb0", 10, 0.4, 0.05);
            sfx.playEnemyPop();
          } else {
            this.changeSena(-e.contactCost);
            this.hitFlash = Math.max(this.hitFlash, 0.5);
            this.screenShake = Math.max(this.screenShake, e.brute ? 0.45 : 0.22);
            this.addText(e.x, e.z - 0.03, `-${e.contactCost}`, "#ff4d6d", 0.9);
            this.burst(e.x, e.z, "#ff3b5c", 10, 0.5, 0.05);
            this.burst(e.x, e.z, "#ffb36b", 6, 0.4, 0.05);
            sfx.playHurt();
          }
        } else if (e.z > 1.1) {
          e.hp = 0;
        }
      }
    }
    this.enemies = this.enemies.filter((e) => e.hp > 0);
  }

  private updateBoss(e: Enemy, dt: number): void {
    if (e.z < BOSS_STOP_Z) e.z += e.speed * dt;
    else e.z += 0.018 * dt; // relentless slow advance
    e.x = Math.sin(this.time * 0.7) * 0.32;

    this.bossMinionTimer -= dt;
    if (this.bossMinionTimer <= 0 && e.z > 0.15) {
      this.bossMinionTimer = Math.max(1.4, 2.6 - this.stage * 0.06);
      const n = 2 + Math.floor(this.stage * 0.5) + randInt(0, 2);
      for (let i = 0; i < n; i++) {
        // bug fix: a boss pressed close (z ≈ 0.9) used to spawn minions ON the player
        // line → unavoidable instant contact damage. Minions now emerge ≤ z 0.68.
        const mz = Math.min(e.z + 0.03 + rand(0, 0.04), 0.68 - rand(0, 0.06));
        const m = this.spawnEnemy(clamp(e.x + rand(-0.35, 0.35), -0.85, 0.85), mz, false);
        m.hp = Math.max(1, Math.round(m.hp * 0.7));
        m.maxHp = m.hp;
      }
      this.ring(e.x, e.z, "#ff4d6d", 0.5);
    }

    if (e.z >= 0.9) {
      if (this.invulnTimer <= 0) {
        this.changeSena(-e.contactCost);
        this.hitFlash = 1;
        this.addText(this.playerX, PLAYER_LINE_Z - 0.06, `-${e.contactCost}`, "#ff4d6d", 1.4);
        sfx.playHurt();
        // bug fix: brief grace after the boss slam so the minions it was carrying
        // can't chain-drain the squad in the same instant
        this.invulnTimer = Math.max(this.invulnTimer, 0.6);
      }
      e.z = 0.45;
      e.flashTimer = 0.12;
      this.screenShake = 1;
      this.ring(this.playerX, PLAYER_LINE_Z, "#ff4d6d", 1.2);
      // knockback shove: Asuras caught between the boss and the Sena are blown away
      for (const m of this.enemies) {
        if (!m.isBoss && m.hp > 0 && m.z > 0.75) {
          m.hp = 0;
          this.burst(m.x, m.z, "#ff7a8c", 6, 0.35, 0.05);
        }
      }
    }
  }

  // ── Combo Fever ───────────────────────────────────────────

  private get coinMult(): number {
    return this.feverTimer > 0 ? FEVER_COIN_MULT : 1;
  }

  private resetCombo(includeMax: boolean): void {
    this.combo = 0;
    this.comboTimer = 0;
    this.comboPop = 0;
    this.feverTimer = 0;
    this.feverCooldown = 0;
    if (includeMax) this.maxCombo = 0;
  }

  private bumpCombo(): void {
    if (this.phase !== "playing" || this.endTimer >= 0) return;
    this.combo++;
    this.comboTimer = COMBO_DECAY;
    this.comboPop = 1;
    if (this.combo > this.maxCombo) this.maxCombo = this.combo;
    this.trackMission("combo", this.combo);
    if (this.combo >= FEVER_THRESHOLD && this.feverTimer <= 0 && this.feverCooldown <= 0) this.startFever();
  }

  private startFever(): void {
    this.feverTimer = FEVER_DURATION;
    this.goldFlash = Math.max(this.goldFlash, 0.8);
    this.screenShake = Math.max(this.screenShake, 0.35);
    this.ring(this.playerX, PLAYER_LINE_Z, "#ff7a1a", 1.2);
    this.ring(this.playerX, PLAYER_LINE_Z, "#ffe066", 0.8);
    this.addText(this.playerX, PLAYER_LINE_Z - 0.06, `🔥 FEVER ×${this.combo}!`, "#ffb02e", 1.6);
    this.showBanner("🔥 COMBO FEVER 🔥", "FASTER FIRE • ×2 COINS", "#ffb02e", 1.4);
    sfx.playFeverStart();
    hapticFever();
    this.trackMission("fever", 1);
  }

  private updateCombo(dt: number): void {
    if (this.feverTimer > 0) {
      this.feverTimer = Math.max(0, this.feverTimer - dt);
      if (this.feverTimer <= 0) this.feverCooldown = FEVER_COOLDOWN;
    } else if (this.feverCooldown > 0) {
      this.feverCooldown = Math.max(0, this.feverCooldown - dt);
    }
    if (this.combo > 0) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) {
        this.combo = 0;
        this.comboTimer = 0;
      }
    }
  }

  // ── Time FX (hitstop / slow-mo) ───────────────────────────

  /** Advances real-time FX timers and returns the sim time scale for this frame. */
  private timeScale(realDt: number): number {
    this.hitstopCooldown = Math.max(0, this.hitstopCooldown - realDt);
    if (this.phase !== "playing") {
      this.hitstopTimer = 0;
      this.slowMoTimer = 0;
      return 1;
    }
    let scale = 1;
    if (this.slowMoTimer > 0) {
      this.slowMoTimer = Math.max(0, this.slowMoTimer - realDt);
      scale = SLOWMO_SCALE;
    }
    if (this.hitstopTimer > 0) {
      this.hitstopTimer = Math.max(0, this.hitstopTimer - realDt);
      scale = Math.min(scale, HITSTOP_SCALE);
    }
    return scale;
  }

  private resetTimeFx(): void {
    this.hitstopTimer = 0;
    this.slowMoTimer = 0;
    this.hitstopCooldown = 0;
  }

  // ── Helpers ───────────────────────────────────────────────

  private changeSena(delta: number): void {
    this.sena = clamp(Math.round(this.sena + delta), 0, MAX_SENA);
    if (delta > 0) {
      this.senaPop = 1;
      this.senaGain = 1;
      this.senaLoss = 0;
    } else if (delta < 0) {
      // smaller punch for chip damage so a swarm doesn't pin the badge at max scale
      this.senaPop = Math.max(this.senaPop, delta <= -4 ? 1 : 0.7);
      this.senaLoss = 1;
      this.senaGain = 0;
    }
  }

  // ── Quick Missions ────────────────────────────────────────

  private trackMission(kind: MissionKind, value: number): void {
    if (this.phase !== "playing") return;
    for (const m of this.meta.missions) {
      if (m.done || m.kind !== kind) continue;
      if (MISSION_CUMULATIVE[kind]) m.progress += value;
      else m.progress = Math.max(m.progress, value);
      if (m.progress >= m.target) this.completeMission(m);
    }
  }

  private completeMission(m: Mission): void {
    m.done = true;
    m.progress = m.target;
    this.meta.coins += m.reward;
    this.meta.missionsDone++;
    saveMeta(this.meta);
    this.completedMissions.push(m);
    const toast: MissionToast = {
      text: `${MISSION_ICONS[m.kind]} MISSION COMPLETE!`,
      sub: `${describeMission(m)} • +${m.reward} 🪙`,
      timer: MISSION_TOAST_DURATION,
      maxTimer: MISSION_TOAST_DURATION,
    };
    if (this.missionToast) this.toastQueue.push(toast);
    else this.missionToast = toast;
    this.goldFlash = Math.max(this.goldFlash, 0.5);
    this.ring(this.playerX, PLAYER_LINE_Z, "#ffe066", 1.0);
    sfx.playCoin();
    sfx.playUpgrade();
  }

  private triggerDefeat(): void {
    if (this.endTimer >= 0) return;
    this.burst(this.playerX, PLAYER_LINE_Z, "#ff4d6d", 30, 0.8, 0.1);
    this.ring(this.playerX, PLAYER_LINE_Z, "#ff4d6d", 1.0);
    this.screenShake = 0.9;
    this.hitFlash = 1;
    this.overdriveTimer = 0;
    this.feverTimer = 0;
    this.endTimer = 0.7;
    this.pendingPhase = "defeat";
  }

  private showBanner(text: string, sub: string, color: string, dur: number): void {
    this.banner = { text, sub, color, timer: dur, maxTimer: dur };
  }

  addText(x: number, z: number, text: string, color: string, size: number): void {
    if (this.floatingTexts.length >= MAX_TEXTS) this.floatingTexts.shift();
    this.floatingTexts.push({ x, z, y: 0.25, vy: 0.35, text, color, life: 1.1, maxLife: 1.1, size });
  }

  private spawnParticle(p: Particle): void {
    if (this.particles.length >= MAX_PARTICLES) return;
    this.particles.push(p);
  }

  private burst(x: number, z: number, color: string, count: number, power: number, y = 0.08): void {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = power * rand(0.3, 1);
      const kind: ParticleKind = Math.random() < 0.25 ? "glow" : "spark";
      const life = rand(0.35, 0.8);
      this.spawnParticle({
        x,
        z,
        y,
        vx: Math.cos(a) * sp,
        vz: Math.sin(a) * sp * 0.12,
        vy: rand(0.2, 1.1) * power,
        gravity: 2.2,
        life,
        maxLife: life,
        size: rand(0.012, 0.03) * (kind === "glow" ? 2 : 1),
        color,
        kind,
      });
    }
  }

  private debris(x: number, z: number, color: string, count: number): void {
    for (let i = 0; i < count; i++) {
      const life = rand(0.5, 0.9);
      this.spawnParticle({
        x,
        z,
        y: 0.1,
        vx: rand(-0.6, 0.6),
        vz: rand(-0.05, 0.05),
        vy: rand(0.4, 1.2),
        gravity: 3,
        life,
        maxLife: life,
        size: rand(0.015, 0.035),
        color,
        kind: "debris",
      });
    }
  }

  private ring(x: number, z: number, color: string, size: number): void {
    this.spawnParticle({ x, z, y: 0.01, vx: 0, vz: 0, vy: 0, gravity: 0, life: 0.55, maxLife: 0.55, size, color, kind: "ring" });
  }

  private updateParticles(dt: number): void {
    const out: Particle[] = [];
    for (const p of this.particles) {
      p.life -= dt;
      if (p.life <= 0) continue;
      p.x += p.vx * dt;
      p.z += p.vz * dt + (this.phase === "playing" ? this.worldSpeed * dt * 0.5 : 0);
      p.vy -= p.gravity * dt;
      p.y += p.vy * dt;
      if (p.y < 0 && p.kind !== "ring") {
        p.y = 0;
        p.vy *= -0.35;
        p.vx *= 0.7;
      }
      out.push(p);
    }
    this.particles = out;
  }

  private updateTexts(dt: number): void {
    const out: FloatingText[] = [];
    for (const t of this.floatingTexts) {
      t.life -= dt;
      if (t.life <= 0) continue;
      t.y += t.vy * dt;
      t.vy *= Math.exp(-dt * 2.5);
      out.push(t);
    }
    this.floatingTexts = out;
  }
}
