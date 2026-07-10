import { Prisma } from "@/generated/prisma/client";
import type { AccessMode, PrismaClient } from "@/generated/prisma/client";
import { forbidden, notFound, unprocessable } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import { slugify, withSuffix } from "@/lib/slug";
import { hashPassword } from "@/modules/auth/password";
import type { CreateGameInput, UpdateGameInput } from "@/modules/games/schemas";
import { generateAccessCode } from "@/modules/runtime/access";

type Db = PrismaClient | Prisma.TransactionClient;

export interface GameListItem {
  id: string;
  title: string;
  subject: string;
  audience: string;
  status: "DRAFT" | "PUBLISHED" | "ARCHIVED";
  slug: string;
  themeKey: string;
  questionCount: number;
  sessionCount: number;
  updatedAt: Date;
}

export async function listGames(creatorId: string): Promise<GameListItem[]> {
  const games = await prisma.game.findMany({
    where: { creatorId, deletedAt: null },
    orderBy: { updatedAt: "desc" },
    include: {
      chapters: {
        select: {
          quests: {
            select: {
              activities: { select: { id: true }, where: { questionId: { not: null } } },
            },
          },
        },
      },
      _count: { select: { sessions: true } },
    },
  });

  return games.map((game) => ({
    id: game.id,
    title: game.title,
    subject: game.subject,
    audience: game.audience,
    status: game.status,
    slug: game.slug,
    themeKey: game.themeKey,
    questionCount: game.chapters
      .flatMap((chapter) => chapter.quests)
      .reduce((sum, quest) => sum + quest.activities.length, 0),
    sessionCount: game._count.sessions,
    updatedAt: game.updatedAt,
  }));
}

/**
 * Loads a game the creator owns, or throws. Every game-scoped operation goes
 * through this check — never trust a gameId alone.
 */
export async function getOwnedGame(creatorId: string, gameId: string) {
  const game = await prisma.game.findUnique({ where: { id: gameId } });
  if (!game || game.deletedAt) {
    throw notFound("Game not found");
  }
  if (game.creatorId !== creatorId) {
    throw forbidden("You do not have access to this game");
  }
  return game;
}

/** Full draft graph for the builder page and the publish compiler. */
export async function getGameWithStructure(creatorId: string, gameId: string) {
  await getOwnedGame(creatorId, gameId);
  const game = await prisma.game.findUniqueOrThrow({
    where: { id: gameId },
    include: {
      chapters: {
        orderBy: { orderIndex: "asc" },
        include: {
          quests: {
            orderBy: { orderIndex: "asc" },
            include: {
              activities: {
                orderBy: { orderIndex: "asc" },
                include: { question: true },
              },
            },
          },
        },
      },
      currentVersion: {
        select: { id: true, versionNumber: true, publishedAt: true },
      },
    },
  });
  return game;
}

export type GameWithStructure = Awaited<ReturnType<typeof getGameWithStructure>>;

export async function createGame(creatorId: string, input: CreateGameInput) {
  const baseSlug = slugify(input.title);

  return prisma.$transaction(async (tx) => {
    const slugTaken = await tx.game.findUnique({
      where: { slug: baseSlug },
      select: { id: true },
    });
    const game = await tx.game.create({
      data: {
        creatorId,
        title: input.title,
        subject: input.subject,
        audience: input.audience,
        description: input.description,
        themeKey: input.themeKey,
        slug: slugTaken ? withSuffix(baseSlug) : baseSlug,
        chapters: {
          create: {
            title: "Chapter 1",
            orderIndex: 0,
            quests: {
              create: { title: "Quest 1", orderIndex: 0, xpReward: 50 },
            },
          },
        },
      },
    });
    await writeAuditLog(tx, creatorId, "game.create", "Game", game.id, {
      title: game.title,
    });
    return game;
  });
}

export async function updateGame(creatorId: string, input: UpdateGameInput) {
  await getOwnedGame(creatorId, input.gameId);
  const game = await prisma.game.update({
    where: { id: input.gameId },
    data: {
      title: input.title,
      subject: input.subject,
      audience: input.audience,
      description: input.description,
      themeKey: input.themeKey,
    },
  });
  await writeAuditLog(prisma, creatorId, "game.update", "Game", game.id);
  return game;
}

