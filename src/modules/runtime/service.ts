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
import { decideAccess, type AccessDecision } from "@/modules/runtime/access";
import type {
  SubmitResponseInput,
  UsePowerInput,
} from "@/modules/runtime/api-schemas";
import {
  computeBattleProgress,
  extraAttemptsByNode,
  fiftyFiftyEligible,
  isCritRow,
  pickFiftyFiftyEliminations,
  POWER_COST,
  SHIELD_EXTRA_ATTEMPTS,
  type BattleProgress,
  type PowerKind,
} from "@/modules/runtime/battle";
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
  rollupAttempts,
  type ActivityPlan,
  type QuestState,
} from "@/modules/runtime/plan";
import { toPlayerView, type PlayerGameView } from "@/modules/runtime/player-view";

export interface AnsweredItem {
  activityNodeId: string;
  /** The learner's stored answer payload (type-specific shape, last attempt). */
  answer: unknown;
  isCorrect: boolean;
  pointsAwarded: number;
  attempts: number;
  /** Settled: correct on some attempt, or attempts exhausted. Unresolved
   * nodes are re-presented on resume. */
  resolved: boolean;
  // Revealed only once the node is resolved — retries must not see answers.
  reveal: AnswerReveal | null;
  explanation: string | null;
}

export interface PowerUseInfo {
  activityNodeId: string;
  kind: PowerKind;
  /** Frozen effect, e.g. { eliminatedOptionIds } for FIFTY_FIFTY. */
  payload: unknown;
}

