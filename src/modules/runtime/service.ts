import { Prisma } from "@/generated/prisma/client";
import type { GameSession, QuestionResponse } from "@/generated/prisma/client";
import { conflict, forbidden, notFound, unprocessable } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import { resolvePlayerImageUrls } from "@/modules/media/service";
import {
  findActivityNode,
  loadDefinition,
  type GameDefinition,
} from "@/modules/publishing/definition";
import type { SubmitResponseInput } from "@/modules/runtime/api-schemas";
import {
  gradeAnswer,
  revealFor,
  type AnswerReveal,
} from "@/modules/runtime/grading";
import {
  allQuestsSatisfied,
  buildActivityPlan,
  computeQuestStates,
  filterViewToPlan,
  parseActivityPlan,
  planTotal,
  type ActivityPlan,
  type QuestState,
} from "@/modules/runtime/plan";
import { toPlayerView, type PlayerGameView } from "@/modules/runtime/player-view";

export interface AnsweredItem {
  activityNodeId: string;
  /** The learner's stored answer payload (type-specific shape). */
  answer: unknown;
  isCorrect: boolean;
  pointsAwarded: number;
  // Already graded, so revealing these is safe.
  reveal: AnswerReveal;
  explanation: string | null;
}

export interface SessionProgress {
  score: number;
  xpEarned: number;
  answeredCount: number;
  totalActivities: number;
  completed: boolean;
  questStates: QuestState[];
  answered: AnsweredItem[];
}

export interface SessionPayload {
  sessionId: string;
  displayName: string | null;
  playerView: PlayerGameView;
  progress: SessionProgress;
}

export interface SubmitResult {
  replayed: boolean;
  isCorrect: boolean;
  correctness: number;
  pointsAwarded: number;
  reveal: AnswerReveal;
  explanation: string | null;
  /** Set when this response completed its quest (XP just awarded). */
  questJustSatisfied: { questId: string; title: string; xpAwarded: number } | null;
  progress: Omit<SessionProgress, "answered">;
}

type SessionWithVersion = GameSession & {
  gameVersion: { definition: unknown };
  learner: { anonymousKey: string | null };
};

async function loadSession(sessionId: string): Promise<SessionWithVersion> {
  const session = await prisma.gameSession.findUnique({
    where: { id: sessionId },
    include: {
      gameVersion: { select: { definition: true } },
      learner: { select: { anonymousKey: true } },
    },
  });
  if (!session) {
    throw notFound("Session not found");
  }
  return session;
}

/**
 * Access rule for anonymous play: when the browser presents a learner cookie
 * it must match the session's learner. Cookieless contexts (third-party
 * iframes) fall back to possession of the unguessable session id. Tightens
 * up when access codes / learner accounts land in Phase 7.
 */
function assertSessionAccess(
  session: SessionWithVersion,
  learnerKey: string | null,
): void {
  if (
    learnerKey &&
    session.learner.anonymousKey &&
    learnerKey !== session.learner.anonymousKey
  ) {
    throw forbidden("This session belongs to a different learner");
  }
}

function buildAnswered(
  definition: GameDefinition,
  responses: QuestionResponse[],
): AnsweredItem[] {
  const answered: AnsweredItem[] = [];
  for (const response of responses) {
    const found = findActivityNode(definition, response.activityNodeId);
    if (!found) {
      continue;
    }
    answered.push({
      activityNodeId: response.activityNodeId,
      answer: response.answer,
      isCorrect: response.isCorrect,
      pointsAwarded: response.pointsAwarded,
      reveal: revealFor(found.activity.question.content),
      explanation: found.activity.question.explanation,
    });
  }
  return answered;
}

function progressOf(
  session: GameSession,
  states: QuestState[],
): Omit<SessionProgress, "answered"> {
  return {
    score: session.score,
    xpEarned: session.xpEarned,
    answeredCount: session.answeredCount,
    totalActivities: session.totalActivities,
    completed: session.status === "COMPLETED",
    questStates: states,
  };
}

async function buildSessionPayload(
  session: GameSession,
  definition: GameDefinition,
): Promise<SessionPayload> {
  const plan = parseActivityPlan(session.activityPlan, definition);
  const responses = await prisma.questionResponse.findMany({
    where: { sessionId: session.id },
    orderBy: { createdAt: "asc" },
  });
  const states = computeQuestStates(definition, plan, responses);
  return {
    sessionId: session.id,
    displayName: session.displayName,
    playerView: await resolvePlayerImageUrls(
      filterViewToPlan(toPlayerView(definition, session.id), plan),
    ),
    progress: {
      ...progressOf(session, states),
      answered: buildAnswered(definition, responses),
    },
  };
}

