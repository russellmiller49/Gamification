import { describe, expect, it } from "vitest";

import {
  DEFAULT_ENCOUNTER,
  encounterConfigSchema,
  enemyConfigSchema,
  parseEncounterConfig,
} from "@/modules/games/encounter";

describe("enemyConfigSchema", () => {
  it("defaults every field to null (and boss to false)", () => {
    expect(enemyConfigSchema.parse({})).toEqual({
      name: null,
      bestiaryKey: null,
      image: null,
      taunt: null,
      boss: false,
    });
  });

  it("rejects a creature and custom art together", () => {
    const result = enemyConfigSchema.safeParse({
      bestiaryKey: "gloop",
      image: { assetId: "asset-1", altText: "A drawn slime" },
    });
    expect(result.success).toBe(false);
  });

  it("requires alt text on custom art", () => {
    expect(
      enemyConfigSchema.safeParse({ image: { assetId: "asset-1", altText: "" } })
        .success,
    ).toBe(false);
    expect(
      enemyConfigSchema.safeParse({
        image: { assetId: "asset-1", altText: "A pathogen illustration" },
      }).success,
    ).toBe(true);
  });

  it("rejects unknown bestiary keys", () => {
    expect(
      enemyConfigSchema.safeParse({ bestiaryKey: "pikachu" }).success,
    ).toBe(false);
  });
});

describe("encounterConfigSchema with enemy", () => {
  it("legacy configs (no enemy field) parse with enemy null", () => {
    const parsed = parseEncounterConfig({
      questionCount: 2,
      requiredCorrect: 1,
      maxAttempts: 3,
    });
    expect(parsed.enemy).toBeNull();
    expect(parsed.maxAttempts).toBe(3);
  });

  it("null/undefined fall back to the default (enemy null)", () => {
    expect(parseEncounterConfig(null)).toEqual(DEFAULT_ENCOUNTER);
    expect(DEFAULT_ENCOUNTER.enemy).toBeNull();
  });

  it("carries a full enemy through parsing", () => {
    const parsed = encounterConfigSchema.parse({
      enemy: {
        name: "Nebula Leviathan",
        bestiaryKey: "void-serpent",
        image: null,
        taunt: "No specimen escapes my lab…",
      },
    });
    expect(parsed.enemy).toMatchObject({
      name: "Nebula Leviathan",
      bestiaryKey: "void-serpent",
    });
  });
});
