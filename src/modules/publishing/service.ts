import type { Prisma } from "@/generated/prisma/client";
import { env } from "@/lib/env";
import { notFound } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import {
  getGameWithStructure,
  getOwnedGame,
  writeAuditLog,
} from "@/modules/games/service";
import { compileGameDefinition } from "@/modules/publishing/compiler";
import type { QuestionSnapshot } from "@/modules/questions/content-schemas";
import {
  validateGameForPublish,
  type PublishIssue,
} from "@/modules/publishing/validation";
import {
  buildQuestionSnapshot,
  questionContentHash,
} from "@/modules/questions/service";

export type PublishResult =
  | { ok: true; versionNumber: number; playUrl: string }
  | { ok: false; issues: PublishIssue[] };

export function playUrlFor(slug: string): string {
  return `${env.APP_URL}/play/${slug}`;
}

export async function publishGame(
  creatorId: string,
  gameId: string,
): Promise<PublishResult> {
  const game = await getGameWithStructure(creatorId, gameId);

  const issues = validateGameForPublish(game);
  if (issues.length > 0) {
    return { ok: false, issues };
  }

  const versionNumber = await prisma.$transaction(async (tx) => {
    // Freeze a QuestionVersion for every referenced question — but only cut
    // a new one when the content actually changed since the last publish.
    const questionVersions = new Map<
      string,
      {
        questionVersionId: string;
        versionNumber: number;
        snapshot: QuestionSnapshot;
      }
    >();

    const questions = game.chapters
      .flatMap((chapter) => chapter.quests)
      .flatMap((quest) => quest.activities)
      .flatMap((activity) => (activity.question ? [activity.question] : []));

    for (const question of questions) {
      if (questionVersions.has(question.id)) {
        continue;
      }
      const snapshot = buildQuestionSnapshot({
        type: question.type,
        stem: question.stem,
        explanation: question.explanation,
        hint: question.hint,
        difficulty: question.difficulty,
        points: question.points,
        image: question.image,
        audio: question.audio,
        content: question.content,
      });
      const hash = questionContentHash(snapshot);

      const latest = await tx.questionVersion.findFirst({
        where: { questionId: question.id },
        orderBy: { versionNumber: "desc" },
      });

      if (latest && latest.contentHash === hash) {
        questionVersions.set(question.id, {
          questionVersionId: latest.id,
          versionNumber: latest.versionNumber,
          snapshot,
        });
        continue;
      }

      const nextVersionNumber = (latest?.versionNumber ?? 0) + 1;
      const created = await tx.questionVersion.create({
        data: {
          questionId: question.id,
          versionNumber: nextVersionNumber,
          snapshot: snapshot as unknown as Prisma.InputJsonValue,
          contentHash: hash,
        },
      });
      await tx.question.update({
        where: { id: question.id },
        data: { latestVersionNumber: nextVersionNumber, contentHash: hash },
      });
      questionVersions.set(question.id, {
        questionVersionId: created.id,
        versionNumber: nextVersionNumber,
        snapshot,
      });
    }

    const definition = compileGameDefinition({
      game: {
        id: game.id,
        title: game.title,
        slug: game.slug,
        subject: game.subject,
        audience: game.audience,
        description: game.description,
        themeKey: game.themeKey,
        themeConfig: game.themeConfig,
        mapConfig: game.mapConfig,
        mechanics: game.mechanics,
      },
      chapters: game.chapters,
      questionVersions,
    });

    const latestGameVersion = await tx.gameVersion.findFirst({
      where: { gameId: game.id },
      orderBy: { versionNumber: "desc" },
      select: { versionNumber: true },
    });
    const nextGameVersion = (latestGameVersion?.versionNumber ?? 0) + 1;

    const gameVersion = await tx.gameVersion.create({
      data: {
        gameId: game.id,
        versionNumber: nextGameVersion,
        definition: definition as unknown as Prisma.InputJsonValue,
        publishedById: creatorId,
      },
    });

    await tx.game.update({
      where: { id: game.id },
      data: { status: "PUBLISHED", currentVersionId: gameVersion.id },
    });

    await writeAuditLog(tx, creatorId, "game.publish", "Game", game.id, {
      versionNumber: nextGameVersion,
    });

    return nextGameVersion;
  });

  return { ok: true, versionNumber, playUrl: playUrlFor(game.slug) };
}

export interface GameVersionSummary {
  versionNumber: number;
  publishedAt: Date;
  isLive: boolean;
}

export async function listGameVersions(
  creatorId: string,
  gameId: string,
): Promise<GameVersionSummary[]> {
  const game = await getOwnedGame(creatorId, gameId);
  const versions = await prisma.gameVersion.findMany({
    where: { gameId },
    orderBy: { versionNumber: "desc" },
    select: { id: true, versionNumber: true, publishedAt: true },
  });
  return versions.map((version) => ({
    versionNumber: version.versionNumber,
    publishedAt: version.publishedAt,
    isLive: version.id === game.currentVersionId,
  }));
}

/** Repoint the live game at an earlier published version. */
export async function rollbackGame(
  creatorId: string,
  gameId: string,
  versionNumber: number,
): Promise<void> {
  await getOwnedGame(creatorId, gameId);
  const version = await prisma.gameVersion.findUnique({
    where: { gameId_versionNumber: { gameId, versionNumber } },
    select: { id: true },
  });
  if (!version) {
    throw notFound(`Version ${versionNumber} not found`);
  }
  await prisma.game.update({
    where: { id: gameId },
    data: { status: "PUBLISHED", currentVersionId: version.id },
  });
  await writeAuditLog(prisma, creatorId, "game.rollback", "Game", gameId, {
    versionNumber,
  });
}

export async function unpublishGame(
  creatorId: string,
  gameId: string,
): Promise<void> {
  await getOwnedGame(creatorId, gameId);
  await prisma.game.update({
    where: { id: gameId },
    data: { status: "DRAFT", currentVersionId: null },
  });
  await writeAuditLog(prisma, creatorId, "game.unpublish", "Game", gameId);
}
