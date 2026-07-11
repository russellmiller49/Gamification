import { beforeEach, describe, expect, it } from "vitest";

import { prisma } from "@/lib/prisma";
import { DEFAULT_ENCOUNTER } from "@/modules/games/encounter";
import { updateQuest } from "@/modules/games/outline-service";
import { createGame } from "@/modules/games/service";
import { uploadMedia } from "@/modules/media/service";
import { loadDefinition } from "@/modules/publishing/definition";
import { publishGame } from "@/modules/publishing/service";
import { createQuestion } from "@/modules/questions/service";
import { startSession, submitResponse } from "@/modules/runtime/service";
import { createTestCreator, createTestLearner, truncateAll } from "./helpers/db";

beforeEach(async () => {
  await truncateAll();
});

describe("video lesson end-to-end", () => {
  it("compiles the video config, exposes it to the player, and still grades the bound question", async () => {
    const creator = await createTestCreator();
    const video = await uploadMedia(creator.id, {
      kind: "VIDEO",
      fileName: "lesson.mp4",
      mimeType: "video/mp4",
      bytes: Buffer.from("fake-mp4-bytes"),
    });

    const game = await createGame(creator.id, {
      title: "Video Course",
      subject: "Science",
      audience: "Students",
      description: "A lesson with a timed question.",
      themeKey: "classic",
    });
    const quest = await prisma.quest.findFirstOrThrow({
      where: { chapter: { gameId: game.id } },
    });

    await createQuestion(creator.id, {
      gameId: game.id,
      questId: quest.id,
      stem: "What did the video explain?",
      explanation: "",
      hint: "",
      difficulty: 1,
      points: 10,
      tags: [],
      image: null,
      audio: null,
      typePayload: {
        kind: "MCQ_SINGLE",
        options: [
          { text: "The answer" },
          { text: "A distractor" },
        ],
        correctIndex: 0,
        shuffleOptions: false,
      },
    });

    const activity = await prisma.activity.findFirstOrThrow({
      where: { questId: quest.id },
    });

    await updateQuest(creator.id, quest.id, {
      title: quest.title,
      description: quest.description,
      xpReward: quest.xpReward,
      encounterConfig: DEFAULT_ENCOUNTER,
      videoConfig: {
        assetId: video.id,
        captionsAssetId: null,
        transcript: "The narration text.",
        checkpoints: [{ activityId: activity.id, timeSeconds: 5 }],
      },
    });

    const published = await publishGame(creator.id, game.id);
    expect(published.ok).toBe(true);

    // 1. The snapshot carries the video config, bound to the real activity.
    const stored = await prisma.game.findUniqueOrThrow({
      where: { id: game.id },
      include: { currentVersion: true },
    });
    const definition = loadDefinition(stored.currentVersion!.definition);
    const questNode = definition.chapters[0]!.quests[0]!;
    expect(questNode.video).not.toBeNull();
    expect(questNode.video!.assetId).toBe(video.id);
    expect(questNode.video!.transcript).toBe("The narration text.");
    expect(questNode.video!.checkpoints).toEqual([
      { activityId: activity.id, timeSeconds: 5 },
    ]);

    // 2. The player view exposes the video (with a signed URL) — but never a
    //    correct answer.
    const learner = await createTestLearner();
    const payload = await startSession({
      slug: stored.slug,
      learnerId: learner.id,
    });
    const playerQuest = payload.playerView.chapters[0]!.quests[0]!;
    expect(playerQuest.video).not.toBeNull();
    expect(playerQuest.video!.videoAssetId).toBe(video.id);
    expect(typeof playerQuest.video!.videoUrl).toBe("string");
    expect(playerQuest.video!.checkpoints).toEqual([
      { activityId: activity.id, timeSeconds: 5 },
    ]);
    expect(JSON.stringify(payload.playerView)).not.toContain("correctOptionId");

    // 3. The checkpoint-bound question grades exactly like any other question.
    const node = definition.chapters[0]!.quests[0]!.activities[0]!;
    const content = node.question.content;
    if (content.kind !== "MCQ_SINGLE") {
      throw new Error("expected MCQ_SINGLE");
    }
    const result = await submitResponse(
      payload.sessionId,
      learner.anonymousKey,
      {
        idempotencyKey: crypto.randomUUID(),
        activityNodeId: node.id,
        questionVersionId: node.question.questionVersionId,
        answer: { selectedOptionId: content.correctOptionId },
      },
    );
    expect(result.isCorrect).toBe(true);
    expect(result.pointsAwarded).toBe(10);
  });
});
