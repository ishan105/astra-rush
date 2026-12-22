#!/usr/bin/env node
// ─────────────────────────────────────────────────────────────
// ASTRA RUSH — cross-platform per-target build
// Usage: node scripts/build-target.mjs <dev|itch|crazygames|poki|android>
// Sets VITE_TARGET and runs `vite build` with the right output directory.
// ─────────────────────────────────────────────────────────────
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/** @type {Record<string, { outDir: string; assetsDir?: string }>} */
const TARGETS = {
  dev: { outDir: "dist" },
  itch: { outDir: "dist-itch" },
  // CrazyGames wants a flat upload: all files next to index.html.
  crazygames: { outDir: "dist-crazygames", assetsDir: "." },
  poki: { outDir: "dist-poki" },
  // Capacitor webDir is "dist".
  android: { outDir: "dist" },
};

const target = (process.argv[2] ?? "").trim().toLowerCase();
const cfg = TARGETS[target];
if (!cfg) {
  console.error(`Unknown target "${target}". Use one of: ${Object.keys(TARGETS).join(", ")}`);
  process.exit(1);
}

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const viteBin = join(root, "node_modules", "vite", "bin", "vite.js");
if (!existsSync(viteBin)) {
  console.error(`Vite not found at ${viteBin}. Run "npm install" first.`);
  process.exit(1);
}

const args = [viteBin, "build", "--outDir", cfg.outDir, "--emptyOutDir"];
if (cfg.assetsDir !== undefined) args.push("--assetsDir", cfg.assetsDir);

console.log(`▶ Building ASTRA RUSH for "${target}" → ${cfg.outDir}/`);
const result = spawnSync(process.execPath, args, {
  cwd: root,
  stdio: "inherit",
  env: { ...process.env, VITE_TARGET: target },
});

if (result.error) {
  console.error(result.error);
  process.exit(1);
}
process.exit(result.status ?? 1);
