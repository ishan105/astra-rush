// ─────────────────────────────────────────────────────────────
// ASTRA RUSH — mobile-first HTML overlay UI
// ─────────────────────────────────────────────────────────────
import type { AstraRushEngine, BossStatus } from "./engine";
import { describeUpgrade, getUpgradeCost, getUpgradeLevel, MAX_UPGRADE_LVL } from "./storage";
import { allowExternalShop } from "./target";
import {
  BOSS_NAMES,
  describeMission,
  MISSION_ICONS,
  missionProgressText,
  SHOP_PRODUCTS,
  SKINS,
  WEAPON_LABELS,
  type MetaProgress,
  type Mission,
  type ProductId,
  type SkinId,
  type UpgradeKind,
} from "./types";

export type ShareButtonState = "idle" | "busy" | "shared" | "downloaded" | "error";
export type ShopStatusKind = "info" | "ok" | "warn" | "error";

export interface UIHandlers {
  onPlay(doubleSena: boolean): void;
  /** tap on a skin tile: select / buy with coins / watch ad (Hanuman) */
  onSkin(id: SkinId): void;
  onShare(victory: boolean): void;
  onUpgrade(kind: UpgradeKind): void;
  onNextStage(): void;
  onTripleCoins(): void;
  onRevive(): void;
  onRetry(): void;
  onMenu(): void;
  onToggleSound(): void;
  onOverdrive(): void;
  onOpenShop(): void;
  onCloseShop(): void;
  onBuy(id: ProductId): void;
  onRestore(): void;
}

const LABELS = {
  double: { ad: "🎬 AD: ×2 START SENA", pro: "👑 PRO: ×2 START SENA" },
  overdrive: { ad: "⚡ AD: CHAKRA STORM", pro: "⚡ CHAKRA STORM" },
  revive: { ad: "🎬 AD: SANJEEVANI REVIVE", pro: "👑 SANJEEVANI REVIVE" },
  triple: { ad: "🎬 AD: ×3 COINS", pro: "👑 ×3 COINS" },
} as const;