export async function startSession(input: {
  slug: string;
  displayName?: string | undefined;
  learnerId: string;
}): Promise<SessionPayload> {
  const game = await prisma.game.findUnique({
    where: { slug: input.slug },
    include: { currentVersion: true },
  });
  if (
    !game ||
    game.deletedAt ||
    game.status !== "PUBLISHED" ||
    !game.currentVersion
  ) {
    throw notFound("This game is not available");
  }
  const definition = loadDefinition(game.currentVersion.definition);

  // Refresh-safe: reuse an in-flight session for this learner and version
  // rather than piling up abandoned rows.
  const existing = await prisma.gameSession.findFirst({
    where: {
      gameVersionId: game.currentVersion.id,
      learnerId: input.learnerId,
      status: "ACTIVE",
    },
    orderBy: { startedAt: "desc" },
  });
  if (existing) {
    return buildSessionPayload(existing, definition);
  }

  const created = await prisma.gameSession.create({
    data: {
      gameId: game.id,
      gameVersionId: game.currentVersion.id,
      learnerId: input.learnerId,
      displayName: input.displayName ?? null,
      totalActivities: definition.totals.activities,
    },
  });
  // The plan is seeded by the session id (stable across refreshes), so it
  // can only be computed once the row exists.
  const plan = buildActivityPlan(definition, created.id);
  const session = await prisma.gameSession.update({
    where: { id: created.id },
    data: {
      activityPlan: plan as unknown as Prisma.InputJsonValue,
      totalActivities: planTotal(plan),
    },
  });
  return buildSessionPayload(session, definition);
}

export async function getSessionState(
  sessionId: string,
  learnerKey: string | null,
): Promise<SessionPayload> {
  const session = await loadSession(sessionId);
  assertSessionAccess(session, learnerKey);
  const definition = loadDefinition(session.gameVersion.definition);
  return buildSessionPayload(session, definition);
}

async function replayedResult(
  stored: QuestionResponse,
  session: GameSession,
  definition: GameDefinition,
  plan: ActivityPlan,
): Promise<SubmitResult> {
  const found = findActivityNode(definition, stored.activityNodeId);
  if (!found) {
    throw notFound("Activity no longer exists in this game version");
  }
  const responses = await prisma.questionResponse.findMany({
    where: { sessionId: session.id },
    select: { activityNodeId: true, isCorrect: true },
  });
  const states = computeQuestStates(definition, plan, responses);
  const points = found.activity.question.points;
  return {
    replayed: true,
    isCorrect: stored.isCorrect,
    correctness: points > 0 ? stored.pointsAwarded / points : 0,
    pointsAwarded: stored.pointsAwarded,
    reveal: revealFor(found.activity.question.content),
    explanation: found.activity.question.explanation,
    questJustSatisfied: null,
    progress: progressOf(session, states),
  };
}

