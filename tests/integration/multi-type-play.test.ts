import { beforeEach, describe, expect, it } from "vitest";

import { prisma } from "@/lib/prisma";
import { createGame } from "@/modules/games/service";
import { loadDefinition } from "@/modules/publishing/definition";
import { publishGame } from "@/modules/publishing/service";
import { createQuestion } from "@/modules/questions/service";
import type { AuthorContent } from "@/modules/questions/schemas";
import { startSession, submitResponse } from "@/modules/runtime/service";
import { createTestCreator, createTestLearner, truncateAll } from "./helpers/db";

beforeEach(async () => {
  await truncateAll();
});

const PAYLOADS: { stem: string; points: number; typePayload: AuthorContent }[] = [
  {
    stem: "Which planets are rocky?",
    points: 10,
    typePayload: {
      kind: "MCQ_MULTI",
      options: [
        { text: "Mercury" },
        { text: "Venus" },
        { text: "Jupiter" },
        { text: "Saturn" },
      ],
      correctIndexes: [0, 1],
      shuffleOptions: true,
      partialCredit: true,
    },
  },
  {
    stem: "Light travels faster than sound.",
    points: 5,
    typePayload: {
      kind: "TRUE_FALSE",
      correctValue: true,
      trueLabel: "True",
      falseLabel: "False",
    },
  },
  {
    stem: "Boiling point of water at sea level (°C)?",
    points: 10,
    typePayload: {
      kind: "NUMERIC",
      correctValue: 100,
      tolerance: 0.5,
      toleranceType: "absolute",
      unitLabel: "°C",
    },
  },
  {
    stem: "Chemical symbol for gold?",
    points: 5,
    typePayload: {
      kind: "SHORT_TEXT",
      acceptedAnswers: ["Au"],
      caseSensitive: false,
    },
  },
  {
    stem: "Order the planets from the sun.",
    points: 15,
    typePayload: {
      kind: "ORDERING",
      items: [
        { text: "Mercury" },
        { text: "Venus" },
        { text: "Earth" },
        { text: "Mars" },
      ],
    },
  },
  {
    stem: "Match the organ to its function.",
    points: 15,
    typePayload: {
      kind: "MATCHING",
      pairs: [
        { left: "Heart", right: "Pumps blood" },
        { left: "Lungs", right: "Gas exchange" },
        { left: "Kidneys", right: "Filter blood" },
      ],
      partialCredit: true,
    },
  },
];

describe("multi-type end-to-end play", () => {
  it("publishes and grades every question type through the real stack", async () => {
    const creator = await createTestCreator();
    const game = await createGame(creator.id, {
      title: "Type Gauntlet",
      subject: "General science",
      audience: "Everyone",
      description: "One of each question type.",
      themeKey: "deep-space",
    });

    for (const payload of PAYLOADS) {
      await createQuestion(creator.id, {
        gameId: game.id,
        stem: payload.stem,
        explanation: "",
        hint: "",
        difficulty: 2,
        points: payload.points,
        tags: [],
        image: null,
        audio: null,
        typePayload: payload.typePayload,
      });
    }

    const published = await publishGame(creator.id, game.id);
    expect(published.ok).toBe(true);

    const stored = await prisma.game.findUniqueOrThrow({
      where: { id: game.id },
      include: { currentVersion: true },
    });
    const definition = loadDefinition(stored.currentVersion!.definition);
    expect(definition.totals.activities).toBe(6);
    expect(definition.totals.maxScore).toBe(60);

    const learner = await createTestLearner();
    const session = await startSession({
      slug: stored.slug,
      learnerId: learner.id,
    });

    // The player payload never contains grading data for ANY type.
    const serialized = JSON.stringify(session.playerView);
    for (const secret of [
      "correctOptionId",
      "correctOptionIds",
      "correctValue",
      "acceptedAnswers",
      "tolerance",
    ]) {
      expect(serialized).not.toContain(secret);
    }

    const nodes = definition.chapters
      .flatMap((c) => c.quests)
      .flatMap((q) => q.activities);

    let expectedScore = 0;
    for (const node of nodes) {
      const content = node.question.content;
      const submit = (answer: unknown) =>
        submitResponse(session.sessionId, learner.anonymousKey, {
          idempotencyKey: crypto.randomUUID(),
          activityNodeId: node.id,
          questionVersionId: node.question.questionVersionId,
          answer,
        });

      switch (content.kind) {
        case "MCQ_MULTI": {
          // One correct + one wrong pick with partial credit:
          // (1 hit - 1 miss) / 2 correct = 0 → 0 points.
          const wrong = content.options.find(
            (o) => !content.correctOptionIds.includes(o.id),
          )!;
          const result = await submit({
            selectedOptionIds: [content.correctOptionIds[0]!, wrong.id],
          });
          expect(result.correctness).toBe(0);
          break;
        }
        case "TRUE_FALSE": {
          const result = await submit({ value: content.correctValue });
          expect(result.isCorrect).toBe(true);
          expectedScore += node.question.points;
          break;
        }
        case "NUMERIC": {
          // Inside tolerance.
          const result = await submit({ value: content.correctValue + 0.4 });
          expect(result.isCorrect).toBe(true);
          expectedScore += node.question.points;
          break;
        }
        case "SHORT_TEXT": {
          const result = await submit({ text: "  au " });
          expect(result.isCorrect).toBe(true);
          expectedScore += node.question.points;
          break;
        }
        case "ORDERING": {
          const result = await submit({
            orderedIds: content.items.map((item) => item.id),
          });
          expect(result.isCorrect).toBe(true);
          expectedScore += node.question.points;
          break;
        }
        case "MATCHING": {
          // One of three correct with partial credit → 1/3 of 15 = 5.
          const [p1, p2, p3] = content.pairs;
          const result = await submit({
            matches: {
              [p1!.leftId]: p1!.rightId,
              [p2!.leftId]: p3!.rightId,
              [p3!.leftId]: p2!.rightId,
            },
          });
          expect(result.isCorrect).toBe(false);
          expect(result.pointsAwarded).toBe(5);
          expectedScore += 5;
          break;
        }
        case "MCQ_SINGLE":
          break;
      }
    }

    const finished = await prisma.gameSession.findUniqueOrThrow({
      where: { id: session.sessionId },
    });
    expect(finished.status).toBe("COMPLETED");
    expect(finished.score).toBe(expectedScore);
    expect(finished.answeredCount).toBe(6);
  });
});