const CSS = `
.ar-root{position:absolute;pointer-events:none;overflow:hidden;font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:#fff7e6;z-index:5}
.ar-root button{font-family:inherit;cursor:pointer;border:0;pointer-events:auto;touch-action:manipulation}
.ar-hud{position:absolute;left:0;right:0;top:0;padding:calc(env(safe-area-inset-top,0px) + 10px) 10px 0;display:flex;flex-direction:column;align-items:center;gap:7px;transition:opacity .2s}
.ar-hud-row{display:flex;align-items:center;gap:7px;width:100%}
.ar-chip{background:rgba(14,6,30,.72);border:1.5px solid rgba(255,206,90,.55);border-radius:99px;padding:5px 10px;font-weight:900;font-size:13px;white-space:nowrap;box-shadow:0 3px 0 rgba(0,0,0,.35)}
.ar-stage b{color:#ffd34d}
.ar-progress{position:relative;flex:1;height:22px;border-radius:99px;background:rgba(14,6,30,.72);border:1.5px solid rgba(255,206,90,.55);overflow:hidden;box-shadow:0 3px 0 rgba(0,0,0,.35)}
.ar-progress-fill{position:absolute;left:0;top:0;bottom:0;width:0%;background:linear-gradient(90deg,#ff9a1a,#ffe066);border-radius:99px;transition:width .1s linear}
.ar-progress.boss .ar-progress-fill{background:linear-gradient(90deg,#8a0f2e,#ff2d55,#ff7a8c);box-shadow:0 0 12px #ff2d55}
.ar-progress-label{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;font-size:11px;font-weight:900;letter-spacing:.06em;text-shadow:0 1px 2px #000,0 0 4px #000}
.ar-coins b{color:#ffd34d}
.ar-sound{width:34px;height:34px;border-radius:50%!important;background:rgba(14,6,30,.72)!important;border:1.5px solid rgba(255,206,90,.55)!important;font-size:16px;color:#fff;box-shadow:0 3px 0 rgba(0,0,0,.35)}
.ar-weapon{font-size:12px;letter-spacing:.08em;transition:transform .15s}
.ar-weapon.od{background:linear-gradient(90deg,#ff9a1a,#ffe066);color:#3a1800;border-color:#fff;animation:arPulse .5s ease-in-out infinite alternate}
.ar-overdrive{position:absolute;right:10px;top:42%;padding:11px 13px;border-radius:16px;font-weight:900;font-size:13px;line-height:1.15;color:#3a1800;
  background:linear-gradient(180deg,#fff1a8,#ffcc33 55%,#e08a10);border:2px solid #fff!important;box-shadow:0 4px 0 #8a4a00,0 0 22px rgba(255,200,60,.75);
  animation:arWiggle 1.6s ease-in-out infinite;display:none;max-width:120px;text-align:center}
.ar-overdrive:active{transform:translateY(3px);box-shadow:0 1px 0 #8a4a00}
.ar-overlay{position:absolute;inset:0;display:none;flex-direction:column;align-items:center;justify-content:center;padding:20px 16px;text-align:center;gap:12px}
.ar-overlay.show{display:flex}
.ar-overlay.blocking{pointer-events:auto;background:radial-gradient(ellipse at center,rgba(30,8,50,.72),rgba(5,2,14,.92))}
.ar-menu{background:linear-gradient(180deg,rgba(8,3,24,.55) 0%,rgba(8,3,24,0) 35%,rgba(8,3,24,0) 55%,rgba(8,3,24,.75) 100%)}
.ar-title{font-size:min(15vw,62px);font-weight:1000;font-weight:900;letter-spacing:.03em;line-height:.95;
  background:linear-gradient(180deg,#fffbe0 0%,#ffe066 35%,#ffaa1a 70%,#c45a00 100%);-webkit-background-clip:text;background-clip:text;color:transparent;
  filter:drop-shadow(0 4px 0 #4a1a00) drop-shadow(0 0 18px rgba(255,180,40,.6));animation:arFloat 2.4s ease-in-out infinite}
.ar-sub{font-size:12px;font-weight:800;letter-spacing:.22em;color:#ffcf7a;text-shadow:0 2px 0 #000}
.ar-info{font-size:13px;font-weight:800;opacity:.92;text-shadow:0 2px 2px #000}
.ar-info b{color:#ffd34d}
.ar-spacer{flex:1;min-height:10px}
.ar-cards{display:flex;gap:8px;width:100%;max-width:420px;pointer-events:auto}
.ar-card{flex:1;border-radius:16px;padding:9px 4px 8px;background:linear-gradient(180deg,rgba(60,22,90,.92),rgba(22,8,40,.94));border:1.5px solid rgba(255,206,90,.6)!important;
  color:#fff7e6;display:flex;flex-direction:column;align-items:center;gap:2px;box-shadow:0 4px 0 rgba(0,0,0,.45)}
.ar-card:active{transform:translateY(3px);box-shadow:0 1px 0 rgba(0,0,0,.45)}
.ar-card .ic{font-size:24px;filter:drop-shadow(0 0 6px rgba(255,200,80,.6))}
.ar-card .nm{font-size:10px;font-weight:900;letter-spacing:.08em;opacity:.85}
.ar-card .lv{font-size:10px;font-weight:800;color:#ffcf7a}
.ar-card .val{font-size:15px;font-weight:900}
.ar-card .cost{margin-top:3px;font-size:12px;font-weight:900;padding:3px 9px;border-radius:99px;background:linear-gradient(180deg,#ffe066,#ff9a1a);color:#3a1800}
.ar-card.off{filter:saturate(.35) brightness(.75)}
.ar-card.off .cost{background:#5a4a5a;color:#ddd}
.ar-big{min-width:min(78vw,300px);padding:16px 26px;border-radius:20px;font-size:22px;font-weight:900;letter-spacing:.06em;color:#3a1800;
  background:linear-gradient(180deg,#fff6c2 0%,#ffd34d 40%,#ff9a1a 100%);border:2px solid #fff!important;
  box-shadow:0 6px 0 #8a4a00,0 0 30px rgba(255,190,50,.6);animation:arPulse .9s ease-in-out infinite alternate}
.ar-big:active{transform:translateY(4px);box-shadow:0 2px 0 #8a4a00}
.ar-ad{min-width:min(70vw,270px);padding:12px 20px;border-radius:16px;font-size:15px;font-weight:900;color:#fff;letter-spacing:.03em;
  background:linear-gradient(180deg,#2ef58a,#0fa860);border:2px solid #c9ffe2!important;box-shadow:0 5px 0 #075a32,0 0 20px rgba(46,245,138,.45)}
.ar-ad:active{transform:translateY(3px);box-shadow:0 2px 0 #075a32}
.ar-ad.purple{background:linear-gradient(180deg,#c77dff,#7b2cbf);border-color:#ecd4ff!important;box-shadow:0 5px 0 #3c0d66,0 0 20px rgba(199,125,255,.5)}
.ar-ad:disabled{opacity:.45;filter:grayscale(.6);animation:none}
.ar-link{background:none;color:#ffcf7a;font-weight:800;font-size:13px;text-decoration:underline;padding:6px 12px}
.ar-hint{font-size:11px;opacity:.75;font-weight:700}
.ar-h1{font-size:min(10vw,40px);font-weight:900;letter-spacing:.03em;text-shadow:0 4px 0 #3a0a00,0 0 20px rgba(255,190,60,.7)}
.ar-h1.gold{color:#ffe066}
.ar-h1.red{color:#ff5c7a;text-shadow:0 4px 0 #3a0010,0 0 20px rgba(255,40,80,.6)}
.ar-reward{font-size:30px;font-weight:900;color:#ffd34d;text-shadow:0 3px 0 #4a1a00}
.ar-skins-wrap{width:100%;max-width:420px;display:flex;flex-direction:column;gap:4px;pointer-events:auto}
.ar-skins-label{font-size:10px;font-weight:900;letter-spacing:.18em;color:#ffcf7a;text-align:left;padding-left:4px;text-shadow:0 1px 2px #000}
.ar-skins{display:flex;gap:6px}
.ar-skin{flex:1;min-width:0;border-radius:12px;padding:5px 2px;background:linear-gradient(180deg,rgba(40,14,64,.92),rgba(16,6,30,.94));border:1.5px solid var(--sk)!important;
  color:#fff7e6;display:flex;flex-direction:column;align-items:center;gap:1px;box-shadow:0 3px 0 rgba(0,0,0,.45)}
.ar-skin:active{transform:translateY(2px);box-shadow:0 1px 0 rgba(0,0,0,.45)}
.ar-skin .ic{font-size:18px;line-height:1.1}
.ar-skin .nm{font-size:9px;font-weight:900;letter-spacing:.04em;color:var(--sk);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:100%}
.ar-skin .st{margin-top:2px;font-size:9px;font-weight:900;padding:2px 6px;border-radius:99px;background:rgba(255,255,255,.14);white-space:nowrap}
.ar-skin.on{box-shadow:0 3px 0 rgba(0,0,0,.45),0 0 14px var(--sk),inset 0 0 12px var(--sk)}
.ar-skin.on .st{background:var(--sk);color:#1a0a00}
.ar-skin.buy .st{background:linear-gradient(180deg,#ffe066,#ff9a1a);color:#3a1800}
.ar-skin.ad .st{background:linear-gradient(180deg,#2ef58a,#0fa860);color:#fff}
.ar-skin.poor{filter:saturate(.45) brightness(.75)}
.ar-skin:disabled{opacity:.5}
.ar-share{min-width:min(70vw,270px);padding:11px 20px;border-radius:16px;font-size:14px;font-weight:900;color:#fff;letter-spacing:.04em;
  background:linear-gradient(90deg,#feda75,#fa7e1e 25%,#d62976 55%,#962fbf 80%,#4f5bd5);border:2px solid #ffe3f3!important;box-shadow:0 5px 0 #4a0a3a,0 0 18px rgba(214,41,118,.5)}
.ar-share:active{transform:translateY(3px);box-shadow:0 2px 0 #4a0a3a}
.ar-share:disabled{opacity:.6}
.ar-share.r-share-hot{font-size:15px;padding:13px 22px;border-color:#fff3b0!important;animation:arShareHot 1.1s ease-in-out infinite alternate}
.ar-share.r-share-hot:disabled{animation:none}
.ar-hook{display:none;max-width:min(86vw,340px);padding:8px 14px;border-radius:14px;font-size:15px;font-weight:900;line-height:1.25;color:#fff1c2;
  background:linear-gradient(90deg,rgba(255,77,109,.28),rgba(255,154,26,.28));border:1.5px solid rgba(255,170,60,.75);
  text-shadow:0 2px 0 #3a0010;box-shadow:0 0 18px rgba(255,90,60,.35);animation:arPulse .6s ease-in-out infinite alternate}
.ar-hook b{color:#ffd34d}
.ar-burst{font-size:64px;animation:arSpin 4s linear infinite;filter:drop-shadow(0 0 20px rgba(255,210,80,.9))}
.ar-pro{display:none;font-size:11px;letter-spacing:.08em;color:#3a1800;background:linear-gradient(180deg,#fff1a8,#ffcc33 55%,#e08a10);border-color:#fff;
  box-shadow:0 3px 0 #8a4a00,0 0 12px rgba(255,200,60,.7)}
.ar-shop-btn{position:absolute;top:calc(env(safe-area-inset-top,0px) + 12px);right:12px;padding:9px 14px;border-radius:14px;font-size:14px;font-weight:900;letter-spacing:.06em;
  color:#3a1800;background:linear-gradient(180deg,#fff6c2 0%,#ffd34d 45%,#e08a10 100%);border:2px solid #fff!important;
  box-shadow:0 4px 0 #8a4a00,0 0 18px rgba(255,200,60,.75);overflow:hidden}
.ar-shop-btn::after{content:"";position:absolute;top:0;bottom:0;left:-60%;width:40%;transform:skewX(-20deg);
  background:linear-gradient(90deg,transparent,rgba(255,255,255,.85),transparent);animation:arGleam 2.6s ease-in-out infinite}
.ar-shop-btn:active{transform:translateY(3px);box-shadow:0 1px 0 #8a4a00}
.ar-menu-pro{position:absolute;top:calc(env(safe-area-inset-top,0px) + 14px);left:12px;display:none}
.ar-shop{position:absolute;inset:0;display:none;align-items:center;justify-content:center;padding:14px;pointer-events:auto;z-index:20;
  background:rgba(5,2,14,.86);animation:arFade .16s ease-out}
.ar-shop.show{display:flex}
.ar-shop-panel{position:relative;width:100%;max-width:420px;max-height:100%;display:flex;flex-direction:column;border-radius:22px;
  background:linear-gradient(170deg,#3a1d06 0%,#1f0c2e 38%,#12061f 100%);border:2px solid #ffcc33;box-shadow:0 0 34px rgba(255,190,50,.35),inset 0 0 24px rgba(255,200,90,.1)}
.ar-shop-head{display:flex;align-items:center;justify-content:center;padding:14px 44px 8px;position:relative}
.ar-shop-title{font-size:22px;font-weight:900;letter-spacing:.08em;background:linear-gradient(180deg,#fffbe0,#ffe066 45%,#ff9a1a);
  -webkit-background-clip:text;background-clip:text;color:transparent;filter:drop-shadow(0 2px 0 #4a1a00)}
.ar-shop-close{position:absolute;right:10px;top:10px;width:32px;height:32px;border-radius:50%;font-size:16px;font-weight:900;color:#ffe066;
  background:rgba(255,255,255,.08);border:1.5px solid rgba(255,206,90,.6)!important}
.ar-shop-sub{font-size:11px;font-weight:800;letter-spacing:.14em;color:#ffcf7a;text-align:center;padding:0 12px 8px}
.ar-shop-list{flex:1;min-height:0;overflow-y:auto;-webkit-overflow-scrolling:touch;overscroll-behavior:contain;padding:6px 12px;display:flex;flex-direction:column;gap:10px}
.ar-iap{position:relative;display:flex;align-items:center;gap:10px;padding:12px 10px;border-radius:16px;text-align:left;overflow:hidden;
  background:linear-gradient(180deg,rgba(70,30,100,.85),rgba(28,10,46,.92));border:1.5px solid rgba(255,206,90,.55)}
.ar-iap.best{border-color:#ffe066;box-shadow:0 0 16px rgba(255,210,80,.45)}
.ar-iap .ic{flex:0 0 auto;width:48px;height:48px;border-radius:12px;display:flex;align-items:center;justify-content:center;font-size:28px;
  background:radial-gradient(circle,rgba(255,210,90,.28),rgba(255,210,90,0) 70%)}
.ar-iap .tx{flex:1;min-width:0}
.ar-iap .nm{font-size:14px;font-weight:900;letter-spacing:.04em;color:#ffe066}
.ar-iap .ds{font-size:11px;font-weight:700;opacity:.85;line-height:1.3;margin-top:2px}
.ar-iap .buy{flex:0 0 auto;min-width:74px;padding:9px 10px;border-radius:12px;font-size:14px;font-weight:900;color:#fff;
  background:linear-gradient(180deg,#2ef58a,#0fa860);border:2px solid #c9ffe2!important;box-shadow:0 4px 0 #075a32}
.ar-iap .buy:active{transform:translateY(3px);box-shadow:0 1px 0 #075a32}
.ar-iap .buy:disabled{opacity:.55}
.ar-iap.owned .buy{background:rgba(255,255,255,.1);color:#4dff9a;border-color:#4dff9a!important;box-shadow:none;opacity:1}
.ar-iap .rib{position:absolute;top:9px;right:-30px;transform:rotate(35deg);width:110px;text-align:center;font-size:8.5px;font-weight:900;letter-spacing:.08em;
  color:#3a1800;background:linear-gradient(90deg,#ffe066,#ff9a1a);padding:2px 0;box-shadow:0 2px 4px rgba(0,0,0,.4)}
.ar-shop-foot{padding:8px 12px 14px;display:flex;flex-direction:column;align-items:center;gap:6px}
.ar-shop-status{min-height:16px;font-size:12px;font-weight:800;text-align:center;color:#ffcf7a}
.ar-shop-status.ok{color:#4dff9a}.ar-shop-status.warn{color:#ffd34d}.ar-shop-status.error{color:#ff7a8c}
.ar-restore{padding:8px 16px;border-radius:99px;font-size:13px;font-weight:900;color:#ffe066;background:rgba(255,255,255,.06);border:1.5px solid rgba(255,206,90,.6)!important}
.ar-restore:disabled{opacity:.5}
.ar-shop-legal{font-size:9.5px;opacity:.55;text-align:center}
.ar-missions{width:100%;max-width:360px;display:flex;flex-direction:column;gap:4px;pointer-events:none}
.ar-missions-label{font-size:10px;font-weight:900;letter-spacing:.18em;color:#ffcf7a;text-align:left;padding-left:4px;text-shadow:0 1px 2px #000}
.ar-mis{position:relative;display:flex;align-items:center;gap:7px;padding:4px 10px 4px 6px;border-radius:99px;overflow:hidden;text-align:left;
  background:rgba(14,6,30,.8);border:1.5px solid rgba(255,206,90,.45);box-shadow:0 2px 0 rgba(0,0,0,.35);font-size:11px;font-weight:800}
.ar-mis .fill{position:absolute;left:0;top:0;bottom:0;background:linear-gradient(90deg,rgba(255,154,26,.32),rgba(255,224,102,.32));pointer-events:none}
.ar-mis .ic{position:relative;flex:0 0 auto;width:20px;text-align:center;font-size:13px}
.ar-mis .ds{position:relative;flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;text-shadow:0 1px 2px #000}
.ar-mis .pr{position:relative;flex:0 0 auto;color:#ffe7b8;font-weight:900}
.ar-mis .rw{position:relative;flex:0 0 auto;font-size:10px;font-weight:900;padding:1px 7px;border-radius:99px;background:linear-gradient(180deg,#ffe066,#ff9a1a);color:#3a1800}
.ar-mis.done{border-color:#4dff9a;box-shadow:0 2px 0 rgba(0,0,0,.35),0 0 12px rgba(77,255,154,.45)}
.ar-mis.done .fill{background:linear-gradient(90deg,rgba(46,245,138,.35),rgba(77,255,154,.2))}
.ar-mis.done .pr{color:#4dff9a}
.ar-mis.done .rw{background:linear-gradient(180deg,#2ef58a,#0fa860);color:#fff}
.ar-mis.fresh{animation:arMisPop .5s cubic-bezier(.34,1.56,.64,1) both}
@keyframes arMisPop{from{transform:scale(.6);opacity:0}to{transform:scale(1);opacity:1}}
@keyframes arGleam{0%,55%{left:-60%}100%{left:130%}}
@keyframes arPulse{from{transform:scale(1)}to{transform:scale(1.05)}}
@keyframes arShareHot{from{transform:scale(1);box-shadow:0 5px 0 #4a0a3a,0 0 14px rgba(255,200,60,.55)}to{transform:scale(1.04);box-shadow:0 5px 0 #4a0a3a,0 0 26px rgba(255,40,80,.85),0 0 8px rgba(255,214,90,.9)}}
@keyframes arWiggle{0%,100%{transform:rotate(0) scale(1)}10%{transform:rotate(-6deg) scale(1.06)}20%{transform:rotate(6deg) scale(1.06)}30%{transform:rotate(0) scale(1)}}
@keyframes arFade{from{opacity:0}to{opacity:1}}
@keyframes arFloat{0%,100%{transform:translateY(0)}50%{transform:translateY(-6px)}}
@keyframes arSpin{from{transform:rotate(0)}to{transform:rotate(360deg)}}
`;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = "", text = ""): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  return e;
}

