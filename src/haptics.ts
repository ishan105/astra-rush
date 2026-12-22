// ─────────────────────────────────────────────────────────────
// ASTRA RUSH — native haptics (Capacitor). Silent no-op on web / when muted.
// ─────────────────────────────────────────────────────────────
import { Capacitor } from "@capacitor/core";
import { Haptics, ImpactStyle, NotificationType } from "@capacitor/haptics";

let muted = false;
const NATIVE = Capacitor.isNativePlatform();

export function setHapticsMuted(m: boolean): void {
  muted = m;
}

function enabled(): boolean {
  return NATIVE && !muted;
}

function run(fn: () => Promise<void>): void {
  if (!enabled()) return;
  try {
    void fn().catch(() => undefined);
  } catch {
    /* plugin unavailable — ignore */
  }
}

export function hapticGoodGate(): void {
  run(() => Haptics.impact({ style: ImpactStyle.Light }));
}

export function hapticBadGate(): void {
  run(() => Haptics.notification({ type: NotificationType.Warning }));
}

export function hapticBossHit(): void {
  run(() => Haptics.impact({ style: ImpactStyle.Medium }));
}

export function hapticFever(): void {
  run(() => Haptics.impact({ style: ImpactStyle.Heavy }));
}

export function hapticVictory(): void {
  run(() => Haptics.notification({ type: NotificationType.Success }));
}
