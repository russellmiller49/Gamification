import { describe, expect, it } from "vitest";

import {
  buildOverworldNodes,
  heroSpawn,
  overworldBounds,
  OVERWORLD,
  resolveIntent,
  stepHero,
  type OverworldNode,
} from "@/modules/runtime/overworld";
import type { PlayerGameView } from "@/modules/runtime/player-view";
import type { QuestState } from "@/modules/runtime/plan";

function viewWith(questIds: string[]): PlayerGameView {
  return {
    chapters: [
      {
        id: "ch1",
        title: "Chapter One",
        description: "",
        order: 0,
        quests: questIds.map((id, index) => ({
          id,
          title: `Quest ${id}`,
          description: "",
          order: index,
          xpReward: 50,
          requiredCorrect: null,
          enemy: null,
          activities: [],
        })),
      },
    ],
  } as unknown as PlayerGameView;
}

function stateFor(questId: string, satisfied: boolean): QuestState {
  return {
    questId,
    title: questId,
    xpReward: 50,
    planned: 1,
    answered: 0,
    correct: 0,
    resolved: satisfied ? 1 : 0,
    requiredCorrect: null,
    maxAttempts: 1,
    satisfied,
  };
}

function node(overrides: Partial<OverworldNode>): OverworldNode {
  return {
    questId: "q1",
    title: "Quest",
    chapterTitle: "Chapter",
    position: 1,
    unlocked: true,
    satisfied: false,
    answered: 0,
    bestiaryKey: "gloop",
    enemyName: "Gloop",
    x: 0,
    z: 0,
    ...overrides,
  };
}

const NO_KEYS = { up: false, down: false, left: false, right: false };

describe("buildOverworldNodes", () => {
  it("lays islands on the sine path with sequential unlocking", () => {
    const view = viewWith(["a", "b", "c"]);
    const nodes = buildOverworldNodes(view, [
      stateFor("a", true),
      stateFor("b", false),
      stateFor("c", false),
    ]);
    expect(nodes.map((n) => n.x)).toEqual([-3, 0, 3]);
    expect(nodes[1]!.z).toBeCloseTo(Math.sin(1.25) * 1.3, 5);
    expect(nodes.map((n) => n.unlocked)).toEqual([true, true, false]);
    expect(nodes.map((n) => n.position)).toEqual([1, 2, 3]);
    // Deterministic default creature when no enemy configured.
    expect(nodes[0]!.bestiaryKey).toBeTruthy();
    expect(nodes[0]!.enemyName).toBeTruthy();
  });
});

describe("heroSpawn", () => {
  it("spawns beside the frontier island", () => {
    const nodes = [
      node({ questId: "a", x: -3, satisfied: true }),
      node({ questId: "b", x: 0, unlocked: true, satisfied: false }),
      node({ questId: "c", x: 3, unlocked: false }),
    ];
    const spawn = heroSpawn(nodes);
    expect(spawn.x).toBeCloseTo(-1.5);
    expect(spawn.z).toBeCloseTo(nodes[1]!.z + 1.1);
  });

  it("falls back to the last island when everything is cleared", () => {
    const nodes = [
      node({ questId: "a", x: -3, satisfied: true }),
      node({ questId: "b", x: 3, satisfied: true }),
    ];
    expect(heroSpawn(nodes).x).toBeCloseTo(1.5);
  });
});

describe("resolveIntent", () => {
  it("normalizes diagonal keyboard input", () => {
    const intent = resolveIntent(
      { up: true, down: false, left: false, right: true },
      null,
      { x: 0, z: 0, facing: 0 },
    );
    expect(Math.hypot(intent.dirX, intent.dirZ)).toBeCloseTo(1);
    expect(intent.dirX).toBeGreaterThan(0);
    expect(intent.dirZ).toBeLessThan(0); // up = away from camera = -z
  });

  it("keyboard wins over a tap target", () => {
    const intent = resolveIntent(
      { up: false, down: false, left: true, right: false },
      { x: 100, z: 0 },
      { x: 0, z: 0, facing: 0 },
    );
    expect(intent.dirX).toBe(-1);
  });

  it("walks toward the tap target and stops at arrive epsilon", () => {
    const toward = resolveIntent(NO_KEYS, { x: 2, z: 0 }, { x: 0, z: 0, facing: 0 });
    expect(toward.dirX).toBeCloseTo(1);
    const arrived = resolveIntent(
      NO_KEYS,
      { x: 0.1, z: 0 },
      { x: 0, z: 0, facing: 0 },
    );
    expect(arrived).toEqual({ dirX: 0, dirZ: 0 });
  });
});

