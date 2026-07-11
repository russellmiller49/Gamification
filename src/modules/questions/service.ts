import type { Prisma, Question } from "@/generated/prisma/client";
import { conflict, forbidden, notFound } from "@/lib/errors";
import { contentHash } from "@/lib/hash";
import { createId } from "@/lib/ids";
import { prisma } from "@/lib/prisma";
import { getOwnedQuest } from "@/modules/games/outline-service";
import { getOwnedGame, writeAuditLog } from "@/modules/games/service";
import {
  questionContentSchema,
  questionSnapshotSchema,
  type QuestionContent,
  type QuestionSnapshot,
} from "@/modules/questions/content-schemas";
import type {
  AuthorContent,
  CreateQuestionInput,
  UpdateQuestionInput,
} from "@/modules/questions/schemas";

const DEFAULT_BANK_NAME = "Default Bank";

// ---------------------------------------------------------------------------
// Author payload → stored content (assigns missing ids, resolves indexes)
// ---------------------------------------------------------------------------

export function buildContentFromAuthor(payload: AuthorContent): QuestionContent {
  switch (payload.kind) {
    case "MCQ_SINGLE": {
      const options = payload.options.map((option) => ({
        id: option.id && option.id.length > 0 ? option.id : createId(),
        text: option.text,
      }));
      const correct = options[payload.correctIndex];
      if (!correct) {
        throw notFound("Correct option not found");
      }
      return questionContentSchema.parse({
        kind: "MCQ_SINGLE",
        options,
        correctOptionId: correct.id,
        shuffleOptions: payload.shuffleOptions,
      });
    }
    case "MCQ_MULTI": {
      const options = payload.options.map((option) => ({
        id: option.id && option.id.length > 0 ? option.id : createId(),
        text: option.text,
      }));
      return questionContentSchema.parse({
        kind: "MCQ_MULTI",
        options,
        correctOptionIds: payload.correctIndexes.map((index) => {
          const option = options[index];
          if (!option) {
            throw notFound("Correct option not found");
          }
          return option.id;
        }),
        shuffleOptions: payload.shuffleOptions,
        partialCredit: payload.partialCredit,
      });
    }
    case "TRUE_FALSE":
      return questionContentSchema.parse(payload);
    case "NUMERIC":
      return questionContentSchema.parse(payload);
    case "SHORT_TEXT":
      return questionContentSchema.parse(payload);
    case "ORDERING":
      return questionContentSchema.parse({
        kind: "ORDERING",
        items: payload.items.map((item) => ({
          id: item.id && item.id.length > 0 ? item.id : createId(),
          text: item.text,
        })),
      });
    case "MATCHING":
      return questionContentSchema.parse({
        kind: "MATCHING",
        pairs: payload.pairs.map((pair) => ({
          leftId: pair.leftId && pair.leftId.length > 0 ? pair.leftId : createId(),
          rightId:
            pair.rightId && pair.rightId.length > 0 ? pair.rightId : createId(),
          left: pair.left,
          right: pair.right,
        })),
        partialCredit: payload.partialCredit,
      });
    case "HOTSPOT":
      return questionContentSchema.parse({
        kind: "HOTSPOT",
        regions: payload.regions.map((region) => ({
          id: region.id && region.id.length > 0 ? region.id : createId(),
          label: region.label,
          x: region.x,
          y: region.y,
          width: region.width,
          height: region.height,
          correct: region.correct,
        })),
      });
    case "LABELING":
      return questionContentSchema.parse({
        kind: "LABELING",
        pins: payload.pins.map((pin) => ({
          pinId: pin.pinId && pin.pinId.length > 0 ? pin.pinId : createId(),
          labelId: pin.labelId && pin.labelId.length > 0 ? pin.labelId : createId(),
          label: pin.label,
          x: pin.x,
          y: pin.y,
        })),
        partialCredit: payload.partialCredit,
      });
  }
}

/**
 * The versionable payload of a question, used both to hash for change
 * detection and to freeze into QuestionVersion.snapshot at publish time.
 */
export function buildQuestionSnapshot(question: {
  type: string;
  stem: string;
  explanation: string | null;
  hint?: string | null | undefined;
  difficulty: number;
  points: number;
  image?: unknown;
  audio?: unknown;
  content: unknown;
}): QuestionSnapshot {
  return questionSnapshotSchema.parse({
    type: question.type,
    stem: question.stem,
    explanation: question.explanation,
    hint: question.hint ?? null,
    difficulty: question.difficulty,
    points: question.points,
    image: question.image ?? null,
    audio: question.audio ?? null,
    content: question.content,
  });
}

export function questionContentHash(snapshot: QuestionSnapshot): string {
  return contentHash(snapshot);
}

// ---------------------------------------------------------------------------
// Structure helpers
// ---------------------------------------------------------------------------

