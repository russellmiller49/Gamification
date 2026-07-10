import { describe, expect, it } from "vitest";

import type { GameDefinition } from "@/modules/publishing/definition";
import { toPlayerView } from "@/modules/runtime/player-view";

function definition(shuffle: boolean): GameDefinition {
  return {
    schemaVersion: 1,
    game: {
      gameId: "g1",
      title: "Game",
      slug: "game",
      subject: "Math",
      audience: "Kids",
      description: "",
      themeKey: "classic",
    },
    totals: { chapters: 1, quests: 1, activities: 1, maxScore: 10, maxXp: 50 },
    chapters: [
      {
        id: "ch1",
        title: "Chapter",
        description: "",
        order: 0,
        quests: [
          {
            id: "q1",
            title: "Quest",
            description: "",
            order: 0,
            xpReward: 50,
            activities: [
              {
                id: "act1",
                type: "QUESTION",
                order: 0,
                question: {
                  questionId: "qq1",
                  questionVersionId: "qv1",
                  versionNumber: 1,
                  type: "MCQ_SINGLE",
                  stem: "Pick A",
                  explanation: "Secret explanation",
                  difficulty: 1,
                  points: 10,
                  options: [
                    { id: "a", text: "A" },
                    { id: "b", text: "B" },
                    { id: "c", text: "C" },
                    { id: "d", text: "D" },
                  ],
                  correctOptionId: "a",
                  shuffleOptions: shuffle,
                },
              },
            ],
          },
        ],
      },
    ],
  };
}

describe("toPlayerView", () => {
  it("never serializes correct answers or explanations", () => {
    const view = toPlayerView(definition(true), "session-1");
    const serialized = JSON.stringify(view);
    expect(serialized).not.toContain("correctOptionId");
    expect(serialized).not.toContain("Secret explanation");
    expect(serialized).not.toContain("shuffleOptions");
  });

  it("keeps every option exactly once when shuffling", () => {
    const view = toPlayerView(definition(true), "session-1");
    const options =
      view.chapters[0]!.quests[0]!.activities[0]!.question.options;
    expect(options.map((o) => o.id).sort()).toEqual(["a", "b", "c", "d"]);
  });

  it("shuffles deterministically per session seed", () => {
    const a1 = toPlayerView(definition(true), "session-1");
    const a2 = toPlayerView(definition(true), "session-1");
    expect(a1).toEqual(a2);
  });

  it("varies shuffles across sessions (some seed pair differs)", () => {
    const orders = new Set(
      ["s1", "s2", "s3", "s4", "s5", "s6"].map((seed) =>
        toPlayerView(definition(true), seed)
          .chapters[0]!.quests[0]!.activities[0]!.question.options.map(
            (o) => o.id,
          )
          .join(","),
      ),
    );
    expect(orders.size).toBeGreaterThan(1);
  });

  it("preserves authored order when shuffling is disabled", () => {
    const view = toPlayerView(definition(false), "session-1");
    const options =
      view.chapters[0]!.quests[0]!.activities[0]!.question.options;
    expect(options.map((o) => o.id)).toEqual(["a", "b", "c", "d"]);
  });
});
