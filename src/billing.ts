// ─────────────────────────────────────────────────────────────
// ASTRA RUSH — In-App Purchases
// - Native Android/iOS: @capgo/native-purchases (Google Play Billing / StoreKit 2).
// - Web: a "SIMULATED PLAY BILLING" checkout modal so every IAP flow is testable in the browser.
// ─────────────────────────────────────────────────────────────
import { Capacitor } from "@capacitor/core";
import { NativePurchases, PURCHASE_TYPE, type Transaction } from "@capgo/native-purchases";
import { loadMeta } from "./storage";
import { getShopProduct, isProductId, PRODUCT_IDS, SHOP_PRODUCTS, type ProductId, type ShopProductDef } from "./types";

export { SHOP_PRODUCTS, type ProductId, type ShopProductDef };

export type PurchaseResult = "purchased" | "cancelled" | "pending" | "failed";

/** Called for purchases completed outside purchase(): pending→approved, recovered consumables. */
export type EntitlementHandler = (id: ProductId) => void;

const GRANTED_TOKENS_KEY = "astra_rush_iap_tokens_v1";
const MAX_TOKENS = 64;
const STYLE_ID = "ar-billing-style";

function fallbackPrices(): Record<ProductId, string> {
  const out = {} as Record<ProductId, string>;
  for (const p of SHOP_PRODUCTS) out[p.id] = p.fallbackPrice;
  return out;
}

function errorCode(err: unknown): string {
  if (typeof err === "object" && err !== null) {
    const o = err as { code?: unknown; message?: unknown };
    if (typeof o.code === "string" && o.code) return o.code;
    const msg = typeof o.message === "string" ? o.message.toLowerCase() : "";
    if (msg.includes("cancel")) return "USER_CANCELED";
    if (msg.includes("pending")) return "PURCHASE_PENDING";
    if (msg.includes("already owned")) return "ITEM_ALREADY_OWNED";
  }
  return "ERROR";
}

/** Android: "1" = PURCHASED, "0" = PENDING. iOS omits purchaseState for verified transactions. */
function isCompleted(tx: Transaction): boolean {
  return tx.purchaseState === undefined || tx.purchaseState === "1";
}

function tokenOf(tx: Transaction): string {
  return tx.purchaseToken ?? tx.transactionId;
}

// ── Consumable de-duplication (persisted purchase tokens) ──

