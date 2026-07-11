import { Prisma } from "@/generated/prisma/client";
import { forbidden, notFound, unprocessable } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import {
  encounterConfigSchema,
  type EncounterConfig,
} from "@/modules/games/encounter";
import { videoConfigSchema, type VideoConfig } from "@/modules/games/video";
import { getOwnedGame, writeAuditLog } from "@/modules/games/service";

/**
 * Draft structure editing (chapters/quests/activities). Everything here
 * touches DRAFT rows only — published snapshots are immutable, so structure
 * edits never disturb live games.
 */

async function getOwnedChapter(creatorId: string, chapterId: string) {
  const chapter = await prisma.chapter.findUnique({
    where: { id: chapterId },
    include: { game: { select: { id: true, creatorId: true, deletedAt: true } } },
  });
  if (!chapter || chapter.game.deletedAt) {
    throw notFound("Chapter not found");
  }
  if (chapter.game.creatorId !== creatorId) {
    throw forbidden("You do not have access to this chapter");
  }
  return chapter;
}

export async function getOwnedQuest(creatorId: string, questId: string) {
  const quest = await prisma.quest.findUnique({
    where: { id: questId },
    include: {
      chapter: {
        include: {
          game: { select: { id: true, creatorId: true, deletedAt: true } },
        },
      },
    },
  });
  if (!quest || quest.chapter.game.deletedAt) {
    throw notFound("Quest not found");
  }
  if (quest.chapter.game.creatorId !== creatorId) {
    throw forbidden("You do not have access to this quest");
  }
  return quest;
}

// ---------------------------------------------------------------------------
// Chapters
// ---------------------------------------------------------------------------

export async function createChapter(
  creatorId: string,
  gameId: string,
  title: string,
) {
  await getOwnedGame(creatorId, gameId);
  const last = await prisma.chapter.findFirst({
    where: { gameId },
    orderBy: { orderIndex: "desc" },
    select: { orderIndex: true },
  });
  const chapter = await prisma.chapter.create({
    data: { gameId, title, orderIndex: (last?.orderIndex ?? -1) + 1 },
  });
  await writeAuditLog(prisma, creatorId, "chapter.create", "Chapter", chapter.id, {
    gameId,
  });
  return chapter;
}

export async function updateChapter(
  creatorId: string,
  chapterId: string,
  data: { title: string; description: string },
) {
  await getOwnedChapter(creatorId, chapterId);
  const chapter = await prisma.chapter.update({
    where: { id: chapterId },
    data,
  });
  await writeAuditLog(prisma, creatorId, "chapter.update", "Chapter", chapterId);
  return chapter;
}

export async function deleteChapter(
  creatorId: string,
  chapterId: string,
): Promise<void> {
  const chapter = await getOwnedChapter(creatorId, chapterId);
  const chapterCount = await prisma.chapter.count({
    where: { gameId: chapter.game.id },
  });
  if (chapterCount <= 1) {
    throw unprocessable("A game needs at least one chapter");
  }
  // Cascades to quests and activities (draft rows only).
  await prisma.chapter.delete({ where: { id: chapterId } });
  await writeAuditLog(prisma, creatorId, "chapter.delete", "Chapter", chapterId, {
    gameId: chapter.game.id,
  });
}

export async function reorderChapters(
  creatorId: string,
  gameId: string,
  orderedIds: string[],
): Promise<void> {
  await getOwnedGame(creatorId, gameId);
  const existing = await prisma.chapter.findMany({
    where: { gameId },
    select: { id: true },
  });
  assertSameIdSet(
    existing.map((c) => c.id),
    orderedIds,
    "chapters",
  );
  await prisma.$transaction(
    orderedIds.map((id, index) =>
      prisma.chapter.update({ where: { id }, data: { orderIndex: index } }),
    ),
  );
}

// ---------------------------------------------------------------------------
// Quests
// ---------------------------------------------------------------------------

export async function createQuest(
  creatorId: string,
  chapterId: string,
  title: string,
) {
  const chapter = await getOwnedChapter(creatorId, chapterId);
  const last = await prisma.quest.findFirst({
    where: { chapterId },
    orderBy: { orderIndex: "desc" },
    select: { orderIndex: true },
  });
  const quest = await prisma.quest.create({
    data: { chapterId, title, orderIndex: (last?.orderIndex ?? -1) + 1 },
  });
  await writeAuditLog(prisma, creatorId, "quest.create", "Quest", quest.id, {
    gameId: chapter.game.id,
  });
  return quest;
}

