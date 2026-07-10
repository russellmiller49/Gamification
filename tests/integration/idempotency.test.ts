import { beforeEach, describe, expect, it } from "vitest";

import { prisma } from "@/lib/prisma";
import { loadDefinition } from "@/modules/publishing/definition";
import { publishGame } from "@/modules/publishing/service";
import { startSession, submitResponse } from "@/modules/runtime/service";
import {
  createGameWithQuestions,
  createTestLearner,
  truncateAll,
} from "./helpers/db";

beforeEach(async () => {
  await truncateAll();
});

async function setup() {
  const fixture = await createGameWithQuestions();
  const published = await publishGame(fixture.creatorId, fixture.gameId);
  if (!published.ok) {
    throw new Error("fixture publish failed");
  }
  const game = await prisma.game.findUniqueOrThrow({
    where: { id: fixture.gameId },
    include: { currentVersion: true },
  });
  const definition = loadDefinition(game.currentVersion!.definition);
  const firstActivity = definition.chapters[0]!.quests[0]!.activities[0]!;
  const content = firstActivity.question.content;
  if (content.kind !== "MCQ_SINGLE") {
    throw new Error("fixture expects MCQ_SINGLE");
  }
  const learner = await createTestLearner();
  const payload = await startSession({
    slug: game.slug,
    learnerId: learner.id,
  });
  return { payload, learner, firstActivity, content };
}

describe("idempotent submission", () => {
  it("replays the stored result for a duplicate idempotency key", async () => {
    const { payload, learner, firstActivity, content } = await setup();
    const key = crypto.randomUUID();
    const input = {
      idempotencyKey: key,
      activityNodeId: firstActivity.id,
      questionVersionId: firstActivity.question.questionVersionId,
      answer: { selectedOptionId: content.correctOptionId },
    };

    const first = await submitResponse(
      payload.sessionId,
      learner.anonymousKey,
      input,
    );
    const replay = await submitResponse(
      payload.sessionId,
      learner.anonymousKey,
      input,
    );

    expect(first.replayed).toBe(false);
    expect(replay.replayed).toBe(true);
    expect(replay.isCorrect).toBe(first.isCorrect);
    expect(replay.pointsAwarded).toBe(first.pointsAwarded);

    const rows = await prisma.questionResponse.findMany({
      where: { sessionId: payload.sessionId },
    });
    expect(rows).toHaveLength(1);

    const session = await prisma.gameSession.findUniqueOrThrow({
      where: { id: payload.sessionId },
    });
    // The replay must not double-count score or progress.
    expect(session.answeredCount).toBe(1);
    expect(session.score).toBe(first.pointsAwarded);
  });

  it("rejects a second answer to the same activity with a new key", async () => {
    const { payload, learner, firstActivity, content } = await setup();
    await submitResponse(payload.sessionId, learner.anonymousKey, {
      idempotencyKey: crypto.randomUUID(),
      activityNodeId: firstActivity.id,
      questionVersionId: firstActivity.question.questionVersionId,
      answer: { selectedOptionId: content.correctOptionId },
    });

    await expect(
      submitResponse(payload.sessionId, learner.anonymousKey, {
        idempotencyKey: crypto.randomUUID(),
        activityNodeId: firstActivity.id,
        questionVersionId: firstActivity.question.questionVersionId,
        answer: { selectedOptionId: content.options[0]!.id },
      }),
    ).rejects.toMatchObject({ code: "ALREADY_ANSWERED" });

    const rows = await prisma.questionResponse.findMany({
      where: { sessionId: payload.sessionId },
    });
    expect(rows).toHaveLength(1);
  });

  it("handles concurrent duplicates: one row, both callers get a result", async () => {
    const { payload, learner, firstActivity, content } = await setup();
    const key = crypto.randomUUID();
    const input = {
      idempotencyKey: key,
      activityNodeId: firstActivity.id,
      questionVersionId: firstActivity.question.questionVersionId,
      answer: { selectedOptionId: content.correctOptionId },
    };

    const [a, b] = await Promise.all([
      submitResponse(payload.sessionId, learner.anonymousKey, input),
      submitResponse(payload.sessionId, learner.anonymousKey, input),
    ]);

    expect(a.isCorrect).toBe(true);
    expect(b.isCorrect).toBe(true);

    const rows = await prisma.questionResponse.findMany({
      where: { sessionId: payload.sessionId },
    });
    expect(rows).toHaveLength(1);

    const session = await prisma.gameSession.findUniqueOrThrow({
      where: { id: payload.sessionId },
    });
    expect(session.answeredCount).toBe(1);
  });

  it("rejects an unknown option id", async () => {
    const { payload, learner, firstActivity } = await setup();
    await expect(
      submitResponse(payload.sessionId, learner.anonymousKey, {
        idempotencyKey: crypto.randomUUID(),
        activityNodeId: firstActivity.id,
        questionVersionId: firstActivity.question.questionVersionId,
        answer: { selectedOptionId: "not-a-real-option" },
      }),
    ).rejects.toMatchObject({ code: "UNPROCESSABLE" });
  });
});
