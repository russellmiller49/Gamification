import { describe, expect, it } from "vitest";

import {
  compileGameDefinition,
  type CompileGameInput,
} from "@/modules/publishing/compiler";
import type { QuestionSnapshot } from "@/modules/questions/content-schemas";

function snapshot(points: number): QuestionSnapshot {
  return {
    type: "MCQ_SINGLE",
    stem: "Stem?",
    explanation: "Because.",
    hint: null,
    difficulty: 2,
    points,
    image: null,
    audio: null,
    content: {
      kind: "MCQ_SINGLE",
      options: [
        { id: "a", text: "A" },
        { id: "b", text: "B" },
      ],
      correctOptionId: "a",
      shuffleOptions: true,
    },
  };
}

function input(): CompileGameInput {
  return {
    game: {
      id: "game1",
      title: "Game",
      slug: "game",
      subject: "Math",
      audience: "Kids",
      description: "",
      themeKey: "classic",
    },
    chapters: [
      {
        id: "ch2",
        title: "Second",
        description: "",
        orderIndex: 5,
        quests: [
          {
            id: "q2",
            title: "Quest 2",
            description: "",
            orderIndex: 0,
            xpReward: 30,
            activities: [
              { id: "act3", type: "QUESTION", orderIndex: 0, questionId: "qq2" },
            ],
          },
        ],
      },
      {
        id: "ch1",
        title: "First",
        description: "",
        orderIndex: 1,
        quests: [
          {
            id: "q1",
            title: "Quest 1",
            description: "",
            orderIndex: 0,
            xpReward: 50,
            activities: [
              // Deliberately out of order.
              { id: "act2", type: "QUESTION", orderIndex: 9, questionId: "qq2" },
              { id: "act1", type: "QUESTION", orderIndex: 2, questionId: "qq1" },
            ],
          },
        ],
      },
    ],
    questionVersions: new Map([
      [
        "qq1",
        { questionVersionId: "qv1", versionNumber: 1, snapshot: snapshot(10) },
      ],
      [
        "qq2",
        { questionVersionId: "qv2", versionNumber: 3, snapshot: snapshot(15) },
      ],
    ]),
  };
}

describe("compileGameDefinition", () => {
  it("sorts chapters and activities by orderIndex and normalizes order", () => {
    const definition = compileGameDefinition(input());
    expect(definition.chapters.map((c) => c.id)).toEqual(["ch1", "ch2"]);
    expect(definition.chapters[0]!.order).toBe(0);
    const activities = definition.chapters[0]!.quests[0]!.activities;
    expect(activities.map((a) => a.id)).toEqual(["act1", "act2"]);
    expect(activities.map((a) => a.order)).toEqual([0, 1]);
  });

  it("computes totals from the compiled tree", () => {
    const definition = compileGameDefinition(input());
    expect(definition.totals).toEqual({
      chapters: 2,
      quests: 2,
      activities: 3,
      maxScore: 10 + 15 + 15,
      maxXp: 80,
    });
  });

  it("wires question versions into activity nodes", () => {
    const definition = compileGameDefinition(input());
    const node = definition.chapters[1]!.quests[0]!.activities[0]!;
    expect(node.question.questionVersionId).toBe("qv2");
    expect(node.question.versionNumber).toBe(3);
    expect(node.question.points).toBe(15);
  });

  it("is deterministic for identical input", () => {
    const a = JSON.stringify(compileGameDefinition(input()));
    const b = JSON.stringify(compileGameDefinition(input()));
    expect(a).toBe(b);
  });

  it("throws when a question version is missing", () => {
    const bad = input();
    bad.questionVersions.delete("qq1");
    expect(() => compileGameDefinition(bad)).toThrow(/no QuestionVersion/);
  });

  it("drops non-question activities and empty quests defensively", () => {
    const withEmpty = input();
    withEmpty.chapters.push({
      id: "ch3",
      title: "Empty",
      description: "",
      orderIndex: 10,
      quests: [
        {
          id: "q3",
          title: "No activities",
          description: "",
          orderIndex: 0,
          xpReward: 10,
          activities: [],
        },
      ],
    });
    const definition = compileGameDefinition(withEmpty);
    expect(definition.chapters.map((c) => c.id)).toEqual(["ch1", "ch2"]);
  });
});