interface SkinRefs {
  btn: HTMLButtonElement;
  st: HTMLElement;
}

const SHARE_LABEL = "📸 SHARE REEL CARD";

interface CardRefs {
  btn: HTMLButtonElement;
  lv: HTMLElement;
  val: HTMLElement;
  cost: HTMLElement;
}

interface IapRefs {
  card: HTMLDivElement;
  buy: HTMLButtonElement;
  consumable: boolean;
}

const UPGRADES: readonly { kind: UpgradeKind; icon: string; name: string }[] = [
  { kind: "startSena", icon: "⚔", name: "START SENA" },
  { kind: "fireRate", icon: "🏹", name: "FIRE RATE" },
  { kind: "damage", icon: "🔱", name: "ASTRA POWER" },
];

export class GameUI {
  private readonly host: HTMLElement;
  private readonly canvas: HTMLCanvasElement;
  private readonly root: HTMLDivElement;
  private readonly hud: HTMLDivElement;
  private readonly stageEl: HTMLElement;
  private readonly progress: HTMLDivElement;
  private readonly progressFill: HTMLDivElement;
  private readonly progressLabel: HTMLSpanElement;
  private readonly coinsEl: HTMLElement;
  private readonly soundBtn: HTMLButtonElement;
  private readonly weaponEl: HTMLDivElement;
  private readonly overdriveBtn: HTMLButtonElement;

