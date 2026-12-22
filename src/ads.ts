// Mock rewarded-ad service — simulates the mobile rewarded-video UX.
// Swap the body of showRewardedAd() for a real SDK (AdMob / AppLovin / CrazyGames) later.

const AD_DURATION_MS = 1200;
const STYLE_ID = "ar-ad-style";

const CSS = `
.ar-ad-backdrop{position:fixed;inset:0;z-index:9999;display:flex;align-items:center;justify-content:center;
  background:rgba(4,4,14,.82);backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px);
  animation:arAdFade .18s ease-out;font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
.ar-ad-card{width:min(86vw,340px);border-radius:22px;padding:22px 20px 18px;text-align:center;color:#fff7e6;
  background:linear-gradient(160deg,#2a1458 0%,#12082a 60%,#1b0d10 100%);
  border:1.5px solid rgba(255,206,90,.5);box-shadow:0 0 40px rgba(255,170,40,.25),inset 0 0 30px rgba(255,200,90,.08);
  animation:arAdPop .26s cubic-bezier(.2,1.6,.4,1)}
.ar-ad-tag{display:inline-block;font-size:11px;font-weight:900;letter-spacing:.14em;padding:3px 9px;border-radius:99px;
  background:#ffcc33;color:#2a1300}
.ar-ad-icon{font-size:54px;margin:14px 0 6px;filter:drop-shadow(0 0 14px rgba(255,200,80,.7));animation:arAdSpin 1.2s linear infinite}
.ar-ad-title{font-size:20px;font-weight:900;letter-spacing:.02em;text-shadow:0 2px 0 #000}
.ar-ad-sub{font-size:12px;opacity:.72;margin-top:4px}
.ar-ad-bar{height:10px;border-radius:99px;margin:16px 4px 8px;background:rgba(255,255,255,.12);overflow:hidden}
.ar-ad-fill{height:100%;width:0%;border-radius:99px;background:linear-gradient(90deg,#ff9a1a,#ffe066,#fff);
  box-shadow:0 0 12px #ffcc33}
.ar-ad-count{font-size:12px;font-weight:800;opacity:.85}
.ar-ad-done{color:#4dff9a;font-weight:900;font-size:16px}
@keyframes arAdFade{from{opacity:0}to{opacity:1}}
@keyframes arAdPop{from{transform:scale(.7);opacity:0}to{transform:scale(1);opacity:1}}
@keyframes arAdSpin{from{transform:rotate(0)}to{transform:rotate(360deg)}}
`;

function injectStyle(): void {
  if (document.getElementById(STYLE_ID)) return;
  const s = document.createElement("style");
  s.id = STYLE_ID;
  s.textContent = CSS;
  document.head.appendChild(s);
}

export class RewardedAdService {
  private busy = false;

  get isShowing(): boolean {
    return this.busy;
  }

  showRewardedAd(label: string): Promise<boolean> {
    if (this.busy) return Promise.resolve(false);
    this.busy = true;
    injectStyle();

    return new Promise<boolean>((resolve) => {
      const backdrop = document.createElement("div");
      backdrop.className = "ar-ad-backdrop";
      const card = document.createElement("div");
      card.className = "ar-ad-card";

      const tag = document.createElement("div");
      tag.className = "ar-ad-tag";
      tag.textContent = "REWARDED AD";
      const icon = document.createElement("div");
      icon.className = "ar-ad-icon";
      icon.textContent = "☸";
      const title = document.createElement("div");
      title.className = "ar-ad-title";
      title.textContent = label;
      const sub = document.createElement("div");
      sub.className = "ar-ad-sub";
      sub.textContent = "Watch to claim your divine reward";
      const bar = document.createElement("div");
      bar.className = "ar-ad-bar";
      const fill = document.createElement("div");
      fill.className = "ar-ad-fill";
      bar.appendChild(fill);
      const count = document.createElement("div");
      count.className = "ar-ad-count";

      card.append(tag, icon, title, sub, bar, count);
      backdrop.appendChild(card);
      // swallow input so the game beneath doesn't react
      backdrop.addEventListener("pointerdown", (e) => e.stopPropagation());
      document.body.appendChild(backdrop);

      const start = performance.now();
      const step = (now: number): void => {
        const t = Math.min(1, (now - start) / AD_DURATION_MS);
        fill.style.width = `${(t * 100).toFixed(1)}%`;
        const remain = Math.max(0, (AD_DURATION_MS - (now - start)) / 1000);
        count.textContent = `Reward in ${remain.toFixed(1)}s`;
        if (t < 1) {
          requestAnimationFrame(step);
          return;
        }
        count.className = "ar-ad-done";
        count.textContent = "✓ REWARD GRANTED";
        window.setTimeout(() => {
          backdrop.remove();
          this.busy = false;
          resolve(true);
        }, 280);
      };
      requestAnimationFrame(step);
    });
  }
}

export const rewardedAds = new RewardedAdService();