function loadTokens(): string[] {
  try {
    const raw = window.localStorage.getItem(GRANTED_TOKENS_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((t): t is string => typeof t === "string") : [];
  } catch {
    return [];
  }
}

function saveTokens(tokens: string[]): void {
  try {
    window.localStorage.setItem(GRANTED_TOKENS_KEY, JSON.stringify(tokens.slice(-MAX_TOKENS)));
  } catch {
    /* ignore */
  }
}

// ── Web simulated checkout ──────────────────────────────────

const CSS = `
.ar-bill-backdrop{position:fixed;inset:0;z-index:10000;display:flex;align-items:flex-end;justify-content:center;
  background:rgba(0,0,0,.62);animation:arBillFade .16s ease-out;font-family:"Google Sans",Roboto,system-ui,-apple-system,"Segoe UI",sans-serif}
.ar-bill-sheet{width:min(100vw,440px);border-radius:20px 20px 0 0;background:#fff;color:#202124;padding:16px 20px calc(18px + env(safe-area-inset-bottom,0px));
  box-shadow:0 -8px 30px rgba(0,0,0,.35);animation:arBillUp .24s cubic-bezier(.2,.9,.3,1)}
.ar-bill-top{display:flex;align-items:center;gap:8px;font-size:12px;font-weight:700;color:#5f6368;letter-spacing:.04em}
.ar-bill-play{width:20px;height:20px;border-radius:5px;background:conic-gradient(#34a853 0 25%,#fbbc04 0 50%,#ea4335 0 75%,#4285f4 0)}
.ar-bill-tag{margin-left:auto;font-size:10px;font-weight:800;padding:2px 8px;border-radius:99px;background:#fce8e6;color:#c5221f}
.ar-bill-row{display:flex;align-items:center;gap:12px;margin-top:14px}
.ar-bill-icon{width:52px;height:52px;border-radius:12px;display:flex;align-items:center;justify-content:center;font-size:30px;
  background:linear-gradient(160deg,#2a1458,#12082a);box-shadow:inset 0 0 0 2px #ffcc33}
.ar-bill-title{font-size:16px;font-weight:800}
.ar-bill-app{font-size:12px;color:#5f6368}
.ar-bill-price{margin-left:auto;font-size:18px;font-weight:800}
.ar-bill-list{margin:12px 0 0;padding:10px 12px 10px 28px;border-radius:12px;background:#f1f3f4;font-size:13px;line-height:1.5;color:#3c4043}
.ar-bill-note{font-size:11px;color:#80868b;margin-top:10px}
.ar-bill-buy{display:block;width:100%;margin-top:14px;padding:13px;border:0;border-radius:99px;font-size:15px;font-weight:800;letter-spacing:.04em;
  color:#fff;background:#01875f;cursor:pointer;font-family:inherit}
.ar-bill-buy:active{background:#016b4c}
.ar-bill-cancel{display:block;width:100%;margin-top:8px;padding:10px;border:0;border-radius:99px;font-size:14px;font-weight:700;
  color:#01875f;background:transparent;cursor:pointer;font-family:inherit}
.ar-bill-done{margin-top:14px;padding:13px;border-radius:99px;text-align:center;font-weight:800;color:#01875f;background:#e6f4ea}
@keyframes arBillFade{from{opacity:0}to{opacity:1}}
@keyframes arBillUp{from{transform:translateY(100%)}to{transform:translateY(0)}}
`;

function injectStyle(): void {
  if (document.getElementById(STYLE_ID)) return;
  const s = document.createElement("style");
  s.id = STYLE_ID;
  s.textContent = CSS;
  document.head.appendChild(s);
}

function div(cls: string, text = ""): HTMLDivElement {
  const d = document.createElement("div");
  d.className = cls;
  if (text) d.textContent = text;
  return d;
}

function showWebCheckout(product: ShopProductDef, price: string): Promise<PurchaseResult> {
  injectStyle();
  return new Promise<PurchaseResult>((resolve) => {
    const backdrop = div("ar-bill-backdrop");
    const sheet = div("ar-bill-sheet");

    const top = div("ar-bill-top");
    top.append(div("ar-bill-play"), "Google Play", div("ar-bill-tag", "SIMULATED PLAY BILLING"));

    const row = div("ar-bill-row");
    const info = document.createElement("div");
    info.append(div("ar-bill-title", product.title), div("ar-bill-app", "ASTRA RUSH"));
    row.append(div("ar-bill-icon", product.icon), info, div("ar-bill-price", price));

    const list = document.createElement("ul");
    list.className = "ar-bill-list";
    for (const b of product.benefits) {
      const li = document.createElement("li");
      li.textContent = b;
      list.appendChild(li);
    }
    const note = div(
      "ar-bill-note",
      product.consumable ? "Consumable • can be purchased again" : "One-time purchase • restorable on any device",
    );

    const buy = document.createElement("button");
    buy.className = "ar-bill-buy";
    buy.textContent = `BUY NOW • ${price}`;
    const cancel = document.createElement("button");
    cancel.className = "ar-bill-cancel";
    cancel.textContent = "CANCEL";

    sheet.append(top, row, list, note, buy, cancel);
    backdrop.appendChild(sheet);
    backdrop.addEventListener("pointerdown", (e) => e.stopPropagation());
    document.body.appendChild(backdrop);

    let settled = false;
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === "Escape") {
        e.stopPropagation();
        finish("cancelled", 0);
      }
    };
    const finish = (result: PurchaseResult, delayMs: number): void => {
      if (settled) return;
      settled = true;
      window.removeEventListener("keydown", onKey, true);
      window.setTimeout(() => {
        backdrop.remove();
        resolve(result);
      }, delayMs);
    };

    buy.addEventListener("click", () => {
      if (settled) return;
      const done = div("ar-bill-done", "✓ Payment successful");
      buy.replaceWith(done);
      cancel.style.visibility = "hidden";
      finish("purchased", 650);
    });
    cancel.addEventListener("click", () => finish("cancelled", 0));
    backdrop.addEventListener("click", (e) => {
      if (e.target === backdrop) finish("cancelled", 0);
    });
    window.addEventListener("keydown", onKey, true);
  });
}

// ── Service ─────────────────────────────────────────────────

export class BillingService {
  private readonly native = Capacitor.isNativePlatform();
  private prices: Record<ProductId, string> = fallbackPrices();
  private pricesLoaded = false;
  private grantedTokens = new Set<string>(loadTokens());
  private handler: EntitlementHandler | null = null;
  private initPromise: Promise<void> | null = null;
  private busy = false;

  get isNative(): boolean {
    return this.native;
  }

  get isBusy(): boolean {
    return this.busy;
  }

  /** Cached prices (fallbacks until fetchLocalizedPrices() succeeds). */
  getPrices(): Record<ProductId, string> {
    return { ...this.prices };
  }

  setEntitlementHandler(handler: EntitlementHandler): void {
    this.handler = handler;
  }

  /** Registers the purchase-update listener (native only). Never throws. */
  init(): Promise<void> {
    if (!this.native) return Promise.resolve();
    if (!this.initPromise) {
      this.initPromise = (async (): Promise<void> => {
        try {
          await NativePurchases.addListener("transactionUpdated", (tx) => {
            void this.handleExternalTransaction(tx);
          });
        } catch (err) {
          console.warn("IAP listener unavailable:", err);
        }
      })();
    }
    return this.initPromise;
  }

