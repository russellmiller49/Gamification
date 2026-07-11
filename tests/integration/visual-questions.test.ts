import { beforeEach, describe, expect, it } from "vitest";

import { prisma } from "@/lib/prisma";
import { createGame } from "@/modules/games/service";
import { uploadImage } from "@/modules/media/service";
import { loadDefinition } from "@/modules/publishing/definition";
import { publishGame } from "@/modules/publishing/service";
import { validateGameForPublish } from "@/modules/publishing/validation";
import { getGameWithStructure } from "@/modules/games/service";
import { createQuestion } from "@/modules/questions/service";
import { startSession, submitResponse } from "@/modules/runtime/service";
import { createTestCreator, createTestLearner, truncateAll } from "./helpers/db";

beforeEach(async () => {
  await truncateAll();
});

// 1x1 transparent PNG.
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==",
  "base64",
);

describe("HOTSPOT + LABELING end-to-end", () => {
  it("publishes, plays, and grades visual questions with an image", async () => {
    const creator = await createTestCreator();
    const asset = await uploadImage(creator.id, {
      fileName: "diagram.png",
      mimeType: "image/png",
      bytes: PNG,
      altText: "A labeled diagram",
    });
    const game = await createGame(creator.id, {
      title: "Anatomy Lab",
      subject: "Biology",
      audience: "Students",
      description: "Visual questions.",
      themeKey: "classic",
    });
    const quest = await prisma.quest.findFirstOrThrow({
      where: { chapter: { gameId: game.id } },
    });

    await createQuestion(creator.id, {
      gameId: game.id,
      questId: quest.id,
      stem: "Click the nucleus.",
      explanation: "",
      hint: "",
      difficulty: 2,
      points: 10,
      tags: [],
      image: { assetId: asset.id, altText: "A cell" },
      audio: null,
      typePayload: {
        kind: "HOTSPOT",
        regions: [
          { label: "Nucleus", x: 40, y: 40, width: 20, height: 20, correct: true },
          { label: "Wall", x: 0, y: 0, width: 10, height: 10, correct: false },
        ],
      },
    });
    await createQuestion(creator.id, {
      gameId: game.id,
      questId: quest.id,
      stem: "Label each organ.",
      explanation: "",
      hint: "",
      difficulty: 2,
      points: 15,
      tags: [],
      image: { assetId: asset.id, altText: "Organs" },
      audio: null,
      typePayload: {
        kind: "LABELING",
        pins: [
          { label: "Heart", x: 30, y: 40 },
          { label: "Lung", x: 60, y: 55 },
        ],
        partialCredit: true,
      },
    });

    const published = await publishGame(creator.id, game.id);
    expect(published.ok).toBe(true);

    const stored = await prisma.game.findUniqueOrThrow({
      where: { id: game.id },
      include: { currentVersion: true },
    });
    const definition = loadDefinition(stored.currentVersion!.definition);
    const learner = await createTestLearner();
    const session = await startSession({
      slug: stored.slug,
      learnerId: learner.id,
    });

    const nodes = definition.chapters[0]!.quests[0]!.activities;
    let expectedScore = 0;
    for (const node of nodes) {
      const content = node.question.content;
      const base = {
        idempotencyKey: crypto.randomUUID(),
        activityNodeId: node.id,
        questionVersionId: node.question.questionVersionId,
      };
      if (content.kind === "HOTSPOT") {
        const region = content.regions.find((r) => r.correct)!;
        const result = await submitResponse(
          session.sessionId,
          learner.anonymousKey,
          {
            ...base,
            answer: { x: region.x + region.width / 2, y: region.y + region.height / 2 },
          },
        );
        expect(result.isCorrect).toBe(true);
        expectedScore += node.question.points;
      } else if (content.kind === "LABELING") {
        const assignments: Record<string, string> = {};
        for (const pin of content.pins) {
          assignments[pin.pinId] = pin.labelId;
        }
        const result = await submitResponse(
          session.sessionId,
          learner.anonymousKey,
          { ...base, answer: { assignments } },
        );
        expect(result.isCorrect).toBe(true);
        expectedScore += node.question.points;
      }
    }

    const finished = await prisma.gameSession.findUniqueOrThrow({
      where: { id: session.sessionId },
    });
    expect(finished.status).toBe("COMPLETED");
    expect(finished.score).toBe(expectedScore);
  });

  it("blocks publishing a hotspot question with no image", async () => {
    const creator = await createTestCreator();
    const game = await createGame(creator.id, {
      title: "Broken Visual",
      subject: "Biology",
      audience: "Students",
      description: "",
      themeKey: "classic",
    });
    const quest = await prisma.quest.findFirstOrThrow({
      where: { chapter: { gameId: game.id } },
    });
    await createQuestion(creator.id, {
      gameId: game.id,
      questId: quest.id,
      stem: "Click the thing (no image).",
      explanation: "",
      hint: "",
      difficulty: 2,
      points: 10,
      tags: [],
      image: null,
      audio: null,
      typePayload: {
        kind: "HOTSPOT",
        regions: [
          { label: "Thing", x: 40, y: 40, width: 20, height: 20, correct: true },
        ],
      },
    });

    const draft = await getGameWithStructure(creator.id, game.id);
    const codes = validateGameForPublish(draft).map((issue) => issue.code);
    expect(codes).toContain("MEDIA_QUESTION_NEEDS_IMAGE");
  });
});