describe("stepHero", () => {
  const bounds = { minX: -10, maxX: 10, minZ: -3.4, maxZ: 3.4 };

  it("moves at HERO_SPEED and clamps to bounds", () => {
    const out = stepHero(
      { x: 9.9, z: 0, facing: 0 },
      { dirX: 1, dirZ: 0 },
      1,
      [],
      bounds,
    );
    expect(out.pose.x).toBe(10);
    expect(out.moving).toBe(true);

    const step = stepHero(
      { x: 0, z: 0, facing: 0 },
      { dirX: 1, dirZ: 0 },
      0.1,
      [],
      bounds,
    );
    expect(step.pose.x).toBeCloseTo(OVERWORLD.HERO_SPEED * 0.1);
  });

  it("clamps runaway frame deltas", () => {
    const out = stepHero(
      { x: 0, z: 0, facing: 0 },
      { dirX: 1, dirZ: 0 },
      5, // background-tab jank
      [],
      bounds,
    );
    expect(out.pose.x).toBeCloseTo(OVERWORLD.HERO_SPEED * 0.1);
  });

  it("slides off locked islands and reports blockedBy", () => {
    const locked = node({ questId: "locked", unlocked: false, x: 2, z: 0 });
    const out = stepHero(
      { x: 2 - OVERWORLD.BLOCK_RADIUS - 0.05, z: 0, facing: 0 },
      { dirX: 1, dirZ: 0 },
      0.05,
      [locked],
      bounds,
    );
    const distance = Math.hypot(out.pose.x - 2, out.pose.z);
    expect(distance).toBeGreaterThanOrEqual(OVERWORLD.BLOCK_RADIUS - 1e-9);
    expect(out.blockedBy).toBe("locked");
    expect(out.encounter).toBeNull();
  });

  it("triggers an encounter only on unlocked, unsatisfied guardians", () => {
    const open = node({ questId: "open", x: 1, z: 0 });
    const cleared = node({ questId: "done", x: 1, z: 0, satisfied: true });
    const locked = node({ questId: "locked", x: 1, z: 0, unlocked: false });

    const hit = stepHero(
      { x: 0, z: 0, facing: 0 },
      { dirX: 1, dirZ: 0 },
      0.05,
      [open],
      bounds,
    );
    expect(hit.encounter).toBe("open");

    const pass = stepHero(
      { x: 0, z: 0, facing: 0 },
      { dirX: 1, dirZ: 0 },
      0.05,
      [cleared],
      bounds,
    );
    expect(pass.encounter).toBeNull();
    expect(pass.blockedBy).toBeNull(); // cleared islands are walkable

    const blocked = stepHero(
      { x: 0, z: 0, facing: 0 },
      { dirX: 1, dirZ: 0 },
      0.05,
      [locked],
      bounds,
    );
    expect(blocked.encounter).toBeNull();
  });

  it("keeps facing when idle", () => {
    const out = stepHero(
      { x: 0, z: 0, facing: 1.23 },
      { dirX: 0, dirZ: 0 },
      0.05,
      [],
      bounds,
    );
    expect(out.pose.facing).toBe(1.23);
    expect(out.moving).toBe(false);
  });
});

describe("overworldBounds", () => {
  it("pads the island extent", () => {
    const bounds = overworldBounds([
      node({ x: -3 }),
      node({ questId: "b", x: 3 }),
    ]);
    expect(bounds.minX).toBe(-3 - OVERWORLD.BOUNDS_PAD_X);
    expect(bounds.maxX).toBe(3 + OVERWORLD.BOUNDS_PAD_X);
  });
});