  private readonly menu: HTMLDivElement;
  private readonly menuInfo: HTMLDivElement;
  private readonly menuCoins: HTMLDivElement;
  private readonly menuMissions: HTMLDivElement;
  private readonly victoryMissions: HTMLDivElement;
  private readonly defeatMissions: HTMLDivElement;
  private readonly cards = new Map<UpgradeKind, CardRefs>();
  private readonly doubleBtn: HTMLButtonElement;
  private readonly skinBtns = new Map<SkinId, SkinRefs>();
  private readonly shareBtns: HTMLButtonElement[] = [];
  private shareResetTimer = 0;

  private readonly victory: HTMLDivElement;
  private readonly victoryTitle: HTMLDivElement;
  private readonly victorySub: HTMLDivElement;
  private readonly victoryReward: HTMLDivElement;
  private readonly tripleBtn: HTMLButtonElement;

  private readonly defeat: HTMLDivElement;
  private readonly defeatSub: HTMLDivElement;
  private readonly defeatHook: HTMLDivElement;
  private readonly reviveBtn: HTMLButtonElement;
  private readonly defeatRetry: HTMLButtonElement;
  private readonly defeatShare: HTMLButtonElement;

  private readonly proChip: HTMLDivElement;
  private readonly menuPro: HTMLDivElement;
  private readonly shopBtn: HTMLButtonElement;
  private readonly shop: HTMLDivElement;
  private readonly shopStatus: HTMLDivElement;
  private readonly restoreBtn: HTMLButtonElement;
  private readonly iapRefs = new Map<ProductId, IapRefs>();
  private pro = false;
  private tripleClaimed = false;
  private shopBusy = false;