export async function submitResponse(
  sessionId: string,
  learnerKey: string | null,
  input: SubmitResponseInput,
): Promise<SubmitResult> {
  const session = await loadSession(sessionId);
  assertSessionAccess(session, learnerKey);
  const definition = loadDefinition(session.gameVersion.definition);
  const plan = parseActivityPlan(session.activityPlan, definition);

  // Idempotency fast path — a retry of an already-recorded submission returns
  // the stored outcome, even if the session has completed since.
  const existing = await prisma.questionResponse.findUnique({
    where: {
      sessionId_idempotencyKey: { sessionId, idempotencyKey: input.idempotencyKey },
    },
  });
  if (existing) {
    return replayedResult(existing, session, definition, plan);
  }

  if (session.status !== "ACTIVE") {
    throw conflict("SESSION_COMPLETED", "This session is already complete");
  }

  const found = findActivityNode(definition, input.activityNodeId);
  if (!found) {
    throw notFound("Activity not found in this game version");
  }
  const { quest, activity } = found;
  const question = activity.question;

  if (!(plan[quest.id] ?? []).includes(activity.id)) {
    throw unprocessable("This question is not part of your session");
  }

  // A stale client (opened before a republish) must restart rather than
  // grade against a different question version than it displayed.
  if (question.questionVersionId !== input.questionVersionId) {
    throw conflict(
      "VERSION_MISMATCH",
      "The game was updated since this session started. Refresh to continue.",
    );
  }

  const grade = gradeAnswer(question.content, input.answer, question.points);
  if (!grade.valid) {
    throw unprocessable(grade.reason);
  }

  try {
    const { updatedSession, statesAfter, questJustSatisfied } =
      await prisma.$transaction(async (tx) => {
        const storedAnswer = input.answer as Prisma.InputJsonValue;
        await tx.questionResponse.create({
          data: {
            sessionId,
            questionVersionId: question.questionVersionId,
            activityNodeId: activity.id,
            answer: storedAnswer,
            // Denormalized for distractor analytics on single-choice questions.
            selectedOptionId:
              question.content.kind === "MCQ_SINGLE"
                ? (input.answer as { selectedOptionId: string }).selectedOptionId
                : null,
            isCorrect: grade.isCorrect,
            pointsAwarded: grade.pointsAwarded,
            responseTimeMs: input.responseTimeMs ?? null,
            hintUsed: input.hintUsed ?? false,
            idempotencyKey: input.idempotencyKey,
          },
        });

        const responses = await tx.questionResponse.findMany({
          where: { sessionId },
          select: { id: true, activityNodeId: true, isCorrect: true },
        });
        const statesBefore = computeQuestStates(
          definition,
          plan,
          responses.filter((r) => r.activityNodeId !== activity.id),
        );
        const after = computeQuestStates(definition, plan, responses);

        const wasSatisfied = statesBefore.find(
          (s) => s.questId === quest.id,
        )?.satisfied;
        const isSatisfied = after.find(
          (s) => s.questId === quest.id,
        )?.satisfied;
        const becameSatisfied = !wasSatisfied && Boolean(isSatisfied);
        const xpDelta = becameSatisfied ? quest.xpReward : 0;
        const completed = allQuestsSatisfied(after);

        const updated = await tx.gameSession.update({
          where: { id: sessionId },
          data: {
            score: { increment: grade.pointsAwarded },
            xpEarned: { increment: xpDelta },
            answeredCount: { increment: 1 },
            lastActivityAt: new Date(),
            ...(completed && session.status === "ACTIVE"
              ? { status: "COMPLETED", completedAt: new Date() }
              : {}),
          },
        });
        return {
          updatedSession: updated,
          statesAfter: after,
          questJustSatisfied: becameSatisfied
            ? { questId: quest.id, title: quest.title, xpAwarded: xpDelta }
            : null,
        };
      });

    return {
      replayed: false,
      isCorrect: grade.isCorrect,
      correctness: grade.correctness,
      pointsAwarded: grade.pointsAwarded,
      reveal: grade.reveal,
      explanation: question.explanation,
      questJustSatisfied,
      progress: progressOf(updatedSession, statesAfter),
    };
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      // Race with a concurrent duplicate. Re-read to find which constraint hit:
      // same idempotency key → replay the stored result; otherwise the
      // activity was answered by a different submission.
      const stored = await prisma.questionResponse.findUnique({
        where: {
          sessionId_idempotencyKey: {
            sessionId,
            idempotencyKey: input.idempotencyKey,
          },
        },
      });
      if (stored) {
        const freshSession = await loadSession(sessionId);
        return replayedResult(stored, freshSession, definition, plan);
      }
      throw conflict(
        "ALREADY_ANSWERED",
        "This question was already answered in this session",
      );
    }
    throw error;
  }
}

/** Sanity accessor used by the play page to render the start screen. */
export async function getPublishedGameIntro(slug: string): Promise<{
  title: string;
  description: string;
  subject: string;
  audience: string;
  themeKey: string;
  totals: GameDefinition["totals"];
} | null> {
  const game = await prisma.game.findUnique({
    where: { slug },
    include: { currentVersion: { select: { definition: true } } },
  });
  if (
    !game ||
    game.deletedAt ||
    game.status !== "PUBLISHED" ||
    !game.currentVersion
  ) {
    return null;
  }
  const definition = loadDefinition(game.currentVersion.definition);
  return {
    title: definition.game.title,
    description: definition.game.description,
    subject: definition.game.subject,
    audience: definition.game.audience,
    themeKey: definition.game.themeKey,
    totals: definition.totals,
  };
}