export interface SessionProgress {
  score: number;
  xpEarned: number;
  answeredCount: number;
  totalActivities: number;
  completed: boolean;
  questStates: QuestState[];
  answered: AnsweredItem[];
  /** Null when the snapshot's battle mechanic is off. */
  battle: (BattleProgress & { powers: PowerUseInfo[] }) | null;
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
  attemptNumber: number;
  /** True when the learner may try this question again right now. */
  canRetry: boolean;
  attemptsRemaining: number;
  /** Withheld (null) while the learner can still retry. */
  reveal: AnswerReveal | null;
  explanation: string | null;
  /** Set when this response completed its quest (XP just awarded). */
  questJustSatisfied: { questId: string; title: string; xpAwarded: number } | null;
  /** Null when the snapshot's battle mechanic is off. */
  battle: BattleProgress | null;
  /** Battle CRIT: first attempt, correct, and fast (cosmetic + token pace). */
  crit: boolean;
  progress: Omit<SessionProgress, "answered" | "battle">;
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

interface BattleContext {
  enabled: boolean;
  spends: { activityNodeId: string; kind: PowerKind; payload: unknown }[];
  extraAttempts: ReadonlyMap<string, number>;
}

const NO_BATTLE: BattleContext = {
  enabled: false,
  spends: [],
  extraAttempts: new Map(),
};

/** Battle off ⇒ zero extra queries. Pass a tx client inside transactions. */
async function loadBattleContext(
  db: Pick<typeof prisma, "powerUse">,
  sessionId: string,
  definition: GameDefinition,
): Promise<BattleContext> {
  if (!definition.game.mechanics.battle.enabled) {
    return NO_BATTLE;
  }
  const rows = await db.powerUse.findMany({
    where: { sessionId },
    orderBy: { createdAt: "asc" },
    select: { activityNodeId: true, kind: true, payload: true },
  });
  return {
    enabled: true,
    spends: rows,
    extraAttempts: extraAttemptsByNode(rows),
  };
}

function battleProgressOf(
  battle: BattleContext,
  responses: { activityNodeId: string; isCorrect: boolean; attemptNumber: number }[],
): BattleProgress | null {
  return battle.enabled ? computeBattleProgress(responses, battle.spends) : null;
}

function buildAnswered(
  definition: GameDefinition,
  responses: QuestionResponse[],
  extraAttempts: ReadonlyMap<string, number>,
): AnsweredItem[] {
  const rollup = rollupAttempts(responses);
  // Latest attempt per node carries the displayed answer.
  const latestByNode = new Map<string, QuestionResponse>();
  for (const response of responses) {
    const current = latestByNode.get(response.activityNodeId);
    if (!current || response.attemptNumber > current.attemptNumber) {
      latestByNode.set(response.activityNodeId, response);
    }
  }

  const answered: AnsweredItem[] = [];
  for (const [nodeId, response] of latestByNode) {
    const found = findActivityNode(definition, nodeId);
    if (!found) {
      continue;
    }
    const entry = rollup.get(nodeId) ?? { attempts: 1, anyCorrect: false };
    const maxAttempts =
      found.quest.encounter.maxAttempts + (extraAttempts.get(nodeId) ?? 0);
    const resolved = entry.anyCorrect || entry.attempts >= maxAttempts;
    answered.push({
      activityNodeId: nodeId,
      answer: response.answer,
      isCorrect: entry.anyCorrect,
      pointsAwarded: response.pointsAwarded,
      attempts: entry.attempts,
      resolved,
      reveal: resolved ? revealFor(found.activity.question.content) : null,
      explanation: resolved ? found.activity.question.explanation : null,
    });
  }
  return answered;
}

function progressOf(
  session: GameSession,
  states: QuestState[],
): Omit<SessionProgress, "answered" | "battle"> {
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
  const battle = await loadBattleContext(prisma, session.id, definition);
  const responses = await prisma.questionResponse.findMany({
    where: { sessionId: session.id },
    orderBy: { createdAt: "asc" },
  });
  const states = computeQuestStates(
    definition,
    plan,
    responses,
    battle.extraAttempts,
  );
  const battleProgress = battleProgressOf(battle, responses);
  return {
    sessionId: session.id,
    displayName: session.displayName,
    playerView: await resolvePlayerImageUrls(
      filterViewToPlan(toPlayerView(definition, session.id), plan),
    ),
    progress: {
      ...progressOf(session, states),
      answered: buildAnswered(definition, responses, battle.extraAttempts),
      battle: battleProgress
        ? { ...battleProgress, powers: battle.spends }
        : null,
    },
  };
}

export async function startSession(input: {
  slug: string;
  displayName?: string | undefined;
  learnerId: string;
  accessToken?: string | null | undefined;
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
  const access = decideAccess(game, input.accessToken);
  if (access.status !== "ok") {
    throw forbidden(
      access.status === "locked"
        ? "This game requires an access code or password"
        : "This game is not currently available",
    );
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
  battle: BattleContext,
): Promise<SubmitResult> {
  const found = findActivityNode(definition, stored.activityNodeId);
  if (!found) {
    throw notFound("Activity no longer exists in this game version");
  }
  const responses = await prisma.questionResponse.findMany({
    where: { sessionId: session.id },
    select: { activityNodeId: true, isCorrect: true, attemptNumber: true, responseTimeMs: true },
    orderBy: { createdAt: "asc" },
  });
  const states = computeQuestStates(
    definition,
    plan,
    responses,
    battle.extraAttempts,
  );
  const points = found.activity.question.points;
  const rollup = rollupAttempts(responses).get(stored.activityNodeId) ?? {
    attempts: stored.attemptNumber,
    anyCorrect: stored.isCorrect,
  };
  const maxAttempts =
    found.quest.encounter.maxAttempts +
    (battle.extraAttempts.get(stored.activityNodeId) ?? 0);
  const questSatisfied =
    states.find((s) => s.questId === found.quest.id)?.satisfied ?? false;
  const canRetry =
    !rollup.anyCorrect && rollup.attempts < maxAttempts && !questSatisfied;
  return {
    replayed: true,
    isCorrect: stored.isCorrect,
    correctness: points > 0 ? stored.pointsAwarded / points : 0,
    pointsAwarded: stored.pointsAwarded,
    attemptNumber: stored.attemptNumber,
    canRetry,
    attemptsRemaining: Math.max(0, maxAttempts - rollup.attempts),
    reveal: canRetry ? null : revealFor(found.activity.question.content),
    explanation: canRetry ? null : found.activity.question.explanation,
    questJustSatisfied: null,
    battle: battleProgressOf(battle, responses),
    crit: isCritRow({
      activityNodeId: stored.activityNodeId,
      isCorrect: stored.isCorrect,
      attemptNumber: stored.attemptNumber,
      responseTimeMs: stored.responseTimeMs,
    }),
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
  const preBattle = await loadBattleContext(prisma, sessionId, definition);

  // Idempotency fast path — a retry of an already-recorded submission returns
  // the stored outcome, even if the session has completed since.
  const existing = await prisma.questionResponse.findUnique({
    where: {
      sessionId_idempotencyKey: { sessionId, idempotencyKey: input.idempotencyKey },
    },
  });
  if (existing) {
    return replayedResult(existing, session, definition, plan, preBattle);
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
    const {
      updatedSession,
      statesAfter,
      questJustSatisfied,
      attemptNumber,
      pointsAwarded,
      nodeMaxAttempts,
      battleAfter,
    } = await prisma.$transaction(async (tx) => {
      // Re-read power spends inside the tx: a shield granted moments ago
      // must raise this node's attempt budget consistently everywhere.
      const battle = await loadBattleContext(tx, sessionId, definition);
      const maxAttempts =
        quest.encounter.maxAttempts +
        (battle.extraAttempts.get(activity.id) ?? 0);

      const prior = await tx.questionResponse.findMany({
        where: { sessionId, activityNodeId: activity.id },
        select: { attemptNumber: true, isCorrect: true },
        orderBy: { attemptNumber: "asc" },
      });
      if (prior.some((p) => p.isCorrect)) {
        throw conflict(
          "ALREADY_ANSWERED",
          "This question was already answered correctly",
        );
      }
      if (prior.length >= maxAttempts) {
        throw conflict(
          "ALREADY_ANSWERED",
          "No attempts left for this question",
        );
      }
      const attempt = prior.length + 1;
      // Only the first attempt scores points — retries serve mastery.
      const awarded = attempt === 1 ? grade.pointsAwarded : 0;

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
          pointsAwarded: awarded,
          responseTimeMs: input.responseTimeMs ?? null,
          hintUsed: input.hintUsed ?? false,
          attemptNumber: attempt,
          idempotencyKey: input.idempotencyKey,
        },
      });

      const responses = await tx.questionResponse.findMany({
        where: { sessionId },
        select: {
          id: true,
          activityNodeId: true,
          isCorrect: true,
          attemptNumber: true,
          responseTimeMs: true,
        },
        // Submission order — battle streak math depends on it.
        orderBy: { createdAt: "asc" },
      });
      const withoutNew = responses.filter(
        (r) =>
          !(r.activityNodeId === activity.id && r.attemptNumber === attempt),
      );
      const statesBefore = computeQuestStates(
        definition,
        plan,
        withoutNew,
        battle.extraAttempts,
      );
      const after = computeQuestStates(
        definition,
        plan,
        responses,
        battle.extraAttempts,
      );

      const wasSatisfied = statesBefore.find(
        (s) => s.questId === quest.id,
      )?.satisfied;
      const isSatisfied = after.find((s) => s.questId === quest.id)?.satisfied;
      const becameSatisfied = !wasSatisfied && Boolean(isSatisfied);
      const xpDelta = becameSatisfied ? quest.xpReward : 0;
      const completed = allQuestsSatisfied(after);

      const updated = await tx.gameSession.update({
        where: { id: sessionId },
        data: {
          score: { increment: awarded },
          xpEarned: { increment: xpDelta },
          // Distinct questions attempted, not attempts.
          ...(attempt === 1 ? { answeredCount: { increment: 1 } } : {}),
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
        attemptNumber: attempt,
        pointsAwarded: awarded,
        nodeMaxAttempts: maxAttempts,
        battleAfter: battleProgressOf(battle, responses),
      };
    });

    const questSatisfiedNow =
      statesAfter.find((s) => s.questId === quest.id)?.satisfied ?? false;
    const attemptsRemaining = Math.max(0, nodeMaxAttempts - attemptNumber);
    const canRetry =
      !grade.isCorrect && attemptsRemaining > 0 && !questSatisfiedNow;
    return {
      replayed: false,
      isCorrect: grade.isCorrect,
      correctness: grade.correctness,
      pointsAwarded,
      attemptNumber,
      canRetry,
      attemptsRemaining,
      // While a retry is possible, keep the answer secret.
      reveal: canRetry ? null : grade.reveal,
      explanation: canRetry ? null : question.explanation,
      questJustSatisfied,
      battle: battleAfter,
      crit: isCritRow({
        activityNodeId: activity.id,
        isCorrect: grade.isCorrect,
        attemptNumber,
        responseTimeMs: input.responseTimeMs ?? null,
      }),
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
        const freshBattle = await loadBattleContext(
          prisma,
          sessionId,
          definition,
        );
        return replayedResult(stored, freshSession, definition, plan, freshBattle);
      }
      throw conflict(
        "ALREADY_ANSWERED",
        "This question was already answered in this session",
      );
    }
    throw error;
  }
}

// ---------------------------------------------------------------------------
// Battle powers
// ---------------------------------------------------------------------------

export type PowerEffect =
  | { kind: "FIFTY_FIFTY"; eliminatedOptionIds: string[] }
  | { kind: "SHIELD"; extraAttempts: number; attemptsRemaining: number }
  | { kind: "SKIP" };

export interface UsePowerResult {
  replayed: boolean;
  activityNodeId: string;
  effect: PowerEffect;
  battle: BattleProgress;
}

function effectFromStored(
  kind: PowerKind,
  payload: unknown,
  attemptsRemaining: number,
): PowerEffect {
  if (kind === "FIFTY_FIFTY") {
    const ids = (payload as { eliminatedOptionIds?: string[] } | null)
      ?.eliminatedOptionIds;
    return { kind, eliminatedOptionIds: ids ?? [] };
  }
  if (kind === "SHIELD") {
    return { kind, extraAttempts: SHIELD_EXTRA_ATTEMPTS, attemptsRemaining };
  }
  return { kind: "SKIP" };
}

/**
 * Spend a power token. Assist-only: powers help the learner answer but never
 * change scoring (only attempt 1 scores, with or without powers). Token
 * balance is derived from response history server-side, so the client can't
 * assert tokens it didn't earn. Idempotent and single-use-per-node via DB
 * uniques, mirroring submitResponse.
 */
export async function spendPower(
  sessionId: string,
  learnerKey: string | null,
  input: UsePowerInput,
): Promise<UsePowerResult> {
  const session = await loadSession(sessionId);
  assertSessionAccess(session, learnerKey);
  const definition = loadDefinition(session.gameVersion.definition);
  const plan = parseActivityPlan(session.activityPlan, definition);

  if (!definition.game.mechanics.battle.enabled) {
    throw unprocessable("Battle mode is not enabled for this game");
  }

  const nodeAttemptsRemaining = async (
    battle: BattleContext,
    activityNodeId: string,
  ): Promise<number> => {
    const found = findActivityNode(definition, activityNodeId);
    if (!found) {
      return 0;
    }
    const responses = await prisma.questionResponse.findMany({
      where: { sessionId, activityNodeId },
      select: { activityNodeId: true, isCorrect: true },
    });
    const nodeMax =
      found.quest.encounter.maxAttempts +
      (battle.extraAttempts.get(activityNodeId) ?? 0);
    return Math.max(0, nodeMax - responses.length);
  };

  // Idempotency fast path: same key → replay the frozen effect.
  const existing = await prisma.powerUse.findUnique({
    where: {
      sessionId_idempotencyKey: { sessionId, idempotencyKey: input.idempotencyKey },
    },
  });
  if (existing) {
    const battle = await loadBattleContext(prisma, sessionId, definition);
    const responses = await prisma.questionResponse.findMany({
      where: { sessionId },
      select: { activityNodeId: true, isCorrect: true, attemptNumber: true, responseTimeMs: true },
      orderBy: { createdAt: "asc" },
    });
    return {
      replayed: true,
      activityNodeId: existing.activityNodeId,
      effect: effectFromStored(
        existing.kind,
        existing.payload,
        await nodeAttemptsRemaining(battle, existing.activityNodeId),
      ),
      battle: computeBattleProgress(responses, battle.spends),
    };
  }

  if (session.status !== "ACTIVE") {
    throw conflict("SESSION_COMPLETED", "This session is already complete");
  }

  const found = findActivityNode(definition, input.activityNodeId);
  if (!found) {
    throw notFound("Activity not found in this game version");
  }
  const { quest, activity } = found;
  if (!(plan[quest.id] ?? []).includes(activity.id)) {
    throw unprocessable("This question is not part of your session");
  }

  try {
    const { effect, battleAfter } = await prisma.$transaction(async (tx) => {
      const battle = await loadBattleContext(tx, sessionId, definition);
      const responses = await tx.questionResponse.findMany({
        where: { sessionId },
        select: { activityNodeId: true, isCorrect: true, attemptNumber: true, responseTimeMs: true },
        orderBy: { createdAt: "asc" },
      });
      const progress = computeBattleProgress(responses, battle.spends);
      if (progress.tokensAvailable < POWER_COST) {
        throw unprocessable("No power tokens available");
      }

      // Powers apply only to live questions: quest not yet satisfied and the
      // node unresolved. This keeps shields monotone — already-awarded quest
      // XP can never be contradicted by a late grant.
      const states = computeQuestStates(
        definition,
        plan,
        responses,
        battle.extraAttempts,
      );
      if (states.find((s) => s.questId === quest.id)?.satisfied) {
        throw unprocessable("This quest is already cleared");
      }
      const rollup = rollupAttempts(responses).get(activity.id);
      const nodeMax =
        quest.encounter.maxAttempts +
        (battle.extraAttempts.get(activity.id) ?? 0);
      const nodeResolved =
        rollup !== undefined &&
        (rollup.anyCorrect || rollup.attempts >= nodeMax);
      if (nodeResolved) {
        throw unprocessable("This question is already settled");
      }

      let payload: Prisma.InputJsonValue | undefined;
      let builtEffect: PowerEffect;
      if (input.kind === "FIFTY_FIFTY") {
        const content = activity.question.content;
        if (!fiftyFiftyEligible(content) || content.kind !== "MCQ_SINGLE") {
          throw unprocessable("This power doesn't work on this question type");
        }
        const eliminatedOptionIds = pickFiftyFiftyEliminations(
          content,
          `${sessionId}:5050:${activity.id}`,
        );
        payload = { eliminatedOptionIds };
        builtEffect = { kind: "FIFTY_FIFTY", eliminatedOptionIds };
      } else if (input.kind === "SHIELD") {
        builtEffect = {
          kind: "SHIELD",
          extraAttempts: SHIELD_EXTRA_ATTEMPTS,
          attemptsRemaining:
            Math.max(0, nodeMax - (rollup?.attempts ?? 0)) +
            SHIELD_EXTRA_ATTEMPTS,
        };
      } else {
        // SKIP is a navigation aid — pointless when no OTHER node is open.
        // This node is unresolved (guarded above), so it contributes 1 to
        // planned - resolved; anything beyond that is skippable-to.
        const questState = states.find((s) => s.questId === quest.id);
        const openNodes =
          (questState?.planned ?? 0) - (questState?.resolved ?? 0);
        if (openNodes <= 1) {
          throw unprocessable("There is nothing to skip to in this quest");
        }
        builtEffect = { kind: "SKIP" };
      }

      await tx.powerUse.create({
        data: {
          sessionId,
          activityNodeId: activity.id,
          kind: input.kind,
          ...(payload !== undefined ? { payload } : {}),
          idempotencyKey: input.idempotencyKey,
        },
      });

      // Close the double-spend race: with our row committed-to-be, the spend
      // count must still fit the earned total. (Two spends racing on
      // different nodes can each miss the other's uncommitted row — the
      // re-count catches every already-committed case; the residual window
      // floors tokensAvailable at 0 and is harmless.)
      const spendCount = await tx.powerUse.count({ where: { sessionId } });
      if (spendCount * POWER_COST > progress.tokensEarned) {
        throw unprocessable("No power tokens available");
      }

      const spendsAfter = [
        ...battle.spends,
        { activityNodeId: activity.id, kind: input.kind, payload: payload ?? null },
      ];
      return {
        effect: builtEffect,
        battleAfter: computeBattleProgress(responses, spendsAfter),
      };
    });

    return {
      replayed: false,
      activityNodeId: activity.id,
      effect,
      battle: battleAfter,
    };
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      const stored = await prisma.powerUse.findUnique({
        where: {
          sessionId_idempotencyKey: {
            sessionId,
            idempotencyKey: input.idempotencyKey,
          },
        },
      });
      if (stored) {
        const battle = await loadBattleContext(prisma, sessionId, definition);
        const responses = await prisma.questionResponse.findMany({
          where: { sessionId },
          select: { activityNodeId: true, isCorrect: true, attemptNumber: true, responseTimeMs: true },
          orderBy: { createdAt: "asc" },
        });
        return {
          replayed: true,
          activityNodeId: stored.activityNodeId,
          effect: effectFromStored(
            stored.kind,
            stored.payload,
            await nodeAttemptsRemaining(battle, stored.activityNodeId),
          ),
          battle: computeBattleProgress(responses, battle.spends),
        };
      }
      throw conflict(
        "CONFLICT",
        "This power was already used on this question",
      );
    }
    throw error;
  }
}

export interface GameIntro {
  title: string;
  description: string;
  subject: string;
  audience: string;
  themeKey: string;
  themeConfig: GameDefinition["game"]["themeConfig"];
  mechanics: GameDefinition["game"]["mechanics"];
  totals: GameDefinition["totals"];
}

export type PlayEntry =
  | { status: "missing" }
  | { status: "unavailable"; reason: "not-yet" | "expired"; title: string }
  | { status: "locked"; mode: "PASSWORD" | "ACCESS_CODE"; title: string }
  | { status: "ok"; intro: GameIntro };

/** Entry decision for the play page: availability, gating, and intro data. */
export async function getPlayEntry(
  slug: string,
  accessToken: string | null | undefined,
): Promise<PlayEntry> {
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
    return { status: "missing" };
  }
  const access: AccessDecision = decideAccess(game, accessToken);
  if (access.status === "unavailable") {
    return { status: "unavailable", reason: access.reason, title: game.title };
  }
  if (access.status === "locked") {
    return { status: "locked", mode: access.mode, title: game.title };
  }
  const definition = loadDefinition(game.currentVersion.definition);
  return {
    status: "ok",
    intro: {
      title: definition.game.title,
      description: definition.game.description,
      subject: definition.game.subject,
      audience: definition.game.audience,
      themeKey: definition.game.themeKey,
      themeConfig: definition.game.themeConfig,
      mechanics: definition.game.mechanics,
      totals: definition.totals,
    },
  };
}