  private last: Record<string, string> = {};

  constructor(host: HTMLElement, canvas: HTMLCanvasElement, h: UIHandlers) {
    this.host = host;
    this.canvas = canvas;
    if (!document.getElementById("ar-ui-style")) {
      const st = el("style");
      st.id = "ar-ui-style";
      st.textContent = CSS;
      document.head.appendChild(st);
    }
    if (getComputedStyle(host).position === "static") host.style.position = "relative";

    this.root = el("div", "ar-root");

    // ── HUD
    this.hud = el("div", "ar-hud");
    const row = el("div", "ar-hud-row");
    this.stageEl = el("div", "ar-chip ar-stage");
    this.progress = el("div", "ar-progress");
    this.progressFill = el("div", "ar-progress-fill");
    this.progressLabel = el("span", "ar-progress-label");
    this.progress.append(this.progressFill, this.progressLabel);
    this.coinsEl = el("div", "ar-chip ar-coins");
    this.soundBtn = el("button", "ar-sound");
    this.soundBtn.addEventListener("click", () => h.onToggleSound());
    this.proChip = el("div", "ar-chip ar-pro", "👑 PRO");
    row.append(this.stageEl, this.proChip, this.progress, this.coinsEl, this.soundBtn);
    this.weaponEl = el("div", "ar-chip ar-weapon");
    this.hud.append(row, this.weaponEl);

    this.overdriveBtn = el("button", "ar-overdrive", LABELS.overdrive.ad);
    this.overdriveBtn.addEventListener("pointerdown", (e) => e.stopPropagation());
    this.overdriveBtn.addEventListener("click", () => h.onOverdrive());

    // ── Menu
    this.menu = el("div", "ar-overlay ar-menu");
    const title = el("div", "ar-title", "ASTRA RUSH");
    const sub = el("div", "ar-sub", "DHARMA SENA • RAM SETU");
    this.menuInfo = el("div", "ar-info");
    this.menuMissions = el("div", "ar-missions");
    this.victoryMissions = el("div", "ar-missions");
    this.defeatMissions = el("div", "ar-missions");
    const spacer = el("div", "ar-spacer");
    this.menuCoins = el("div", "ar-chip ar-coins");
    const cardsWrap = el("div", "ar-cards");
    for (const up of UPGRADES) {
      const btn = el("button", "ar-card");
      const ic = el("div", "ic", up.icon);
      const nm = el("div", "nm", up.name);
      const lv = el("div", "lv");
      const val = el("div", "val");
      const cost = el("div", "cost");
      btn.append(ic, nm, lv, val, cost);
      btn.addEventListener("pointerdown", (e) => e.stopPropagation());
      btn.addEventListener("click", () => h.onUpgrade(up.kind));
      cardsWrap.appendChild(btn);
      this.cards.set(up.kind, { btn, lv, val, cost });
    }
    const skinsWrap = el("div", "ar-skins-wrap");
    const skinsLabel = el("div", "ar-skins-label", "🎭 SKINS");
    const skinsRow = el("div", "ar-skins");
    for (const sk of SKINS) {
      const btn = el("button", "ar-skin");
      btn.style.setProperty("--sk", sk.primaryColor);
      const ic = el("div", "ic", sk.icon);
      const nm = el("div", "nm", sk.name);
      const st = el("div", "st");
      btn.append(ic, nm, st);
      btn.addEventListener("pointerdown", (e) => e.stopPropagation());
      btn.addEventListener("click", () => h.onSkin(sk.id));
      skinsRow.appendChild(btn);
      this.skinBtns.set(sk.id, { btn, st });
    }
    skinsWrap.append(skinsLabel, skinsRow);

    const play = el("button", "ar-big", "SWIPE TO PLAY");
    play.addEventListener("pointerdown", (e) => e.stopPropagation());
    play.addEventListener("click", () => h.onPlay(false));
    this.doubleBtn = el("button", "ar-ad", LABELS.double.ad);
    this.doubleBtn.addEventListener("pointerdown", (e) => e.stopPropagation());
    this.doubleBtn.addEventListener("click", () => h.onPlay(true));
    const hint = el("div", "ar-hint", "Drag / ← → to steer • Shoot gates to power them up");
    this.shopBtn = el("button", "ar-shop-btn", "🛒 SHOP");
    this.shopBtn.addEventListener("pointerdown", (e) => e.stopPropagation());
    this.shopBtn.addEventListener("click", () => h.onOpenShop());
    // Portal builds (CrazyGames / Poki) forbid external IAP: hidden from the very first frame.
    if (!allowExternalShop()) this.shopBtn.style.display = "none";
    this.menuPro = el("div", "ar-chip ar-pro ar-menu-pro", "👑 PRO");
    this.menu.append(
      this.shopBtn,
      this.menuPro,
      title,
      sub,
      this.menuInfo,
      this.menuMissions,
      spacer,
      this.menuCoins,
      skinsWrap,
      cardsWrap,
      play,
      this.doubleBtn,
      hint,
    );

    // ── Shop modal
    this.shop = el("div", "ar-shop");
    const panel = el("div", "ar-shop-panel");
    const head = el("div", "ar-shop-head");
    const shopTitle = el("div", "ar-shop-title", "🛕 DIVINE SHOP");
    const close = el("button", "ar-shop-close", "✕");
    close.setAttribute("aria-label", "Close shop");
    close.addEventListener("click", () => h.onCloseShop());
    head.append(shopTitle, close);
    const shopSub = el("div", "ar-shop-sub", "BLESSINGS FOR THE DHARMA SENA");
    const list = el("div", "ar-shop-list");
    for (const p of SHOP_PRODUCTS) {
      const card = el("div", p.badge ? "ar-iap best" : "ar-iap");
      const ic = el("div", "ic", p.icon);
      const tx = el("div", "tx");
      tx.append(el("div", "nm", p.title), el("div", "ds", p.description));
      const buy = el("button", "buy", p.fallbackPrice);
      buy.addEventListener("click", () => h.onBuy(p.id));
      card.append(ic, tx, buy);
      if (p.badge) card.appendChild(el("div", "rib", p.badge));
      list.appendChild(card);
      this.iapRefs.set(p.id, { card, buy, consumable: p.consumable });
    }
    const foot = el("div", "ar-shop-foot");
    this.shopStatus = el("div", "ar-shop-status");
    this.restoreBtn = el("button", "ar-restore", "🔄 Restore Purchases");
    this.restoreBtn.addEventListener("click", () => h.onRestore());
    const legal = el("div", "ar-shop-legal", "Payments processed securely by Google Play.");
    foot.append(this.shopStatus, this.restoreBtn, legal);
    panel.append(head, shopSub, list, foot);
    this.shop.appendChild(panel);
    this.shop.addEventListener("pointerdown", (e) => e.stopPropagation());
    this.shop.addEventListener("click", (e) => {
      if (e.target === this.shop) h.onCloseShop();
    });

    const makeShare = (victory: boolean): HTMLButtonElement => {
      const b = el("button", "ar-share", SHARE_LABEL);
      b.addEventListener("pointerdown", (e) => e.stopPropagation());
      b.addEventListener("click", () => h.onShare(victory));
      this.shareBtns.push(b);
      return b;
    };

    // ── Victory
    this.victory = el("div", "ar-overlay blocking");
    const vb = el("div", "ar-burst", "☸");
    this.victoryTitle = el("div", "ar-h1 gold");
    this.victorySub = el("div", "ar-info");
    const vLabel = el("div", "ar-sub", "GOLD EARNED");
    this.victoryReward = el("div", "ar-reward");
    const next = el("button", "ar-big", "NEXT STAGE ▶");
    next.addEventListener("click", () => h.onNextStage());
    this.tripleBtn = el("button", "ar-ad", LABELS.triple.ad);
    this.tripleBtn.addEventListener("click", () => h.onTripleCoins());
    this.victory.append(
      vb,
      this.victoryTitle,
      this.victorySub,
      vLabel,
      this.victoryReward,
      this.victoryMissions,
      this.tripleBtn,
      next,
      makeShare(true),
    );

    // ── Defeat
    this.defeat = el("div", "ar-overlay blocking");
    const dTitle = el("div", "ar-h1 red", "SENA FALLEN");
    this.defeatSub = el("div", "ar-info");
    this.defeatHook = el("div", "ar-hook");
    this.reviveBtn = el("button", "ar-ad purple", LABELS.revive.ad);
    this.reviveBtn.addEventListener("click", () => h.onRevive());
    this.defeatRetry = el("button", "ar-big", "↻ RETRY");
    this.defeatRetry.addEventListener("click", () => h.onRetry());
    this.defeatShare = makeShare(false);
    const toMenu = el("button", "ar-link", "Upgrades & Menu");
    toMenu.addEventListener("click", () => h.onMenu());
    this.defeat.append(
      dTitle,
      this.defeatSub,
      this.defeatHook,
      this.defeatMissions,
      this.reviveBtn,
      this.defeatRetry,
      this.defeatShare,
      toMenu,
    );

    this.root.append(this.hud, this.overdriveBtn, this.menu, this.victory, this.defeat, this.shop);
    host.appendChild(this.root);

    const relayout = (): void => this.layout();
    window.addEventListener("resize", relayout);
    if (typeof ResizeObserver !== "undefined") new ResizeObserver(relayout).observe(canvas);
    this.layout();
  }