/**
 * Phase 1/2 keeps a single implicit chapter/quest per game; the full outline
 * editor arrives in Phase 3. Guarantees a quest exists to attach questions to.
 */
async function ensureDefaultQuest(
  tx: Prisma.TransactionClient,
  gameId: string,
): Promise<{ questId: string }> {
  const chapter =
    (await tx.chapter.findFirst({
      where: { gameId },
      orderBy: { orderIndex: "asc" },
    })) ??
    (await tx.chapter.create({
      data: { gameId, title: "Chapter 1", orderIndex: 0 },
    }));

  const quest =
    (await tx.quest.findFirst({
      where: { chapterId: chapter.id },
      orderBy: { orderIndex: "asc" },
    })) ??
    (await tx.quest.create({
      data: { chapterId: chapter.id, title: "Quest 1", orderIndex: 0 },
    }));

  return { questId: quest.id };
}

async function ensureDefaultBank(
  tx: Prisma.TransactionClient,
  creatorId: string,
): Promise<{ bankId: string }> {
  const bank = await tx.questionBank.upsert({
    where: { creatorId_name: { creatorId, name: DEFAULT_BANK_NAME } },
    update: {},
    create: {
      creatorId,
      name: DEFAULT_BANK_NAME,
      description: "Questions created directly inside games land here.",
    },
  });
  return { bankId: bank.id };
}

async function appendActivity(
  tx: Prisma.TransactionClient,
  questId: string,
  questionId: string,
): Promise<void> {
  const lastActivity = await tx.activity.findFirst({
    where: { questId },
    orderBy: { orderIndex: "desc" },
    select: { orderIndex: true },
  });
  await tx.activity.create({
    data: {
      questId,
      type: "QUESTION",
      orderIndex: (lastActivity?.orderIndex ?? -1) + 1,
      questionId,
    },
  });
}

// ---------------------------------------------------------------------------
// Ownership
// ---------------------------------------------------------------------------

export async function getOwnedQuestion(
  creatorId: string,
  questionId: string,
  options: { includeArchived?: boolean } = {},
): Promise<Question> {
  const question = await prisma.question.findUnique({
    where: { id: questionId },
  });
  if (!question || (question.deletedAt && !options.includeArchived)) {
    throw notFound("Question not found");
  }
  if (question.creatorId !== creatorId) {
    throw forbidden("You do not have access to this question");
  }
  return question;
}

export async function getOwnedBank(creatorId: string, bankId: string) {
  const bank = await prisma.questionBank.findUnique({ where: { id: bankId } });
  if (!bank) {
    throw notFound("Question bank not found");
  }
  if (bank.creatorId !== creatorId) {
    throw forbidden("You do not have access to this bank");
  }
  return bank;
}

// ---------------------------------------------------------------------------
// CRUD
// ---------------------------------------------------------------------------

export async function createQuestion(
  creatorId: string,
  input: CreateQuestionInput,
): Promise<Question> {
  let targetQuestId: string | null = null;
  if (input.gameId) {
    await getOwnedGame(creatorId, input.gameId);
    if (input.questId) {
      const quest = await getOwnedQuest(creatorId, input.questId);
      if (quest.chapter.game.id !== input.gameId) {
        throw forbidden("Quest does not belong to this game");
      }
      targetQuestId = quest.id;
    }
  }
  if (input.bankId) {
    await getOwnedBank(creatorId, input.bankId);
  }

  const content = buildContentFromAuthor(input.typePayload);
  const snapshot = buildQuestionSnapshot({
    type: content.kind,
    stem: input.stem,
    explanation: input.explanation.length > 0 ? input.explanation : null,
    hint: input.hint.length > 0 ? input.hint : null,
    difficulty: input.difficulty,
    points: input.points,
    image: input.image,
    audio: input.audio,
    content,
  });

  return prisma.$transaction(async (tx) => {
    const bankId =
      input.bankId ?? (await ensureDefaultBank(tx, creatorId)).bankId;

    const question = await tx.question.create({
      data: {
        creatorId,
        bankId,
        type: snapshot.type,
        stem: snapshot.stem,
        explanation: snapshot.explanation,
        hint: snapshot.hint,
        difficulty: snapshot.difficulty,
        points: snapshot.points,
        tags: input.tags,
        content: snapshot.content as unknown as Prisma.InputJsonValue,
        image: snapshot.image as unknown as Prisma.InputJsonValue,
        audio: snapshot.audio as unknown as Prisma.InputJsonValue,
        status: "READY",
        contentHash: questionContentHash(snapshot),
      },
    });

    if (input.gameId) {
      const questId =
        targetQuestId ?? (await ensureDefaultQuest(tx, input.gameId)).questId;
      await appendActivity(tx, questId, question.id);
    }

    await writeAuditLog(tx, creatorId, "question.create", "Question", question.id, {
      ...(input.gameId ? { gameId: input.gameId } : {}),
      bankId,
      type: snapshot.type,
    });
    return question;
  });
}