  async fetchLocalizedPrices(): Promise<Record<ProductId, string>> {
    if (!this.native || this.pricesLoaded) return this.getPrices();
    try {
      const { products } = await NativePurchases.getProducts({
        productIdentifiers: [...PRODUCT_IDS],
        productType: PURCHASE_TYPE.INAPP,
      });
      const next = fallbackPrices();
      const seen = new Set<ProductId>();
      for (const p of products) {
        // one-time products can return one entry per offer — keep the first (base) one
        if (isProductId(p.identifier) && !seen.has(p.identifier) && p.priceString) {
          seen.add(p.identifier);
          next[p.identifier] = p.priceString;
        }
      }
      this.prices = next;
      this.pricesLoaded = seen.size > 0;
    } catch (err) {
      console.warn("IAP price query failed, using fallback prices:", err);
    }
    return this.getPrices();
  }

  async purchase(productId: ProductId): Promise<PurchaseResult> {
    if (this.busy) return "failed";
    this.busy = true;
    try {
      const product = getShopProduct(productId);
      if (!this.native) return await showWebCheckout(product, this.prices[productId]);
      return await this.purchaseNative(product);
    } finally {
      this.busy = false;
    }
  }

  private async purchaseNative(product: ShopProductDef): Promise<PurchaseResult> {
    await this.init();
    try {
      const tx = await NativePurchases.purchaseProduct({
        productIdentifier: product.id,
        productType: PURCHASE_TYPE.INAPP,
        isConsumable: product.consumable,
      });
      if (!isCompleted(tx)) return "pending";
      if (product.consumable) this.markGranted(tokenOf(tx));
      return "purchased";
    } catch (err) {
      const code = errorCode(err);
      if (code === "USER_CANCELED") return "cancelled";
      if (code === "PURCHASE_PENDING") return "pending";
      if (code === "ITEM_ALREADY_OWNED") {
        if (!product.consumable) return "purchased";
        // a previous consumable purchase was never consumed — recover it once
        return (await this.recoverConsumable(product.id)) ? "purchased" : "failed";
      }
      console.warn("IAP purchase failed:", err);
      return "failed";
    }
  }

  /**
   * Native: re-syncs with the store and returns all owned non-consumables.
   * Also recovers any paid-but-unconsumed consumables via the entitlement handler.
   * Web: returns the ownedProducts saved in localStorage.
   */
  async restorePurchases(): Promise<ProductId[]> {
    if (!this.native) return [...loadMeta().ownedProducts];
    await this.init();
    try {
      await NativePurchases.restorePurchases();
    } catch (err) {
      console.warn("IAP restorePurchases failed:", err);
    }
    const owned: ProductId[] = [];
    try {
      const { purchases } = await NativePurchases.getPurchases({
        productType: PURCHASE_TYPE.INAPP,
        onlyCurrentEntitlements: true,
      });
      for (const tx of purchases) {
        if (!isProductId(tx.productIdentifier) || !isCompleted(tx)) continue;
        const product = getShopProduct(tx.productIdentifier);
        if (product.consumable) {
          await this.grantConsumableOnce(tx);
        } else if (!owned.includes(product.id)) {
          owned.push(product.id);
        }
      }
    } catch (err) {
      console.warn("IAP getPurchases failed:", err);
      throw err;
    }
    return owned;
  }

  // ── internals ──

  private markGranted(token: string): void {
    this.grantedTokens.add(token);
    saveTokens([...this.grantedTokens]);
  }

  private async consume(tx: Transaction): Promise<void> {
    if (Capacitor.getPlatform() !== "android" || !tx.purchaseToken) return;
    try {
      await NativePurchases.consumePurchase({ purchaseToken: tx.purchaseToken });
    } catch (err) {
      console.warn("IAP consume failed:", err);
    }
  }

  /** Grants a consumable exactly once per purchase token, then consumes it. */
  private async grantConsumableOnce(tx: Transaction): Promise<boolean> {
    if (!isProductId(tx.productIdentifier)) return false;
    const token = tokenOf(tx);
    const fresh = !this.grantedTokens.has(token);
    if (fresh) {
      this.markGranted(token);
      this.handler?.(tx.productIdentifier);
    }
    await this.consume(tx);
    return fresh;
  }

  private async recoverConsumable(id: ProductId): Promise<boolean> {
    try {
      const { purchases } = await NativePurchases.getPurchases({ productType: PURCHASE_TYPE.INAPP });
      for (const tx of purchases) {
        if (tx.productIdentifier !== id || !isCompleted(tx)) continue;
        const token = tokenOf(tx);
        if (this.grantedTokens.has(token)) {
          await this.consume(tx);
          continue;
        }
        // caller grants on "purchased", so only mark + consume here
        this.markGranted(token);
        await this.consume(tx);
        return true;
      }
    } catch (err) {
      console.warn("IAP consumable recovery failed:", err);
    }
    return false;
  }

  /** Purchases completed outside an in-flight purchase() (e.g. pending → approved). */
  private async handleExternalTransaction(tx: Transaction): Promise<void> {
    if (!isProductId(tx.productIdentifier) || !isCompleted(tx)) return;
    const product = getShopProduct(tx.productIdentifier);
    if (product.consumable) {
      if (this.busy) return; // in-flight purchase() handles its own grant
      await this.grantConsumableOnce(tx);
    } else {
      this.handler?.(product.id); // idempotent for non-consumables
    }
  }
}

export const billing = new BillingService();