  /** Keep the overlay pinned exactly over the canvas. */
  layout(): void {
    const r = this.canvas.getBoundingClientRect();
    const hr = this.host.getBoundingClientRect();
    const s = this.root.style;
    s.left = `${r.left - hr.left}px`;
    s.top = `${r.top - hr.top}px`;
    s.width = `${r.width}px`;
    s.height = `${r.height}px`;
    s.borderRadius = getComputedStyle(this.canvas).borderRadius;
  }

  private set(key: string, value: string, apply: () => void): void {
    if (this.last[key] === value) return;
    this.last[key] = value;
    apply();
  }

  setMuted(muted: boolean): void {
    this.soundBtn.textContent = muted ? "🔇" : "🔊";
  }

  private hideAll(): void {
    this.menu.classList.remove("show");
    this.victory.classList.remove("show");
    this.defeat.classList.remove("show");
  }

  hideOverlays(): void {
    this.hideAll();
  }

  showMenu(meta: MetaProgress): void {
    this.hideAll();
    this.menu.classList.add("show");
    this.doubleBtn.disabled = false;
    this.refreshMenu(meta);
  }

  refreshMenu(meta: MetaProgress): void {
    const boss = BOSS_NAMES[(meta.stage - 1) % BOSS_NAMES.length] ?? "Asura";
    this.menuInfo.innerHTML = `STAGE <b>${meta.stage}</b> • BOSS: <b>${boss.toUpperCase()}</b>${
      meta.bestSena > 0 ? ` • BEST ⚔ <b>${meta.bestSena}</b>` : ""
    }`;
    this.menuCoins.innerHTML = `🪙 <b>${Math.floor(meta.coins)}</b>`;
    for (const up of UPGRADES) {
      const refs = this.cards.get(up.kind);
      if (!refs) continue;
      const lvl = getUpgradeLevel(meta, up.kind);
      const maxed = lvl >= MAX_UPGRADE_LVL;
      const cost = getUpgradeCost(up.kind, lvl);
      refs.lv.textContent = `LV ${lvl + 1}`;
      refs.val.textContent = describeUpgrade(meta, up.kind);
      refs.cost.textContent = maxed ? "MAX" : `🪙 ${cost}`;
      refs.btn.classList.toggle("off", maxed || meta.coins < cost);
    }
    this.refreshSkins(meta);
    this.renderMissions(this.menuMissions, meta.missions, [], "🎯 QUICK MISSIONS");
  }

