import { prisma } from "@/lib/prisma";
import { getOwnedGame } from "@/modules/games/service";
import { questionSnapshotSchema } from "@/modules/questions/content-schemas";

export interface QuestionStats {
  questionVersionId: string;
  stem: string;
  versionNumber: number;
  attempts: number;
  correct: number;
  correctRate: number;
  /** How many responses used the hint before answering. */
  hintUses: number;
  /** Text of the most-selected wrong option, if any wrong picks exist. */
  topDistractor: string | null;
}

export interface SessionRow {
  id: string;
  displayName: string | null;
  status: "ACTIVE" | "COMPLETED" | "ABANDONED";
  score: number;
  answeredCount: number;
  totalActivities: number;
  startedAt: Date;
  completedAt: Date | null;
}

export interface GameResultsSummary {
  sessionCount: number;
  completedCount: number;
  completionRate: number;
  averageScore: number | null;
  questionStats: QuestionStats[];
  recentSessions: SessionRow[];
}

export async function getGameResultsSummary(
  creatorId: string,
  gameId: string,
): Promise<GameResultsSummary> {
  await getOwnedGame(creatorId, gameId);

  const sessions = await prisma.gameSession.findMany({
    where: { gameId },
    orderBy: { startedAt: "desc" },
    select: {
      id: true,
      displayName: true,
      status: true,
      score: true,
      answeredCount: true,
      totalActivities: true,
      startedAt: true,
      completedAt: true,
    },
  });

  const completed = sessions.filter((s) => s.status === "COMPLETED");

  const [attemptGroups, correctGroups, distractorGroups, hintGroups] =
    await Promise.all([
      prisma.questionResponse.groupBy({
        by: ["questionVersionId"],
        where: { session: { gameId } },
        _count: { _all: true },
      }),
      prisma.questionResponse.groupBy({
        by: ["questionVersionId"],
        where: { session: { gameId }, isCorrect: true },
        _count: { _all: true },
      }),
      prisma.questionResponse.groupBy({
        by: ["questionVersionId", "selectedOptionId"],
        where: { session: { gameId }, isCorrect: false },
        _count: { _all: true },
      }),
      prisma.questionResponse.groupBy({
        by: ["questionVersionId"],
        where: { session: { gameId }, hintUsed: true },
        _count: { _all: true },
      }),
    ]);

  const correctByVersion = new Map(
    correctGroups.map((group) => [group.questionVersionId, group._count._all]),
  );
  const hintsByVersion = new Map(
    hintGroups.map((group) => [group.questionVersionId, group._count._all]),
  );

  const versionIds = attemptGroups.map((group) => group.questionVersionId);
  const versions = await prisma.questionVersion.findMany({
    where: { id: { in: versionIds } },
    select: { id: true, versionNumber: true, snapshot: true },
  });
  const versionById = new Map(versions.map((version) => [version.id, version]));

  const questionStats: QuestionStats[] = attemptGroups
    .map((group) => {
      const version = versionById.get(group.questionVersionId);
      if (!version) {
        return null;
      }
      const snapshot = questionSnapshotSchema.safeParse(version.snapshot);
      const stem = snapshot.success ? snapshot.data.stem : "(unavailable)";
      // Distractor text lookup only applies to single-choice questions —
      // selectedOptionId is denormalized for MCQ_SINGLE only.
      const content = snapshot.success ? snapshot.data.content : null;
      const optionText = new Map<string, string>(
        content && content.kind === "MCQ_SINGLE"
          ? content.options.map((option) => [option.id, option.text])
          : [],
      );

      const attempts = group._count._all;
      const correct = correctByVersion.get(group.questionVersionId) ?? 0;

      const wrongPicks = distractorGroups
        .filter(
          (d) =>
            d.questionVersionId === group.questionVersionId &&
            d.selectedOptionId !== null,
        )
        .sort((a, b) => b._count._all - a._count._all);
      const topWrong = wrongPicks[0]?.selectedOptionId ?? null;

      return {
        questionVersionId: group.questionVersionId,
        stem,
        versionNumber: version.versionNumber,
        attempts,
        correct,
        correctRate: attempts > 0 ? correct / attempts : 0,
        hintUses: hintsByVersion.get(group.questionVersionId) ?? 0,
        topDistractor: topWrong ? (optionText.get(topWrong) ?? null) : null,
      };
    })
    .filter((stats): stats is QuestionStats => stats !== null)
    .sort((a, b) => a.correctRate - b.correctRate);

  return {
    sessionCount: sessions.length,
    completedCount: completed.length,
    completionRate:
      sessions.length > 0 ? completed.length / sessions.length : 0,
    averageScore:
      completed.length > 0
        ? completed.reduce((sum, s) => sum + s.score, 0) / completed.length
        : null,
    questionStats,
    recentSessions: sessions.slice(0, 25),
  };
}
