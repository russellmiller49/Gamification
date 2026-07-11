import { describe, expect, it } from "vitest";

import {
  levelForXp,
  parseMapConfig,
  parseMechanics,
  parseThemeConfig,
  mechanicsSchema,
} from "@/modules/games/customization";
import { buildRuntimeTheme, readableTextColor } from "@/modules/games/themes";

describe("theme config", () => {
  it("parses leniently with defaults", () => {
    expect(parseThemeConfig(null).accentColor).toBeNull();
    expect(parseThemeConfig({ nonsense: true }).xpLabel).toBeNull();
    expect(parseThemeConfig({ accentColor: "#123abc" }).accentColor).toBe(
      "#123abc",
    );
  });

  it("rejects invalid hex colors back to defaults", () => {
    expect(parseThemeConfig({ accentColor: "red" }).accentColor).toBeNull();
  });

  it("builds a runtime theme with contrast-aware overrides", () => {
    const theme = buildRuntimeTheme("classic", {
      accentColor: "#ffee00",
      backgroundColor: "#111111",
      xpLabel: "Sparks",
      completionMessage: "Done!",
    });
    expect(theme.accentStyle?.backgroundColor).toBe("#ffee00");
    expect(theme.accentStyle?.color).toBe("#111111"); // dark text on yellow
    expect(theme.shellStyle?.color).toBe("#ffffff"); // light text on near-black
    expect(theme.accentClass).toBe(""); // preset classes dropped for overrides
    expect(theme.xpLabel).toBe("Sparks");
    expect(theme.completionMessage).toBe("Done!");
  });

  it("falls back to preset styling without overrides", () => {
    const theme = buildRuntimeTheme("emerald-quest", {
      accentColor: null,
      backgroundColor: null,
      xpLabel: null,
      completionMessage: null,
    });
    expect(theme.accentClass).toContain("bg-emerald-600");
    expect(theme.accentStyle).toBeUndefined();
    expect(theme.xpLabel).toBe("Gems");
    expect(theme.completionMessage).toBe("Quest complete");
  });

  it("picks readable text colors", () => {
    expect(readableTextColor("#ffffff")).toBe("#111111");
    expect(readableTextColor("#000000")).toBe("#ffffff");
    expect(readableTextColor("#fff")).toBe("#111111");
  });
});

describe("map config", () => {
  it("parses a valid map and rejects garbage", () => {
    expect(
      parseMapConfig({
        assetId: "a1",
        altText: "Map",
        nodes: [{ questId: "q1", x: 50, y: 50 }],
      }),
    ).not.toBeNull();
    expect(parseMapConfig({ assetId: "" })).toBeNull();
    expect(parseMapConfig(null)).toBeNull();
    expect(
      parseMapConfig({
        assetId: "a1",
        altText: "Map",
        nodes: [{ questId: "q1", x: 120, y: 50 }],
      }),
    ).toBeNull(); // out-of-range coordinate
  });
});

describe("mechanics + levels", () => {
  it("defaults are XP on, levels off, focus off, battle off", () => {
    const mechanics = parseMechanics(null);
    expect(mechanics.showXp).toBe(true);
    expect(mechanics.levels.enabled).toBe(false);
    expect(mechanics.focusModeEnabled).toBe(false);
    expect(mechanics.battle.enabled).toBe(false);
  });

  it("legacy stored mechanics (pre-battle) parse with battle off", () => {
    const legacy = parseMechanics({
      showXp: false,
      levels: { enabled: false, thresholds: [{ name: "Novice", xp: 0 }] },
      focusModeEnabled: true,
    });
    expect(legacy.showXp).toBe(false);
    expect(legacy.battle.enabled).toBe(false);
  });

  it("round-trips battle enabled", () => {
    expect(parseMechanics({ battle: { enabled: true } }).battle.enabled).toBe(
      true,
    );
  });

  it("levelForXp returns null when disabled and the right tier when enabled", () => {
    const disabled = parseMechanics(null);
    expect(levelForXp(disabled, 500)).toBeNull();

    const mechanics = mechanicsSchema.parse({
      levels: {
        enabled: true,
        thresholds: [
          { name: "Novice", xp: 0 },
          { name: "Adept", xp: 100 },
          { name: "Master", xp: 250 },
        ],
      },
    });
    expect(levelForXp(mechanics, 0)?.name).toBe("Novice");
    expect(levelForXp(mechanics, 99)?.name).toBe("Novice");
    expect(levelForXp(mechanics, 100)?.name).toBe("Adept");
    expect(levelForXp(mechanics, 100)?.next?.name).toBe("Master");
    expect(levelForXp(mechanics, 9999)?.name).toBe("Master");
    expect(levelForXp(mechanics, 9999)?.next).toBeNull();
  });
});