  // ── Quick Missions ────────────────────────────────────────

  /** Victory / Defeat recap: missions completed this run glow green and show their payout. */
  showRunMissions(meta: MetaProgress, completedThisRun: readonly Mission[]): void {
    const earned = completedThisRun.reduce((a, m) => a + m.reward, 0);
    const label = earned > 0 ? `🎯 MISSIONS • +${earned} 🪙 EARNED` : "🎯 QUICK MISSIONS";
    this.renderMissions(this.victoryMissions, meta.missions, completedThisRun, label);
    this.renderMissions(this.defeatMissions, meta.missions, completedThisRun, label);
  }

  private renderMissions(host: HTMLDivElement, missions: readonly Mission[], fresh: readonly Mission[], label: string): void {
    const rows: HTMLElement[] = [el("div", "ar-missions-label", label)];
    for (const m of missions) {
      const row = el("div", "ar-mis");
      if (m.done) row.classList.add("done");
      if (fresh.some((f) => f.id === m.id)) row.classList.add("fresh");
      const fill = el("div", "fill");
      const ratio = m.done ? 1 : m.kind === "clearStage" ? 0 : Math.min(1, m.progress / Math.max(1, m.target));
      fill.style.width = `${Math.round(ratio * 100)}%`;
      const ds = el("div", "ds", describeMission(m));
      const pr = el("div", "pr", m.done ? "✓ DONE" : missionProgressText(m));
      const rw = el("div", "rw", m.done ? `+${m.reward} 🪙` : `🪙 ${m.reward}`);
      row.append(fill, el("div", "ic", MISSION_ICONS[m.kind]), ds, pr, rw);
      if (m.done) row.title = "New mission on your next run!";
      rows.push(row);
    }
    if (missions.some((m) => m.done)) rows.push(el("div", "ar-hint", "✨ Completed missions refresh on your next run"));
    host.replaceChildren(...rows);
    host.style.display = missions.length > 0 ? "flex" : "none";
  }

  private refreshSkins(meta: MetaProgress): void {
    for (const sk of SKINS) {
      const refs = this.skinBtns.get(sk.id);
      if (!refs) continue;
      const unlocked = meta.unlockedSkins.includes(sk.id);
      const active = meta.selectedSkin === sk.id;
      const affordable = meta.coins >= sk.unlockCoins;
      const viaAd = !unlocked && sk.adUnlockable && !affordable;
      const b = refs.btn;
      b.classList.toggle("on", active);
      b.classList.toggle("ad", viaAd);
      b.classList.toggle("buy", !unlocked && !viaAd);
      b.classList.toggle("poor", !unlocked && !viaAd && !affordable);
      if (active) refs.st.textContent = "✓ ON";
      else if (unlocked) refs.st.textContent = "SELECT";
      else if (viaAd) refs.st.textContent = this.pro ? "👑 FREE" : "🎬 AD";
      else refs.st.textContent = `🪙 ${sk.unlockCoins}`;
    }
  }

  /** Visual feedback on the Victory/Defeat share buttons. */
  setShareState(state: ShareButtonState): void {
    window.clearTimeout(this.shareResetTimer);
    const label =
      state === "busy"
        ? "⏳ CREATING CARD…"
        : state === "shared"
          ? "✓ SHARED!"
          : state === "downloaded"
            ? "✓ CARD SAVED!"
            : state === "error"
              ? "⚠ SHARE FAILED"
              : SHARE_LABEL;
    for (const b of this.shareBtns) {
      b.textContent = label;
      b.disabled = state === "busy";
    }
    if (state !== "idle" && state !== "busy") {
      this.shareResetTimer = window.setTimeout(() => this.setShareState("idle"), 2200);
    }
  }

  showVictory(stage: number, bossName: string, coins: number): void {
    this.hideAll();
    this.victoryTitle.textContent = `STAGE ${stage} CLEARED!`;
    this.victorySub.innerHTML = `<b>${bossName.toUpperCase()}</b> has fallen. Dharma prevails!`;
    this.victoryReward.textContent = `🪙 ${coins}`;
    this.tripleBtn.disabled = false;
    this.tripleClaimed = false;
    this.tripleBtn.textContent = this.pro ? LABELS.triple.pro : LABELS.triple.ad;
    this.setShareState("idle");
    this.victory.classList.add("show");
  }

  setVictoryCoins(coins: number, tripled: boolean): void {
    this.victoryReward.textContent = `🪙 ${coins}`;
    if (tripled) {
      this.tripleClaimed = true;
      this.tripleBtn.disabled = true;
      this.tripleBtn.textContent = "✓ ×3 CLAIMED";
    }
  }

  // ── PRO / Remove Ads ──────────────────────────────────────

