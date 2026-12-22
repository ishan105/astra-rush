# ASTRA RUSH — Google Play Store & ₹0 Organic Ad Launch Guide

## 1. GitHub Secrets Needed for Signed Release `.aab`
In your GitHub repo → **Settings → Secrets and variables → Actions**, add:
- `ADMOB_ANDROID_APP_ID`: `ca-app-pub-9149189391335264~4911511208` *(already wired into `AndroidManifest.xml`)*
- `VITE_ADMOB_REWARDED_ID`: `ca-app-pub-9149189391335264/8945949978`
- `VITE_ADMOB_INTERSTITIAL_ID`: `ca-app-pub-9149189391335264/3909245710`
- `ANDROID_KEYSTORE_BASE64`: Base64 of your upload keystore (`keytool -genkey -v -keystore release.keystore -alias astrarush -keyalg RSA -keysize 2048 -validity 10000`)
- `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS` (`astrarush`), `ANDROID_KEY_PASSWORD`

Also host `public/app-ads.txt` (`google.com, pub-9149189391335264, DIRECT, f08c47fec0942fa0`) at the root of your developer website domain once you publish.

Then trigger **Actions → Build Signed Release AAB (Google Play)** and upload `app-release.aab` to Play Console.

## 2. Google Play Console In-App Products (Create Before Release)
In Play Console → **Monetize → Products → In-app products**, create these exact 4 One-Time Product IDs:
1. `astra_rush_no_ads` — **Remove Ads + PRO** (Target India price: ₹149, Non-consumable)
2. `astra_rush_starter_pack` — **Divine Starter Pack** (Target India price: ₹99, Non-consumable)
3. `astra_rush_trishul_bundle` — **Shiva Rudra Bundle** (Target India price: ₹199, Non-consumable)
4. `astra_rush_coins_1500` — **1,500 Gold Coins** (Target India price: ₹79, Consumable — multi-quantity/repeatable)

## 3. Google Play Data Safety Form Answers (AdMob)
- **Does your app collect or share user data?** → **Yes** (via Google AdMob SDK)
- **Data types:** Device or other IDs (Advertising ID) + App activity (ad interactions) + Diagnostics (crash/performance)
- **Purpose:** Advertising or marketing, Analytics
- **Encrypted in transit?** → Yes
- **Account deletion needed?** → No (no user accounts created)
- **Privacy Policy URL:** Host `public/privacy.html` on GitHub Pages (free!) and paste that URL.

## 3. Store Listing Copy (Ready to Paste)
- **App Name:** `Astra Rush: ×2 Dharma Sena`
- **Short Description (≤80 chars):** `Swipe, shoot math gates, multiply your Dharma Sena & crush giant Asura bosses!`
- **Tags:** Action, Casual, Runner, Arcade, Offline

## 4. ₹0 Organic "Fail-Ad" Reels / Shorts Formula
Record 15-second 9:16 clips from `http://localhost:5174/` or your phone:
1. **0–3s Hook:** Huge text overlay: *"99% FAIL STAGE 3 💀"* — show your Sena shooting a red `-15` gate to flip it to `+25`.
2. **3–10s Dopamine Build:** Smash a barrel → unlock **Sudarshana Chakra** → hit **🔥 DHARMA FEVER** with speed lines.
3. **10–14s Rage-Bait Cliffhanger:** Accidentally swipe into a `÷2` gate right in front of **Dashanana at 7% HP** → DEFEAT!
4. **14–15s CTA:** *"Can you beat Dashanana? Play ASTRA RUSH free — link in bio ⚔️"*

Post the exact same 15s clip daily to **Instagram Reels + YouTube Shorts + Facebook Reels**.
