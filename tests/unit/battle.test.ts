import { describe, expect, it } from "vitest";

import type { McqSingleContent } from "@/modules/questions/content-schemas";
import {
  computeBattleProgress,
  CRIT_WINDOW_MS,
  defaultEnemyFor,
  enemyHpFor,
  extraAttemptsByNode,
  fiftyFiftyEligible,
  isCritRow,
  pickFiftyFiftyEliminations,
  STREAK_PER_TOKEN,
  TOKEN_CAP,
  type BattleResponseRow,
  type PowerSpendRow,
} from "@/modules/runtime/battle";
import { BESTIARY_KEYS } from "@/modules/runtime/bestiary";

function row(
  activityNodeId: string,
  isCorrect: boolean,
  attemptNumber = 1,
): BattleResponseRow {
  return { activityNodeId, isCorrect, attemptNumber };
}

describe("computeBattleProgress", () => {
  it("earns a token per full streak of first-attempt corrects", () => {
    const responses = [row("a", true), row("b", true), row("c", true)];
    const progress = computeBattleProgress(responses, []);
    expect(progress.streak).toBe(3);
    expect(progress.tokensEarned).toBe(1);
    expect(progress.tokensAvailable).toBe(1);
  });

  it("earns again after the streak keeps going", () => {
    const responses = [row("a", true), row("b", true), row("c", true), row("d", true)];
    expect(computeBattleProgress(responses, []).tokensEarned).toBe(2);
  });

  it("resets the streak on a wrong first attempt", () => {
    const responses = [row("a", true), row("b", false), row("c", true)];
    const progress = computeBattleProgress(responses, []);
    expect(progress.streak).toBe(1);
    expect(progress.tokensEarned).toBe(0);
  });

  it("retry rows neither extend nor break the streak", () => {
    const responses = [
      row("a", true),
      row("b", false), // first attempt wrong → reset
      row("b", true, 2), // retry correct → ignored by streak math
      row("c", true),
      row("d", true),
    ];
    const progress = computeBattleProgress(responses, []);
    expect(progress.streak).toBe(2);
    expect(progress.tokensEarned).toBe(1);
  });

  it("caps lifetime earnings at TOKEN_CAP", () => {
    const responses = Array.from({ length: TOKEN_CAP * STREAK_PER_TOKEN * 2 }, (_, i) =>
      row(`node-${i}`, true),
    );
    expect(computeBattleProgress(responses, []).tokensEarned).toBe(TOKEN_CAP);
  });

  it("subtracts spends and floors availability at zero", () => {
    const responses = [row("a", true), row("b", true)];
    const spends: PowerSpendRow[] = [
      { activityNodeId: "c", kind: "SHIELD" },
      { activityNodeId: "d", kind: "SKIP" },
    ];
    const progress = computeBattleProgress(responses, spends);
    expect(progress.tokensEarned).toBe(1);
    expect(progress.tokensSpent).toBe(2);
    expect(progress.tokensAvailable).toBe(0);
  });

  it("a CRIT counts double toward the streak charge", () => {
    const fast = { ...row("a", true), responseTimeMs: CRIT_WINDOW_MS - 1 };
    const progress = computeBattleProgress([fast], []);
    // One crit = 2 units = a full token at STREAK_PER_TOKEN=2.
    expect(progress.streak).toBe(2);
    expect(progress.tokensEarned).toBe(1);
  });

  it("crit charge never skips token boundaries", () => {
    // slow correct (1) + crit (2) = 3 units → 1 token + 1 unit leftover.
    const rows = [
      { ...row("a", true), responseTimeMs: CRIT_WINDOW_MS + 1 },
      { ...row("b", true), responseTimeMs: 1000 },
    ];
    const progress = computeBattleProgress(rows, []);
    expect(progress.tokensEarned).toBe(1);
    expect(progress.streak).toBe(3);
  });

  it("slow answers and missing timings are never crits", () => {
    expect(isCritRow({ ...row("a", true), responseTimeMs: CRIT_WINDOW_MS + 1 })).toBe(false);
    expect(isCritRow(row("a", true))).toBe(false);
    expect(isCritRow({ ...row("a", true), responseTimeMs: null })).toBe(false);
    expect(isCritRow({ ...row("a", false), responseTimeMs: 100 })).toBe(false);
    expect(isCritRow({ ...row("a", true, 2), responseTimeMs: 100 })).toBe(false);
    expect(isCritRow({ ...row("a", true), responseTimeMs: 100 })).toBe(true);
  });
});

