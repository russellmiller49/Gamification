import { describe, expect, it } from "vitest";

import type { GameDefinition } from "@/modules/publishing/definition";
import {
  allQuestsSatisfied,
  buildActivityPlan,
  computeQuestStates,
  filterViewToPlan,
  fullPlan,
  planTotal,
} from "@/modules/runtime/plan";
import { toPlayerView } from "@/modules/runtime/player-view";

function mcqQuestion(id: string) {
  return {
    questionId: `q-${id}`,
    questionVersionId: `qv-${id}`,
    versionNumber: 1,
    type: "MCQ_SINGLE" as const,
    stem: `Question ${id}`,
    explanation: null,
    hint: null,
    difficulty: 1,
    points: 10,
    image: null,
    audio: null,
    content: {
      kind: "MCQ_SINGLE" as const,
      options: [
        { id: "a", text: "A" },
        { id: "b", text: "B" },
      ],
      correctOptionId: "a",
      shuffleOptions: false,
    },
  };
}

function definition(
  quests: {
    id: string;
    activityIds: string[];
    questionCount?: number | null;
    requiredCorrect?: number | null;
    maxAttempts?: number;
    xpReward?: number;
  }[],
): GameDefinition {
  return {
    schemaVersion: 2,
    game: {
      gameId: "g1",
      title: "Game",
      slug: "game",
      subject: "S",
      audience: "A",
      description: "",
      themeKey: "classic",
      themeConfig: {
        accentColor: null,
        backgroundColor: null,
        xpLabel: null,
        completionMessage: null,
      },
      map: null,
      mechanics: {
        showXp: true,
        levels: { enabled: false, thresholds: [{ name: "Novice", xp: 0 }] },
        focusModeEnabled: false,
        battle: { enabled: false },
      },
    },
    totals: {
      chapters: 1,
      quests: quests.length,
      activities: quests.reduce((sum, q) => sum + q.activityIds.length, 0),
      maxScore: 0,
      maxXp: 0,
    },
    chapters: [
      {
        id: "ch1",
        title: "Chapter",
        description: "",
        order: 0,
        quests: quests.map((quest, index) => ({
          id: quest.id,
          title: `Quest ${quest.id}`,
          description: "",
          order: index,
          xpReward: quest.xpReward ?? 50,
          encounter: {
            questionCount: quest.questionCount ?? null,
            requiredCorrect: quest.requiredCorrect ?? null,
            maxAttempts: quest.maxAttempts ?? 1,
            enemy: null,
          },
          video: null,
          activities: quest.activityIds.map((activityId, order) => ({
            id: activityId,
            type: "QUESTION" as const,
            order,
            question: mcqQuestion(activityId),
          })),
        })),
      },
    ],
  };
}

describe("buildActivityPlan", () => {
  it("plans every activity when questionCount is null", () => {
    const def = definition([{ id: "q1", activityIds: ["a1", "a2", "a3"] }]);
    const plan = buildActivityPlan(def, "seed");
    expect(plan.q1).toEqual(["a1", "a2", "a3"]);
    expect(planTotal(plan)).toBe(3);
  });

  it("selects a stable random subset in authored order", () => {
    const def = definition([
      { id: "q1", activityIds: ["a1", "a2", "a3", "a4", "a5"], questionCount: 3 },
    ]);
    const planA = buildActivityPlan(def, "session-1");
    const planB = buildActivityPlan(def, "session-1");
    expect(planA).toEqual(planB); // stable per session
    expect(planA.q1).toHaveLength(3);
    // Authored order preserved among the picked subset.
    const indices = planA.q1!.map((id) =>
      ["a1", "a2", "a3", "a4", "a5"].indexOf(id),
    );
    expect([...indices].sort((x, y) => x - y)).toEqual(indices);
  });

  it("varies subsets across sessions", () => {
    const def = definition([
      { id: "q1", activityIds: ["a1", "a2", "a3", "a4", "a5"], questionCount: 2 },
    ]);
    const picks = new Set(
      Array.from({ length: 12 }, (_, i) =>
        buildActivityPlan(def, `session-${i}`).q1!.join(","),
      ),
    );
    expect(picks.size).toBeGreaterThan(1);
  });

  it("clamps questionCount above the pool size", () => {
    const def = definition([
      { id: "q1", activityIds: ["a1", "a2"], questionCount: 9 },
    ]);
    expect(buildActivityPlan(def, "s").q1).toEqual(["a1", "a2"]);
  });
});

describe("computeQuestStates", () => {
  const def = definition([
    { id: "q1", activityIds: ["a1", "a2", "a3"], requiredCorrect: 2 },
  ]);
  const plan = fullPlan(def);

  it("satisfies early once requiredCorrect is reached", () => {
    const states = computeQuestStates(def, plan, [
      { activityNodeId: "a1", isCorrect: true },
      { activityNodeId: "a2", isCorrect: true },
    ]);
    expect(states[0]).toMatchObject({
      satisfied: true,
      correct: 2,
      answered: 2,
      planned: 3,
    });
  });

  it("never dead-ends: answering everything satisfies regardless of score", () => {
    const states = computeQuestStates(def, plan, [
      { activityNodeId: "a1", isCorrect: false },
      { activityNodeId: "a2", isCorrect: false },
      { activityNodeId: "a3", isCorrect: false },
    ]);
    expect(states[0]!.satisfied).toBe(true);
    expect(allQuestsSatisfied(states)).toBe(true);
  });

  it("stays unsatisfied while questions remain and the bar is unmet", () => {
    const states = computeQuestStates(def, plan, [
      { activityNodeId: "a1", isCorrect: false },
    ]);
    expect(states[0]!.satisfied).toBe(false);
  });

  it("a shield (extraAttempts) keeps an exhausted node unresolved", () => {
    const singleTry = definition([
      { id: "q1", activityIds: ["a1", "a2"], maxAttempts: 1 },
    ]);
    const singlePlan = fullPlan(singleTry);
    const responses = [
      { activityNodeId: "a1", isCorrect: false },
      { activityNodeId: "a2", isCorrect: false },
    ];
    // Without the shield both nodes are resolved → quest satisfied.
    const bare = computeQuestStates(singleTry, singlePlan, responses);
    expect(bare[0]).toMatchObject({ resolved: 2, satisfied: true });
    // A shield on a1 leaves it open for the granted retry.
    const shielded = computeQuestStates(
      singleTry,
      singlePlan,
      responses,
      new Map([["a1", 1]]),
    );
    expect(shielded[0]).toMatchObject({ resolved: 1, satisfied: false });
  });
});

describe("filterViewToPlan", () => {
  it("drops unplanned activities from the player view", () => {
    const def = definition([
      { id: "q1", activityIds: ["a1", "a2", "a3"], questionCount: 2 },
    ]);
    const plan = buildActivityPlan(def, "seed-x");
    const view = filterViewToPlan(toPlayerView(def, "seed-x"), plan);
    const activityIds = view.chapters[0]!.quests[0]!.activities.map((a) => a.id);
    expect(activityIds).toEqual(plan.q1);
  });
});
