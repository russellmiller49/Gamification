import type { BestiaryKey } from "@/modules/runtime/bestiary";

/**
 * Boss-intro cinematics: short AI-generated videos (Higgsfield, dev-time
 * pack) keyed by creature. The paths are INTENTIONS — the files may not
 * exist (they land in public/videos only after generation), and the
 * runtime must behave identically without them: BossIntro handles
 * absence/failure at the <video> element level and skips straight to the
 * regular taunt.
 */

export const BOSS_INTROS: Partial<Record<BestiaryKey, string>> = {
  "void-serpent": "/videos/boss-void-serpent.mp4",
  "frost-fang": "/videos/boss-frost-fang.mp4",
  "storm-eye": "/videos/boss-storm-eye.mp4",
};

/** Ambient loop behind the start screen (muted, decorative). */
export const TITLE_LOOP = "/videos/title-loop.mp4";

/** If the video hasn't reached canplay by then, skip it (stalled 404s). */
export const VIDEO_LOAD_TIMEOUT_MS = 2500;

export function bossIntroFor(key: string | null | undefined): string | null {
  if (!key) {
    return null;
  }
  return BOSS_INTROS[key as BestiaryKey] ?? null;
}
