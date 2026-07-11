import { beforeEach, describe, expect, it } from "vitest";

import { prisma } from "@/lib/prisma";
import { createGame } from "@/modules/games/service";
import {
  createChapter,
  createQuest,
  updateQuest,
} from "@/modules/games/outline-service";
import { loadDefinition } from "@/modules/publishing/definition";
import { publishGame } from "@/modules/publishing/service";
import { createQuestion } from "@/modules/questions/service";
import { startSession, submitResponse } from "@/modules/runtime/service";
import { createTestCreator, createTestLearner, truncateAll } from "./helpers/db";

beforeEach(async () => {
  await truncateAll();
});

async function addMcq(
  creatorId: string,
  gameId: string,
  questId: string,
  stem: string,
  hint?: string,
) {
  return createQuestion(creatorId, {
    gameId,
    questId,
    stem,
    explanation: "",
    hint: hint ?? "",
    difficulty: 1,
    points: 10,
    tags: [],
    image: null,
    audio: null,
    typePayload: {
      kind: "MCQ_SINGLE",
      options: [{ text: "Right" }, { text: "Wrong" }],
      correctIndex: 0,
      shuffleOptions: false,
    },
  });
}

describe("multi-quest encounters", () => {
  it("plays a structured game: plans, early clearing, XP transitions, hints", async () => {
    const creator = await createTestCreator();
    const game = await createGame(creator.id, {
      title: "Structured Game",
      subject: "Testing",
      audience: "Robots",
      description: "",
      themeKey: "classic",
    });

    // Default structure gives Chapter 1 / Quest 1. Add a second chapter with
    // a configured quest.
    const defaultQuest = await prisma.quest.findFirstOrThrow({
      where: { chapter: { gameId: game.id } },
    });
    await updateQuest(creator.id, defaultQuest.id, {
      title: "Warm-up",
      description: "",
      xpReward: 30,
      encounterConfig: { questionCount: null, requiredCorrect: null, maxAttempts: 1, enemy: null },
    });
    const chapter2 = await createChapter(creator.id, game.id, "Chapter 2");
    const bossQuest = await createQuest(creator.id, chapter2.id, "Boss");
    await updateQuest(creator.id, bossQuest.id, {
      title: "Boss",
      description: "",
      xpReward: 100,
      // 3-question pool, asks 2, clears at 1 correct.
      encounterConfig: { questionCount: 2, requiredCorrect: 1, maxAttempts: 1, enemy: null },
    });

    await addMcq(creator.id, game.id, defaultQuest.id, "Warm-up Q1", "Try A");
    await addMcq(creator.id, game.id, bossQuest.id, "Boss Q1");
    await addMcq(creator.id, game.id, bossQuest.id, "Boss Q2");
    await addMcq(creator.id, game.id, bossQuest.id, "Boss Q3");

    const published = await publishGame(creator.id, game.id);
    expect(published.ok).toBe(true);

    const stored = await prisma.game.findUniqueOrThrow({
      where: { id: game.id },
      include: { currentVersion: true },
    });
    const definition = loadDefinition(stored.currentVersion!.definition);
    const bossNode = definition.chapters[1]!.quests[0]!;
    expect(bossNode.encounter).toEqual({
      questionCount: 2,
      requiredCorrect: 1,
      maxAttempts: 1,
      enemy: null,
    });

    const learner = await createTestLearner();
    const session = await startSession({
      slug: stored.slug,
      learnerId: learner.id,
    });

    // The plan asks 2 of 3 boss questions; the player view is filtered to it.
    expect(session.progress.totalActivities).toBe(3); // 1 warm-up + 2 boss
    const bossView = session.playerView.chapters[1]!.quests[0]!;
    expect(bossView.activities).toHaveLength(2);

    // Warm-up: answer with a hint; XP awarded on quest satisfaction.
    const warmupView = session.playerView.chapters[0]!.quests[0]!;
    const warmupActivity = warmupView.activities[0]!;
    const warmupNode = definition.chapters[0]!.quests[0]!.activities[0]!;
    const warmupContent = warmupNode.question.content;
    if (warmupContent.kind !== "MCQ_SINGLE") {
      throw new Error("expected MCQ");
    }
    const warmupResult = await submitResponse(
      session.sessionId,
      learner.anonymousKey,
      {
        idempotencyKey: crypto.randomUUID(),
        activityNodeId: warmupActivity.id,
        questionVersionId: warmupActivity.question.questionVersionId,
        answer: { selectedOptionId: warmupContent.correctOptionId },
        hintUsed: true,
      },
    );
    expect(warmupResult.questJustSatisfied).toMatchObject({
      title: "Warm-up",
      xpAwarded: 30,
    });
    expect(warmupResult.progress.xpEarned).toBe(30);
    expect(warmupResult.progress.completed).toBe(false);

    const storedWarmup = await prisma.questionResponse.findFirstOrThrow({
      where: { sessionId: session.sessionId },
    });
    expect(storedWarmup.hintUsed).toBe(true);

    // Boss: one correct answer clears the quest early (1 of 2 planned).
    const bossActivity = bossView.activities[0]!;
    const bossDefNode = bossNode.activities.find(
      (activity) => activity.id === bossActivity.id,
    )!;
    const bossContent = bossDefNode.question.content;
    if (bossContent.kind !== "MCQ_SINGLE") {
      throw new Error("expected MCQ");
    }
    const bossResult = await submitResponse(
      session.sessionId,
      learner.anonymousKey,
      {
        idempotencyKey: crypto.randomUUID(),
        activityNodeId: bossActivity.id,
        questionVersionId: bossActivity.question.questionVersionId,
        answer: { selectedOptionId: bossContent.correctOptionId },
      },
    );
    expect(bossResult.questJustSatisfied).toMatchObject({
      title: "Boss",
      xpAwarded: 100,
    });
    // All quests satisfied → session completes with a planned question unasked.
    expect(bossResult.progress.completed).toBe(true);
    expect(bossResult.progress.xpEarned).toBe(130);

    const finished = await prisma.gameSession.findUniqueOrThrow({
      where: { id: session.sessionId },
    });
    expect(finished.status).toBe("COMPLETED");
    expect(finished.answeredCount).toBe(2);
    expect(finished.totalActivities).toBe(3);
  });

  it("retries: wrong answers withhold reveals, retry-correct scores nothing", async () => {
    const creator = await createTestCreator();
    const game = await createGame(creator.id, {
      title: "Retry Game",
      subject: "Testing",
      audience: "Robots",
      description: "",
      themeKey: "classic",
    });
    const quest = await prisma.quest.findFirstOrThrow({
      where: { chapter: { gameId: game.id } },
    });
    await updateQuest(creator.id, quest.id, {
      title: "Retry Quest",
      description: "",
      xpReward: 50,
      encounterConfig: { questionCount: null, requiredCorrect: null, maxAttempts: 2, enemy: null },
    });
    await addMcq(creator.id, game.id, quest.id, "Retryable Q");
    await publishGame(creator.id, game.id);

    const stored = await prisma.game.findUniqueOrThrow({
      where: { id: game.id },
      include: { currentVersion: true },
    });
    const definition = loadDefinition(stored.currentVersion!.definition);
    const activity = definition.chapters[0]!.quests[0]!.activities[0]!;
    const content = activity.question.content;
    if (content.kind !== "MCQ_SINGLE") {
      throw new Error("expected MCQ");
    }
    const wrong = content.options.find(
      (o) => o.id !== content.correctOptionId,
    )!;

    const learner = await createTestLearner();
    const session = await startSession({
      slug: stored.slug,
      learnerId: learner.id,
    });

    // Attempt 1: wrong → retry offered, answer withheld, quest not satisfied.
    const first = await submitResponse(session.sessionId, learner.anonymousKey, {
      idempotencyKey: crypto.randomUUID(),
      activityNodeId: activity.id,
      questionVersionId: activity.question.questionVersionId,
      answer: { selectedOptionId: wrong.id },
    });
    expect(first.isCorrect).toBe(false);
    expect(first.canRetry).toBe(true);
    expect(first.attemptsRemaining).toBe(1);
    expect(first.reveal).toBeNull();
    expect(first.explanation).toBeNull();
    expect(first.progress.completed).toBe(false);

    // Attempt 2: correct → resolved, counts for mastery, but no points
    // (only the first attempt scores) — XP still awarded for the quest.
    const second = await submitResponse(session.sessionId, learner.anonymousKey, {
      idempotencyKey: crypto.randomUUID(),
      activityNodeId: activity.id,
      questionVersionId: activity.question.questionVersionId,
      answer: { selectedOptionId: content.correctOptionId },
    });
    expect(second.isCorrect).toBe(true);
    expect(second.attemptNumber).toBe(2);
    expect(second.pointsAwarded).toBe(0);
    expect(second.reveal).not.toBeNull();
    expect(second.progress.completed).toBe(true);
    expect(second.progress.score).toBe(0);
    expect(second.progress.xpEarned).toBe(50);
    expect(second.progress.questStates[0]).toMatchObject({
      correct: 1,
      resolved: 1,
      satisfied: true,
    });

    // A third attempt is rejected.
    await expect(
      submitResponse(session.sessionId, learner.anonymousKey, {
        idempotencyKey: crypto.randomUUID(),
        activityNodeId: activity.id,
        questionVersionId: activity.question.questionVersionId,
        answer: { selectedOptionId: wrong.id },
      }),
    ).rejects.toMatchObject({ code: "SESSION_COMPLETED" });

    // Two attempt rows persisted with attempt numbers.
    const rows = await prisma.questionResponse.findMany({
      where: { sessionId: session.sessionId },
      orderBy: { attemptNumber: "asc" },
    });
    expect(rows.map((r) => r.attemptNumber)).toEqual([1, 2]);
  });

  it("rejects answers to questions outside the session plan", async () => {
    const creator = await createTestCreator();
    const game = await createGame(creator.id, {
      title: "Subset Game",
      subject: "Testing",
      audience: "Robots",
      description: "",
      themeKey: "classic",
    });
    const quest = await prisma.quest.findFirstOrThrow({
      where: { chapter: { gameId: game.id } },
    });
    await updateQuest(creator.id, quest.id, {
      title: "Quest 1",
      description: "",
      xpReward: 50,
      encounterConfig: { questionCount: 1, requiredCorrect: null, maxAttempts: 1, enemy: null },
    });
    await addMcq(creator.id, game.id, quest.id, "Q1");
    await addMcq(creator.id, game.id, quest.id, "Q2");
    await publishGame(creator.id, game.id);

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

    const plannedIds = new Set(
      session.playerView.chapters[0]!.quests[0]!.activities.map((a) => a.id),
    );
    expect(plannedIds.size).toBe(1);
    const unplanned = definition.chapters[0]!.quests[0]!.activities.find(
      (activity) => !plannedIds.has(activity.id),
    )!;
    const content = unplanned.question.content;
    if (content.kind !== "MCQ_SINGLE") {
      throw new Error("expected MCQ");
    }

    await expect(
      submitResponse(session.sessionId, learner.anonymousKey, {
        idempotencyKey: crypto.randomUUID(),
        activityNodeId: unplanned.id,
        questionVersionId: unplanned.question.questionVersionId,
        answer: { selectedOptionId: content.correctOptionId },
      }),
    ).rejects.toMatchObject({ code: "UNPROCESSABLE" });
  });
});
