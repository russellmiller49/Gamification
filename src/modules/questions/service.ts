import type { Prisma, Question } from "@/generated/prisma/client";
import { forbidden, notFound } from "@/lib/errors";
import { contentHash } from "@/lib/hash";
import { createId } from "@/lib/ids";
import { prisma } from "@/lib/prisma";
import { getOwnedGame, writeAuditLog } from "@/modules/games/service";
import {
  questionContentSchema,
  questionSnapshotSchema,
  type McqSingleContent,
  type QuestionSnapshot,
} from "@/modules/questions/content-schemas";
import type {
  CreateMcqQuestionInput,
  UpdateMcqQuestionInput,
} from "@/modules/questions/schemas";

const DEFAULT_BANK_NAME = "Default Bank";

/**
 * The versionable payload of a question, used both to hash for change
 * detection and to freeze into QuestionVersion.snapshot at publish time.
 */
export function buildQuestionSnapshot(question: {
  type: "MCQ_SINGLE";
  stem: string;
  explanation: string | null;
  difficulty: number;
  points: number;
  content: unknown;
}): QuestionSnapshot {
  return questionSnapshotSchema.parse({
    type: question.type,
    stem: question.stem,
    explanation: question.explanation,
    difficulty: question.difficulty,
    points: question.points,
    content: questionContentSchema.parse(question.content),
  });
}

export function questionContentHash(snapshot: QuestionSnapshot): string {
  return contentHash(snapshot);
}

function buildMcqContent(input: {
  options: { id?: string | undefined; text: string }[];
  correctIndex: number;
}): McqSingleContent {
  const options = input.options.map((option) => ({
    id: option.id && option.id.length > 0 ? option.id : createId(),
    text: option.text,
  }));
  const correct = options[input.correctIndex];
  if (!correct) {
    // Guarded by schema refinement already; defensive for direct service use.
    throw notFound("Correct option not found");
  }
  return {
    kind: "MCQ_SINGLE",
    options,
    correctOptionId: correct.id,
    shuffleOptions: true,
  };
}

/**
 * Phase 1 keeps a single implicit chapter/quest per game; the full outline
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

export async function createMcqQuestion(
  creatorId: string,
  input: CreateMcqQuestionInput,
): Promise<Question> {
  await getOwnedGame(creatorId, input.gameId);

  const content = buildMcqContent(input);
  const snapshot = buildQuestionSnapshot({
    type: "MCQ_SINGLE",
    stem: input.stem,
    explanation: input.explanation.length > 0 ? input.explanation : null,
    difficulty: input.difficulty,
    points: input.points,
    content,
  });

  return prisma.$transaction(async (tx) => {
    const { bankId } = await ensureDefaultBank(tx, creatorId);
    const { questId } = await ensureDefaultQuest(tx, input.gameId);

    const question = await tx.question.create({
      data: {
        creatorId,
        bankId,
        type: "MCQ_SINGLE",
        stem: snapshot.stem,
        explanation: snapshot.explanation,
        difficulty: snapshot.difficulty,
        points: snapshot.points,
        content: snapshot.content,
        status: "READY",
        contentHash: questionContentHash(snapshot),
      },
    });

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
        questionId: question.id,
      },
    });

    await writeAuditLog(tx, creatorId, "question.create", "Question", question.id, {
      gameId: input.gameId,
    });
    return question;
  });
}

async function getOwnedQuestion(
  creatorId: string,
  questionId: string,
): Promise<Question> {
  const question = await prisma.question.findUnique({
    where: { id: questionId },
  });
  if (!question || question.deletedAt) {
    throw notFound("Question not found");
  }
  if (question.creatorId !== creatorId) {
    throw forbidden("You do not have access to this question");
  }
  return question;
}

export async function updateMcqQuestion(
  creatorId: string,
  input: UpdateMcqQuestionInput,
): Promise<Question> {
  await getOwnedGame(creatorId, input.gameId);
  await getOwnedQuestion(creatorId, input.questionId);

  const content = buildMcqContent(input);
  const snapshot = buildQuestionSnapshot({
    type: "MCQ_SINGLE",
    stem: input.stem,
    explanation: input.explanation.length > 0 ? input.explanation : null,
    difficulty: input.difficulty,
    points: input.points,
    content,
  });

  const question = await prisma.question.update({
    where: { id: input.questionId },
    data: {
      stem: snapshot.stem,
      explanation: snapshot.explanation,
      difficulty: snapshot.difficulty,
      points: snapshot.points,
      content: snapshot.content,
      contentHash: questionContentHash(snapshot),
    },
  });
  await writeAuditLog(
    prisma,
    creatorId,
    "question.update",
    "Question",
    question.id,
    { gameId: input.gameId },
  );
  return question;
}

export async function softDeleteQuestion(
  creatorId: string,
  gameId: string,
  questionId: string,
): Promise<void> {
  await getOwnedGame(creatorId, gameId);
  await getOwnedQuestion(creatorId, questionId);

  await prisma.$transaction(async (tx) => {
    // Draft structure rows are hard-deleted; published snapshots are immune.
    await tx.activity.deleteMany({ where: { questionId } });
    await tx.question.update({
      where: { id: questionId },
      data: { deletedAt: new Date(), status: "ARCHIVED" },
    });
    await writeAuditLog(tx, creatorId, "question.delete", "Question", questionId, {
      gameId,
    });
  });
}
