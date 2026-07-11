import { beforeEach, describe, expect, it } from "vitest";

import { prisma } from "@/lib/prisma";
import { loadDefinition } from "@/modules/publishing/definition";
import { publishGame, rollbackGame } from "@/modules/publishing/service";
import { updateQuestion } from "@/modules/questions/service";
import { startSession, submitResponse } from "@/modules/runtime/service";
import {
  createGameWithQuestions,
  createTestLearner,
  truncateAll,
} from "./helpers/db";

beforeEach(async () => {
  await truncateAll();
});

describe("republish and versioning", () => {
  it("cuts a new question version on edit, keeps v1 sessions grading against v1", async () => {
    const { creatorId, gameId, questionIds } = await createGameWithQuestions();
    await publishGame(creatorId, gameId);

    const game = await prisma.game.findUniqueOrThrow({
      where: { id: gameId },
      include: { currentVersion: true },
    });
    const v1Definition = loadDefinition(game.currentVersion!.definition);
    const v1Activity = v1Definition.chapters[0]!.quests[0]!.activities[0]!;

    // Learner starts on v1.
    const learner = await createTestLearner();
    const v1Session = await startSession({
      slug: game.slug,
      learnerId: learner.id,
    });

    // Creator edits the first question and republishes.
    const editedQuestionId = questionIds[0]!;
    await updateQuestion(creatorId, {
      questionId: editedQuestionId,
      stem: "What is 3 + 3?",
      explanation: "Three plus three equals six.",
      hint: "",
      difficulty: 1,
      points: 10,
      tags: [],
      image: null,
      audio: null,
      typePayload: {
        kind: "MCQ_SINGLE",
        options: [{ text: "5" }, { text: "6" }, { text: "7" }],
        correctIndex: 1,
        shuffleOptions: true,
      },
    });
    const republished = await publishGame(creatorId, gameId);
    expect(republished.ok).toBe(true);
    if (republished.ok) {
      expect(republished.versionNumber).toBe(2);
    }

    // The edited question now has two immutable versions.
    const versions = await prisma.questionVersion.findMany({
      where: { questionId: editedQuestionId },
      orderBy: { versionNumber: "asc" },
    });
    expect(versions).toHaveLength(2);

    // The in-flight v1 session still accepts and grades v1 submissions.
    const v1Content = v1Activity.question.content;
    if (v1Content.kind !== "MCQ_SINGLE") {
      throw new Error("fixture expects MCQ_SINGLE");
    }
    const result = await submitResponse(
      v1Session.sessionId,
      learner.anonymousKey,
      {
        idempotencyKey: crypto.randomUUID(),
        activityNodeId: v1Activity.id,
        questionVersionId: v1Activity.question.questionVersionId,
        answer: { selectedOptionId: v1Content.correctOptionId },
      },
    );
    expect(result.isCorrect).toBe(true);

    // The response is pinned to the v1 QuestionVersion.
    const response = await prisma.questionResponse.findFirstOrThrow({
      where: { sessionId: v1Session.sessionId },
    });
    expect(response.questionVersionId).toBe(
      v1Activity.question.questionVersionId,
    );

    // A new learner gets the v2 content.
    const learner2 = await createTestLearner();
    const v2Session = await startSession({
      slug: game.slug,
      learnerId: learner2.id,
    });
    const serialized = JSON.stringify(v2Session.playerView);
    expect(serialized).toContain("What is 3 + 3?");
  });

  it("rejects submissions with a mismatched question version", async () => {
    const { creatorId, gameId } = await createGameWithQuestions();
    await publishGame(creatorId, gameId);
    const game = await prisma.game.findUniqueOrThrow({
      where: { id: gameId },
      include: { currentVersion: true },
    });
    const definition = loadDefinition(game.currentVersion!.definition);
    const activity = definition.chapters[0]!.quests[0]!.activities[0]!;

    const learner = await createTestLearner();
    const session = await startSession({
      slug: game.slug,
      learnerId: learner.id,
    });

    const activityContent = activity.question.content;
    if (activityContent.kind !== "MCQ_SINGLE") {
      throw new Error("fixture expects MCQ_SINGLE");
    }
    await expect(
      submitResponse(session.sessionId, learner.anonymousKey, {
        idempotencyKey: crypto.randomUUID(),
        activityNodeId: activity.id,
        questionVersionId: "stale-version-id",
        answer: { selectedOptionId: activityContent.correctOptionId },
      }),
    ).rejects.toMatchObject({ code: "VERSION_MISMATCH" });
  });

  it("rolls back the live pointer to an earlier version", async () => {
    const { creatorId, gameId } = await createGameWithQuestions();
    await publishGame(creatorId, gameId);
    await publishGame(creatorId, gameId);

    let game = await prisma.game.findUniqueOrThrow({
      where: { id: gameId },
      include: { currentVersion: true },
    });
    expect(game.currentVersion!.versionNumber).toBe(2);

    await rollbackGame(creatorId, gameId, 1);
    game = await prisma.game.findUniqueOrThrow({
      where: { id: gameId },
      include: { currentVersion: true },
    });
    expect(game.currentVersion!.versionNumber).toBe(1);
    expect(game.status).toBe("PUBLISHED");
  });
});