  /** Swaps ad-button labels to instant PRO rewards and shows the 👑 PRO badges. */
  setPro(pro: boolean): void {
    this.pro = pro;
    const pick = (l: { ad: string; pro: string }): string => (pro ? l.pro : l.ad);
    this.doubleBtn.textContent = pick(LABELS.double);
    this.overdriveBtn.textContent = pick(LABELS.overdrive);
    this.reviveBtn.textContent = pick(LABELS.revive);
    if (!this.tripleClaimed) this.tripleBtn.textContent = pick(LABELS.triple);
    this.proChip.style.display = pro ? "block" : "none";
    this.menuPro.style.display = pro ? "block" : "none";
  }

  // ── Shop ──────────────────────────────────────────────────

  /** Hide the 🛒 SHOP entry point where external IAP is not allowed (CrazyGames). */
  setShopAvailable(available: boolean): void {
    const show = available && allowExternalShop();
    this.shopBtn.style.display = show ? "" : "none";
    if (!show) this.hideShop();
  }

  get isShopOpen(): boolean {
    return this.shop.classList.contains("show");
  }

  showShop(meta: MetaProgress, prices: Record<ProductId, string>): void {
    this.setShopStatus("", "info");
    this.refreshShop(meta, prices);
    this.shop.classList.add("show");
  }

  hideShop(): void {
    this.shop.classList.remove("show");
  }

  refreshShop(meta: MetaProgress, prices: Record<ProductId, string>): void {
    for (const [id, refs] of this.iapRefs) {
      const owned = !refs.consumable && meta.ownedProducts.includes(id);
      refs.card.classList.toggle("owned", owned);
      refs.buy.textContent = owned ? "OWNED ✓" : prices[id];
      refs.buy.disabled = owned || this.shopBusy;
    }
  }

  setShopBusy(busy: boolean, meta: MetaProgress, prices: Record<ProductId, string>): void {
    this.shopBusy = busy;
    this.restoreBtn.disabled = busy;
    this.refreshShop(meta, prices);
  }

  setShopStatus(text: string, kind: ShopStatusKind): void {
    this.shopStatus.textContent = text;
    this.shopStatus.className = `ar-shop-status ${kind}`;
  }

  showDefeat(stage: number, progress: number, canRevive: boolean, bossStatus?: BossStatus | null): void {
    this.hideAll();
    this.defeatSub.innerHTML = `Stage <b>${stage}</b> • <b>${Math.round(progress * 100)}%</b> to the Asura King`;
    if (bossStatus) {
      this.defeatHook.replaceChildren(
        "🔥 SO CLOSE! ",
        el("b", "", bossStatus.name.toUpperCase()),
        ` had only `,
        el("b", "", `${bossStatus.hpPct}%`),
        ` HP left!`,
      );
      this.defeatHook.style.display = "block";
    } else {
      this.defeatHook.replaceChildren();
      this.defeatHook.style.display = "none";
    }
    this.reviveBtn.style.display = canRevive ? "" : "none";
    this.reviveBtn.disabled = false;
    // Near-miss: pulse the share button and lift it above RETRY so players vent/share first.
    const nearMiss = !!bossStatus && bossStatus.hpPct <= 15;
    this.defeatShare.classList.toggle("r-share-hot", nearMiss);
    if (nearMiss) this.defeat.insertBefore(this.defeatShare, this.defeatRetry);
    else this.defeatRetry.after(this.defeatShare);
    this.setShareState("idle");
    this.defeat.classList.add("show");
  }

  setAdButtonsBusy(busy: boolean): void {
    this.doubleBtn.disabled = busy;
    this.reviveBtn.disabled = busy;
    for (const refs of this.skinBtns.values()) refs.btn.disabled = busy;
    if (busy) this.tripleBtn.disabled = true;
  }

  /** Per-frame HUD refresh (only touches the DOM when values change). */
  update(e: AstraRushEngine, totalCoins: number): void {
    const playing = e.phase === "playing";
    this.set("hudVis", e.phase === "menu" ? "0" : "1", () => {
      this.hud.style.opacity = e.phase === "menu" ? "0" : "1";
    });
    this.set("stage", String(e.stage), () => {
      this.stageEl.innerHTML = `STAGE <b>${e.stage}</b>`;
    });

    const boss = e.boss;
    if (boss) {
      const pct = (e.bossHpRatio * 100).toFixed(1);
      this.set("bossMode", "1", () => this.progress.classList.add("boss"));
      this.set("prog", `b${pct}`, () => {
        this.progressFill.style.width = `${pct}%`;
      });
      this.set("progLabel", `${boss.bossName ?? ""}${Math.ceil(boss.hp)}`, () => {
        this.progressLabel.textContent = `👹 ${(boss.bossName ?? "BOSS").toUpperCase()} ${Math.ceil(Math.max(0, boss.hp))}`;
      });
    } else {
      const pct = (e.progress * 100).toFixed(1);
      this.set("bossMode", "0", () => this.progress.classList.remove("boss"));
      this.set("prog", `p${pct}`, () => {
        this.progressFill.style.width = `${pct}%`;
      });
      const label = e.progress >= 1 ? "⚠ BOSS INCOMING" : `${Math.floor(e.progress * 100)}% → BOSS`;
      this.set("progLabel", label, () => {
        this.progressLabel.textContent = label;
      });
    }

    this.set("coins", String(Math.floor(totalCoins)), () => {
      this.coinsEl.innerHTML = `🪙 <b>${Math.floor(totalCoins)}</b>`;
    });

    const od = e.overdriveTimer > 0;
    const w = WEAPON_LABELS[e.effectiveWeapon];
    const wText = od ? `☸ SUDARSHANA OVERDRIVE ${e.overdriveTimer.toFixed(1)}s` : `${w.icon} ${w.name}`;
    this.set("weapon", wText, () => {
      this.weaponEl.textContent = wText;
      this.weaponEl.classList.toggle("od", od);
      this.weaponEl.style.color = od ? "" : w.color;
    });

    const showOd = playing && !e.overdriveUsed && e.progress > 0.06 && e.sena > 0;
    this.set("odBtn", showOd ? "1" : "0", () => {
      this.overdriveBtn.style.display = showOd ? "block" : "none";
    });
  }
}
