import { describe, expect, it } from "vitest";

import { enemyConfigSchema } from "@/modules/games/encounter";
import { BOSS_INTROS, bossIntroFor } from "@/modules/runtime/cinematics";

describe("bossIntroFor", () => {
  it("returns the registered video path for known creatures", () => {
    expect(bossIntroFor("void-serpent")).toBe("/videos/boss-void-serpent.mp4");
  });

  it("is null for creatures without a cinematic, unknown keys, and null", () => {
    expect(bossIntroFor("gloop")).toBeNull();
    expect(bossIntroFor("not-a-creature")).toBeNull();
    expect(bossIntroFor(null)).toBeNull();
    expect(bossIntroFor(undefined)).toBeNull();
  });

  it("registry paths all live under /videos", () => {
    for (const path of Object.values(BOSS_INTROS)) {
      expect(path).toMatch(/^\/videos\/.+\.mp4$/);
    }
  });
});

describe("enemyConfigSchema boss flag", () => {
  it("defaults boss to false for legacy configs", () => {
    const parsed = enemyConfigSchema.parse({ bestiaryKey: "gloop" });
    expect(parsed.boss).toBe(false);
  });

  it("round-trips boss: true and allows boss-only configs", () => {
    const parsed = enemyConfigSchema.parse({ boss: true });
    expect(parsed.boss).toBe(true);
    expect(parsed.bestiaryKey).toBeNull();
  });
});