describe("enemyHpFor", () => {
  // The invariant that keeps battles honest: hp === 0 ⇔ quest satisfied.
  const satisfied = (state: {
    planned: number;
    correct: number;
    resolved: number;
    requiredCorrect: number | null;
  }) =>
    state.planned > 0 &&
    (state.resolved >= state.planned ||
      (state.requiredCorrect !== null && state.correct >= state.requiredCorrect));

  const fixtures = [
    { planned: 4, correct: 0, resolved: 0, requiredCorrect: null },
    { planned: 4, correct: 2, resolved: 2, requiredCorrect: null },
    { planned: 4, correct: 4, resolved: 4, requiredCorrect: null },
    { planned: 4, correct: 0, resolved: 4, requiredCorrect: null }, // all wrong, resolved
    { planned: 4, correct: 1, resolved: 3, requiredCorrect: 2 },
    { planned: 4, correct: 2, resolved: 2, requiredCorrect: 2 }, // early clear
    { planned: 4, correct: 1, resolved: 4, requiredCorrect: 2 }, // exhausted below target
    { planned: 5, correct: 0, resolved: 1, requiredCorrect: 3 },
    { planned: 1, correct: 1, resolved: 1, requiredCorrect: null },
  ];

  for (const state of fixtures) {
    it(`hp===0 ⇔ satisfied for ${JSON.stringify(state)}`, () => {
      const { hp, maxHp } = enemyHpFor(state);
      expect(hp === 0).toBe(satisfied(state));
      expect(maxHp).toBe(state.requiredCorrect ?? state.planned);
      expect(hp).toBeGreaterThanOrEqual(0);
      expect(hp).toBeLessThanOrEqual(maxHp);
    });
  }

  it("a correct answer lands a hit; a wrong resolution wears the enemy", () => {
    const fresh = enemyHpFor({ planned: 3, correct: 0, resolved: 0, requiredCorrect: null });
    const afterHit = enemyHpFor({ planned: 3, correct: 1, resolved: 1, requiredCorrect: null });
    const afterWear = enemyHpFor({ planned: 3, correct: 0, resolved: 1, requiredCorrect: null });
    expect(fresh.hp).toBe(3);
    expect(afterHit.hp).toBe(2);
    expect(afterWear.hp).toBe(2);
  });
});

describe("extraAttemptsByNode", () => {
  it("maps SHIELD spends only, accumulating per node", () => {
    const spends: PowerSpendRow[] = [
      { activityNodeId: "a", kind: "SHIELD" },
      { activityNodeId: "a", kind: "FIFTY_FIFTY" },
      { activityNodeId: "b", kind: "SKIP" },
    ];
    const map = extraAttemptsByNode(spends);
    expect(map.get("a")).toBe(1);
    expect(map.has("b")).toBe(false);
  });
});

describe("fiftyFiftyEligible", () => {
  it("accepts only MCQ_SINGLE with at least 3 options", () => {
    expect(
      fiftyFiftyEligible({
        kind: "MCQ_SINGLE",
        options: [{ id: "a" }, { id: "b" }, { id: "c" }],
      }),
    ).toBe(true);
    expect(
      fiftyFiftyEligible({ kind: "MCQ_SINGLE", options: [{ id: "a" }, { id: "b" }] }),
    ).toBe(false);
    for (const kind of [
      "MCQ_MULTI",
      "TRUE_FALSE",
      "NUMERIC",
      "SHORT_TEXT",
      "ORDERING",
      "MATCHING",
    ]) {
      expect(fiftyFiftyEligible({ kind })).toBe(false);
    }
  });
});

describe("pickFiftyFiftyEliminations", () => {
  function mcq(optionCount: number, correctIndex = 0): McqSingleContent {
    return {
      kind: "MCQ_SINGLE",
      options: Array.from({ length: optionCount }, (_, i) => ({
        id: `opt-${i}`,
        text: `Option ${i}`,
      })),
      correctOptionId: `opt-${correctIndex}`,
      shuffleOptions: true,
    };
  }

  it("never eliminates the correct option and always leaves a wrong one (leak check)", () => {
    for (let optionCount = 3; optionCount <= 8; optionCount += 1) {
      for (let correctIndex = 0; correctIndex < optionCount; correctIndex += 1) {
        for (let seedIndex = 0; seedIndex < 12; seedIndex += 1) {
          const content = mcq(optionCount, correctIndex);
          const eliminated = pickFiftyFiftyEliminations(
            content,
            `session-${seedIndex}:5050:node`,
          );
          const wrongCount = optionCount - 1;
          expect(eliminated).not.toContain(content.correctOptionId);
          expect(eliminated.length).toBe(
            Math.min(Math.max(1, Math.ceil(wrongCount / 2)), wrongCount - 1),
          );
          // At least one wrong option must survive — the answer is never
          // derivable from the eliminations.
          expect(wrongCount - eliminated.length).toBeGreaterThanOrEqual(1);
          expect(new Set(eliminated).size).toBe(eliminated.length);
        }
      }
    }
  });

  it("is deterministic per seed and varies across seeds", () => {
    const content = mcq(6, 2);
    const first = pickFiftyFiftyEliminations(content, "seed-a");
    const second = pickFiftyFiftyEliminations(content, "seed-a");
    expect(first).toEqual(second);
    const seeds = Array.from({ length: 20 }, (_, i) =>
      pickFiftyFiftyEliminations(content, `seed-${i}`).join(","),
    );
    expect(new Set(seeds).size).toBeGreaterThan(1);
  });
});

describe("defaultEnemyFor", () => {
  it("is stable per quest id and always a real creature", () => {
    const first = defaultEnemyFor("quest-abc");
    const second = defaultEnemyFor("quest-abc");
    expect(first).toEqual(second);
    expect(BESTIARY_KEYS).toContain(first.bestiaryKey);
    expect(first.name.length).toBeGreaterThan(0);
  });

  it("spreads across the roster", () => {
    const keys = new Set(
      Array.from({ length: 40 }, (_, i) => defaultEnemyFor(`quest-${i}`).bestiaryKey),
    );
    expect(keys.size).toBeGreaterThan(2);
  });
});