export interface CustomizationUpdate {
  themeKey?: string;
  themeConfig?: Prisma.InputJsonValue;
  mapConfig?: Prisma.InputJsonValue | null;
  mechanics?: Prisma.InputJsonValue;
}

export async function updateGameCustomization(
  creatorId: string,
  gameId: string,
  update: CustomizationUpdate,
) {
  await getOwnedGame(creatorId, gameId);
  const game = await prisma.game.update({
    where: { id: gameId },
    data: {
      ...(update.themeKey !== undefined ? { themeKey: update.themeKey } : {}),
      ...(update.themeConfig !== undefined
        ? { themeConfig: update.themeConfig }
        : {}),
      ...(update.mapConfig !== undefined
        ? { mapConfig: update.mapConfig ?? Prisma.JsonNull }
        : {}),
      ...(update.mechanics !== undefined
        ? { mechanics: update.mechanics }
        : {}),
    },
  });
  await writeAuditLog(prisma, creatorId, "game.customize", "Game", gameId);
  return game;
}

export interface AccessSettingsUpdate {
  accessMode: AccessMode;
  /** Replaces the stored password when provided; otherwise kept. */
  newPassword?: string | undefined;
  availableFrom: Date | null;
  availableUntil: Date | null;
  /** Validated bare origins (see parseAllowedOrigins). Empty = embed anywhere. */
  embedAllowedOrigins: string[];
}

/**
 * Update live access settings. These gate entry immediately — no republish
 * needed. Secrets for inactive modes are kept so switching back is lossless.
 * Returns the current access code (auto-generated on first switch to
 * ACCESS_CODE) so the UI can display it.
 */
export async function updateGameAccess(
  creatorId: string,
  gameId: string,
  update: AccessSettingsUpdate,
): Promise<{ accessCode: string | null }> {
  const game = await getOwnedGame(creatorId, gameId);
  if (
    update.availableFrom &&
    update.availableUntil &&
    update.availableFrom >= update.availableUntil
  ) {
    throw unprocessable("The opening time must be before the closing time");
  }
  if (
    update.accessMode === "PASSWORD" &&
    !update.newPassword &&
    !game.accessPasswordHash
  ) {
    throw unprocessable("Set a password to enable password protection");
  }

  const accessCode =
    update.accessMode === "ACCESS_CODE" && !game.accessCode
      ? generateAccessCode()
      : game.accessCode;

  const updated = await prisma.game.update({
    where: { id: gameId },
    data: {
      accessMode: update.accessMode,
      accessCode,
      ...(update.newPassword
        ? { accessPasswordHash: await hashPassword(update.newPassword) }
        : {}),
      availableFrom: update.availableFrom,
      availableUntil: update.availableUntil,
      embedAllowedOrigins: update.embedAllowedOrigins,
    },
  });
  await writeAuditLog(prisma, creatorId, "game.access", "Game", gameId, {
    accessMode: update.accessMode,
  });
  return { accessCode: updated.accessCode };
}

/** Rotate the join code (e.g. after it leaked). Old code stops working. */
export async function regenerateGameAccessCode(
  creatorId: string,
  gameId: string,
): Promise<{ accessCode: string }> {
  await getOwnedGame(creatorId, gameId);
  const accessCode = generateAccessCode();
  await prisma.game.update({ where: { id: gameId }, data: { accessCode } });
  await writeAuditLog(prisma, creatorId, "game.access.code", "Game", gameId);
  return { accessCode };
}

export async function softDeleteGame(creatorId: string, gameId: string) {
  await getOwnedGame(creatorId, gameId);
  await prisma.game.update({
    where: { id: gameId },
    data: { deletedAt: new Date(), status: "ARCHIVED", currentVersionId: null },
  });
  await writeAuditLog(prisma, creatorId, "game.delete", "Game", gameId);
}

export async function writeAuditLog(
  db: Db,
  creatorId: string,
  action: string,
  entityType: string,
  entityId: string,
  metadata?: Prisma.InputJsonValue,
): Promise<void> {
  await db.auditLog.create({
    data: {
      actorType: "CREATOR",
      actorId: creatorId,
      action,
      entityType,
      entityId,
      ...(metadata !== undefined ? { metadata } : {}),
    },
  });
}
