import { beforeEach, describe, expect, it } from "vitest";

import { prisma } from "@/lib/prisma";
import { getGameResultsSummary } from "@/modules/analytics/service";
import { loadDefinition } from "@/modules/publishing/definition";
import { publishGame } from "@/modules/publishing/service";
import {
  getSessionState,
  startSession,
  submitResponse,
} from "@/modules/runtime/service";
import {
  createGameWithQuestions,
  createTestLearner,
  truncateAll,
} from "./helpers/db";

beforeEach(async () => {
  await truncateAll();
});

async function publishAndStart() {
  const fixture = await createGameWithQuestions();
  const published = await publishGame(fixture.creatorId, fixture.gameId);
  if (!published.ok) {
    throw new Error("fixture publish failed");
  }
  const game = await prisma.game.findUniqueOrThrow({
    where: { id: fixture.gameId },
  });
  const learner = await createTestLearner();
  const payload = await startSession({
    slug: game.slug,
    displayName: "Test Player",
    learnerId: learner.id,
  });
  return { ...fixture, learner, payload, slug: game.slug };
}

interface PlayableActivity {
  activityNodeId: string;
  questionVersionId: string;
  optionIds: string[];
}

function flattenPlayer(payload: {
  playerView: {
    chapters: {
      quests: {
        activities: {
          id: string;
          question: {
            questionVersionId: string;
            content: { kind: string; options?: { id: string }[] };
          };
        }[];
      }[];
    }[];
  };
}): PlayableActivity[] {
  return payload.playerView.chapters
    .flatMap((c) => c.quests)
    .flatMap((q) => q.activities)
    .map((a) => ({
      activityNodeId: a.id,
      questionVersionId: a.question.questionVersionId,
      optionIds: (a.question.content.options ?? []).map((o) => o.id),
    }));
}

function mcqCorrectId(question: {
  content: { kind: string; correctOptionId?: string };
}): string {
  if (question.content.kind !== "MCQ_SINGLE" || !question.content.correctOptionId) {
    throw new Error("expected MCQ_SINGLE with a correct option");
  }
  return question.content.correctOptionId;
}

describe("play flow", () => {
  it("never leaks answers or explanations to the player payload", async () => {
    const { payload } = await publishAndStart();
    const serialized = JSON.stringify(payload);
    expect(serialized).not.toContain("correctOptionId");
    expect(serialized).not.toContain("explanation");
  });

  it("plays a full session: scoring, xp, completion, analytics", async () => {
    const { payload, learner, creatorId, gameId } = await publishAndStart();
    const activities = flattenPlayer(payload);
    expect(activities).toHaveLength(2);

    // The test may peek at the stored definition to find correct answers.
    const session = await prisma.gameSession.findUniqueOrThrow({
      where: { id: payload.sessionId },
      include: { gameVersion: true },
    });
    const definition = loadDefinition(session.gameVersion.definition);
    const correctByNode = new Map(
      definition.chapters
        .flatMap((c) => c.quests)
        .flatMap((q) => q.activities)
        .map((a) => [a.id, a.question]),
    );

    // Question 1: correct answer.
    const first = activities[0]!;
    const firstResult = await submitResponse(
      payload.sessionId,
      learner.anonymousKey,
      {
        idempotencyKey: crypto.randomUUID(),
        activityNodeId: first.activityNodeId,
        questionVersionId: first.questionVersionId,
        answer: {
          selectedOptionId: mcqCorrectId(
            correctByNode.get(first.activityNodeId)!,
          ),
        },
        responseTimeMs: 1200,
      },
    );
    expect(firstResult.isCorrect).toBe(true);
    expect(firstResult.pointsAwarded).toBe(
      correctByNode.get(first.activityNodeId)!.points,
    );
    expect(firstResult.explanation).not.toBeNull();
    expect(firstResult.progress.completed).toBe(false);

    // Question 2: deliberately wrong.
    const second = activities[1]!;
    const secondCorrect = mcqCorrectId(
      correctByNode.get(second.activityNodeId)!,
    );
    const wrongOption = second.optionIds.find((id) => id !== secondCorrect)!;
    const secondResult = await submitResponse(
      payload.sessionId,
      learner.anonymousKey,
      {
        idempotencyKey: crypto.randomUUID(),
        activityNodeId: second.activityNodeId,
        questionVersionId: second.questionVersionId,
        answer: { selectedOptionId: wrongOption },
        responseTimeMs: 800,
      },
    );

    expect(secondResult.isCorrect).toBe(false);
    expect(secondResult.pointsAwarded).toBe(0);
    expect(secondResult.progress.completed).toBe(true);
    expect(secondResult.progress.answeredCount).toBe(2);
    // Quest xp granted exactly once, when its last activity completed.
    expect(secondResult.progress.xpEarned).toBe(50);
    // Score = only the correct question's points.
    expect(secondResult.progress.score).toBe(firstResult.pointsAwarded);

    const finished = await prisma.gameSession.findUniqueOrThrow({
      where: { id: payload.sessionId },
    });
    expect(finished.status).toBe("COMPLETED");
    expect(finished.completedAt).not.toBeNull();

    const responses = await prisma.questionResponse.findMany({
      where: { sessionId: payload.sessionId },
    });
    expect(responses).toHaveLength(2);
    expect(responses.every((r) => r.questionVersionId.length > 0)).toBe(true);

    const summary = await getGameResultsSummary(creatorId, gameId);
    expect(summary.sessionCount).toBe(1);
    expect(summary.completedCount).toBe(1);
    expect(summary.questionStats).toHaveLength(2);
    const totalAttempts = summary.questionStats.reduce(
      (sum, s) => sum + s.attempts,
      0,
    );
    const totalCorrect = summary.questionStats.reduce(
      (sum, s) => sum + s.correct,
      0,
    );
    expect(totalAttempts).toBe(2);
    expect(totalCorrect).toBeGreaterThanOrEqual(1);
  });

  it("resumes state across refreshes and reuses the active session", async () => {
    const { payload, learner, slug } = await publishAndStart();
    const activities = flattenPlayer(payload);

    await submitResponse(payload.sessionId, learner.anonymousKey, {
      idempotencyKey: crypto.randomUUID(),
      activityNodeId: activities[0]!.activityNodeId,
      questionVersionId: activities[0]!.questionVersionId,
      answer: { selectedOptionId: activities[0]!.optionIds[0]! },
    });

    // "Refresh": session state returns the answered map with revealed answer.
    const state = await getSessionState(
      payload.sessionId,
      learner.anonymousKey,
    );
    expect(state.progress.answeredCount).toBe(1);
    expect(state.progress.answered).toHaveLength(1);
    expect(state.progress.answered[0]!.reveal?.kind).toBe("MCQ_SINGLE");

    // Re-opening the game link reuses the ACTIVE session instead of forking.
    const again = await startSession({ slug, learnerId: learner.id });
    expect(again.sessionId).toBe(payload.sessionId);
  });

  it("rejects access with a different learner's key", async () => {
    const { payload } = await publishAndStart();
    await expect(
      getSessionState(payload.sessionId, "someone-elses-key"),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("404s for unpublished games", async () => {
    const { gameId } = await createGameWithQuestions();
    const game = await prisma.game.findUniqueOrThrow({ where: { id: gameId } });
    const learner = await createTestLearner();
    await expect(
      startSession({ slug: game.slug, learnerId: learner.id }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});