export interface UpdateQuestData {
  title: string;
  description: string;
  xpReward: number;
  encounterConfig: EncounterConfig;
  videoConfig?: VideoConfig | null;
}

export async function updateQuest(
  creatorId: string,
  questId: string,
  data: UpdateQuestData,
) {
  await getOwnedQuest(creatorId, questId);
  const encounter = encounterConfigSchema.parse(data.encounterConfig);
  if (
    encounter.questionCount !== null &&
    encounter.requiredCorrect !== null &&
    encounter.requiredCorrect > encounter.questionCount
  ) {
    throw unprocessable(
      "Required correct answers cannot exceed the number of questions asked",
    );
  }
  const video =
    data.videoConfig !== undefined
      ? data.videoConfig === null
        ? null
        : videoConfigSchema.parse(data.videoConfig)
      : undefined;
  const quest = await prisma.quest.update({
    where: { id: questId },
    data: {
      title: data.title,
      description: data.description,
      xpReward: data.xpReward,
      encounterConfig: encounter as unknown as Prisma.InputJsonValue,
      ...(video !== undefined
        ? {
            videoConfig:
              video === null
                ? Prisma.JsonNull
                : (video as unknown as Prisma.InputJsonValue),
          }
        : {}),
    },
  });
  await writeAuditLog(prisma, creatorId, "quest.update", "Quest", questId);
  return quest;
}

export async function deleteQuest(
  creatorId: string,
  questId: string,
): Promise<void> {
  const quest = await getOwnedQuest(creatorId, questId);
  const questCount = await prisma.quest.count({
    where: { chapter: { gameId: quest.chapter.game.id } },
  });
  if (questCount <= 1) {
    throw unprocessable("A game needs at least one quest");
  }
  await prisma.quest.delete({ where: { id: questId } });
  await writeAuditLog(prisma, creatorId, "quest.delete", "Quest", questId, {
    gameId: quest.chapter.game.id,
  });
}

export async function reorderQuests(
  creatorId: string,
  chapterId: string,
  orderedIds: string[],
): Promise<void> {
  await getOwnedChapter(creatorId, chapterId);
  const existing = await prisma.quest.findMany({
    where: { chapterId },
    select: { id: true },
  });
  assertSameIdSet(
    existing.map((q) => q.id),
    orderedIds,
    "quests",
  );
  await prisma.$transaction(
    orderedIds.map((id, index) =>
      prisma.quest.update({ where: { id }, data: { orderIndex: index } }),
    ),
  );
}

// ---------------------------------------------------------------------------
// Activities (question placements)
// ---------------------------------------------------------------------------

export async function reorderActivities(
  creatorId: string,
  questId: string,
  orderedActivityIds: string[],
): Promise<void> {
  await getOwnedQuest(creatorId, questId);
  const existing = await prisma.activity.findMany({
    where: { questId },
    select: { id: true },
  });
  assertSameIdSet(
    existing.map((a) => a.id),
    orderedActivityIds,
    "questions",
  );
  await prisma.$transaction(
    orderedActivityIds.map((id, index) =>
      prisma.activity.update({ where: { id }, data: { orderIndex: index } }),
    ),
  );
}

/** Move a question placement to a different quest in the same game. */
export async function moveActivity(
  creatorId: string,
  activityId: string,
  targetQuestId: string,
): Promise<void> {
  const activity = await prisma.activity.findUnique({
    where: { id: activityId },
    include: {
      quest: {
        include: { chapter: { select: { gameId: true } } },
      },
    },
  });
  if (!activity) {
    throw notFound("Question placement not found");
  }
  const target = await getOwnedQuest(creatorId, targetQuestId);
  if (target.chapter.game.id !== activity.quest.chapter.gameId) {
    throw forbidden("Questions can only move within the same game");
  }
  const last = await prisma.activity.findFirst({
    where: { questId: targetQuestId },
    orderBy: { orderIndex: "desc" },
    select: { orderIndex: true },
  });
  await prisma.activity.update({
    where: { id: activityId },
    data: { questId: targetQuestId, orderIndex: (last?.orderIndex ?? -1) + 1 },
  });
}

function assertSameIdSet(
  existing: string[],
  provided: string[],
  label: string,
): void {
  const a = new Set(existing);
  const b = new Set(provided);
  if (a.size !== b.size || ![...a].every((id) => b.has(id))) {
    throw unprocessable(
      `Reorder must include exactly the current ${label} — refresh and try again`,
    );
  }
}