export async function updateQuestion(
  creatorId: string,
  input: UpdateQuestionInput,
): Promise<Question> {
  await getOwnedQuestion(creatorId, input.questionId);

  const content = buildContentFromAuthor(input.typePayload);
  const snapshot = buildQuestionSnapshot({
    type: content.kind,
    stem: input.stem,
    explanation: input.explanation.length > 0 ? input.explanation : null,
    hint: input.hint.length > 0 ? input.hint : null,
    difficulty: input.difficulty,
    points: input.points,
    image: input.image,
    audio: input.audio,
    content,
  });

  const question = await prisma.question.update({
    where: { id: input.questionId },
    data: {
      type: snapshot.type,
      stem: snapshot.stem,
      explanation: snapshot.explanation,
      hint: snapshot.hint,
      difficulty: snapshot.difficulty,
      points: snapshot.points,
      tags: input.tags,
      content: snapshot.content as unknown as Prisma.InputJsonValue,
      image: snapshot.image as unknown as Prisma.InputJsonValue,
      audio: snapshot.audio as unknown as Prisma.InputJsonValue,
      contentHash: questionContentHash(snapshot),
    },
  });
  await writeAuditLog(prisma, creatorId, "question.update", "Question", question.id);
  return question;
}

/** Attach an existing bank question to a game (one activity per question). */
export async function attachQuestionToGame(
  creatorId: string,
  gameId: string,
  questionId: string,
  targetQuestId?: string,
): Promise<void> {
  await getOwnedGame(creatorId, gameId);
  await getOwnedQuestion(creatorId, questionId);
  if (targetQuestId) {
    const quest = await getOwnedQuest(creatorId, targetQuestId);
    if (quest.chapter.game.id !== gameId) {
      throw forbidden("Quest does not belong to this game");
    }
  }

  await prisma.$transaction(async (tx) => {
    const existing = await tx.activity.findFirst({
      where: { questionId, quest: { chapter: { gameId } } },
      select: { id: true },
    });
    if (existing) {
      throw conflict("CONFLICT", "This question is already in the game");
    }
    const questId =
      targetQuestId ?? (await ensureDefaultQuest(tx, gameId)).questId;
    await appendActivity(tx, questId, questionId);
    await writeAuditLog(tx, creatorId, "question.attach", "Question", questionId, {
      gameId,
    });
  });
}

/** Remove a question from a game without touching the bank copy. */
export async function detachQuestionFromGame(
  creatorId: string,
  gameId: string,
  questionId: string,
): Promise<void> {
  await getOwnedGame(creatorId, gameId);
  await getOwnedQuestion(creatorId, questionId);
  await prisma.$transaction(async (tx) => {
    await tx.activity.deleteMany({
      where: { questionId, quest: { chapter: { gameId } } },
    });
    await writeAuditLog(tx, creatorId, "question.detach", "Question", questionId, {
      gameId,
    });
  });
}

/** Soft-archive a question and remove it from all draft games. */
export async function archiveQuestion(
  creatorId: string,
  questionId: string,
): Promise<void> {
  await getOwnedQuestion(creatorId, questionId);
  await prisma.$transaction(async (tx) => {
    await tx.activity.deleteMany({ where: { questionId } });
    await tx.question.update({
      where: { id: questionId },
      data: { deletedAt: new Date(), status: "ARCHIVED" },
    });
    await writeAuditLog(tx, creatorId, "question.archive", "Question", questionId);
  });
}

export async function restoreQuestion(
  creatorId: string,
  questionId: string,
): Promise<void> {
  await getOwnedQuestion(creatorId, questionId, { includeArchived: true });
  await prisma.question.update({
    where: { id: questionId },
    data: { deletedAt: null, status: "READY" },
  });
  await writeAuditLog(prisma, creatorId, "question.restore", "Question", questionId);
}

export async function duplicateQuestion(
  creatorId: string,
  questionId: string,
): Promise<Question> {
  const original = await getOwnedQuestion(creatorId, questionId);
  const copy = await prisma.question.create({
    data: {
      creatorId,
      bankId: original.bankId,
      type: original.type,
      stem: `${original.stem}`,
      explanation: original.explanation,
      hint: original.hint,
      difficulty: original.difficulty,
      points: original.points,
      tags: original.tags,
      content: original.content as Prisma.InputJsonValue,
      image: (original.image ?? undefined) as Prisma.InputJsonValue | undefined,
      audio: (original.audio ?? undefined) as Prisma.InputJsonValue | undefined,
      status: "READY",
      contentHash: original.contentHash,
    },
  });
  await writeAuditLog(prisma, creatorId, "question.duplicate", "Question", copy.id, {
    sourceId: questionId,
  });
  return copy;
}
