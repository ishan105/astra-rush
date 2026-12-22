/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_ADMOB_REWARDED_ID?: string;
  readonly VITE_ADMOB_INTERSTITIAL_ID?: string;
  readonly VITE_ADMOB_TESTING?: string;
  readonly VITE_TARGET?: "dev" | "itch" | "crazygames" | "poki" | "android";
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
